import { Color4, ParticleSystem, Scene, Vector3 } from '@babylonjs/core';
import type { AmmoType, LevelConfig, TankState } from '../types';
import { getBiomeDustColors } from './DustVFX';
import type { ManagedParticleSystem, ParticleFactory } from './ParticleFactory';
import type { VFXMaterials } from './VFXMaterials';
import type { VFXQualityProfile } from './VFXQuality';

interface WreckEmitterSet {
  tankId: string;
  firePs: ManagedParticleSystem;
  smokePs: ManagedParticleSystem;
  emberPs: ManagedParticleSystem;
  origin: Vector3;
}

export class TankTrailVFX {
  private exhaustPs: ManagedParticleSystem;
  private treadDustPs: ManagedParticleSystem;
  private projectileTrailPs: ManagedParticleSystem;
  private projectileEmberPs: ManagedParticleSystem;
  private wreckEmitters = new Map<string, WreckEmitterSet>();

  private particleFactory: ParticleFactory;
  private materials: VFXMaterials;
  private quality: VFXQualityProfile;

  private exhaustAccum = 0;
  private treadAccum = 0;

  constructor(
    _scene: Scene,
    materials: VFXMaterials,
    particleFactory: ParticleFactory,
    quality: VFXQualityProfile
  ) {
    this.materials = materials;
    this.particleFactory = particleFactory;
    this.quality = quality;

    this.exhaustPs = particleFactory.create(
      {
        name: 'vfx-tank-exhaust',
        capacity: 72,
        texture: materials.smokePuffTex,
        blendMode: ParticleSystem.BLENDMODE_STANDARD,
        preferGpu: true,
        minEmitBox: new Vector3(-0.2, 0, -0.4),
        maxEmitBox: new Vector3(0.2, 0.2, 0.4),
        direction1: new Vector3(-0.7, 1.2, -0.5),
        direction2: new Vector3(0.7, 2.6, 0.5),
        gravity: new Vector3(0, 0.8, 0),
        minLifeTime: 0.45,
        maxLifeTime: 1.1,
        minSize: 0.35,
        maxSize: 1.05,
        color1: new Color4(0.26, 0.26, 0.28, 0.42),
        color2: new Color4(0.38, 0.38, 0.4, 0.25),
        colorDead: new Color4(0.32, 0.32, 0.34, 0.0),
      },
      quality.useGpuParticles
    );

    this.treadDustPs = particleFactory.create(
      {
        name: 'vfx-tank-tread-dust',
        capacity: 96,
        texture: materials.dustPuffTex,
        blendMode: ParticleSystem.BLENDMODE_STANDARD,
        preferGpu: true,
        minEmitBox: new Vector3(-0.6, 0, -1.3),
        maxEmitBox: new Vector3(0.6, 0.25, 1.3),
        direction1: new Vector3(-1.4, 0.6, -1.0),
        direction2: new Vector3(1.4, 2.3, 1.0),
        gravity: new Vector3(0, -1.8, 0),
        minLifeTime: 0.4,
        maxLifeTime: 0.95,
        minSize: 0.55,
        maxSize: 1.5,
        color1: new Color4(0.55, 0.48, 0.36, 0.52),
        color2: new Color4(0.42, 0.36, 0.28, 0.3),
        colorDead: new Color4(0.46, 0.41, 0.33, 0.0),
      },
      quality.useGpuParticles
    );

    this.projectileTrailPs = particleFactory.create(
      {
        name: 'vfx-proj-trail',
        capacity: 140,
        texture: materials.smokePuffTex,
        blendMode: ParticleSystem.BLENDMODE_STANDARD,
        preferGpu: true,
        minEmitBox: new Vector3(-0.08, -0.08, -0.08),
        maxEmitBox: new Vector3(0.08, 0.08, 0.08),
        direction1: new Vector3(-0.5, -0.3, -0.5),
        direction2: new Vector3(0.5, 0.7, 0.5),
        gravity: new Vector3(0, 0.55, 0),
        minLifeTime: 0.35,
        maxLifeTime: 0.85,
        minSize: 0.35,
        maxSize: 1.25,
        color1: new Color4(0.88, 0.88, 0.9, 0.62),
        color2: new Color4(0.7, 0.72, 0.76, 0.38),
        colorDead: new Color4(0.65, 0.67, 0.7, 0.0),
      },
      quality.useGpuParticles
    );

    this.projectileEmberPs = particleFactory.create(
      {
        name: 'vfx-proj-embers',
        capacity: 96,
        texture: materials.emberDotTex,
        blendMode: ParticleSystem.BLENDMODE_ADD,
        preferGpu: true,
        minEmitBox: new Vector3(-0.06, -0.06, -0.06),
        maxEmitBox: new Vector3(0.06, 0.06, 0.06),
        direction1: new Vector3(-1.2, -1.0, -1.2),
        direction2: new Vector3(1.2, 1.0, 1.2),
        gravity: new Vector3(0, -4.5, 0),
        minLifeTime: 0.14,
        maxLifeTime: 0.34,
        minSize: 0.14,
        maxSize: 0.36,
        color1: new Color4(1.0, 0.88, 0.45, 0.95),
        color2: new Color4(1.0, 0.48, 0.12, 0.85),
        colorDead: new Color4(0.8, 0.2, 0.02, 0.0),
      },
      quality.useGpuParticles
    );
  }

  public setQuality(quality: VFXQualityProfile): void {
    this.quality = quality;
    this.wreckEmitters.forEach((w) => {
      w.firePs.system.emitRate = quality.wreckFireEmitRate;
      w.smokePs.system.emitRate = quality.wreckSmokeEmitRate;
      w.emberPs.system.emitRate = Math.max(2, Math.round(quality.wreckFireEmitRate * 0.45));
    });
  }

  public getActiveParticleCount(): number {
    let total =
      this.exhaustPs.system.getActiveCount() +
      this.treadDustPs.system.getActiveCount() +
      this.projectileTrailPs.system.getActiveCount() +
      this.projectileEmberPs.system.getActiveCount();
    this.wreckEmitters.forEach((w) => {
      total +=
        w.firePs.system.getActiveCount() +
        w.smokePs.system.getActiveCount() +
        w.emberPs.system.getActiveCount();
    });
    return total;
  }

  public emitTankDrivingEffects(params: {
    tank: TankState;
    moveDir: number;
    biome: LevelConfig['biome'];
    wetness: number;
    windX: number;
    windZ: number;
    dt: number;
  }): void {
    const { tank, moveDir, biome, wetness, windX, windZ, dt } = params;
    const fwdX = Math.cos(tank.headingRad);
    const fwdZ = Math.sin(tank.headingRad);

    // 1. Engine exhaust puff behind rear deck
    this.exhaustAccum += dt * this.quality.exhaustEmitRate * (moveDir !== 0 ? 1.8 : 0.65);
    if (this.exhaustAccum >= 1) {
      const n = Math.min(4, Math.floor(this.exhaustAccum));
      this.exhaustAccum -= n;
      this.exhaustPs.setEmitter(
        new Vector3(tank.x - fwdX * 2.3, tank.y + 1.35, tank.z - fwdZ * 2.3)
      );
      this.exhaustPs.system.gravity = new Vector3(windX * 0.18, 0.9, windZ * 0.18);
      this.exhaustPs.burst(n);
    }

    // 2. Tread dirt/sand/snow kickup when moving
    if (moveDir !== 0) {
      this.treadAccum += dt * (18 * this.quality.particleDensityScale);
      if (this.treadAccum >= 1) {
        const n = Math.min(6, Math.floor(this.treadAccum));
        this.treadAccum -= n;
        const cols = getBiomeDustColors(biome, wetness);
        this.treadDustPs.setEmitter(
          new Vector3(tank.x - moveDir * 1.9, tank.y + 0.25, tank.z)
        );
        this.treadDustPs.system.color1 = cols.c1;
        this.treadDustPs.system.color2 = cols.c2;
        this.treadDustPs.system.gravity = new Vector3(windX * 0.15, -2.0, windZ * 0.15);
        this.treadDustPs.burst(n);
      }
    }
  }

  public emitProjectileTrail(params: {
    position: Vector3;
    ammoType: AmmoType;
    windX: number;
    windZ: number;
    dt: number;
  }): void {
    const { position, ammoType, windX, windZ, dt } = params;
    const smokeRate = ammoType === 'smoke' ? this.quality.trailEmitRate * 1.4 : this.quality.trailEmitRate;
    if (Math.random() < Math.min(1, smokeRate * dt * 0.65)) {
      this.projectileTrailPs.setEmitter(position);
      this.projectileTrailPs.system.gravity = new Vector3(windX * 0.14, 0.55, windZ * 0.14);
      this.projectileTrailPs.burst(1);
    }
    if (ammoType !== 'smoke' && Math.random() < Math.min(1, smokeRate * dt * 0.55)) {
      this.projectileEmberPs.setEmitter(position);
      this.projectileEmberPs.burst(1);
    }
  }

  public startBurningWreck(tankId: string, origin: Vector3): void {
    if (this.wreckEmitters.has(tankId)) return;

    const firePs = this.particleFactory.create(
      {
        name: `vfx-wreck-fire-${tankId}`,
        capacity: 48,
        texture: this.materials.firePuffTex,
        blendMode: ParticleSystem.BLENDMODE_ADD,
        preferGpu: true,
        emitter: new Vector3(origin.x, origin.y + 0.85, origin.z),
        minEmitBox: new Vector3(-0.7, 0, -0.5),
        maxEmitBox: new Vector3(0.7, 0.4, 0.5),
        direction1: new Vector3(-0.8, 1.8, -0.8),
        direction2: new Vector3(0.8, 3.8, 0.8),
        gravity: new Vector3(0, 1.2, 0),
        minLifeTime: 0.35,
        maxLifeTime: 0.78,
        minSize: 0.65,
        maxSize: 1.55,
        emitRate: this.quality.wreckFireEmitRate,
        color1: new Color4(1.0, 0.86, 0.36, 0.9),
        color2: new Color4(1.0, 0.36, 0.06, 0.75),
        colorDead: new Color4(0.35, 0.06, 0.01, 0.0),
      },
      this.quality.useGpuParticles
    );

    const smokePs = this.particleFactory.create(
      {
        name: `vfx-wreck-smoke-${tankId}`,
        capacity: 64,
        texture: this.materials.smokePuffTex,
        blendMode: ParticleSystem.BLENDMODE_STANDARD,
        preferGpu: true,
        emitter: new Vector3(origin.x, origin.y + 1.3, origin.z),
        minEmitBox: new Vector3(-0.8, 0, -0.6),
        maxEmitBox: new Vector3(0.8, 0.5, 0.6),
        direction1: new Vector3(-1.0, 2.2, -1.0),
        direction2: new Vector3(1.0, 4.8, 1.0),
        gravity: new Vector3(0, 1.0, 0),
        minLifeTime: 1.4,
        maxLifeTime: 2.8,
        minSize: 1.1,
        maxSize: 3.1,
        emitRate: this.quality.wreckSmokeEmitRate,
        color1: new Color4(0.14, 0.14, 0.15, 0.72),
        color2: new Color4(0.24, 0.24, 0.26, 0.48),
        colorDead: new Color4(0.18, 0.18, 0.2, 0.0),
      },
      this.quality.useGpuParticles
    );

    const emberPs = this.particleFactory.create(
      {
        name: `vfx-wreck-embers-${tankId}`,
        capacity: 28,
        texture: this.materials.emberDotTex,
        blendMode: ParticleSystem.BLENDMODE_ADD,
        preferGpu: true,
        emitter: new Vector3(origin.x, origin.y + 1.0, origin.z),
        minEmitBox: new Vector3(-0.6, 0, -0.6),
        maxEmitBox: new Vector3(0.6, 0.5, 0.6),
        direction1: new Vector3(-1.2, 2.0, -1.2),
        direction2: new Vector3(1.2, 5.2, 1.2),
        gravity: new Vector3(0, -0.8, 0),
        minLifeTime: 0.7,
        maxLifeTime: 1.6,
        minSize: 0.1,
        maxSize: 0.26,
        emitRate: Math.max(2, Math.round(this.quality.wreckFireEmitRate * 0.45)),
        color1: new Color4(1.0, 0.82, 0.35, 0.95),
        color2: new Color4(1.0, 0.42, 0.08, 0.8),
        colorDead: new Color4(0.3, 0.05, 0.01, 0.0),
      },
      this.quality.useGpuParticles
    );

    firePs.system.start();
    smokePs.system.start();
    emberPs.system.start();
    this.wreckEmitters.set(tankId, {
      tankId,
      firePs,
      smokePs,
      emberPs,
      origin: origin.clone(),
    });
  }

  public clearWrecks(): void {
    this.wreckEmitters.forEach((w) => {
      w.firePs.dispose();
      w.smokePs.dispose();
      w.emberPs.dispose();
    });
    this.wreckEmitters.clear();
  }

  public update(windX: number, windZ: number, wetness: number): void {
    const rainSuppress = Math.max(0.35, 1 - wetness * 0.45);
    this.wreckEmitters.forEach((w) => {
      w.firePs.system.emitRate = this.quality.wreckFireEmitRate * rainSuppress;
      w.smokePs.system.gravity = new Vector3(windX * 0.22, 1.0, windZ * 0.22);
      w.emberPs.system.gravity = new Vector3(windX * 0.25, -0.8, windZ * 0.25);
    });
  }

  public dispose(): void {
    this.clearWrecks();
    this.exhaustPs.dispose();
    this.treadDustPs.dispose();
    this.projectileTrailPs.dispose();
    this.projectileEmberPs.dispose();
  }
}
