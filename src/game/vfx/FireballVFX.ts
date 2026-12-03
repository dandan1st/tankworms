import {
  Color3,
  Color4,
  Mesh,
  MeshBuilder,
  ParticleSystem,
  Scene,
  ShaderMaterial,
  Vector3,
} from '@babylonjs/core';
import type { ManagedParticleSystem, ParticleFactory } from './ParticleFactory';
import type { VFXMaterials } from './VFXMaterials';
import type { VFXQualityProfile } from './VFXQuality';

interface ActiveFireball {
  mesh: Mesh;
  mat: ShaderMaterial;
  age: number;
  duration: number;
  startScale: number;
  endScale: number;
  riseSpeed: number;
  active: boolean;
}

export class FireballVFX {
  private scene: Scene;
  private materials: VFXMaterials;
  private firePs: ManagedParticleSystem;
  private pool: ActiveFireball[] = [];
  private quality: VFXQualityProfile;

  constructor(
    scene: Scene,
    materials: VFXMaterials,
    particleFactory: ParticleFactory,
    quality: VFXQualityProfile
  ) {
    this.scene = scene;
    this.materials = materials;
    this.quality = quality;

    this.firePs = particleFactory.create(
      {
        name: 'vfx-fire-plume',
        capacity: Math.max(96, quality.fireCountPerExplosion * 6),
        texture: materials.firePuffTex,
        blendMode: ParticleSystem.BLENDMODE_ADD,
        preferGpu: true,
        minEmitBox: new Vector3(-0.6, 0, -0.6),
        maxEmitBox: new Vector3(0.6, 0.8, 0.6),
        direction1: new Vector3(-4.5, 4.0, -4.5),
        direction2: new Vector3(4.5, 11.5, 4.5),
        gravity: new Vector3(0, 3.2, 0),
        minLifeTime: 0.25,
        maxLifeTime: 0.65,
        minSize: 1.2,
        maxSize: 3.4,
        minEmitPower: 0.8,
        maxEmitPower: 2.2,
        color1: new Color4(1.0, 0.92, 0.55, 0.95),
        color2: new Color4(1.0, 0.44, 0.08, 0.85),
        colorDead: new Color4(0.35, 0.08, 0.02, 0.0),
      },
      quality.useGpuParticles
    );

    const poolSize = 10;
    for (let i = 0; i < poolSize; i++) {
      const mesh = MeshBuilder.CreateSphere(
        `vfx-fireball-dome-${i}`,
        { diameter: 2.0, segments: 12 },
        scene
      );
      const mat = materials.createFireballShaderMaterial(`vfx-fireball-mat-${i}`);
      mesh.material = mat;
      mesh.isVisible = false;
      mesh.isPickable = false;
      this.pool.push({
        mesh,
        mat,
        age: 0,
        duration: 0.75,
        startScale: 1.0,
        endScale: 5.0,
        riseSpeed: 2.5,
        active: false,
      });
    }
  }

  public setQuality(quality: VFXQualityProfile): void {
    this.quality = quality;
  }

  public getActiveParticleCount(): number {
    return this.firePs.system.getActiveCount();
  }

  public spawn(params: {
    origin: Vector3;
    radius: number;
    intensity: number;
    seed: number;
    wetDampen: number;
    windX: number;
    windZ: number;
    isSubmunition?: boolean;
  }): void {
    const { origin, radius, intensity, seed, wetDampen, windX, windZ, isSubmunition = false } = params;
    const scaleMult = Math.max(0.55, radius / 9.5) * (isSubmunition ? 0.68 : 1.0);

    // 1. Shader fireball core dome
    const slot = this.pool.find((p) => !p.active) ?? this.pool[0];
    slot.active = true;
    slot.age = 0;
    slot.duration = (0.58 + (seed % 0.25)) * (isSubmunition ? 0.75 : 1.0);
    slot.startScale = 0.65 * scaleMult;
    slot.endScale = (2.8 + intensity * 1.4) * scaleMult;
    slot.riseSpeed = 2.6 + intensity * 1.6;
    slot.mesh.position.set(origin.x, origin.y + 0.55 * scaleMult, origin.z);
    slot.mesh.scaling.setAll(slot.startScale);
    slot.mat.setFloat('uSeed', seed);
    slot.mat.setFloat('uProgress', 0);
    slot.mat.setColor3('uCoreColor', new Color3(1.0, 0.96, 0.8));
    slot.mat.setColor3('uMidColor', new Color3(1.0, 0.44 - wetDampen * 0.08, 0.09));
    slot.mesh.isVisible = true;

    // 2. Incandescent gas plume burst
    const count = Math.max(
      4,
      Math.round(this.quality.fireCountPerExplosion * intensity * (1 - wetDampen * 0.25) * (isSubmunition ? 0.55 : 1.0))
    );
    this.firePs.setEmitter(new Vector3(origin.x, origin.y + 0.4, origin.z));
    this.firePs.system.minEmitBox = new Vector3(-0.7 * scaleMult, 0, -0.7 * scaleMult);
    this.firePs.system.maxEmitBox = new Vector3(0.7 * scaleMult, 0.8 * scaleMult, 0.7 * scaleMult);
    this.firePs.system.minSize = 1.15 * scaleMult;
    this.firePs.system.maxSize = 3.1 * scaleMult;
    this.firePs.system.direction1 = new Vector3(-4.2 * scaleMult + windX * 0.15, 4.5, -4.2 * scaleMult + windZ * 0.15);
    this.firePs.system.direction2 = new Vector3(4.2 * scaleMult + windX * 0.25, 11.0 * scaleMult, 4.2 * scaleMult + windZ * 0.25);
    this.firePs.burst(count);
  }

  public update(dt: number, elapsedTime: number, windX: number, windZ: number): void {
    for (const item of this.pool) {
      if (!item.active) continue;
      item.age += dt;
      const t = Math.min(1, item.age / item.duration);
      if (t >= 1) {
        item.active = false;
        item.mesh.isVisible = false;
        continue;
      }

      // Rapid initial expansion followed by buoyant rise
      const eased = 1 - Math.pow(1 - t, 2.6);
      const s = item.startScale + (item.endScale - item.startScale) * eased;
      item.mesh.scaling.set(s * 1.08, s * 0.94, s * 1.08);
      item.mesh.position.y += item.riseSpeed * (1 - t * 0.45) * dt;
      item.mesh.position.x += windX * 0.08 * dt * t;
      item.mesh.position.z += windZ * 0.08 * dt * t;
      item.mat.setFloat('uTime', elapsedTime);
      item.mat.setFloat('uProgress', t);
    }
  }

  public dispose(): void {
    this.firePs.dispose();
    for (const item of this.pool) {
      item.mesh.dispose();
      item.mat.dispose();
    }
    this.pool = [];
  }
}
