import {
  Color3,
  Color4,
  Engine,
  Mesh,
  MeshBuilder,
  ParticleSystem,
  Scene,
  StandardMaterial,
  Vector3,
} from '@babylonjs/core';
import type { ManagedParticleSystem, ParticleFactory } from './ParticleFactory';
import type { VFXMaterials } from './VFXMaterials';
import type { VFXQualityProfile } from './VFXQuality';

interface ActiveMuzzleFlash {
  mesh: Mesh;
  mat: StandardMaterial;
  age: number;
  duration: number;
  baseScale: number;
  active: boolean;
}

export class MuzzleFlashVFX {
  private flashPool: ActiveMuzzleFlash[] = [];
  private barrelSmokePs: ManagedParticleSystem;
  private muzzleSparksPs: ManagedParticleSystem;
  private quality: VFXQualityProfile;

  constructor(
    scene: Scene,
    materials: VFXMaterials,
    particleFactory: ParticleFactory,
    quality: VFXQualityProfile
  ) {
    this.quality = quality;

    for (let i = 0; i < 4; i++) {
      const plane = MeshBuilder.CreatePlane(
        `vfx-muzzle-flare-${i}`,
        { width: 2.2, height: 2.2 },
        scene
      );
      plane.billboardMode = Mesh.BILLBOARDMODE_ALL;
      const mat = new StandardMaterial(`vfx-muzzle-flare-mat-${i}`, scene);
      mat.diffuseTexture = materials.flashStarTex;
      mat.opacityTexture = materials.flashStarTex;
      mat.emissiveColor = new Color3(1.0, 0.84, 0.36);
      mat.disableLighting = true;
      mat.alphaMode = Engine.ALPHA_ADD;
      mat.backFaceCulling = false;
      plane.material = mat;
      plane.isVisible = false;
      plane.isPickable = false;
      this.flashPool.push({
        mesh: plane,
        mat,
        age: 0,
        duration: 0.14,
        baseScale: 1.0,
        active: false,
      });
    }

    this.barrelSmokePs = particleFactory.create(
      {
        name: 'vfx-muzzle-smoke',
        capacity: 64,
        texture: materials.smokePuffTex,
        blendMode: ParticleSystem.BLENDMODE_STANDARD,
        preferGpu: true,
        minEmitBox: new Vector3(-0.15, -0.15, -0.15),
        maxEmitBox: new Vector3(0.15, 0.15, 0.15),
        gravity: new Vector3(0, 1.4, 0),
        minLifeTime: 0.55,
        maxLifeTime: 1.3,
        minSize: 0.55,
        maxSize: 1.7,
        color1: new Color4(0.86, 0.86, 0.88, 0.65),
        color2: new Color4(0.6, 0.6, 0.64, 0.42),
        colorDead: new Color4(0.55, 0.56, 0.6, 0.0),
      },
      quality.useGpuParticles
    );

    this.muzzleSparksPs = particleFactory.create(
      {
        name: 'vfx-muzzle-sparks',
        capacity: 48,
        texture: materials.sparkStreakTex,
        blendMode: ParticleSystem.BLENDMODE_ADD,
        preferGpu: true,
        minEmitBox: new Vector3(-0.1, -0.1, -0.1),
        maxEmitBox: new Vector3(0.1, 0.1, 0.1),
        gravity: new Vector3(0, -14, 0),
        minLifeTime: 0.14,
        maxLifeTime: 0.36,
        minSize: 0.14,
        maxSize: 0.34,
        color1: new Color4(1.0, 0.96, 0.72, 1.0),
        color2: new Color4(1.0, 0.55, 0.12, 0.95),
        colorDead: new Color4(0.8, 0.2, 0.02, 0.0),
      },
      quality.useGpuParticles
    );
  }

  public setQuality(quality: VFXQualityProfile): void {
    this.quality = quality;
  }

  public getActiveParticleCount(): number {
    return (
      this.barrelSmokePs.system.getActiveCount() +
      this.muzzleSparksPs.system.getActiveCount()
    );
  }

  public spawn(params: {
    origin: Vector3;
    forwardDir: Vector3;
    powerScale: number;
    windX: number;
    windZ: number;
  }): void {
    const { origin, forwardDir, powerScale, windX, windZ } = params;
    const dir = forwardDir.clone().normalize();
    const scale = 0.8 + powerScale * 0.55;

    const slot = this.flashPool.find((f) => !f.active) ?? this.flashPool[0];
    slot.active = true;
    slot.age = 0;
    slot.duration = 0.13;
    slot.baseScale = scale;
    slot.mesh.position.copyFrom(origin).addInPlace(dir.scale(0.35));
    slot.mesh.scaling.setAll(scale);
    slot.mesh.rotation.z = Math.random() * Math.PI * 2;
    slot.mat.alpha = 0.98;
    slot.mesh.isVisible = true;

    // Directional smoke blast out of cannon brake
    this.barrelSmokePs.setEmitter(origin);
    this.barrelSmokePs.system.direction1 = new Vector3(
      dir.x * 5 - 1.4,
      dir.y * 5 + 0.6,
      dir.z * 5 - 1.4
    );
    this.barrelSmokePs.system.direction2 = new Vector3(
      dir.x * 11 + 1.4,
      dir.y * 11 + 2.4,
      dir.z * 11 + 1.4
    );
    this.barrelSmokePs.system.gravity = new Vector3(windX * 0.18, 1.4, windZ * 0.18);
    this.barrelSmokePs.burst(Math.max(5, Math.round(12 * this.quality.particleDensityScale)));

    // Forward cannon sparks
    this.muzzleSparksPs.setEmitter(origin);
    this.muzzleSparksPs.system.direction1 = new Vector3(
      dir.x * 9 - 2.4,
      dir.y * 9 - 1.8,
      dir.z * 9 - 2.4
    );
    this.muzzleSparksPs.system.direction2 = new Vector3(
      dir.x * 18 + 2.4,
      dir.y * 18 + 2.4,
      dir.z * 18 + 2.4
    );
    this.muzzleSparksPs.burst(Math.max(5, Math.round(14 * this.quality.particleDensityScale)));
  }

  public update(dt: number): void {
    for (const f of this.flashPool) {
      if (!f.active) continue;
      f.age += dt;
      const t = Math.min(1, f.age / f.duration);
      if (t >= 1) {
        f.active = false;
        f.mesh.isVisible = false;
        continue;
      }
      const s = f.baseScale * (1.0 + t * 0.45) * (1.0 - t * 0.35);
      f.mesh.scaling.setAll(s);
      f.mat.alpha = Math.max(0, 1 - t * t);
    }
  }

  public dispose(): void {
    this.barrelSmokePs.dispose();
    this.muzzleSparksPs.dispose();
    for (const f of this.flashPool) {
      f.mesh.dispose();
      f.mat.dispose();
    }
    this.flashPool = [];
  }
}
