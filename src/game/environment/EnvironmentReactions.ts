import {
  Color4,
  DynamicTexture,
  ParticleSystem,
  Scene,
  Vector3,
} from '@babylonjs/core';
import type { WindSample } from '../weather/WindSystem';
import type { WorldConfig, WorldQualityTier } from '../world/WorldConfig';
import type { BiomeKind, WorldWeatherState } from '../world/WorldState';
import type { SeasonalVisualProfile } from './SeasonalChanges';
import type { SurfaceSimulationState, WeatherReactionSettings } from './SurfaceStateManager';

export type AmbientDebrisMode = 'none' | 'leaves' | 'dust' | 'frost';

export interface AmbientDebrisProfile {
  mode: AmbientDebrisMode;
  emitRate: number;
  minSize: number;
  maxSize: number;
  color1: [number, number, number, number];
  color2: [number, number, number, number];
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

export function computeAmbientDebrisProfile(
  biome: BiomeKind,
  weather: WorldWeatherState,
  surface: SurfaceSimulationState,
  seasonal: SeasonalVisualProfile,
  settings: WeatherReactionSettings,
  qualityTier: WorldQualityTier,
  impactScale = 1.0
): AmbientDebrisProfile {
  const scale =
    qualityTier === 'low'
      ? 0.45
      : qualityTier === 'medium'
        ? 0.75
        : qualityTier === 'ultra'
          ? 1.35
          : 1.0;
  const windNorm = clamp01((weather.windSpeed - 2.5) / 11);
  const reactScale = Math.max(
    0,
    Math.min(2.5, settings.reactionIntensity * settings.windResponseScale * impactScale)
  );

  if (seasonal.leafFallIntensity > 0.12 && biome !== 'sand') {
    return {
      mode: 'leaves',
      emitRate: (10 + seasonal.leafFallIntensity * 28) * scale * reactScale,
      minSize: 0.24,
      maxSize: 0.52,
      color1: [0.88, 0.46, 0.16, 0.85],
      color2: [0.76, 0.62, 0.18, 0.65],
    };
  }

  if ((surface.sandDeposition > 0.25 || (biome === 'sand' && windNorm > 0.2)) && weather.precipitationType !== 'sand') {
    const intensity = clamp01(Math.max(surface.sandDeposition * 0.7, windNorm * 0.8));
    return {
      mode: 'dust',
      emitRate: (8 + intensity * 24) * scale * reactScale,
      minSize: 0.45,
      maxSize: 1.1,
      color1: [0.82, 0.67, 0.44, 0.28 * intensity],
      color2: [0.72, 0.56, 0.36, 0.14 * intensity],
    };
  }

  if (surface.snowAccumulation > 0.4 && windNorm > 0.35 && weather.precipitationType !== 'snow') {
    return {
      mode: 'frost',
      emitRate: (6 + windNorm * 18) * scale * reactScale,
      minSize: 0.22,
      maxSize: 0.48,
      color1: [0.94, 0.98, 1.0, 0.45 * windNorm],
      color2: [0.84, 0.92, 0.98, 0.22 * windNorm],
    };
  }

  return {
    mode: 'none',
    emitRate: 0,
    minSize: 0.2,
    maxSize: 0.4,
    color1: [1, 1, 1, 0],
    color2: [1, 1, 1, 0],
  };
}

function createLeafDebrisTexture(scene: Scene): DynamicTexture {
  const tex = new DynamicTexture('env-leaf-tex', 32, scene, false);
  const ctx = tex.getContext();
  ctx.clearRect(0, 0, 32, 32);
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.save();
  ctx.translate(16, 16);
  ctx.rotate(Math.PI / 5);
  ctx.scale(1, 0.5);
  ctx.beginPath();
  ctx.arc(0, 0, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  tex.hasAlpha = true;
  tex.update();
  return tex;
}

function createDustWispTexture(scene: Scene): DynamicTexture {
  const tex = new DynamicTexture('env-dust-tex', 32, scene, false);
  const ctx = tex.getContext();
  ctx.clearRect(0, 0, 32, 32);
  const g = ctx.createRadialGradient(16, 16, 1, 16, 16, 12);
  g.addColorStop(0, 'rgba(255,250,238,0.85)');
  g.addColorStop(0.6, 'rgba(250,242,225,0.3)');
  g.addColorStop(1, 'rgba(240,230,210,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(16, 16, 12, 0, Math.PI * 2);
  ctx.fill();
  tex.hasAlpha = true;
  tex.update();
  return tex;
}

export class EnvironmentReactions {
  private debrisPs: ParticleSystem;
  private leafTex: DynamicTexture;
  private dustTex: DynamicTexture;
  private activeMode: AmbientDebrisMode = 'none';
  private qualityTier: WorldQualityTier;
  private readonly emitterScratch = new Vector3();

  constructor(scene: Scene, config: WorldConfig) {
    this.qualityTier = config.qualityTier;
    this.leafTex = createLeafDebrisTexture(scene);
    this.dustTex = createDustWispTexture(scene);

    const capacity = config.qualityTier === 'low' ? 32 : 96;
    this.debrisPs = new ParticleSystem('env-ambient-debris-ps', capacity, scene);
    this.debrisPs.blendMode = ParticleSystem.BLENDMODE_STANDARD;
    this.debrisPs.particleTexture = this.leafTex;
    this.debrisPs.emitter = new Vector3(0, 6, 0);
    this.debrisPs.emitRate = 0;
  }

  public applyQualityConfig(config: WorldConfig): void {
    this.qualityTier = config.qualityTier;
  }

  public getActiveParticleCount(): number {
    return this.debrisPs.isStarted() ? this.debrisPs.getActiveCount() : 0;
  }

  public update(params: {
    biome: BiomeKind;
    weather: WorldWeatherState;
    wind: WindSample;
    surface: SurfaceSimulationState;
    seasonal: SeasonalVisualProfile;
    settings: WeatherReactionSettings;
    focusX: number;
    focusZ: number;
    sampleHeight: (x: number, z: number) => number;
    impactScale?: number;
  }): AmbientDebrisProfile {
    const {
      biome,
      weather,
      wind,
      surface,
      seasonal,
      settings,
      focusX,
      focusZ,
      sampleHeight,
      impactScale = 1.0,
    } = params;

    const profile = computeAmbientDebrisProfile(
      biome,
      weather,
      surface,
      seasonal,
      settings,
      this.qualityTier,
      impactScale
    );

    if (profile.mode === 'none' || profile.emitRate <= 0.5) {
      if (this.activeMode !== 'none') {
        this.debrisPs.emitRate = 0;
        this.debrisPs.stop();
        this.activeMode = 'none';
      }
      return profile;
    }

    if (profile.mode !== this.activeMode) {
      this.activeMode = profile.mode;
      this.debrisPs.particleTexture = profile.mode === 'leaves' ? this.leafTex : this.dustTex;
      if (!this.debrisPs.isStarted()) {
        this.debrisPs.start();
      }
    }

    const cx = Math.max(-85, Math.min(85, focusX));
    const cz = Math.max(-32, Math.min(32, focusZ));
    const groundY = sampleHeight(cx, cz);

    if (profile.mode === 'leaves') {
      this.emitterScratch.set(cx, groundY + 12, cz + 6);
      this.debrisPs.minEmitBox = new Vector3(-36, -3, -24);
      this.debrisPs.maxEmitBox = new Vector3(36, 4, 24);
      this.debrisPs.minLifeTime = 2.4;
      this.debrisPs.maxLifeTime = 4.2;
      this.debrisPs.direction1 = new Vector3(wind.x * 0.7 - 1.4, -2.6, wind.z * 0.6 - 1.2);
      this.debrisPs.direction2 = new Vector3(wind.x * 1.1 + 1.4, -1.2, wind.z * 0.9 + 1.2);
      this.debrisPs.minAngularSpeed = -2.2;
      this.debrisPs.maxAngularSpeed = 2.2;
    } else {
      this.emitterScratch.set(cx - wind.dirX * 14, groundY + 1.6, cz);
      this.debrisPs.minEmitBox = new Vector3(-32, -0.5, -20);
      this.debrisPs.maxEmitBox = new Vector3(32, 3.5, 20);
      this.debrisPs.minLifeTime = 0.85;
      this.debrisPs.maxLifeTime = 1.6;
      this.debrisPs.direction1 = new Vector3(wind.x * 1.15, 0.25, wind.z * 0.8 - 0.8);
      this.debrisPs.direction2 = new Vector3(wind.x * 1.65, 1.5, wind.z * 1.1 + 0.8);
    }

    this.debrisPs.emitter = this.emitterScratch;
    this.debrisPs.minSize = profile.minSize;
    this.debrisPs.maxSize = profile.maxSize;
    this.debrisPs.color1 = new Color4(
      profile.color1[0],
      profile.color1[1],
      profile.color1[2],
      profile.color1[3]
    );
    this.debrisPs.color2 = new Color4(
      profile.color2[0],
      profile.color2[1],
      profile.color2[2],
      profile.color2[3]
    );
    this.debrisPs.emitRate = profile.emitRate;
    if (!this.debrisPs.isStarted()) {
      this.debrisPs.start();
    }

    return profile;
  }

  public dispose(): void {
    this.debrisPs.dispose();
    this.leafTex.dispose();
    this.dustTex.dispose();
  }
}
