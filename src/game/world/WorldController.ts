import {
  BaseTexture,
  DefaultRenderingPipeline,
  DirectionalLight,
  HemisphericLight,
  Mesh,
  PBRMaterial,
  Scene,
  ShaderMaterial,
  UniversalCamera,
} from '@babylonjs/core';
import { computeSkyPalette, SkyManager } from '../atmosphere/SkyManager';
import type { TimeOfDayPreset } from '../atmosphere/SunSystem';
import { soundEngine } from '../audio';
import { environmentAudio } from '../audio/EnvironmentAudio';
import { EnvironmentQualityManager } from '../performance/EnvironmentQuality';
import { EnvironmentLODManager } from '../performance/EnvironmentLOD';
import type {
  WeatherOverrideParams,
  WeatherReactionSettings,
} from '../environment/SurfaceStateManager';
import {
  WeatherEnvironmentInteraction,
  type EnvironmentHudSnapshot,
} from '../environment/WeatherEnvironmentInteraction';
import { NatureManager } from '../nature/NatureManager';
import type { NatureMaterials } from '../nature/NatureMaterials';
import type { ProceduralTextureFactory } from '../graphics/procedural/ProceduralTextureFactory';
import type { CoverObject, LevelConfig, WeatherState } from '../types';
import { computeAtmosphericFogParams, FogSystem } from '../weather/FogSystem';
import { WeatherManager, type WeatherTransitionOptions } from '../weather/WeatherManager';
import { WeatherParticles } from '../weather/WeatherParticles';
import {
  mapPresetToGameplayWeatherType,
  resolvePresetFromGameplayWeather,
} from '../weather/WeatherPresets';
import { WindSystem, type WindSample } from '../weather/WindSystem';
import { createWorldConfig, type WorldConfig, type WorldQualityTier } from './WorldConfig';
import { WorldEventBus } from './WorldEvents';
import {
  createInitialWorldState,
  type RgbTuple,
  type WeatherPresetId,
  type WorldState,
  type WorldWeatherState,
} from './WorldState';
import {
  createDefaultStudioConfig,
  cloneStudioConfig,
  resetStudioSection as resetStudioSectionConfig,
  type EnvironmentStudioConfig,
  type StudioSectionKey,
  type FullStudioPresetPayload,
} from './StudioConfig';
import {
  createDefaultWeatherOverrides,
  createDefaultReactionSettings,
} from '../environment/SurfaceStateManager';

export interface WorldSceneBindings {
  scene: Scene;
  camera?: UniversalCamera | null;
  sunLight: DirectionalLight | null;
  hemiLight: HemisphericLight | null;
  terrainMat: PBRMaterial | null;
  defaultPipeline?: DefaultRenderingPipeline | null;
  defaultPipelineHdr?: boolean;
  baseSunIntensity: number;
  baseHemiIntensity: number;
  sampleHeight?: (x: number, z: number) => number;
  sampleNormalY?: (x: number, z: number) => number;
  onSurfaceStateChanged?: (weather: WorldWeatherState) => void;
  textureFactory?: ProceduralTextureFactory;
}

export class WorldController {
  private config: WorldConfig;
  private events: WorldEventBus;
  private weatherManager: WeatherManager;
  private windSystem: WindSystem;
  private state: WorldState;
  private studioConfig: EnvironmentStudioConfig = createDefaultStudioConfig();

  private sceneBindings: WorldSceneBindings | null = null;
  private currentLevel: LevelConfig | null = null;
  private lastCovers: readonly CoverObject[] = [];
  private lastSampleH: (x: number, z: number) => number = () => 0;
  private lastSampleNY: (x: number, z: number) => number = () => 1;

  private skyManager: SkyManager | null = null;
  private fogSystem: FogSystem | null = null;
  private weatherParticles: WeatherParticles | null = null;
  private natureManager: NatureManager | null = null;
  private envInteraction: WeatherEnvironmentInteraction | null = null;

  private qualityManager: EnvironmentQualityManager;
  private lodManager: EnvironmentLODManager;
  private graphicsBloomEnabled = true;
  private lastWaterReflectionTex: BaseTexture | null = null;
  private audioStarted = false;
  private disposed = false;

  constructor(
    initialLevel: LevelConfig,
    isSoftwareRenderer: boolean,
    configOverrides: Partial<WorldConfig> = {}
  ) {
    this.config = createWorldConfig(isSoftwareRenderer, configOverrides);
    this.qualityManager = new EnvironmentQualityManager(this.config);
    this.graphicsBloomEnabled = this.qualityManager.getProfile().enableBloom;
    this.lodManager = new EnvironmentLODManager();
    this.lodManager.setDistanceScale(this.config.lodDistanceScale);
    this.events = new WorldEventBus();
    this.windSystem = new WindSystem();

    const initialPreset = resolvePresetFromGameplayWeather(
      initialLevel.defaultWeather,
      initialLevel.biome
    );
    this.weatherManager = new WeatherManager(
      initialPreset,
      this.events,
      this.config.defaultTransitionDurationSeconds
    );
    this.weatherManager.syncLevelImmediate(initialLevel);

    this.currentLevel = initialLevel;
    this.state = createInitialWorldState(
      initialLevel.id,
      initialLevel.biome,
      this.weatherManager.getCurrentWeather(),
      initialLevel.defaultWeather
    );
  }

  public getConfig(): WorldConfig {
    return { ...this.config };
  }

  public updateConfig(overrides: Partial<WorldConfig>): void {
    const tierChanged =
      overrides.qualityTier !== undefined && overrides.qualityTier !== this.config.qualityTier;
    this.config = tierChanged
      ? createWorldConfig(this.config.isSoftwareRenderer, overrides)
      : createWorldConfig(this.config.isSoftwareRenderer, {
          ...this.config,
          ...overrides,
        });
    this.weatherManager.setDefaultTransitionDuration(this.config.defaultTransitionDurationSeconds);
    const profile = this.qualityManager.updateConfig(this.config);
    if (tierChanged) {
      this.graphicsBloomEnabled = profile.enableBloom;
    }
    this.lodManager.setDistanceScale(this.config.lodDistanceScale);
    this.skyManager?.applyQualityConfig(this.config);
    this.fogSystem?.applyQualityConfig(this.config);
    this.weatherParticles?.applyQualityConfig(this.config);
    this.envInteraction?.applyQualityConfig(this.config);
    this.natureManager?.applyQualityConfig(this.config);
    if (this.natureManager && this.currentLevel) {
      this.natureManager.rebuildIfStructuralChanged({
        config: this.config,
        natureStudio: this.studioConfig.nature,
        covers: this.lastCovers,
        sampleHeight: this.lastSampleH,
        sampleNormalY: this.lastSampleNY,
      });
    }
    this.events.emit('config:changed', { config: this.getConfig() });
  }

  public getEvents(): WorldEventBus {
    return this.events;
  }

  public getWeatherManager(): WeatherManager {
    return this.weatherManager;
  }

  public getWindSystem(): WindSystem {
    return this.windSystem;
  }

  public getWindSample(): WindSample {
    return this.windSystem.getSample();
  }

  public getSkyManager(): SkyManager | null {
    return this.skyManager;
  }

  public getSkyMesh(): Mesh | null {
    return this.skyManager?.getSkyMesh() ?? null;
  }

  public getNatureManager(): NatureManager | null {
    return this.natureManager;
  }

  public getNatureMaterials(): NatureMaterials | undefined {
    return this.natureManager?.getMaterials();
  }

  public getWaterMesh(): Mesh | null {
    return this.envInteraction?.getWaterMesh() ?? null;
  }

  public getWaterMaterial(): PBRMaterial | ShaderMaterial | null {
    return this.envInteraction?.getWaterMaterial() ?? null;
  }

  public getIceMesh(): Mesh | null {
    return this.envInteraction?.getIceMesh() ?? null;
  }

  public getPuddleMesh(): Mesh | null {
    return this.envInteraction?.getPuddleMesh() ?? null;
  }

  public setWaterReflectionTexture(tex: BaseTexture | null): void {
    this.lastWaterReflectionTex = tex;
    this.envInteraction?.setReflectionTexture(tex);
  }

  public getState(): WorldState {
    return {
      ...this.state,
      weather: this.getWeatherState(),
    };
  }

  public getWeatherState(): WorldWeatherState {
    const base = this.weatherManager.getCurrentWeather();
    return this.envInteraction ? this.envInteraction.getEffectiveWeather(base) : base;
  }

  public getTimeOfDay(): TimeOfDayPreset {
    return this.skyManager?.getTimeOfDay() ?? 'daytime';
  }

  public setTimeOfDay(timeOfDay: TimeOfDayPreset): void {
    this.skyManager?.setTimeOfDay(timeOfDay);
    this.events.emit('atmosphere:timeOfDayChanged', { timeOfDay });
    this.applyContinuousSubsystems(this.weatherManager.getCurrentWeather(), 0.001, true);
  }

  public setPostPipeline(pipeline: DefaultRenderingPipeline | null, hdr = false): void {
    if (this.sceneBindings) {
      this.sceneBindings.defaultPipeline = pipeline;
      this.sceneBindings.defaultPipelineHdr = hdr;
    }
    this.skyManager?.setPipeline(pipeline);
  }

  public setGraphicsBloomEnabled(enabled: boolean): void {
    this.graphicsBloomEnabled = enabled;
    this.applyContinuousSubsystems(this.weatherManager.getCurrentWeather(), 0.001, false);
  }

  public getLodManager(): EnvironmentLODManager {
    return this.lodManager;
  }

  public setLodDistanceScale(scale: number): void {
    const clamped = Math.max(0.4, Math.min(2.5, scale));
    this.lodManager.setDistanceScale(clamped);
    this.natureManager?.applyQualityConfig({
      ...this.config,
      lodDistanceScale: clamped,
    });
  }

  public getEnvironmentSnapshot(): EnvironmentHudSnapshot | null {
    return this.envInteraction?.getSnapshot() ?? null;
  }

  public updateEnvironmentSettings(next: Partial<WeatherReactionSettings>): void {
    if (!this.envInteraction) return;
    this.envInteraction.updateSettings(next);
    this.events.emit('environment:settingsChanged', {
      reactionIntensity: this.envInteraction.getSettings().reactionIntensity,
    });
    this.applyContinuousSubsystems(this.weatherManager.getCurrentWeather(), 0.016, true);
  }

  public updateEnvironmentOverrides(next: Partial<WeatherOverrideParams>): void {
    if (!this.envInteraction) return;
    this.envInteraction.updateOverrides(next, this.weatherManager.getCurrentWeather());
    this.applyContinuousSubsystems(this.weatherManager.getCurrentWeather(), 0.016, true);
  }

  public fastForwardEnvironment(seconds = 18): void {
    if (!this.envInteraction) return;
    const steps = Math.max(1, Math.round(seconds / 0.5));
    for (let i = 0; i < steps; i++) {
      const res = this.weatherManager.update(0.5);
      this.state.weather = res.state;
      this.state.targetPreset = this.weatherManager.getTargetPreset();
      this.state.isTransitioning = this.weatherManager.isTransitioning();
      this.state.transitionProgress = this.weatherManager.getTransitionProgress();
      this.envInteraction.fastForward(res.state, 0.5);
    }
    this.applyContinuousSubsystems(this.weatherManager.getCurrentWeather(), 0.016, true);
  }

  public resetEnvironmentState(): void {
    if (!this.envInteraction) return;
    this.envInteraction.resetSurfaceState(this.weatherManager.getCurrentWeather());
    this.applyContinuousSubsystems(this.weatherManager.getCurrentWeather(), 0.016, true);
  }

  public computeTerrainVertexColor(params: {
    height: number;
    normalX: number;
    normalY: number;
    normalZ: number;
    x: number;
    z: number;
    scorch: number;
  }): RgbTuple {
    if (this.envInteraction) {
      return this.envInteraction.computeTerrainVertexColor(params);
    }
    const waterLevel = this.currentLevel?.waterLevel ?? -2.6;
    if (params.height < waterLevel + 0.85) return [0.58, 0.52, 0.42];
    if (params.normalY < 0.78) return [0.54, 0.52, 0.5];
    if (params.scorch > 0.01) {
      const k = Math.min(1, params.scorch);
      return [0.96 * (1 - k) + 0.16 * k, 0.96 * (1 - k) + 0.14 * k, 0.96 * (1 - k) + 0.13 * k];
    }
    return [0.96, 0.96, 0.96];
  }

  public attachScene(bindings: WorldSceneBindings): void {
    this.sceneBindings = bindings;

    const level = this.currentLevel;
    const biome = level ? level.biome : this.state.biome;
    const sampleH = bindings.sampleHeight ?? (() => 0);
    const sampleNY = bindings.sampleNormalY ?? (() => 1);

    if (!this.skyManager) {
      this.skyManager = new SkyManager({
        scene: bindings.scene,
        sunLight: bindings.sunLight,
        hemiLight: bindings.hemiLight,
        defaultPipeline: bindings.defaultPipeline,
        baseSunDirection: level ? level.sunDirection : [-0.55, -0.72, 0.42],
        baseSunIntensity: bindings.baseSunIntensity,
        baseHemiIntensity: bindings.baseHemiIntensity,
        biome,
        config: this.config,
      });
    } else {
      this.skyManager.setLevelLighting(
        biome,
        level ? level.sunDirection : [-0.55, -0.72, 0.42],
        bindings.baseSunIntensity,
        bindings.baseHemiIntensity
      );
      this.skyManager.setPipeline(bindings.defaultPipeline ?? null);
    }

    if (!this.fogSystem) {
      this.fogSystem = new FogSystem(
        bindings.scene,
        this.config,
        level?.width ?? 220,
        level?.depth ?? 110,
        level?.waterLevel ?? -2.6,
        sampleH
      );
    } else if (level) {
      this.fogSystem.setLevelBounds(level.width, level.depth, level.waterLevel, sampleH);
    }

    if (!this.weatherParticles) {
      this.weatherParticles = new WeatherParticles(bindings.scene, this.config);
    }

    if (level && !this.envInteraction) {
      this.envInteraction = new WeatherEnvironmentInteraction({
        scene: bindings.scene,
        level,
        config: this.config,
        initialWeather: this.weatherManager.getCurrentWeather(),
        sampleHeight: sampleH,
        sampleNormalY: sampleNY,
      });
    }

    this.applyContinuousSubsystems(this.weatherManager.getCurrentWeather(), 0.001, true);
  }

  public buildNature(params: {
    level: LevelConfig;
    covers: readonly CoverObject[];
    sampleHeight: (x: number, z: number) => number;
    sampleNormalY: (x: number, z: number) => number;
    textureFactory?: ProceduralTextureFactory;
  }): void {
    if (!this.sceneBindings) return;
    this.lastCovers = params.covers;
    this.lastSampleH = params.sampleHeight;
    this.lastSampleNY = params.sampleNormalY;
    this.natureManager?.dispose();
    const weather = this.getWeatherState();
    this.natureManager = new NatureManager({
      scene: this.sceneBindings.scene,
      level: params.level,
      config: this.config,
      initialWeather: weather,
      covers: params.covers,
      sampleHeight: params.sampleHeight,
      sampleNormalY: params.sampleNormalY,
      natureStudio: this.studioConfig.nature,
      textureFactory: params.textureFactory ?? this.sceneBindings.textureFactory,
    });
  }

  public getStudioConfig(): EnvironmentStudioConfig {
    return cloneStudioConfig(this.studioConfig);
  }

  public updateStudioSection<K extends StudioSectionKey>(
    section: K,
    patch: Partial<EnvironmentStudioConfig[K]>
  ): void {
    this.studioConfig = {
      ...this.studioConfig,
      [section]: {
        ...this.studioConfig[section],
        ...patch,
      },
    };

    if (section === 'nature' && this.natureManager && this.currentLevel) {
      this.natureManager.rebuildIfStructuralChanged({
        config: this.config,
        natureStudio: this.studioConfig.nature,
        covers: this.lastCovers,
        sampleHeight: this.lastSampleH,
        sampleNormalY: this.lastSampleNY,
      });
    }

    if (section === 'audio') {
      soundEngine.audioEnabled = this.studioConfig.audio.audioEnabled;
      soundEngine.masterVolume = this.studioConfig.audio.masterVolume;
      soundEngine.syncMasterVolume();
    }

    this.events.emit('studio:changed', { section });
    this.applyContinuousSubsystems(this.weatherManager.getCurrentWeather(), 0.016, true);
  }

  public resetStudioSection(section: StudioSectionKey): void {
    this.studioConfig = resetStudioSectionConfig(this.studioConfig, section);

    if (section === 'nature' && this.natureManager && this.currentLevel) {
      this.natureManager.rebuildIfStructuralChanged({
        config: this.config,
        natureStudio: this.studioConfig.nature,
        covers: this.lastCovers,
        sampleHeight: this.lastSampleH,
        sampleNormalY: this.lastSampleNY,
      });
    }

    if (section === 'audio') {
      soundEngine.audioEnabled = this.studioConfig.audio.audioEnabled;
      soundEngine.masterVolume = this.studioConfig.audio.masterVolume;
      soundEngine.syncMasterVolume();
    }

    this.events.emit('studio:changed', { section });
    this.applyContinuousSubsystems(this.weatherManager.getCurrentWeather(), 0.016, true);
  }

  public resetFullStudio(): void {
    this.studioConfig = createDefaultStudioConfig();
    this.resetEnvironmentState();
    this.updateEnvironmentOverrides(createDefaultWeatherOverrides());
    this.updateEnvironmentSettings(createDefaultReactionSettings());

    if (this.natureManager && this.currentLevel) {
      this.natureManager.rebuildIfStructuralChanged({
        config: this.config,
        natureStudio: this.studioConfig.nature,
        covers: this.lastCovers,
        sampleHeight: this.lastSampleH,
        sampleNormalY: this.lastSampleNY,
      });
    }

    soundEngine.audioEnabled = this.studioConfig.audio.audioEnabled;
    soundEngine.masterVolume = this.studioConfig.audio.masterVolume;
    soundEngine.syncMasterVolume();

    this.events.emit('studio:reset', {});
    this.applyContinuousSubsystems(this.weatherManager.getCurrentWeather(), 0.016, true);
  }

  public setQualityTier(tier: WorldQualityTier): void {
    this.updateConfig({ qualityTier: tier });
  }

  public exportStudioPreset(): FullStudioPresetPayload {
    return {
      version: 1,
      weatherPreset: this.weatherManager.getTargetPreset(),
      timeOfDay: this.getTimeOfDay(),
      qualityTier: this.config.qualityTier,
      overrides: this.envInteraction?.getOverrides() ?? createDefaultWeatherOverrides(),
      reactionSettings: this.envInteraction?.getSettings() ?? createDefaultReactionSettings(),
      studioConfig: this.getStudioConfig(),
    };
  }

  public applyFullStudioPreset(
    payload: FullStudioPresetPayload,
    covers?: readonly CoverObject[],
    sampleHeight?: (x: number, z: number) => number,
    sampleNormalY?: (x: number, z: number) => number
  ): void {
    if (covers) this.lastCovers = covers;
    if (sampleHeight) this.lastSampleH = sampleHeight;
    if (sampleNormalY) this.lastSampleNY = sampleNormalY;

    this.studioConfig = cloneStudioConfig(payload.studioConfig);
    this.setQualityTier(payload.qualityTier);
    this.setTimeOfDay(payload.timeOfDay);
    this.setWeatherPreset(payload.weatherPreset, { immediate: true });
    this.updateEnvironmentOverrides(payload.overrides);
    this.updateEnvironmentSettings(payload.reactionSettings);

    if (this.natureManager && this.currentLevel) {
      this.natureManager.rebuildIfStructuralChanged({
        config: this.config,
        natureStudio: this.studioConfig.nature,
        covers: this.lastCovers,
        sampleHeight: this.lastSampleH,
        sampleNormalY: this.lastSampleNY,
      });
    }

    soundEngine.audioEnabled = this.studioConfig.audio.audioEnabled;
    soundEngine.masterVolume = this.studioConfig.audio.masterVolume;
    soundEngine.syncMasterVolume();

    this.events.emit('studio:changed', { section: 'full' });
    this.applyContinuousSubsystems(this.weatherManager.getCurrentWeather(), 0.016, true);
  }

  public getActiveParticleCount(): number {
    return (
      (this.weatherParticles?.getActiveParticleCount() ?? 0) +
      (this.envInteraction?.getActiveParticleCount() ?? 0)
    );
  }

  public getVegetationCounts(): {
    trees: number;
    shrubs: number;
    rocks: number;
    grass: number;
    total: number;
  } {
    return (
      this.natureManager?.getInstanceCounts() ?? {
        trees: 0,
        shrubs: 0,
        rocks: 0,
        grass: 0,
        total: 0,
      }
    );
  }

  public notifyTerrainCrater(
    cx: number,
    cz: number,
    radius: number,
    sampleHeight: (x: number, z: number) => number
  ): void {
    this.natureManager?.notifyCrater(cx, cz, radius, sampleHeight);
    this.envInteraction?.notifyTerrainCrater(cx, cz, radius, sampleHeight);
  }

  public notifyWaterImpact(x: number, z: number, radius = 6.5): void {
    this.envInteraction?.notifyWaterImpact(x, z, radius);
  }

  public syncLevel(level: LevelConfig, gameplayWeather?: WeatherState): void {
    const isSameLevel = this.currentLevel?.id === level.id && this.envInteraction !== null;
    this.currentLevel = level;
    this.weatherManager.syncLevelImmediate(level, gameplayWeather);
    this.windSystem.reset();

    const weather = this.weatherManager.getCurrentWeather();
    this.state.levelId = level.id;
    this.state.biome = level.biome;
    this.state.weather = weather;
    this.state.targetPreset = this.weatherManager.getTargetPreset();
    this.state.transitionProgress = 1;
    this.state.isTransitioning = false;
    this.state.activeGameplayWeatherType =
      gameplayWeather?.type ??
      mapPresetToGameplayWeatherType(weather.preset, weather.precipitationType);

    if (this.sceneBindings) {
      const sampleH = this.sceneBindings.sampleHeight ?? (() => 0);
      const sampleNY = this.sceneBindings.sampleNormalY ?? (() => 1);
      this.skyManager?.setLevelLighting(
        level.biome,
        level.sunDirection,
        this.sceneBindings.baseSunIntensity,
        this.sceneBindings.baseHemiIntensity
      );
      this.fogSystem?.setLevelBounds(level.width, level.depth, level.waterLevel, sampleH);
      if (!isSameLevel && this.envInteraction) {
        this.envInteraction.rebuildForLevel({
          level,
          initialWeather: weather,
          sampleHeight: sampleH,
          sampleNormalY: sampleNY,
        });
        if (this.lastWaterReflectionTex) {
          this.envInteraction.setReflectionTexture(this.lastWaterReflectionTex);
        }
      } else if (!this.envInteraction && level) {
        this.envInteraction = new WeatherEnvironmentInteraction({
          scene: this.sceneBindings.scene,
          level,
          config: this.config,
          initialWeather: weather,
          sampleHeight: sampleH,
          sampleNormalY: sampleNY,
        });
        if (this.lastWaterReflectionTex) {
          this.envInteraction.setReflectionTexture(this.lastWaterReflectionTex);
        }
      }
    }

    this.events.emit('biome:changed', { levelId: level.id, biome: level.biome });
    this.applyContinuousSubsystems(weather, 0.001, true);
  }

  public setWeatherPreset(
    preset: WeatherPresetId,
    options: WeatherTransitionOptions = {}
  ): void {
    this.weatherManager.transitionToPreset(preset, options);
    this.state.targetPreset = this.weatherManager.getTargetPreset();
    this.state.isTransitioning = this.weatherManager.isTransitioning();
    this.state.transitionProgress = this.weatherManager.getTransitionProgress();

    if (options.immediate) {
      const current = this.weatherManager.getCurrentWeather();
      this.state.weather = current;
      this.state.activeGameplayWeatherType = mapPresetToGameplayWeatherType(
        current.preset,
        current.precipitationType
      );
      this.applyContinuousSubsystems(current, 0.001, true);
    }
  }

  public applyGameplayWeather(
    gameplayWeather: WeatherState,
    level: LevelConfig,
    options: Pick<WeatherTransitionOptions, 'durationSeconds' | 'immediate'> = {}
  ): void {
    this.currentLevel = level;
    this.weatherManager.transitionFromGameplayWeather(gameplayWeather, level, options);
    this.state.targetPreset = this.weatherManager.getTargetPreset();
    this.state.isTransitioning = this.weatherManager.isTransitioning();
    this.state.transitionProgress = this.weatherManager.getTransitionProgress();
    this.state.activeGameplayWeatherType = gameplayWeather.type;

    if (options.immediate) {
      const current = this.weatherManager.getCurrentWeather();
      this.state.weather = current;
      this.applyContinuousSubsystems(current, 0.001, true);
    }
  }

  public stepWaveAnimation(dt: number): void {
    if (this.disposed) return;
    this.envInteraction?.stepWaveAnimation(dt);
  }

  public update(dt: number): void {
    if (this.disposed) return;

    const clampedDt = Math.min(Math.max(dt, 0), 0.1);
    this.state.elapsedSeconds += clampedDt;

    const result = this.weatherManager.update(clampedDt);
    this.state.weather = result.state;
    this.state.targetPreset = this.weatherManager.getTargetPreset();
    this.state.isTransitioning = this.weatherManager.isTransitioning();
    this.state.transitionProgress = this.weatherManager.getTransitionProgress();
    this.state.activeGameplayWeatherType = mapPresetToGameplayWeatherType(
      result.state.preset,
      result.state.precipitationType
    );

    if (this.sceneBindings) {
      this.applyContinuousSubsystems(
        result.state,
        clampedDt,
        result.changed || Boolean(result.completedPreset)
      );
    }
  }

  private applyContinuousSubsystems(
    baseWeather: WorldWeatherState,
    dt: number,
    _weatherChanged: boolean
  ): void {
    const bindings = this.sceneBindings;
    if (!bindings) return;

    const effectiveWeather = this.envInteraction
      ? this.envInteraction.getEffectiveWeather(baseWeather)
      : baseWeather;
    const wind = this.windSystem.update(effectiveWeather, dt);
    const camPos = bindings.camera?.position;
    const focusX = camPos ? camPos.x : 0;
    const focusZ = camPos ? camPos.z + 38 : 0;
    const sampleH = bindings.sampleHeight ?? (() => 0);

    // 1. Weather Particles + Storm Lightning / Delayed Thunder
    let lightningFlash = 0;
    if (this.weatherParticles) {
      lightningFlash = this.weatherParticles.update({
        weather: effectiveWeather,
        wind,
        focusX,
        focusZ,
        sampleGroundY: sampleH,
        waterLevel: this.currentLevel?.waterLevel ?? -2.6,
        dt,
        enableLightning: this.config.enableLightning,
        studio: this.studioConfig.weatherParticles,
        onLightning: (info) => {
          const distNorm = Math.min(1, Math.max(0, (info.distanceMeters - 200) / 900));
          soundEngine.playLightning(
            distNorm,
            (this.studioConfig.audio.audioEnabled ? this.studioConfig.audio.masterVolume : 0) *
              this.studioConfig.weatherParticles.lightningIntensityScale
          );
          this.events.emit('weather:lightning', info);
        },
        onThunder: (info) => {
          const distNorm = Math.min(1, Math.max(0, (info.distanceMeters - 300) / 1100));
          soundEngine.playThunder(
            info.intensity,
            distNorm,
            (this.studioConfig.audio.audioEnabled ? this.studioConfig.audio.masterVolume : 0) *
              this.studioConfig.audio.stormThunderVolume
          );
          this.events.emit('weather:thunder', info);
        },
      });
    }

    // 2. Sky, Sun, Clouds & Atmospheric Lighting
    const sunProfile =
      this.skyManager?.update(effectiveWeather, wind.x, wind.z, dt, lightningFlash, {
        atmosphere: this.studioConfig.atmosphere,
        lighting: this.studioConfig.lighting,
        cloudsAndFog: this.studioConfig.cloudsAndFog,
        baseBloomEnabled: this.graphicsBloomEnabled,
      }) ?? null;

    // 3. Atmospheric Distance Fog & Ground Mist
    const timeOfDay = this.skyManager?.getTimeOfDay() ?? 'daytime';
    this.fogSystem?.update(
      effectiveWeather,
      wind,
      sunProfile,
      timeOfDay,
      dt,
      this.studioConfig.cloudsAndFog
    );

    const cfFogOverride = this.studioConfig.cloudsAndFog.fogColorOverride;
    const skyWeather: WorldWeatherState = this.studioConfig.cloudsAndFog
      ? {
          ...effectiveWeather,
          cloudCoverage:
            this.studioConfig.cloudsAndFog.cloudCoverageOverride !== null
              ? this.studioConfig.cloudsAndFog.cloudCoverageOverride
              : effectiveWeather.cloudCoverage,
          cloudDensity:
            this.studioConfig.cloudsAndFog.cloudDensityOverride !== null
              ? this.studioConfig.cloudsAndFog.cloudDensityOverride
              : effectiveWeather.cloudDensity,
          fogColor: cfFogOverride
            ? [cfFogOverride[0], cfFogOverride[1], cfFogOverride[2]]
            : effectiveWeather.fogColor,
        }
      : effectiveWeather;
    const skyPalette = computeSkyPalette(skyWeather, timeOfDay);
    const fogParams = computeAtmosphericFogParams(
      effectiveWeather,
      sunProfile,
      timeOfDay,
      this.studioConfig.cloudsAndFog
    );

    // 4. Unified Weather-Environment Interaction (Water, Ice, Ground, Puddles, Vegetation, Seasonal)
    if (this.envInteraction) {
      this.envInteraction.update({
        baseWeather,
        wind,
        terrainMat: bindings.terrainMat,
        natureManager: this.natureManager,
        sampleHeight: sampleH,
        focusX,
        focusZ,
        dt,
        waterTerrainStudio: this.studioConfig.waterTerrain,
        weatherParticlesStudio: this.studioConfig.weatherParticles,
        natureStudio: this.studioConfig.nature,
        cloudsFogStudio: this.studioConfig.cloudsAndFog,
        atmosphereStudio: this.studioConfig.atmosphere,
        lightingStudio: this.studioConfig.lighting,
        sunProfile,
        timeOfDay,
        skyPalette,
        fogParams,
        toneMapOutput: !Boolean(bindings.defaultPipeline && bindings.defaultPipelineHdr),
        onTerrainColorsNeedRefresh: () => bindings.onSurfaceStateChanged?.(effectiveWeather),
      });
    } else if (this.natureManager) {
      this.natureManager.update(wind, focusX, focusZ, dt);
    }

    // 5. Environmental ambience audio & LOD culling
    if (!this.audioStarted) {
      this.audioStarted = true;
      environmentAudio.start();
    }
    environmentAudio.update(effectiveWeather, soundEngine.muted, this.studioConfig.audio);
    if (bindings.camera) {
      this.lodManager.update(bindings.camera.position);
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    environmentAudio.stop();
    this.lodManager.dispose();
    this.envInteraction?.dispose();
    this.envInteraction = null;
    this.natureManager?.dispose();
    this.natureManager = null;
    this.weatherParticles?.dispose();
    this.weatherParticles = null;
    this.fogSystem?.dispose();
    this.fogSystem = null;
    this.skyManager?.dispose();
    this.skyManager = null;
    this.weatherManager.dispose();
    this.events.emit('world:disposed', {});
    this.events.clear();
    this.sceneBindings = null;
    this.currentLevel = null;
  }
}
