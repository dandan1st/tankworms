import { Color4, ParticleSystem, Scene, Vector3 } from '@babylonjs/core';
import type { ManagedParticleSystem, ParticleFactory } from './ParticleFactory';
import type { VFXMaterials } from './VFXMaterials';
import type { VFXQualityProfile } from './VFXQuality';

interface ActiveSmokeZoneEmitter {
  id: string;
  ps: ManagedParticleSystem;
  position: Vector3;
  radius: number;
}

export class SmokeVFX {
  private explosionSmokePs: ManagedParticleSystem;
  private lightImpactSmokePs: ManagedParticleSystem;
  private steamPs: ManagedParticleSystem;
  private smokeZones = new Map<string, ActiveSmokeZoneEmitter>();

  private particleFactory: ParticleFactory;
  private materials: VFXMaterials;
  private quality: VFXQualityProfile;

  constructor(
    _scene: Scene,
    materials: VFXMaterials,
    particleFactory: ParticleFactory,
    quality: VFXQualityProfile
  ) {
    this.materials = materials;
    this.particleFactory = particleFactory;
    this.quality = quality;

    this.explosionSmokePs = particleFactory.create(
      {
        name: 'vfx-explosion-smoke',
        capacity: Math.max(120, quality.smokeCountPerExplosion * 6),
        texture: materials.smokePuffTex,
        blendMode: ParticleSystem.BLENDMODE_STANDARD,
        preferGpu: true,
        minEmitBox: new Vector3(-1.1, 0, -1.1),
        maxEmitBox: new Vector3(1.1, 1.4, 1.1),
        direction1: new Vector3(-2.6, 3.2, -2.6),
        direction2: new Vector3(2.6, 8.2, 2.6),
        gravity: new Vector3(0, 1.2, 0),
        minLifeTime: 1.5,
        maxLifeTime: 3.1,
        minSize: 2.0,
        maxSize: 5.2,
        minEmitPower: 0.7,
        maxEmitPower: 1.7,
        color1: new Color4(0.18, 0.17, 0.16, 0.78),
        color2: new Color4(0.28, 0.26, 0.24, 0.62),
        colorDead: new Color4(0.16, 0.16, 0.17, 0.0),
      },
      quality.useGpuParticles
    );

    this.lightImpactSmokePs = particleFactory.create(
      {
        name: 'vfx-impact-smoke',
        capacity: 96,
        texture: materials.smokePuffTex,
        blendMode: ParticleSystem.BLENDMODE_STANDARD,
        preferGpu: true,
        minEmitBox: new Vector3(-0.5, 0, -0.5),
        maxEmitBox: new Vector3(0.5, 0.7, 0.5),
        direction1: new Vector3(-1.4, 1.8, -1.4),
        direction2: new Vector3(1.4, 4.4, 1.4),
        gravity: new Vector3(0, 0.9, 0),
        minLifeTime: 0.9,
        maxLifeTime: 1.9,
        minSize: 0.9,
        maxSize: 2.4,
        minEmitPower: 0.6,
        maxEmitPower: 1.4,
        color1: new Color4(0.62, 0.64, 0.66, 0.56),
        color2: new Color4(0.45, 0.46, 0.48, 0.42),
        colorDead: new Color4(0.5, 0.52, 0.54, 0.0),
      },
      quality.useGpuParticles
    );

    this.steamPs = particleFactory.create(
      {
        name: 'vfx-wet-steam',
        capacity: 80,
        texture: materials.smokePuffTex,
        blendMode: ParticleSystem.BLENDMODE_STANDARD,
        preferGpu: true,
        minEmitBox: new Vector3(-0.8, 0, -0.8),
        maxEmitBox: new Vector3(0.8, 0.6, 0.8),
        direction1: new Vector3(-1.0, 2.5, -1.0),
        direction2: new Vector3(1.0, 5.5, 1.0),
        gravity: new Vector3(0, 1.6, 0),
        minLifeTime: 0.8,
        maxLifeTime: 1.6,
        minSize: 1.1,
        maxSize: 2.8,
        color1: new Color4(0.88, 0.93, 0.98, 0.48),
        color2: new Color4(0.76, 0.84, 0.92, 0.28),
        colorDead: new Color4(0.85, 0.9, 0.95, 0.0),
      },
      quality.useGpuParticles
    );
  }

  public setQuality(quality: VFXQualityProfile): void {
    this.quality = quality;
  }

  public getActiveParticleCount(): number {
    let total =
      this.explosionSmokePs.system.getActiveCount() +
      this.lightImpactSmokePs.system.getActiveCount() +
      this.steamPs.system.getActiveCount();
    this.smokeZones.forEach((z) => {
      total += z.ps.system.getActiveCount();
    });
    return total;
  }

  public spawnExplosionPlume(params: {
    origin: Vector3;
    radius: number;
    intensity: number;
    windX: number;
    windZ: number;
    ambientTint: Color4;
    wetness: number;
    snowCoverage: number;
    isSubmunition?: boolean;
  }): void {
    const { origin, radius, intensity, windX, windZ, ambientTint, wetness, snowCoverage, isSubmunition = false } = params;
    const scale = Math.max(0.55, radius / 9.5) * (isSubmunition ? 0.65 : 1.0);
    const count = Math.max(
      6,
      Math.round(this.quality.smokeCountPerExplosion * intensity * (isSubmunition ? 0.55 : 1.0))
    );

    this.explosionSmokePs.setEmitter(new Vector3(origin.x, origin.y + 0.7 * scale, origin.z));
    this.explosionSmokePs.system.minEmitBox = new Vector3(-1.2 * scale, 0, -1.2 * scale);
    this.explosionSmokePs.system.maxEmitBox = new Vector3(1.2 * scale, 1.5 * scale, 1.2 * scale);
    this.explosionSmokePs.system.minSize = 1.9 * scale;
    this.explosionSmokePs.system.maxSize = 5.4 * scale;
    this.explosionSmokePs.system.direction1 = new Vector3(
      -2.6 * scale + windX * 0.22,
      3.4,
      -2.6 * scale + windZ * 0.22
    );
    this.explosionSmokePs.system.direction2 = new Vector3(
      2.6 * scale + windX * 0.42,
      8.5 * scale,
      2.6 * scale + windZ * 0.42
    );
    this.explosionSmokePs.system.gravity = new Vector3(windX * 0.14, 1.15, windZ * 0.14);
    this.explosionSmokePs.system.color1 = new Color4(
      0.16 * ambientTint.r,
      0.15 * ambientTint.g,
      0.14 * ambientTint.b,
      0.78
    );
    this.explosionSmokePs.system.color2 = new Color4(
      0.29 * ambientTint.r,
      0.27 * ambientTint.g,
      0.25 * ambientTint.b,
      0.58
    );
    this.explosionSmokePs.burst(count);

    // Rain or cold snow produces hot steam plume alongside blast smoke
    if (wetness > 0.3 || snowCoverage > 0.35) {
      this.steamPs.setEmitter(new Vector3(origin.x, origin.y + 0.5, origin.z));
      this.steamPs.system.gravity = new Vector3(windX * 0.18, 1.6, windZ * 0.18);
      this.steamPs.burst(Math.max(4, Math.round(count * 0.35)));
    }
  }

  public spawnLightPuff(origin: Vector3, scale: number, windX: number, windZ: number, count = 8): void {
    this.lightImpactSmokePs.setEmitter(origin);
    this.lightImpactSmokePs.system.minSize = 0.7 * scale;
    this.lightImpactSmokePs.system.maxSize = 2.1 * scale;
    this.lightImpactSmokePs.system.gravity = new Vector3(windX * 0.18, 0.9, windZ * 0.18);
    this.lightImpactSmokePs.burst(Math.max(3, Math.round(count * this.quality.particleDensityScale)));
  }

  public createSmokeZone(id: string, origin: Vector3, radius: number): void {
    this.removeSmokeZone(id);
    const ps = this.particleFactory.create(
      {
        name: `vfx-smoke-zone-${id}`,
        capacity: Math.max(48, Math.round(this.quality.smokeZoneEmitRate * 2.6)),
        texture: this.materials.smokePuffTex,
        blendMode: ParticleSystem.BLENDMODE_STANDARD,
        preferGpu: true,
        emitter: new Vector3(origin.x, origin.y + 1.0, origin.z),
        minEmitBox: new Vector3(-radius * 0.5, -0.2, -radius * 0.5),
        maxEmitBox: new Vector3(radius * 0.5, 2.2, radius * 0.5),
        direction1: new Vector3(-1.2, 0.6, -1.2),
        direction2: new Vector3(1.2, 2.1, 1.2),
        gravity: new Vector3(0.4, 0.25, 0),
        minLifeTime: 1.8,
        maxLifeTime: 3.0,
        minSize: 3.4,
        maxSize: 6.8,
        emitRate: this.quality.smokeZoneEmitRate,
        color1: new Color4(0.82, 0.86, 0.9, 0.62),
        color2: new Color4(0.68, 0.73, 0.78, 0.45),
        colorDead: new Color4(0.75, 0.8, 0.84, 0.0),
      },
      this.quality.useGpuParticles
    );
    ps.system.start();
    // Initial instant smoke bank fill
    ps.burst(Math.max(12, Math.round(this.quality.smokeZoneEmitRate * 0.65)));

    this.smokeZones.set(id, { id, ps, position: origin.clone(), radius });
  }

  public removeSmokeZone(id: string): void {
    const existing = this.smokeZones.get(id);
    if (existing) {
      existing.ps.dispose();
      this.smokeZones.delete(id);
    }
  }

  public clearSmokeZones(): void {
    this.smokeZones.forEach((z) => z.ps.dispose());
    this.smokeZones.clear();
  }

  public update(windX: number, windZ: number, ambientTint: Color4): void {
    this.smokeZones.forEach((z) => {
      z.ps.system.gravity = new Vector3(windX * 0.24, 0.35, windZ * 0.24);
      z.ps.system.emitRate = this.quality.smokeZoneEmitRate;
      z.ps.system.color1 = new Color4(0.84 * ambientTint.r, 0.87 * ambientTint.g, 0.91 * ambientTint.b, 0.62);
      z.ps.system.color2 = new Color4(0.68 * ambientTint.r, 0.73 * ambientTint.g, 0.78 * ambientTint.b, 0.44);
    });
  }

  public dispose(): void {
    this.clearSmokeZones();
    this.explosionSmokePs.dispose();
    this.lightImpactSmokePs.dispose();
    this.steamPs.dispose();
  }
}
