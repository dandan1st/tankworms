import { Color4, ParticleSystem, Scene, Vector3 } from '@babylonjs/core';
import type { LevelConfig } from '../types';
import type { ManagedParticleSystem, ParticleFactory } from './ParticleFactory';
import type { VFXMaterials } from './VFXMaterials';
import type { VFXQualityProfile } from './VFXQuality';

export function getBiomeDustColors(biome: LevelConfig['biome'], wetness: number): {
  c1: Color4;
  c2: Color4;
} {
  const dark = 1 - Math.min(0.45, wetness * 0.38);
  if (biome === 'sand') {
    return {
      c1: new Color4(0.86 * dark, 0.72 * dark, 0.48 * dark, 0.65),
      c2: new Color4(0.72 * dark, 0.56 * dark, 0.34 * dark, 0.42),
    };
  }
  if (biome === 'snow') {
    return {
      c1: new Color4(0.92, 0.96, 1.0, 0.62),
      c2: new Color4(0.74, 0.82, 0.9, 0.38),
    };
  }
  if (biome === 'coastal') {
    return {
      c1: new Color4(0.68 * dark, 0.64 * dark, 0.54 * dark, 0.6),
      c2: new Color4(0.52 * dark, 0.49 * dark, 0.42 * dark, 0.36),
    };
  }
  return {
    c1: new Color4(0.48 * dark, 0.41 * dark, 0.31 * dark, 0.66),
    c2: new Color4(0.36 * dark, 0.31 * dark, 0.24 * dark, 0.4),
  };
}

export class DustVFX {
  private terrainDustPs: ManagedParticleSystem;
  private waterSplashPs: ManagedParticleSystem;
  private quality: VFXQualityProfile;

  constructor(
    _scene: Scene,
    materials: VFXMaterials,
    particleFactory: ParticleFactory,
    quality: VFXQualityProfile
  ) {
    this.quality = quality;

    this.terrainDustPs = particleFactory.create(
      {
        name: 'vfx-terrain-dust',
        capacity: Math.max(110, quality.dustCountPerExplosion * 6),
        texture: materials.dustPuffTex,
        blendMode: ParticleSystem.BLENDMODE_STANDARD,
        preferGpu: true,
        minEmitBox: new Vector3(-1.8, 0, -1.8),
        maxEmitBox: new Vector3(1.8, 0.4, 1.8),
        direction1: new Vector3(-7.5, 1.2, -7.5),
        direction2: new Vector3(7.5, 6.5, 7.5),
        gravity: new Vector3(0, -4.5, 0),
        minLifeTime: 0.7,
        maxLifeTime: 1.75,
        minSize: 1.2,
        maxSize: 3.4,
        color1: new Color4(0.55, 0.48, 0.36, 0.62),
        color2: new Color4(0.4, 0.34, 0.25, 0.38),
        colorDead: new Color4(0.45, 0.4, 0.32, 0.0),
      },
      quality.useGpuParticles
    );

    this.waterSplashPs = particleFactory.create(
      {
        name: 'vfx-water-splash',
        capacity: 110,
        texture: materials.waterSprayTex,
        blendMode: ParticleSystem.BLENDMODE_STANDARD,
        preferGpu: true,
        minEmitBox: new Vector3(-1.4, 0, -1.4),
        maxEmitBox: new Vector3(1.4, 0.3, 1.4),
        direction1: new Vector3(-5.0, 9.0, -5.0),
        direction2: new Vector3(5.0, 19.0, 5.0),
        gravity: new Vector3(0, -19.6, 0),
        minLifeTime: 0.55,
        maxLifeTime: 1.25,
        minSize: 1.1,
        maxSize: 3.2,
        color1: new Color4(0.9, 0.96, 1.0, 0.85),
        color2: new Color4(0.7, 0.88, 0.98, 0.55),
        colorDead: new Color4(0.85, 0.95, 1.0, 0.0),
      },
      quality.useGpuParticles
    );
  }

  public setQuality(quality: VFXQualityProfile): void {
    this.quality = quality;
  }

  public getActiveParticleCount(): number {
    return (
      this.terrainDustPs.system.getActiveCount() +
      this.waterSplashPs.system.getActiveCount()
    );
  }

  public spawnBlastDustRing(params: {
    origin: Vector3;
    radius: number;
    biome: LevelConfig['biome'];
    wetness: number;
    windX: number;
    windZ: number;
    intensity?: number;
  }): void {
    const { origin, radius, biome, wetness, windX, windZ, intensity = 1 } = params;
    const scale = Math.max(0.5, radius / 9.5);
    const cols = getBiomeDustColors(biome, wetness);
    const count = Math.max(6, Math.round(this.quality.dustCountPerExplosion * intensity));

    this.terrainDustPs.setEmitter(new Vector3(origin.x, origin.y + 0.25, origin.z));
    this.terrainDustPs.system.minEmitBox = new Vector3(-2.1 * scale, 0, -2.1 * scale);
    this.terrainDustPs.system.maxEmitBox = new Vector3(2.1 * scale, 0.45, 2.1 * scale);
    this.terrainDustPs.system.minSize = 1.2 * scale;
    this.terrainDustPs.system.maxSize = 3.6 * scale;
    this.terrainDustPs.system.direction1 = new Vector3(-7.8 * scale + windX * 0.2, 1.4, -7.8 * scale + windZ * 0.2);
    this.terrainDustPs.system.direction2 = new Vector3(7.8 * scale + windX * 0.35, 6.2 * scale, 7.8 * scale + windZ * 0.35);
    this.terrainDustPs.system.gravity = new Vector3(windX * 0.16, -4.2, windZ * 0.16);
    this.terrainDustPs.system.color1 = cols.c1;
    this.terrainDustPs.system.color2 = cols.c2;
    this.terrainDustPs.burst(count);
  }

  public spawnWaterSplash(origin: Vector3, radius: number, windX: number, windZ: number): void {
    const scale = Math.max(0.65, radius / 9.0);
    const count = Math.max(10, Math.round(this.quality.dustCountPerExplosion * 1.15));
    this.waterSplashPs.setEmitter(new Vector3(origin.x, origin.y + 0.15, origin.z));
    this.waterSplashPs.system.minEmitBox = new Vector3(-1.3 * scale, 0, -1.3 * scale);
    this.waterSplashPs.system.maxEmitBox = new Vector3(1.3 * scale, 0.35, 1.3 * scale);
    this.waterSplashPs.system.direction1 = new Vector3(-4.8 * scale, 8.5 * scale, -4.8 * scale);
    this.waterSplashPs.system.direction2 = new Vector3(4.8 * scale, 18.0 * scale, 4.8 * scale);
    this.waterSplashPs.system.gravity = new Vector3(windX * 0.18, -19.6, windZ * 0.18);
    this.waterSplashPs.burst(count);
  }

  public spawnDustPuff(origin: Vector3, biome: LevelConfig['biome'], wetness: number, count = 6): void {
    const cols = getBiomeDustColors(biome, wetness);
    this.terrainDustPs.setEmitter(origin);
    this.terrainDustPs.system.minEmitBox = new Vector3(-0.6, 0, -0.6);
    this.terrainDustPs.system.maxEmitBox = new Vector3(0.6, 0.3, 0.6);
    this.terrainDustPs.system.minSize = 0.65;
    this.terrainDustPs.system.maxSize = 1.65;
    this.terrainDustPs.system.direction1 = new Vector3(-2.5, 0.8, -2.5);
    this.terrainDustPs.system.direction2 = new Vector3(2.5, 3.2, 2.5);
    this.terrainDustPs.system.color1 = cols.c1;
    this.terrainDustPs.system.color2 = cols.c2;
    this.terrainDustPs.burst(Math.max(3, Math.round(count * this.quality.particleDensityScale)));
  }

  public dispose(): void {
    this.terrainDustPs.dispose();
    this.waterSplashPs.dispose();
  }
}
