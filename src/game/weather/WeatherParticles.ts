import {
  Color4,
  DynamicTexture,
  ParticleSystem,
  Scene,
  Vector3,
} from '@babylonjs/core';
import type { WeatherParticlesStudioConfig } from '../world/StudioConfig';
import type { WorldConfig, WorldQualityTier } from '../world/WorldConfig';
import type { PrecipitationType, WorldWeatherState } from '../world/WorldState';
import type { WindSample } from './WindSystem';

export interface WeatherParticleProfile {
  type: PrecipitationType;
  emitRate: number;
  splashEmitRate: number;
  minSize: number;
  maxSize: number;
  minLifeTime: number;
  maxLifeTime: number;
  emitterHeight: number;
  boxHalfX: number;
  boxHalfZ: number;
  minVelX: number;
  maxVelX: number;
  minVelY: number;
  maxVelY: number;
  minVelZ: number;
  maxVelZ: number;
  color1: [number, number, number, number];
  color2: [number, number, number, number];
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

export function computeWeatherParticleProfile(
  weather: WorldWeatherState,
  wind: WindSample,
  maxParticles: number,
  qualityTier: WorldQualityTier,
  studio?: Partial<WeatherParticlesStudioConfig>
): WeatherParticleProfile {
  const type: PrecipitationType =
    weather.precipitationIntensity <= 0.02 ? 'none' : weather.precipitationType;
  const intensity = clamp01(weather.precipitationIntensity);
  const densityScale =
    (studio?.particleDensityScale ?? 1.0) *
    (qualityTier === 'ultra' ? 1.15 : 1.0);
  const sizeScale = studio?.particleSizeScale ?? 1.0;
  const speedScale = studio?.particleSpeedScale ?? 1.0;
  const lifeScale = studio?.particleLifetimeScale ?? 1.0;
  const windInfluence = studio?.particleWindInfluence ?? 1.0;
  const splashScale = studio?.rainSplashScale ?? 1.0;

  // Distance-reduced focused volume centered around camera target instead of sprawling full map
  const boxHalfX = qualityTier === 'low' ? 38 : qualityTier === 'ultra' ? 76 : 66;
  const boxHalfZ = qualityTier === 'low' ? 22 : qualityTier === 'ultra' ? 44 : 36;
  const lowBoost = qualityTier === 'low' ? 0.85 : qualityTier === 'medium' ? 0.88 : 1.0;
  const wx = wind.x * windInfluence;
  const wz = wind.z * windInfluence;

  if (type === 'rain') {
    return {
      type,
      emitRate: maxParticles * 0.95 * intensity * lowBoost * densityScale,
      splashEmitRate: maxParticles * 0.22 * intensity * lowBoost * densityScale * splashScale,
      minSize: 0.45 * sizeScale,
      maxSize: 0.95 * sizeScale,
      minLifeTime: 0.85 * lifeScale,
      maxLifeTime: 1.35 * lifeScale,
      emitterHeight: 30,
      boxHalfX,
      boxHalfZ,
      minVelX: (wx * 0.95 - 1.5) * speedScale,
      maxVelX: (wx * 1.18 + 1.5) * speedScale,
      minVelY: -36 * speedScale,
      maxVelY: -28 * speedScale,
      minVelZ: (wz * 0.65 - 1.0) * speedScale,
      maxVelZ: (wz * 0.85 + 1.0) * speedScale,
      color1: [0.8, 0.9, 1.0, 0.68 * intensity],
      color2: [0.68, 0.82, 0.96, 0.42 * intensity],
    };
  }

  if (type === 'hail') {
    return {
      type,
      emitRate: maxParticles * 0.82 * intensity * lowBoost * densityScale,
      splashEmitRate: maxParticles * 0.24 * intensity * lowBoost * densityScale * splashScale,
      minSize: 0.24 * sizeScale,
      maxSize: 0.48 * sizeScale,
      minLifeTime: 0.85 * lifeScale,
      maxLifeTime: 1.25 * lifeScale,
      emitterHeight: 32,
      boxHalfX,
      boxHalfZ,
      minVelX: (wx * 0.8 - 1.5) * speedScale,
      maxVelX: (wx * 1.05 + 1.5) * speedScale,
      minVelY: -44 * speedScale,
      maxVelY: -34 * speedScale,
      minVelZ: (wz * 0.6 - 1.0) * speedScale,
      maxVelZ: (wz * 0.8 + 1.0) * speedScale,
      color1: [0.92, 0.96, 1.0, 0.85 * intensity],
      color2: [0.76, 0.85, 0.96, 0.6 * intensity],
    };
  }

  if (type === 'sand') {
    return {
      type,
      emitRate: maxParticles * 0.78 * intensity * lowBoost * densityScale,
      splashEmitRate: maxParticles * 0.2 * intensity * lowBoost * densityScale * splashScale,
      minSize: 0.45 * sizeScale,
      maxSize: 1.25 * sizeScale,
      minLifeTime: 1.15 * lifeScale,
      maxLifeTime: 2.0 * lifeScale,
      emitterHeight: 11,
      boxHalfX: boxHalfX * 0.95,
      boxHalfZ: boxHalfZ * 0.85,
      minVelX: wx * 1.55 * speedScale,
      maxVelX: wx * 2.15 * speedScale,
      minVelY: -1.6 * speedScale,
      maxVelY: 1.4 * speedScale,
      minVelZ: (wz * 0.9 - 1.8) * speedScale,
      maxVelZ: (wz * 1.2 + 1.8) * speedScale,
      color1: [0.78, 0.61, 0.38, 0.42 * intensity],
      color2: [0.64, 0.48, 0.3, 0.22 * intensity],
    };
  }

  if (type === 'snow') {
    return {
      type,
      emitRate: maxParticles * 0.9 * intensity * lowBoost * densityScale,
      splashEmitRate:
        wind.speed > 7 ? maxParticles * 0.16 * intensity * lowBoost * densityScale * splashScale : 0,
      minSize: 0.32 * sizeScale,
      maxSize: 0.85 * sizeScale,
      minLifeTime: 1.9 * lifeScale,
      maxLifeTime: 3.1 * lifeScale,
      emitterHeight: 28,
      boxHalfX,
      boxHalfZ,
      minVelX: (wx * 1.05 - 2.4) * speedScale,
      maxVelX: (wx * 1.45 + 2.4) * speedScale,
      minVelY: -12.0 * speedScale,
      maxVelY: -6.5 * speedScale,
      minVelZ: (wz * 0.85 - 2.0) * speedScale,
      maxVelZ: (wz * 1.15 + 2.0) * speedScale,
      color1: [0.95, 0.98, 1.0, 0.86 * intensity],
      color2: [0.84, 0.91, 0.98, 0.54 * intensity],
    };
  }

  return {
    type: 'none',
    emitRate: 0,
    splashEmitRate: 0,
    minSize: 0.2,
    maxSize: 0.4,
    minLifeTime: 1,
    maxLifeTime: 1.5,
    emitterHeight: 32,
    boxHalfX,
    boxHalfZ,
    minVelX: 0,
    maxVelX: 0,
    minVelY: -10,
    maxVelY: -8,
    minVelZ: 0,
    maxVelZ: 0,
    color1: [1, 1, 1, 0],
    color2: [1, 1, 1, 0],
  };
}

export interface LightningEventInfo {
  intensity: number;
  distanceMeters: number;
  thunderDelaySeconds: number;
}

export interface ThunderTriggerInfo {
  intensity: number;
  distanceMeters: number;
}

/**
 * Pure lightning & speed-of-sound delayed thunder state machine.
 */
export class StormLightningScheduler {
  private cooldownSeconds = 6.0;
  private flashTimer = 0;
  private flashPeak = 0;
  private pendingThunders: Array<{ remaining: number; intensity: number; distanceMeters: number }> = [];
  private rng: () => number;

  constructor(rng: () => number = Math.random) {
    this.rng = rng;
  }

  public isStormEligible(weather: WorldWeatherState): boolean {
    return (
      weather.preset === 'stormy' ||
      (weather.precipitationType === 'rain' &&
        weather.cloudDensity >= 0.84 &&
        weather.precipitationIntensity >= 0.84)
    );
  }

  public update(
    dt: number,
    weather: WorldWeatherState,
    enabled: boolean,
    studio?: Partial<WeatherParticlesStudioConfig>
  ): {
    flashIntensity: number;
    lightningTriggered: LightningEventInfo | null;
    thunderTriggered: ThunderTriggerInfo | null;
  } {
    let lightningTriggered: LightningEventInfo | null = null;
    let thunderTriggered: ThunderTriggerInfo | null = null;

    // Advance delayed thunder queue
    for (let i = this.pendingThunders.length - 1; i >= 0; i--) {
      const item = this.pendingThunders[i];
      item.remaining -= dt;
      if (item.remaining <= 0) {
        thunderTriggered = {
          intensity: item.intensity,
          distanceMeters: item.distanceMeters,
        };
        this.pendingThunders.splice(i, 1);
      }
    }

    // Active lightning flicker decay (double pulse)
    let flashIntensity = 0;
    if (this.flashTimer > 0) {
      this.flashTimer = Math.max(0, this.flashTimer - dt);
      const u = 1 - this.flashTimer / 0.36;
      const pulse1 = Math.exp(-Math.pow((u - 0.14) * 11, 2));
      const pulse2 = 0.65 * Math.exp(-Math.pow((u - 0.48) * 13, 2));
      flashIntensity = this.flashPeak * Math.min(1, pulse1 + pulse2);
    }

    const effectiveEnabled = enabled && (studio?.lightningEnabled ?? true);
    const freqScale = Math.max(0.1, studio?.lightningFrequencyScale ?? 1.0);
    const intensityScale = Math.max(0.1, studio?.lightningIntensityScale ?? 1.0);
    const thunderFreqScale = Math.max(0.1, studio?.thunderFrequencyScale ?? 1.0);
    const thunderDelayScale = Math.max(0.1, studio?.thunderDelayScale ?? 1.0);

    if (effectiveEnabled && this.isStormEligible(weather)) {
      this.cooldownSeconds -= dt * freqScale;
      if (this.cooldownSeconds <= 0) {
        this.cooldownSeconds = 5.5 + this.rng() * 8.5;
        this.flashTimer = 0.36;
        this.flashPeak = Math.min(1.8, (0.72 + this.rng() * 0.28) * intensityScale);

        // Speed of sound ~ 343 m/s -> 300m..1400m yields ~0.87s..4.08s delay
        const distanceMeters = 300 + this.rng() * 1100;
        const thunderDelaySeconds = (distanceMeters / 343) * thunderDelayScale;

        if (thunderFreqScale >= 1 || this.rng() <= thunderFreqScale) {
          this.pendingThunders.push({
            remaining: thunderDelaySeconds,
            intensity: Math.min(1.5, this.flashPeak),
            distanceMeters,
          });
        }

        lightningTriggered = {
          intensity: this.flashPeak,
          distanceMeters,
          thunderDelaySeconds,
        };
        flashIntensity = this.flashPeak * 0.85;
      }
    } else {
      this.cooldownSeconds = Math.min(this.cooldownSeconds, 3.5);
    }

    return { flashIntensity, lightningTriggered, thunderTriggered };
  }

  public reset(): void {
    this.flashTimer = 0;
    this.flashPeak = 0;
    this.pendingThunders = [];
    this.cooldownSeconds = 5.0;
  }
}

function createCachedTexture(
  scene: Scene,
  name: string,
  draw: (ctx: ReturnType<DynamicTexture['getContext']>) => void
): DynamicTexture {
  const tex = new DynamicTexture(name, 32, scene, false);
  const ctx = tex.getContext();
  ctx.clearRect(0, 0, 32, 32);
  draw(ctx);
  tex.update();
  tex.hasAlpha = true;
  return tex;
}

export class WeatherParticles {
  private scene: Scene;
  private primaryPs: ParticleSystem;
  private impactPs: ParticleSystem;
  private textures: Record<Exclude<PrecipitationType, 'none'> | 'splash', DynamicTexture>;
  private activeType: PrecipitationType = 'none';
  private maxParticles: number;
  private qualityTier: WorldQualityTier;
  private lightningScheduler: StormLightningScheduler;
  private currentFlashIntensity = 0;

  private readonly emitterScratch = new Vector3();
  private readonly impactEmitterScratch = new Vector3();

  private readonly primaryMinEmitBoxScratch = new Vector3();
  private readonly primaryMaxEmitBoxScratch = new Vector3();
  private readonly primaryColor1Scratch = new Color4(1, 1, 1, 1);
  private readonly primaryColor2Scratch = new Color4(1, 1, 1, 1);
  private readonly primaryDir1Scratch = new Vector3();
  private readonly primaryDir2Scratch = new Vector3();

  private readonly impactMinEmitBoxScratch = new Vector3();
  private readonly impactMaxEmitBoxScratch = new Vector3();
  private readonly impactColor1Scratch = new Color4(1, 1, 1, 1);
  private readonly impactColor2Scratch = new Color4(1, 1, 1, 1);
  private readonly impactDir1Scratch = new Vector3();
  private readonly impactDir2Scratch = new Vector3();

  constructor(scene: Scene, config: WorldConfig) {
    this.scene = scene;
    this.maxParticles = config.maxWeatherParticles;
    this.qualityTier = config.qualityTier;
    this.lightningScheduler = new StormLightningScheduler();

    // Create all 5 textures ONCE and reuse cleanly across transitions
    this.textures = {
      rain: createCachedTexture(scene, 'wp-rain-tex', (ctx) => {
        const g = ctx.createLinearGradient(0, 1, 0, 31);
        g.addColorStop(0, 'rgba(255,255,255,0)');
        g.addColorStop(0.35, 'rgba(255,255,255,0.92)');
        g.addColorStop(1, 'rgba(255,255,255,0.2)');
        ctx.fillStyle = g;
        ctx.fillRect(14, 1, 4, 30);
      }),
      snow: createCachedTexture(scene, 'wp-snow-tex', (ctx) => {
        const g = ctx.createRadialGradient(16, 16, 1, 16, 16, 11);
        g.addColorStop(0, 'rgba(255,255,255,0.95)');
        g.addColorStop(0.55, 'rgba(240,248,255,0.55)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(16, 16, 11, 0, Math.PI * 2);
        ctx.fill();
      }),
      hail: createCachedTexture(scene, 'wp-hail-tex', (ctx) => {
        const g = ctx.createRadialGradient(15, 15, 1, 16, 16, 7);
        g.addColorStop(0, 'rgba(255,255,255,0.98)');
        g.addColorStop(0.7, 'rgba(220,235,255,0.75)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(16, 16, 7, 0, Math.PI * 2);
        ctx.fill();
      }),
      sand: createCachedTexture(scene, 'wp-sand-tex', (ctx) => {
        // Soft tapered dust wisp (no rectangular edges)
        const g = ctx.createRadialGradient(16, 16, 1, 16, 16, 13);
        g.addColorStop(0, 'rgba(255,248,232,0.82)');
        g.addColorStop(0.5, 'rgba(248,235,210,0.36)');
        g.addColorStop(1, 'rgba(240,225,200,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(16, 16, 13, 0, Math.PI * 2);
        ctx.fill();
      }),
      splash: createCachedTexture(scene, 'wp-splash-tex', (ctx) => {
        // Soft translucent mist droplet puff instead of hard ring glyph
        const g = ctx.createRadialGradient(16, 16, 1, 16, 16, 11);
        g.addColorStop(0, 'rgba(255,255,255,0.65)');
        g.addColorStop(0.55, 'rgba(235,245,255,0.28)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(16, 16, 11, 0, Math.PI * 2);
        ctx.fill();
      }),
    };

    this.primaryPs = new ParticleSystem('weather-primary-ps', Math.max(160, this.maxParticles), scene);
    this.primaryPs.blendMode = ParticleSystem.BLENDMODE_STANDARD;
    this.primaryPs.particleTexture = this.textures.rain;
    this.primaryPs.emitter = this.emitterScratch;
    this.primaryPs.minEmitBox = this.primaryMinEmitBoxScratch;
    this.primaryPs.maxEmitBox = this.primaryMaxEmitBoxScratch;
    this.primaryPs.color1 = this.primaryColor1Scratch;
    this.primaryPs.color2 = this.primaryColor2Scratch;
    this.primaryPs.direction1 = this.primaryDir1Scratch;
    this.primaryPs.direction2 = this.primaryDir2Scratch;
    this.primaryPs.emitRate = 0;

    this.impactPs = new ParticleSystem(
      'weather-impact-ps',
      Math.max(48, Math.round(this.maxParticles * 0.28)),
      scene
    );
    this.impactPs.blendMode = ParticleSystem.BLENDMODE_STANDARD;
    this.impactPs.particleTexture = this.textures.splash;
    this.impactPs.emitter = this.impactEmitterScratch;
    this.impactPs.minEmitBox = this.impactMinEmitBoxScratch;
    this.impactPs.maxEmitBox = this.impactMaxEmitBoxScratch;
    this.impactPs.color1 = this.impactColor1Scratch;
    this.impactPs.color2 = this.impactColor2Scratch;
    this.impactPs.direction1 = this.impactDir1Scratch;
    this.impactPs.direction2 = this.impactDir2Scratch;
    this.impactPs.emitRate = 0;
  }

  public applyQualityConfig(config: WorldConfig): void {
    this.maxParticles = config.maxWeatherParticles;
    this.qualityTier = config.qualityTier;
  }

  public getFlashIntensity(): number {
    return this.currentFlashIntensity;
  }

  public getActiveParticleCount(): number {
    return this.primaryPs.particles.length + this.impactPs.particles.length;
  }

  public update(params: {
    weather: WorldWeatherState;
    wind: WindSample;
    focusX: number;
    focusZ: number;
    sampleGroundY: (x: number, z: number) => number;
    waterLevel: number;
    dt: number;
    enableLightning: boolean;
    studio?: Partial<WeatherParticlesStudioConfig>;
    onLightning?: (info: LightningEventInfo) => void;
    onThunder?: (info: ThunderTriggerInfo) => void;
  }): number {
    const {
      weather,
      wind,
      focusX,
      focusZ,
      sampleGroundY,
      waterLevel,
      dt,
      enableLightning,
      studio,
      onLightning,
      onThunder,
    } = params;

    // 1. Storm lightning + speed-of-sound delayed thunder
    const storm = this.lightningScheduler.update(dt, weather, enableLightning, studio);
    this.currentFlashIntensity = storm.flashIntensity;
    if (storm.lightningTriggered) {
      onLightning?.(storm.lightningTriggered);
    }
    if (storm.thunderTriggered) {
      onThunder?.(storm.thunderTriggered);
    }

    // 2. Unified precipitation particle configuration
    const profile = computeWeatherParticleProfile(
      weather,
      wind,
      this.maxParticles,
      this.qualityTier,
      studio
    );

    if (profile.type === 'none' || profile.emitRate <= 0.1) {
      if (this.activeType !== 'none') {
        this.primaryPs.emitRate = 0;
        this.primaryPs.stop();
        this.impactPs.emitRate = 0;
        this.impactPs.stop();
        this.activeType = 'none';
      }
      return this.currentFlashIntensity;
    }

    if (profile.type !== this.activeType) {
      this.activeType = profile.type;
      this.primaryPs.particleTexture = this.textures[profile.type];
      if (!this.primaryPs.isStarted()) this.primaryPs.start();
    }

    // Center emitter on camera/battlefield focus for distance-based particle efficiency
    const clampedFocusX = Math.max(-90, Math.min(90, focusX));
    const clampedFocusZ = Math.max(-35, Math.min(35, focusZ));
    const leadX = profile.type === 'sand' ? -wind.dirX * 16 : 0;

    this.emitterScratch.set(clampedFocusX + leadX, profile.emitterHeight, clampedFocusZ);
    this.primaryMinEmitBoxScratch.set(-profile.boxHalfX, -3, -profile.boxHalfZ);
    this.primaryMaxEmitBoxScratch.set(profile.boxHalfX, 5, profile.boxHalfZ);
    this.primaryColor1Scratch.set(
      profile.color1[0],
      profile.color1[1],
      profile.color1[2],
      profile.color1[3]
    );
    this.primaryColor2Scratch.set(
      profile.color2[0],
      profile.color2[1],
      profile.color2[2],
      profile.color2[3]
    );
    this.primaryPs.minSize = profile.minSize;
    this.primaryPs.maxSize = profile.maxSize;
    this.primaryPs.minLifeTime = profile.minLifeTime;
    this.primaryPs.maxLifeTime = profile.maxLifeTime;
    this.primaryDir1Scratch.set(profile.minVelX, profile.minVelY, profile.minVelZ);
    this.primaryDir2Scratch.set(profile.maxVelX, profile.maxVelY, profile.maxVelZ);
    this.primaryPs.emitRate = profile.emitRate;
    if (!this.primaryPs.isStarted()) {
      this.primaryPs.start();
    }

    // 3. Subtle ground / water splash & bounce interaction
    if (profile.splashEmitRate > 1) {
      const groundH = Math.max(waterLevel + 0.08, sampleGroundY(clampedFocusX, clampedFocusZ) + 0.15);
      this.impactEmitterScratch.set(clampedFocusX, groundH, clampedFocusZ);
      this.impactMinEmitBoxScratch.set(-profile.boxHalfX * 0.72, -0.3, -profile.boxHalfZ * 0.65);
      this.impactMaxEmitBoxScratch.set(profile.boxHalfX * 0.72, 1.4, profile.boxHalfZ * 0.65);

      if (profile.type === 'rain') {
        this.impactPs.particleTexture = this.textures.splash;
        this.impactPs.minSize = 0.25;
        this.impactPs.maxSize = 0.55;
        this.impactPs.minLifeTime = 0.16;
        this.impactPs.maxLifeTime = 0.3;
        this.impactDir1Scratch.set(-0.6, 2.2, -0.6);
        this.impactDir2Scratch.set(0.6, 4.2, 0.6);
        this.impactColor1Scratch.set(0.8, 0.9, 1.0, 0.38);
        this.impactColor2Scratch.set(0.7, 0.85, 0.98, 0.18);
      } else if (profile.type === 'hail') {
        this.impactPs.particleTexture = this.textures.hail;
        this.impactPs.minSize = 0.16;
        this.impactPs.maxSize = 0.3;
        this.impactPs.minLifeTime = 0.22;
        this.impactPs.maxLifeTime = 0.42;
        this.impactDir1Scratch.set(wind.x * 0.25 - 2.2, 4.5, -2.2);
        this.impactDir2Scratch.set(wind.x * 0.25 + 2.2, 8.0, 2.2);
        this.impactColor1Scratch.set(0.92, 0.97, 1.0, 0.7);
        this.impactColor2Scratch.set(0.8, 0.9, 0.98, 0.4);
      } else if (profile.type === 'sand') {
        this.impactPs.particleTexture = this.textures.sand;
        this.impactPs.minSize = 0.45;
        this.impactPs.maxSize = 1.05;
        this.impactPs.minLifeTime = 0.55;
        this.impactPs.maxLifeTime = 1.1;
        this.impactDir1Scratch.set(wind.x * 1.4, 0.4, wind.z * 0.8 - 1.2);
        this.impactDir2Scratch.set(wind.x * 1.9, 2.2, wind.z * 1.0 + 1.2);
        this.impactColor1Scratch.set(0.82, 0.66, 0.42, 0.26);
        this.impactColor2Scratch.set(0.7, 0.54, 0.34, 0.12);
      } else {
        // Spindrift snow near ground
        this.impactPs.particleTexture = this.textures.snow;
        this.impactPs.minSize = 0.22;
        this.impactPs.maxSize = 0.5;
        this.impactPs.minLifeTime = 0.5;
        this.impactPs.maxLifeTime = 1.0;
        this.impactDir1Scratch.set(wind.x * 0.9, 0.3, wind.z * 0.7 - 1.0);
        this.impactDir2Scratch.set(wind.x * 1.3, 1.8, wind.z * 0.9 + 1.0);
        this.impactColor1Scratch.set(0.95, 0.98, 1.0, 0.42);
        this.impactColor2Scratch.set(0.85, 0.92, 0.98, 0.2);
      }

      this.impactPs.emitRate = profile.splashEmitRate;
      if (!this.impactPs.isStarted()) {
        this.impactPs.start();
      }
    } else if (this.impactPs.isStarted()) {
      this.impactPs.emitRate = 0;
      this.impactPs.stop();
    }

    return this.currentFlashIntensity;
  }

  public dispose(): void {
    this.primaryPs.dispose();
    this.impactPs.dispose();
    this.textures.rain.dispose();
    this.textures.snow.dispose();
    this.textures.hail.dispose();
    this.textures.sand.dispose();
    this.textures.splash.dispose();
  }
}
