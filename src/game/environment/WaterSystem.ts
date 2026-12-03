import {
  BaseTexture,
  Color3,
  DynamicTexture,
  Matrix,
  Mesh,
  MeshBuilder,
  Scene,
  ShaderMaterial,
  StandardMaterial,
  Quaternion,
  Vector3,
} from '@babylonjs/core';
import { inferWaterBodyKind } from '../../core/environment/water/WaterPresets';
import { WaterSystem as CoreWaterSystem } from '../../core/environment/water/WaterSystem';
import type {
  WaterEnvironmentState,
  WaterPresetId,
  WaterSampleResult,
} from '../../core/environment/water/WaterTypes';
import { computeSkyPalette } from '../atmosphere/SkyManager';
import type { SunProfile, TimeOfDayPreset } from '../atmosphere/SunSystem';
import type { LevelConfig } from '../types';
import { computeAtmosphericFogParams, type AtmosphericFogParams } from '../weather/FogSystem';
import type { WindSample } from '../weather/WindSystem';
import type {
  AtmosphereStudioConfig,
  CloudsFogStudioConfig,
  LightingStudioConfig,
} from '../world/StudioConfig';
import type { WorldConfig, WorldQualityTier } from '../world/WorldConfig';
import type { BiomeKind, RgbTuple, WorldWeatherState } from '../world/WorldState';
import type { SurfaceSimulationState, WeatherReactionSettings } from './SurfaceStateManager';

export interface WaterVisualParams {
  shallowColor: RgbTuple;
  deepColor: RgbTuple;
  emissiveColor: RgbTuple;
  roughness: number;
  alpha: number;
  bumpLevel: number;
  reflectionLevel: number;
  waveAmplitude: number;
  waveSpeed: number;
  rainRippleRate: number;
}

interface RippleRingState {
  active: boolean;
  x: number;
  z: number;
  age: number;
  maxAge: number;
  startRadius: number;
  maxRadius: number;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function lerp3(a: RgbTuple, b: RgbTuple, t: number): RgbTuple {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

export function computeWaterVisualParams(
  biome: BiomeKind,
  weather: WorldWeatherState,
  surface: SurfaceSimulationState,
  settings: WeatherReactionSettings,
  waveIntensityScale = 1.0
): WaterVisualParams {
  const windNorm = clamp01(weather.windSpeed / 16);
  const rain =
    weather.precipitationType === 'rain' || weather.precipitationType === 'hail'
      ? clamp01(weather.precipitationIntensity)
      : 0;
  const stormDark = clamp01(weather.cloudDensity * 0.55 + rain * 0.45);
  const freeze = clamp01(surface.iceFreezeProgress);

  let baseShallow: RgbTuple =
    biome === 'sand'
      ? [0.18, 0.54, 0.52]
      : biome === 'snow'
        ? [0.16, 0.38, 0.52]
        : biome === 'coastal'
          ? [0.12, 0.46, 0.52]
          : [0.14, 0.44, 0.48];

  let baseDeep: RgbTuple =
    biome === 'sand'
      ? [0.08, 0.34, 0.39]
      : biome === 'snow'
        ? [0.06, 0.2, 0.35]
        : biome === 'coastal'
          ? [0.05, 0.24, 0.38]
          : [0.06, 0.26, 0.36];

  const stormSlate: RgbTuple = [0.08, 0.16, 0.23];
  baseShallow = lerp3(baseShallow, stormSlate, stormDark * 0.48);
  baseDeep = lerp3(baseDeep, [0.04, 0.1, 0.17], stormDark * 0.56);

  const silt = clamp01(surface.sandDeposition * 0.45 + surface.mudLevel * 0.3);
  if (silt > 0.05 && biome !== 'snow') {
    baseShallow = lerp3(baseShallow, [0.34, 0.34, 0.26], silt * 0.38);
  }

  const tintScale = Math.max(0.2, Math.min(1.5, settings.waterTintStrength));
  const shallowColor: RgbTuple = [
    clamp01(baseShallow[0] * tintScale),
    clamp01(baseShallow[1] * tintScale),
    clamp01(baseShallow[2] * tintScale),
  ];
  const deepColor: RgbTuple = [
    clamp01(baseDeep[0] * tintScale),
    clamp01(baseDeep[1] * tintScale),
    clamp01(baseDeep[2] * tintScale),
  ];

  const autoRoughness = clamp01(
    0.11 + windNorm * 0.26 + rain * 0.22 + freeze * 0.18
  );
  const roughness =
    typeof settings.waterRoughnessOverride === 'number'
      ? Math.max(0.02, Math.min(0.85, settings.waterRoughnessOverride))
      : autoRoughness;

  const autoAlpha = clamp01(0.82 + stormDark * 0.08 + freeze * 0.1);
  const alpha =
    typeof settings.waterTransparencyOverride === 'number'
      ? Math.max(0.25, Math.min(0.98, settings.waterTransparencyOverride))
      : autoAlpha;

  const reflectionLevel = clamp01(
    (0.68 - windNorm * 0.24 - rain * 0.22) * (1 - freeze * 0.72) * settings.waterReflectionScale
  );

  const emissiveScale = 0.22 + weather.sunlightIntensity * 0.25;
  const emissiveColor: RgbTuple = [
    deepColor[0] * emissiveScale,
    deepColor[1] * emissiveScale,
    deepColor[2] * emissiveScale,
  ];

  const waveScale = Math.max(0, Math.min(3.0, waveIntensityScale));
  return {
    shallowColor,
    deepColor,
    emissiveColor,
    roughness,
    alpha,
    bumpLevel: (0.4 + windNorm * 0.45 + rain * 0.35) * (1 - freeze * 0.78) * (0.4 + 0.6 * waveScale),
    reflectionLevel,
    waveAmplitude: (0.045 + windNorm * 0.13) * (1 - freeze * 0.9) * waveScale,
    waveSpeed: 1.0 + windNorm * 1.4,
    rainRippleRate: rain * (1 - freeze * 0.85),
  };
}

function createRippleRingTexture(scene: Scene): DynamicTexture {
  const size = 64;
  const tex = new DynamicTexture('water-ripple-ring-tex', size, scene, true);
  const ctx = tex.getContext();
  ctx.clearRect(0, 0, size, size);

  const grad = ctx.createRadialGradient(32, 32, 8, 32, 32, 30);
  grad.addColorStop(0, 'rgba(225,245,255,0)');
  grad.addColorStop(0.55, 'rgba(225,245,255,0.08)');
  grad.addColorStop(0.78, 'rgba(240,250,255,0.68)');
  grad.addColorStop(0.92, 'rgba(220,240,255,0.2)');
  grad.addColorStop(1, 'rgba(220,240,255,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(32, 32, 30, 0, Math.PI * 2);
  ctx.fill();

  tex.hasAlpha = true;
  tex.update();
  return tex;
}

export class WaterSystem {
  private coreWater: CoreWaterSystem;
  private rippleMesh: Mesh;
  private rippleMat: StandardMaterial;
  private rippleTex: DynamicTexture;
  private ripples: RippleRingState[] = [];
  private rippleMatrices: Float32Array;
  private rippleColors: Float32Array;

  private level: LevelConfig;
  private qualityTier: WorldQualityTier;
  private isSoftwareRenderer: boolean;

  private rippleSpawnAccum = 0;
  private latestParams: WaterVisualParams | null = null;
  private onImpactSpawned = 0;
  private waterLevelOffset = 0;

  private readonly scaleScratch = new Vector3();
  private readonly posScratch = new Vector3();
  private readonly rotScratch = new Quaternion();
  private readonly matScratch = new Matrix();
  private readonly windDirScratch = { x: -0.96, z: -0.26 };
  private readonly envStateScratch: WaterEnvironmentState = {
    windSpeed: 6,
    windDirection: { x: -0.96, z: -0.26 },
    rainIntensity: 0,
    cloudCover: 0.35,
    sunIntensity: 1,
    sunColor: [1, 0.94, 0.84],
    skyZenithColor: [0.24, 0.5, 0.77],
    skyHorizonColor: [0.78, 0.87, 0.94],
    fogDensity: 0.0022,
    fogColor: [0.68, 0.78, 0.86],
    exposure: 1,
    timeOfDay: 'daytime',
    biome: 'grass',
    iceFreezeProgress: 0,
    turbidity: 0,
    waveIntensityScale: 1,
    tintStrength: 1,
    reflectionScale: 1,
    roughnessOverride: null,
    opacityOverride: null,
    toneMapOutput: true,
  };

  constructor(params: {
    scene: Scene;
    level: LevelConfig;
    config: WorldConfig;
    sampleHeight: (x: number, z: number) => number;
  }) {
    const { scene, level, config, sampleHeight } = params;
    this.level = level;
    this.qualityTier = config.qualityTier;
    this.isSoftwareRenderer = config.isSoftwareRenderer;

    const kind = inferWaterBodyKind(level.biome, level.id, level.waterBody);
    this.coreWater = new CoreWaterSystem({
      scene,
      geometry: {
        kind,
        waterLevel: level.waterLevel,
        width: level.width,
        depth: level.depth,
        quality: config.qualityTier,
        isSoftwareRenderer: config.isSoftwareRenderer,
        oceanRadius: kind === 'ocean' ? 850 : kind === 'coastal' ? 560 : undefined,
        oceanSide: level.oceanSide ?? 'all',
        sampleHeight,
      },
      initialPreset:
        level.defaultWeather === 'rain'
          ? 'storm'
          : kind === 'ocean' || kind === 'coastal'
            ? 'open-sea'
            : 'calm',
    });

    // Pooled ThinInstance rain & impact ripple rings riding the water surface
    const maxRipples = this.qualityTier === 'low' ? 16 : 44;
    this.rippleTex = createRippleRingTexture(scene);
    this.rippleMat = new StandardMaterial('water-ripple-mat', scene);
    this.rippleMat.diffuseTexture = this.rippleTex;
    this.rippleMat.emissiveColor = new Color3(0.75, 0.9, 1.0);
    this.rippleMat.opacityTexture = this.rippleTex;
    this.rippleMat.disableLighting = true;
    this.rippleMat.useAlphaFromDiffuseTexture = true;
    this.rippleMat.backFaceCulling = false;

    this.rippleMesh = MeshBuilder.CreatePlane('water-ripple-pool', { size: 1 }, scene);
    this.rippleMesh.material = this.rippleMat;
    this.rippleMesh.isPickable = false;

    this.rippleMatrices = new Float32Array(maxRipples * 16);
    this.rippleColors = new Float32Array(maxRipples * 4);
    for (let i = 0; i < maxRipples; i++) {
      this.ripples.push({
        active: false,
        x: 0,
        z: 0,
        age: 0,
        maxAge: 0.8,
        startRadius: 0.3,
        maxRadius: 2.2,
      });
    }
    this.syncRippleBuffers(true);
  }

  public getWaterMesh(): Mesh {
    return this.coreWater.getMesh();
  }

  public getWaterMaterial(): ShaderMaterial {
    return this.coreWater.getMaterial().shaderMaterial;
  }

  public getCoreWaterSystem(): CoreWaterSystem {
    return this.coreWater;
  }

  public getLatestParams(): WaterVisualParams | null {
    return this.latestParams;
  }

  public setPreset(preset: WaterPresetId | string): void {
    this.coreWater.setPreset(preset);
  }

  public setWind(speed: number, direction: { x: number; z: number } | number): void {
    this.coreWater.setWind(speed, direction);
  }

  public setReflectionTexture(tex: BaseTexture | null, strength = 0.38): void {
    this.coreWater.setReflectionTexture(tex, strength);
  }

  public sampleWave(x: number, z: number): WaterSampleResult {
    return this.coreWater.sampleWave(x, z);
  }

  public applyQualityConfig(config: WorldConfig): void {
    this.qualityTier = config.qualityTier;
    this.isSoftwareRenderer = config.isSoftwareRenderer;
    this.coreWater.applyQuality(config.qualityTier, config.isSoftwareRenderer);
  }

  public setWaterLevelOffset(
    offset: number,
    sampleHeight?: (x: number, z: number) => number
  ): void {
    const clamped = Math.max(-3.5, Math.min(3.5, offset));
    if (Math.abs(clamped - this.waterLevelOffset) < 0.005) return;
    this.waterLevelOffset = clamped;
    this.coreWater.setWaterLevel(this.getEffectiveWaterLevel(), sampleHeight);
  }

  public getEffectiveWaterLevel(): number {
    return this.level.waterLevel + this.waterLevelOffset;
  }

  public refreshDepthMap(sampleHeight: (x: number, z: number) => number): void {
    this.coreWater.refreshDepthMap(sampleHeight);
  }

  public tickWaveTime(dt: number): void {
    this.coreWater.tickWaveTime(dt);
  }

  public triggerSplashRipple(x: number, z: number, radius = 6.5): void {
    for (let i = 0; i < this.ripples.length; i++) {
      const r = this.ripples[(this.onImpactSpawned + i) % this.ripples.length];
      if (!r.active || i === this.ripples.length - 1) {
        r.active = true;
        r.x = x;
        r.z = z;
        r.age = 0;
        r.maxAge = 1.25;
        r.startRadius = 1.1;
        r.maxRadius = Math.max(3.5, radius * 1.1);
        this.onImpactSpawned = (this.onImpactSpawned + 1) % this.ripples.length;
        break;
      }
    }
  }

  public update(params: {
    weather: WorldWeatherState;
    surface: SurfaceSimulationState;
    wind: WindSample;
    settings: WeatherReactionSettings;
    sampleHeight: (x: number, z: number) => number;
    dt: number;
    waterLevelOffset?: number;
    waveIntensityScale?: number;
    rainSplashScale?: number;
    sunProfile?: SunProfile | null;
    timeOfDay?: TimeOfDayPreset;
    skyPalette?: { top: RgbTuple; horizon: RgbTuple; ground: RgbTuple };
    fogParams?: AtmosphericFogParams;
    cloudsFog?: Partial<CloudsFogStudioConfig>;
    atmosphere?: Partial<AtmosphereStudioConfig>;
    lighting?: Partial<LightingStudioConfig>;
    toneMapOutput?: boolean;
  }): WaterVisualParams {
    const {
      weather,
      surface,
      wind,
      settings,
      sampleHeight,
      dt,
      waterLevelOffset = 0,
      waveIntensityScale = 1.0,
      rainSplashScale = 1.0,
      sunProfile = null,
      timeOfDay = 'daytime',
      skyPalette,
      fogParams,
      cloudsFog,
      atmosphere,
      lighting,
      toneMapOutput = true,
    } = params;

    this.setWaterLevelOffset(waterLevelOffset, sampleHeight);
    const vis = computeWaterVisualParams(
      this.level.biome,
      weather,
      surface,
      settings,
      waveIntensityScale
    );
    this.latestParams = vis;

    const palette = skyPalette ?? computeSkyPalette(weather, timeOfDay);
    const resolvedFog =
      fogParams ?? computeAtmosphericFogParams(weather, sunProfile, timeOfDay, cloudsFog);

    const effectiveCloudCover =
      cloudsFog?.cloudCoverageOverride !== undefined && cloudsFog.cloudCoverageOverride !== null
        ? clamp01(cloudsFog.cloudCoverageOverride)
        : clamp01(weather.cloudCoverage);

    const rainIntensity =
      weather.precipitationType === 'rain' || weather.precipitationType === 'hail'
        ? clamp01(weather.precipitationIntensity)
        : 0;

    const windSpeed = Math.max(0, Math.hypot(wind.x, wind.z) || weather.windSpeed);
    this.windDirScratch.x = wind.dirX;
    this.windDirScratch.z = wind.dirZ;

    const env = this.envStateScratch;
    env.windSpeed = windSpeed;
    env.windDirection = this.windDirScratch;
    env.rainIntensity = rainIntensity;
    env.cloudCover = effectiveCloudCover;
    env.sunDirection = sunProfile ? sunProfile.skyDirection : undefined;
    env.sunIntensity = Math.max(
      0.15,
      Math.min(
        1.6,
        (sunProfile ? sunProfile.directIntensityScale : 1.0) *
          weather.sunlightIntensity *
          (atmosphere?.sunIntensityScale ?? 1.0)
      )
    );
    env.sunColor = sunProfile ? sunProfile.sunColor : weather.sunColor;
    env.skyZenithColor = palette.top;
    env.skyHorizonColor = palette.horizon;
    env.fogDensity = resolvedFog.fogDensity;
    env.fogColor = resolvedFog.fogColor;
    env.haze = Math.max(
      0.25,
      Math.min(3.5, (resolvedFog.fogDensity / 0.0022) * (atmosphere?.atmosphericScattering ?? 1.0))
    );
    env.exposure = lighting?.exposureBias ?? 1.0;
    env.timeOfDay = timeOfDay;
    env.biome = this.level.biome;
    env.iceFreezeProgress = surface.iceFreezeProgress;
    env.turbidity = clamp01(surface.sandDeposition * 0.45 + surface.mudLevel * 0.3);
    env.waveIntensityScale = waveIntensityScale;
    env.tintStrength = settings.waterTintStrength;
    env.reflectionScale = settings.waterReflectionScale;
    env.roughnessOverride = settings.waterRoughnessOverride;
    env.opacityOverride = settings.waterTransparencyOverride;
    env.toneMapOutput = toneMapOutput;

    this.coreWater.updateWeather(env);
    this.coreWater.update(0);

    // Rain-driven impact ripples over submerged water areas
    const effLevel = this.getEffectiveWaterLevel();
    const effectiveRippleRate = vis.rainRippleRate * Math.max(0, Math.min(3, rainSplashScale));
    if (effectiveRippleRate > 0.05) {
      this.rippleSpawnAccum += dt * (8 + effectiveRippleRate * 24);
      let attempts = 0;
      while (this.rippleSpawnAccum >= 1 && attempts < 5) {
        this.rippleSpawnAccum -= 1;
        attempts++;
        const rx = (Math.random() - 0.5) * this.level.width * 0.92;
        const rz = (Math.random() - 0.5) * this.level.depth * 0.92;
        if (sampleHeight(rx, rz) < effLevel - 0.12) {
          this.spawnRainRipple(rx, rz);
        }
      }
    }

    // Advance ripple animations
    let anyRippleActive = false;
    for (let i = 0; i < this.ripples.length; i++) {
      const r = this.ripples[i];
      if (!r.active) continue;
      r.age += dt;
      if (r.age >= r.maxAge) {
        r.active = false;
      } else {
        anyRippleActive = true;
      }
    }

    if (anyRippleActive || effectiveRippleRate > 0.02) {
      this.rippleMesh.setEnabled(true);
      this.syncRippleBuffers(false);
    } else if (this.rippleMesh.isEnabled()) {
      this.syncRippleBuffers(false);
      this.rippleMesh.setEnabled(false);
    }

    return vis;
  }

  private spawnRainRipple(x: number, z: number): void {
    for (let i = 0; i < this.ripples.length; i++) {
      const r = this.ripples[i];
      if (!r.active) {
        r.active = true;
        r.x = x;
        r.z = z;
        r.age = 0;
        r.maxAge = 0.55 + Math.random() * 0.3;
        r.startRadius = 0.35;
        r.maxRadius = 1.65 + Math.random() * 0.9;
        return;
      }
    }
  }

  private syncRippleBuffers(initial: boolean): void {
    const baseLevel = this.getEffectiveWaterLevel();
    Quaternion.RotationYawPitchRollToRef(0, Math.PI / 2, 0, this.rotScratch);

    for (let i = 0; i < this.ripples.length; i++) {
      const r = this.ripples[i];
      if (!r.active) {
        this.scaleScratch.set(0, 0, 0);
        this.posScratch.set(0, baseLevel - 5, 0);
        Matrix.ComposeToRef(this.scaleScratch, this.rotScratch, this.posScratch, this.matScratch);
        this.matScratch.copyToArray(this.rippleMatrices, i * 16);
        this.rippleColors[i * 4] = 1;
        this.rippleColors[i * 4 + 1] = 1;
        this.rippleColors[i * 4 + 2] = 1;
        this.rippleColors[i * 4 + 3] = 0;
        continue;
      }

      const u = clamp01(r.age / r.maxAge);
      const rad = r.startRadius + (r.maxRadius - r.startRadius) * u;
      const surfaceY = Math.max(baseLevel, this.coreWater.sampleWave(r.x, r.z).y) + 0.05;
      this.scaleScratch.set(rad, rad, 1);
      this.posScratch.set(r.x, surfaceY, r.z);
      Matrix.ComposeToRef(this.scaleScratch, this.rotScratch, this.posScratch, this.matScratch);
      this.matScratch.copyToArray(this.rippleMatrices, i * 16);

      const alpha = (1 - u) * 0.72;
      this.rippleColors[i * 4] = 0.88;
      this.rippleColors[i * 4 + 1] = 0.95;
      this.rippleColors[i * 4 + 2] = 1.0;
      this.rippleColors[i * 4 + 3] = alpha;
    }

    if (initial) {
      this.rippleMesh.thinInstanceSetBuffer('matrix', this.rippleMatrices, 16, false);
      this.rippleMesh.thinInstanceSetBuffer('color', this.rippleColors, 4, false);
    } else {
      this.rippleMesh.thinInstanceBufferUpdated('matrix');
      this.rippleMesh.thinInstanceBufferUpdated('color');
    }
  }

  public dispose(): void {
    this.rippleMesh.dispose();
    this.rippleMat.dispose();
    this.rippleTex.dispose();
    this.coreWater.dispose();
  }
}
