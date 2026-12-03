import {
  Color3,
  Color4,
  Mesh,
  MeshBuilder,
  Scene,
  ShaderMaterial,
  Vector3,
} from '@babylonjs/core';
import type { CoverObject, LevelConfig } from '../types';
import type { DebrisVFX } from './DebrisVFX';
import type { DustVFX } from './DustVFX';
import type { FireballVFX } from './FireballVFX';
import type { ScorchVFX } from './ScorchVFX';
import type { ShockwaveVFX } from './ShockwaveVFX';
import type { SmokeVFX } from './SmokeVFX';
import type { SparkVFX } from './SparkVFX';
import type { VFXMaterials } from './VFXMaterials';
import type { VFXQualityProfile } from './VFXQuality';

export interface ExplosionEnvContext {
  biome: LevelConfig['biome'];
  windX: number;
  windZ: number;
  wetness: number;
  snowCoverage: number;
  ambientLightScale: number;
  fogTint: Color3;
}

export interface ExplosionRequest {
  origin: Vector3;
  normal: Vector3;
  radius: number;
  intensity: number;
  hitWater: boolean;
  isSubmunition?: boolean;
  allowSecondaryBlasts?: boolean;
  covers?: readonly CoverObject[];
  onFlash?: (origin: Vector3, strength: number) => void;
}

interface ScheduledStageEvent {
  delayRemaining: number;
  run: () => void;
}

interface ActiveHeatShimmer {
  plane: Mesh;
  mat: ShaderMaterial;
  age: number;
  duration: number;
  active: boolean;
}

export class ExplosionVFX {
  private fireball: FireballVFX;
  private smoke: SmokeVFX;
  private sparks: SparkVFX;
  private dust: DustVFX;
  private shockwave: ShockwaveVFX;
  private scorch: ScorchVFX;
  private debris: DebrisVFX;
  private quality: VFXQualityProfile;

  private pendingStages: ScheduledStageEvent[] = [];
  private activeExplosionAges: number[] = [];
  private heatShimmers: ActiveHeatShimmer[] = [];
  private seedCounter = 1.37;

  constructor(params: {
    scene: Scene;
    materials: VFXMaterials;
    fireball: FireballVFX;
    smoke: SmokeVFX;
    sparks: SparkVFX;
    dust: DustVFX;
    shockwave: ShockwaveVFX;
    scorch: ScorchVFX;
    debris: DebrisVFX;
    quality: VFXQualityProfile;
  }) {
    const { scene, materials, fireball, smoke, sparks, dust, shockwave, scorch, debris, quality } = params;
    this.fireball = fireball;
    this.smoke = smoke;
    this.sparks = sparks;
    this.dust = dust;
    this.shockwave = shockwave;
    this.scorch = scorch;
    this.debris = debris;
    this.quality = quality;

    for (let i = 0; i < 6; i++) {
      const plane = MeshBuilder.CreatePlane(
        `vfx-heat-shimmer-${i}`,
        { width: 6.5, height: 6.5 },
        scene
      );
      plane.billboardMode = Mesh.BILLBOARDMODE_Y;
      const mat = materials.createHeatDistortionMaterial(`vfx-heat-shimmer-mat-${i}`);
      plane.material = mat;
      plane.isVisible = false;
      plane.isPickable = false;
      this.heatShimmers.push({
        plane,
        mat,
        age: 0,
        duration: 1.5,
        active: false,
      });
    }
  }

  public setQuality(quality: VFXQualityProfile): void {
    this.quality = quality;
    if (!quality.enableHeatDistortion) {
      for (const h of this.heatShimmers) {
        h.active = false;
        h.plane.isVisible = false;
      }
    }
  }

  public trigger(req: ExplosionRequest, env: ExplosionEnvContext): void {
    const origin = req.origin.clone();
    const normal = req.normal.clone();
    const seed = (this.seedCounter += 1.618);
    const wetDampen = Math.min(0.65, env.wetness * 0.55);
    const ambientTint = new Color4(
      0.55 + 0.45 * env.ambientLightScale,
      0.55 + 0.45 * env.ambientLightScale,
      0.58 + 0.42 * env.ambientLightScale,
      1.0
    );

    if (req.hitWater) {
      // Water detonation: pressurized column spray, white foam mist & cyan shockwave
      this.shockwave.spawn({
        origin,
        maxRadius: req.radius,
        color: new Color3(0.65, 0.9, 1.0),
        duration: 0.52,
        intensity: 0.9,
      });
      this.dust.spawnWaterSplash(origin, req.radius, env.windX, env.windZ);
      this.smoke.spawnLightPuff(
        new Vector3(origin.x, origin.y + 1.2, origin.z),
        Math.max(1.2, req.radius * 0.16),
        env.windX,
        env.windZ,
        10
      );
      req.onFlash?.(origin, 8 * req.intensity);
      return;
    }

    // Respect concurrent explosion budget
    const overloaded = this.activeExplosionAges.length >= this.quality.maxConcurrentExplosions;
    const effectiveIntensity = overloaded ? req.intensity * 0.65 : req.intensity;
    this.activeExplosionAges.push(0);

    // Stage 1 + 2: Immediate bright flash, incandescent fireball, expanding hot gases
    req.onFlash?.(origin, 28 * effectiveIntensity);
    this.fireball.spawn({
      origin,
      radius: req.radius,
      intensity: effectiveIntensity,
      seed,
      wetDampen,
      windX: env.windX,
      windZ: env.windZ,
      isSubmunition: req.isSubmunition,
    });

    // Stage 3: High-velocity directional sparks & embers
    this.sparks.spawnExplosionSparks({
      origin,
      radius: req.radius,
      intensity: effectiveIntensity,
      windX: env.windX,
      windZ: env.windZ,
      wetDampen,
      isSubmunition: req.isSubmunition,
    });

    // Stage 4: Ground shockwave + dirt/dust ring
    this.shockwave.spawn({
      origin,
      maxRadius: req.radius,
      color: new Color3(1.0, 0.68, 0.28),
      duration: 0.44,
      intensity: 1.0,
    });
    this.dust.spawnBlastDustRing({
      origin,
      radius: req.radius,
      biome: env.biome,
      wetness: env.wetness,
      windX: env.windX,
      windZ: env.windZ,
      intensity: effectiveIntensity,
    });

    // Stage 6: Procedural physical ejecta fragments (Havok rigid bodies)
    this.debris.spawnCraterEjecta({
      origin,
      radius: req.radius,
      biome: env.biome,
      intensity: effectiveIntensity,
      covers: req.covers,
      isSubmunition: req.isSubmunition,
    });

    // Stage 9: Persistent charred scorch mark with glowing cooling ember cracks
    this.scorch.spawn({
      origin,
      normal,
      radius: Math.max(2.6, req.radius * 0.68),
      seed,
    });

    // Subtle localized heat distortion mirage above main blasts
    if (this.quality.enableHeatDistortion && !req.isSubmunition) {
      const shimmer = this.heatShimmers.find((h) => !h.active) ?? this.heatShimmers[0];
      shimmer.active = true;
      shimmer.age = 0;
      shimmer.duration = 1.6;
      shimmer.plane.position.set(origin.x, origin.y + Math.max(2.2, req.radius * 0.28), origin.z);
      const s = Math.max(0.85, req.radius * 0.13);
      shimmer.plane.scaling.set(s, s * 1.15, s);
      shimmer.mat.setFloat('uProgress', 0);
      shimmer.plane.isVisible = true;
    }

    // Stage 5 + 8: Slightly delayed billowing smoke plume + rising dissipating column
    this.pendingStages.push({
      delayRemaining: 0.08,
      run: () => {
        this.smoke.spawnExplosionPlume({
          origin,
          radius: req.radius,
          intensity: effectiveIntensity,
          windX: env.windX,
          windZ: env.windZ,
          ambientTint,
          wetness: env.wetness,
          snowCoverage: env.snowCoverage,
          isSubmunition: req.isSubmunition,
        });
      },
    });

    // Stage 7: Secondary cookoff / delayed micro-blast on major detonations
    if (
      this.quality.enableSecondaryBlasts &&
      req.allowSecondaryBlasts &&
      !req.isSubmunition &&
      !overloaded
    ) {
      const secondaryDelay = 0.16 + (seed % 0.14);
      const offsetX = Math.cos(seed * 2.1) * Math.min(2.6, req.radius * 0.22);
      const offsetZ = Math.sin(seed * 3.4) * Math.min(2.6, req.radius * 0.22);
      const secPos = new Vector3(origin.x + offsetX, origin.y + 0.4, origin.z + offsetZ);

      this.pendingStages.push({
        delayRemaining: secondaryDelay,
        run: () => {
          this.fireball.spawn({
            origin: secPos,
            radius: req.radius * 0.58,
            intensity: effectiveIntensity * 0.7,
            seed: seed + 5.1,
            wetDampen,
            windX: env.windX,
            windZ: env.windZ,
            isSubmunition: true,
          });
          this.sparks.spawnExplosionSparks({
            origin: secPos,
            radius: req.radius * 0.65,
            intensity: effectiveIntensity * 0.65,
            windX: env.windX,
            windZ: env.windZ,
            wetDampen,
            isSubmunition: true,
          });
        },
      });
    }
  }

  public clearPending(): void {
    this.pendingStages = [];
    this.activeExplosionAges = [];
    for (const h of this.heatShimmers) {
      h.active = false;
      h.plane.isVisible = false;
    }
  }

  public update(dt: number, elapsedTime: number): void {
    for (let i = this.activeExplosionAges.length - 1; i >= 0; i--) {
      this.activeExplosionAges[i] += dt;
      if (this.activeExplosionAges[i] > 1.4) {
        this.activeExplosionAges.splice(i, 1);
      }
    }

    for (let i = this.pendingStages.length - 1; i >= 0; i--) {
      this.pendingStages[i].delayRemaining -= dt;
      if (this.pendingStages[i].delayRemaining <= 0) {
        const fn = this.pendingStages[i].run;
        this.pendingStages.splice(i, 1);
        fn();
      }
    }

    for (const h of this.heatShimmers) {
      if (!h.active) continue;
      h.age += dt;
      const t = Math.min(1, h.age / h.duration);
      if (t >= 1) {
        h.active = false;
        h.plane.isVisible = false;
        continue;
      }
      h.plane.position.y += 1.4 * dt;
      h.mat.setFloat('uTime', elapsedTime);
      h.mat.setFloat('uProgress', t);
    }
  }

  public dispose(): void {
    this.clearPending();
    for (const h of this.heatShimmers) {
      h.plane.dispose();
      h.mat.dispose();
    }
    this.heatShimmers = [];
  }
}
