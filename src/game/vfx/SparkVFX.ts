import { Color4, ParticleSystem, Scene, Vector3 } from '@babylonjs/core';
import type { ManagedParticleSystem, ParticleFactory } from './ParticleFactory';
import type { VFXMaterials } from './VFXMaterials';
import type { VFXQualityProfile } from './VFXQuality';

export class SparkVFX {
  private directionalSparksPs: ManagedParticleSystem;
  private risingEmbersPs: ManagedParticleSystem;
  private quality: VFXQualityProfile;

  constructor(
    _scene: Scene,
    materials: VFXMaterials,
    particleFactory: ParticleFactory,
    quality: VFXQualityProfile
  ) {
    this.quality = quality;

    this.directionalSparksPs = particleFactory.create(
      {
        name: 'vfx-sparks',
        capacity: Math.max(128, quality.sparkCountPerExplosion * 6),
        texture: materials.sparkStreakTex,
        blendMode: ParticleSystem.BLENDMODE_ADD,
        preferGpu: true,
        minEmitBox: new Vector3(-0.35, 0, -0.35),
        maxEmitBox: new Vector3(0.35, 0.4, 0.35),
        direction1: new Vector3(-16, 5, -16),
        direction2: new Vector3(16, 22, 16),
        gravity: new Vector3(0, -24, 0),
        minLifeTime: 0.22,
        maxLifeTime: 0.68,
        minSize: 0.16,
        maxSize: 0.55,
        minEmitPower: 1.0,
        maxEmitPower: 2.2,
        color1: new Color4(1.0, 0.96, 0.74, 1.0),
        color2: new Color4(1.0, 0.58, 0.14, 0.95),
        colorDead: new Color4(0.85, 0.18, 0.02, 0.0),
      },
      quality.useGpuParticles
    );

    this.risingEmbersPs = particleFactory.create(
      {
        name: 'vfx-embers',
        capacity: Math.max(96, quality.sparkCountPerExplosion * 4),
        texture: materials.emberDotTex,
        blendMode: ParticleSystem.BLENDMODE_ADD,
        preferGpu: true,
        minEmitBox: new Vector3(-1.4, 0.2, -1.4),
        maxEmitBox: new Vector3(1.4, 1.8, 1.4),
        direction1: new Vector3(-2.5, 2.2, -2.5),
        direction2: new Vector3(2.5, 7.5, 2.5),
        gravity: new Vector3(0, -1.4, 0),
        minLifeTime: 0.85,
        maxLifeTime: 2.3,
        minSize: 0.12,
        maxSize: 0.32,
        minEmitPower: 0.6,
        maxEmitPower: 1.5,
        color1: new Color4(1.0, 0.78, 0.28, 0.95),
        color2: new Color4(1.0, 0.36, 0.06, 0.85),
        colorDead: new Color4(0.35, 0.05, 0.01, 0.0),
      },
      quality.useGpuParticles
    );
  }

  public setQuality(quality: VFXQualityProfile): void {
    this.quality = quality;
  }

  public getActiveParticleCount(): number {
    return (
      this.directionalSparksPs.system.getActiveCount() +
      this.risingEmbersPs.system.getActiveCount()
    );
  }

  public spawnExplosionSparks(params: {
    origin: Vector3;
    radius: number;
    intensity: number;
    windX: number;
    windZ: number;
    wetDampen: number;
    isSubmunition?: boolean;
  }): void {
    const { origin, radius, intensity, windX, windZ, wetDampen, isSubmunition = false } = params;
    const scale = Math.max(0.55, radius / 9.5) * (isSubmunition ? 0.65 : 1.0);
    const damp = 1 - wetDampen * 0.35;
    const sparkCount = Math.max(
      6,
      Math.round(this.quality.sparkCountPerExplosion * intensity * damp * (isSubmunition ? 0.55 : 1.0))
    );

    this.directionalSparksPs.setEmitter(new Vector3(origin.x, origin.y + 0.35, origin.z));
    this.directionalSparksPs.system.direction1 = new Vector3(-15 * scale, 5, -15 * scale);
    this.directionalSparksPs.system.direction2 = new Vector3(15 * scale, 22 * scale, 15 * scale);
    this.directionalSparksPs.burst(sparkCount);

    const emberCount = Math.max(4, Math.round(sparkCount * 0.55));
    this.risingEmbersPs.setEmitter(new Vector3(origin.x, origin.y + 0.5, origin.z));
    this.risingEmbersPs.system.gravity = new Vector3(windX * 0.25, -1.2, windZ * 0.25);
    this.risingEmbersPs.burst(emberCount);
  }

  public spawnArmorSparks(origin: Vector3, count = 18): void {
    this.directionalSparksPs.setEmitter(origin);
    this.directionalSparksPs.system.direction1 = new Vector3(-11, 3, -11);
    this.directionalSparksPs.system.direction2 = new Vector3(11, 14, 11);
    this.directionalSparksPs.burst(Math.max(6, Math.round(count * this.quality.particleDensityScale)));
  }

  public dispose(): void {
    this.directionalSparksPs.dispose();
    this.risingEmbersPs.dispose();
  }
}
