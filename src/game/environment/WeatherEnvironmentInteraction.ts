import { BaseTexture, Mesh, PBRMaterial, Scene, ShaderMaterial } from '@babylonjs/core';
import type { SunProfile, TimeOfDayPreset } from '../atmosphere/SunSystem';
import type { NatureManager } from '../nature/NatureManager';
import type { LevelConfig } from '../types';
import type { AtmosphericFogParams } from '../weather/FogSystem';
import type { WindSample } from '../weather/WindSystem';
import type {
  AtmosphereStudioConfig,
  CloudsFogStudioConfig,
  LightingStudioConfig,
  NatureStudioConfig,
  WaterTerrainStudioConfig,
  WeatherParticlesStudioConfig,
} from '../world/StudioConfig';
import type { WorldConfig } from '../world/WorldConfig';
import type { RgbTuple, WorldWeatherState } from '../world/WorldState';
import { EnvironmentReactions } from './EnvironmentReactions';
import { computeGroundVertexColor, GroundEffects } from './GroundEffects';
import { IceSystem, type IceVisualParams } from './IceSystem';
import { SeasonalChanges, type SeasonalVisualProfile } from './SeasonalChanges';
import {
  applyOverridesToWeatherState,
  createDefaultReactionSettings,
  createDefaultWeatherOverrides,
  SurfaceStateManager,
  type SurfaceSimulationState,
  type WeatherOverrideParams,
  type WeatherReactionSettings,
} from './SurfaceStateManager';
import { VegetationReactions, type VegetationReactionState } from './VegetationReactions';
import { WaterSystem, type WaterVisualParams } from './WaterSystem';

export interface EnvironmentHudSnapshot {
  surface: SurfaceSimulationState;
  settings: WeatherReactionSettings;
  overrides: WeatherOverrideParams;
  effectiveWeather: WorldWeatherState;
  water: WaterVisualParams | null;
  ice: IceVisualParams | null;
  vegetation: VegetationReactionState | null;
  seasonal: SeasonalVisualProfile | null;
}

export class WeatherEnvironmentInteraction {
  private scene: Scene;
  private level: LevelConfig;
  private config: WorldConfig;

  private surfaceManager: SurfaceStateManager;
  private seasonalChanges: SeasonalChanges;
  private waterSystem: WaterSystem;
  private iceSystem: IceSystem;
  private groundEffects: GroundEffects;
  private vegetationReactions: VegetationReactions;
  private envReactions: EnvironmentReactions;

  private settings: WeatherReactionSettings = createDefaultReactionSettings();
  private overrides: WeatherOverrideParams = createDefaultWeatherOverrides();
  private latestEffectiveWeather: WorldWeatherState;

  private lastTerrainRefreshWet = -1;
  private lastTerrainRefreshSnow = -1;
  private lastTerrainRefreshSand = -1;
  private lastTerrainRefreshDry = -1;
  private lastTerrainRefreshAutumn = -1;

  constructor(params: {
    scene: Scene;
    level: LevelConfig;
    config: WorldConfig;
    initialWeather: WorldWeatherState;
    sampleHeight: (x: number, z: number) => number;
    sampleNormalY: (x: number, z: number) => number;
  }) {
    const { scene, level, config, initialWeather, sampleHeight, sampleNormalY } = params;
    this.scene = scene;
    this.level = level;
    this.config = config;

    this.surfaceManager = new SurfaceStateManager(level.biome, initialWeather, this.overrides);
    this.latestEffectiveWeather = applyOverridesToWeatherState(initialWeather, this.overrides);
    this.seasonalChanges = new SeasonalChanges();
    this.waterSystem = new WaterSystem({ scene, level, config, sampleHeight });
    this.iceSystem = new IceSystem({ scene, level, config, sampleHeight });
    this.groundEffects = new GroundEffects({
      scene,
      level,
      config,
      sampleHeight,
      sampleNormalY,
    });
    this.vegetationReactions = new VegetationReactions();
    this.envReactions = new EnvironmentReactions(scene, config);
  }

  public rebuildForLevel(params: {
    level: LevelConfig;
    initialWeather: WorldWeatherState;
    sampleHeight: (x: number, z: number) => number;
    sampleNormalY: (x: number, z: number) => number;
  }): void {
    const { level, initialWeather, sampleHeight, sampleNormalY } = params;
    this.level = level;

    this.waterSystem.dispose();
    this.iceSystem.dispose();
    this.groundEffects.dispose();
    this.vegetationReactions.reset();

    this.surfaceManager.reset(level.biome, initialWeather, this.overrides);
    this.latestEffectiveWeather = applyOverridesToWeatherState(initialWeather, this.overrides);
    this.waterSystem = new WaterSystem({
      scene: this.scene,
      level,
      config: this.config,
      sampleHeight,
    });
    this.iceSystem = new IceSystem({
      scene: this.scene,
      level,
      config: this.config,
      sampleHeight,
    });
    this.groundEffects = new GroundEffects({
      scene: this.scene,
      level,
      config: this.config,
      sampleHeight,
      sampleNormalY,
    });

    this.lastTerrainRefreshWet = -1;
    this.lastTerrainRefreshSnow = -1;
    this.lastTerrainRefreshSand = -1;
    this.lastTerrainRefreshDry = -1;
    this.lastTerrainRefreshAutumn = -1;
  }

  public applyQualityConfig(config: WorldConfig): void {
    this.config = config;
    this.waterSystem.applyQualityConfig(config);
    this.iceSystem.applyQualityConfig(config);
    this.groundEffects.applyQualityConfig(config);
    this.envReactions.applyQualityConfig(config);
  }

  public getWaterMesh(): Mesh {
    return this.waterSystem.getWaterMesh();
  }

  public getWaterMaterial(): PBRMaterial | ShaderMaterial {
    return this.waterSystem.getWaterMaterial();
  }

  public getIceMesh(): Mesh {
    return this.iceSystem.getIceMesh();
  }

  public getPuddleMesh(): Mesh {
    return this.groundEffects.getPuddleMesh();
  }

  public setReflectionTexture(tex: BaseTexture | null): void {
    this.waterSystem.setReflectionTexture(tex);
    this.groundEffects.setReflectionTexture(tex);
  }

  public getSettings(): WeatherReactionSettings {
    return { ...this.settings };
  }

  public getOverrides(): WeatherOverrideParams {
    return { ...this.overrides };
  }

  public updateSettings(next: Partial<WeatherReactionSettings>): void {
    this.settings = { ...this.settings, ...next };
  }

  public updateOverrides(
    next: Partial<WeatherOverrideParams>,
    baseWeather: WorldWeatherState
  ): void {
    this.overrides = { ...this.overrides, ...next };
    this.latestEffectiveWeather = applyOverridesToWeatherState(baseWeather, this.overrides);
  }

  public resetSurfaceState(baseWeather: WorldWeatherState): void {
    this.overrides = createDefaultWeatherOverrides();
    this.surfaceManager.reset(this.level.biome, baseWeather, this.overrides);
    this.latestEffectiveWeather = applyOverridesToWeatherState(baseWeather, this.overrides);
    this.lastTerrainRefreshWet = -1;
  }

  public fastForward(baseWeather: WorldWeatherState, seconds = 18): void {
    const steps = Math.max(1, Math.round(seconds / 0.5));
    for (let i = 0; i < steps; i++) {
      this.surfaceManager.step(
        0.5,
        this.level.biome,
        baseWeather,
        this.settings,
        this.overrides
      );
    }
    this.lastTerrainRefreshWet = -1;
  }

  public stepWaveAnimation(dt: number): void {
    this.waterSystem.tickWaveTime(dt);
  }

  public notifyTerrainCrater(
    cx: number,
    cz: number,
    radius: number,
    sampleHeight: (x: number, z: number) => number
  ): void {
    // Only rescan full water/ice depth buffers when the crater actually touches near or below water level
    const centerY = sampleHeight(cx, cz);
    const effWater = this.waterSystem.getEffectiveWaterLevel();
    if (centerY <= effWater + 4.5) {
      this.waterSystem.refreshDepthMap(sampleHeight);
      this.iceSystem.refreshDepthThresholds(sampleHeight);
    }
    this.groundEffects.carveCrater(cx, cz, radius, sampleHeight);
  }

  public notifyWaterImpact(x: number, z: number, radius = 6.5): void {
    this.waterSystem.triggerSplashRipple(x, z, radius);
  }

  public getEffectiveWeather(baseWeather: WorldWeatherState): WorldWeatherState {
    return applyOverridesToWeatherState(baseWeather, this.overrides);
  }

  public getSurfaceState(): SurfaceSimulationState {
    return this.surfaceManager.getState();
  }

  public setSettings(next: WeatherReactionSettings): void {
    this.settings = { ...next };
  }

  public setOverrides(next: WeatherOverrideParams, baseWeather: WorldWeatherState): void {
    this.overrides = { ...next };
    this.latestEffectiveWeather = applyOverridesToWeatherState(baseWeather, this.overrides);
  }

  public getEffectiveWaterLevel(): number {
    return this.waterSystem.getEffectiveWaterLevel();
  }

  public getActiveParticleCount(): number {
    return this.envReactions.getActiveParticleCount();
  }

  public getSnapshot(): EnvironmentHudSnapshot {
    return {
      surface: this.surfaceManager.getState(),
      settings: this.getSettings(),
      overrides: this.getOverrides(),
      effectiveWeather: {
        ...this.latestEffectiveWeather,
        windDirection: { ...this.latestEffectiveWeather.windDirection },
      },
      water: this.waterSystem.getLatestParams(),
      ice: this.iceSystem.getLatestParams(),
      vegetation: this.vegetationReactions.getLatestState(),
      seasonal: this.seasonalChanges.getLatestProfile(),
    };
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
    const surface = this.surfaceManager.getState();
    const seasonal =
      this.seasonalChanges.getLatestProfile() ??
      this.seasonalChanges.update(this.level.biome, this.latestEffectiveWeather, surface);

    return computeGroundVertexColor({
      biome: this.level.biome,
      height: params.height,
      waterLevel: this.level.waterLevel,
      normalX: params.normalX,
      normalY: params.normalY,
      normalZ: params.normalZ,
      x: params.x,
      z: params.z,
      scorch: params.scorch,
      weather: this.latestEffectiveWeather,
      surface,
      seasonal,
    });
  }

  public update(params: {
    baseWeather: WorldWeatherState;
    wind: WindSample;
    terrainMat: PBRMaterial | null;
    natureManager: NatureManager | null;
    sampleHeight: (x: number, z: number) => number;
    focusX: number;
    focusZ: number;
    dt: number;
    waterTerrainStudio?: WaterTerrainStudioConfig;
    weatherParticlesStudio?: WeatherParticlesStudioConfig;
    natureStudio?: NatureStudioConfig;
    cloudsFogStudio?: Partial<CloudsFogStudioConfig>;
    atmosphereStudio?: Partial<AtmosphereStudioConfig>;
    lightingStudio?: Partial<LightingStudioConfig>;
    sunProfile?: SunProfile | null;
    timeOfDay?: TimeOfDayPreset;
    skyPalette?: { top: RgbTuple; horizon: RgbTuple; ground: RgbTuple };
    fogParams?: AtmosphericFogParams;
    toneMapOutput?: boolean;
    onTerrainColorsNeedRefresh?: () => void;
  }): { effectiveWeather: WorldWeatherState; surface: SurfaceSimulationState } {
    const {
      baseWeather,
      wind,
      terrainMat,
      natureManager,
      sampleHeight,
      focusX,
      focusZ,
      dt,
      waterTerrainStudio,
      weatherParticlesStudio,
      natureStudio,
      cloudsFogStudio,
      atmosphereStudio,
      lightingStudio,
      sunProfile,
      timeOfDay,
      skyPalette,
      fogParams,
      toneMapOutput,
      onTerrainColorsNeedRefresh,
    } = params;

    const effectiveWeather = applyOverridesToWeatherState(baseWeather, this.overrides);
    this.latestEffectiveWeather = effectiveWeather;

    const surface = this.surfaceManager.step(
      dt,
      this.level.biome,
      baseWeather,
      this.settings,
      this.overrides
    );
    const seasonal = this.seasonalChanges.update(this.level.biome, effectiveWeather, surface);

    this.waterSystem.update({
      weather: effectiveWeather,
      surface,
      wind,
      settings: this.settings,
      sampleHeight,
      dt,
      waterLevelOffset: waterTerrainStudio?.waterLevelOffset ?? 0,
      waveIntensityScale: waterTerrainStudio?.waterWaveIntensity ?? 1.0,
      rainSplashScale: weatherParticlesStudio?.rainSplashScale ?? 1.0,
      sunProfile,
      timeOfDay,
      skyPalette,
      fogParams,
      cloudsFog: cloudsFogStudio,
      atmosphere: atmosphereStudio,
      lighting: lightingStudio,
      toneMapOutput,
    });

    this.iceSystem.update(effectiveWeather, surface, {
      waterLevelOffset: waterTerrainStudio?.waterLevelOffset ?? 0,
      iceThicknessScale: waterTerrainStudio?.iceThicknessScale ?? 1.0,
      iceCrackVisibility: waterTerrainStudio?.iceCrackVisibility ?? 1.0,
      sampleHeight,
    });

    this.groundEffects.update({
      terrainMat,
      weather: effectiveWeather,
      surface,
      reflectionScale: this.settings.waterReflectionScale,
      puddleDistribution: waterTerrainStudio?.puddleDistribution ?? 1.0,
      puddleDepthScale: waterTerrainStudio?.puddleDepthScale ?? 1.0,
    });

    this.vegetationReactions.update({
      biome: this.level.biome,
      weather: effectiveWeather,
      wind,
      surface,
      seasonal,
      settings: this.settings,
      natureManager,
      focusX,
      focusZ,
      dt,
      natureStudio,
    });

    this.envReactions.update({
      biome: this.level.biome,
      weather: effectiveWeather,
      wind,
      surface,
      seasonal,
      settings: this.settings,
      focusX,
      focusZ,
      sampleHeight,
      impactScale: weatherParticlesStudio?.groundImpactScale ?? 1.0,
    });

    // Throttled terrain vertex-color refresh only when accumulated surface state shifts significantly
    const thresh = this.config.terrainColorRefreshThreshold;
    const autumnThresh = Math.max(0.14, thresh);
    const needsTerrainRefresh =
      this.lastTerrainRefreshWet < 0 ||
      Math.abs(surface.groundWetness - this.lastTerrainRefreshWet) >= thresh ||
      Math.abs(surface.snowAccumulation - this.lastTerrainRefreshSnow) >= thresh ||
      Math.abs(surface.sandDeposition - this.lastTerrainRefreshSand) >= thresh ||
      Math.abs(surface.soilDryness - this.lastTerrainRefreshDry) >= thresh ||
      Math.abs(surface.autumnProgress - this.lastTerrainRefreshAutumn) >= autumnThresh;

    if (needsTerrainRefresh) {
      this.lastTerrainRefreshWet = surface.groundWetness;
      this.lastTerrainRefreshSnow = surface.snowAccumulation;
      this.lastTerrainRefreshSand = surface.sandDeposition;
      this.lastTerrainRefreshDry = surface.soilDryness;
      this.lastTerrainRefreshAutumn = surface.autumnProgress;
      onTerrainColorsNeedRefresh?.();
    }

    return { effectiveWeather, surface };
  }

  public dispose(): void {
    this.waterSystem.dispose();
    this.iceSystem.dispose();
    this.groundEffects.dispose();
    this.envReactions.dispose();
  }
}
