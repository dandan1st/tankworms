import { Color3, Mesh, MeshBuilder, Scene, ShaderMaterial, Vector3 } from '@babylonjs/core';
import type { VFXMaterials } from './VFXMaterials';

interface ActiveShockwave {
  disc: Mesh;
  mat: ShaderMaterial;
  age: number;
  duration: number;
  maxRadius: number;
  active: boolean;
}

export class ShockwaveVFX {
  private pool: ActiveShockwave[] = [];

  constructor(scene: Scene, materials: VFXMaterials) {
    for (let i = 0; i < 10; i++) {
      const disc = MeshBuilder.CreateDisc(
        `vfx-shockwave-disc-${i}`,
        { radius: 1.0, tessellation: 32 },
        scene
      );
      disc.rotation.x = Math.PI / 2;
      const mat = materials.createShockwaveShaderMaterial(`vfx-shockwave-mat-${i}`);
      disc.material = mat;
      disc.isVisible = false;
      disc.isPickable = false;
      this.pool.push({
        disc,
        mat,
        age: 0,
        duration: 0.48,
        maxRadius: 10,
        active: false,
      });
    }
  }

  public spawn(params: {
    origin: Vector3;
    maxRadius: number;
    color?: Color3;
    duration?: number;
    intensity?: number;
  }): void {
    const {
      origin,
      maxRadius,
      color = new Color3(1.0, 0.72, 0.34),
      duration = 0.46,
      intensity = 1.0,
    } = params;

    const slot = this.pool.find((s) => !s.active) ?? this.pool[0];
    slot.active = true;
    slot.age = 0;
    slot.duration = duration;
    slot.maxRadius = Math.max(3, maxRadius * 1.15);
    slot.disc.position.set(origin.x, origin.y + 0.25, origin.z);
    slot.disc.scaling.setAll(slot.maxRadius);
    slot.mat.setColor3('uRingColor', color);
    slot.mat.setFloat('uIntensity', intensity);
    slot.mat.setFloat('uProgress', 0);
    slot.disc.isVisible = true;
  }

  public update(dt: number, elapsedTime: number): void {
    for (const s of this.pool) {
      if (!s.active) continue;
      s.age += dt;
      const t = Math.min(1, s.age / s.duration);
      if (t >= 1) {
        s.active = false;
        s.disc.isVisible = false;
        continue;
      }
      s.mat.setFloat('uProgress', t);
      s.mat.setFloat('uTime', elapsedTime);
    }
  }

  public dispose(): void {
    for (const s of this.pool) {
      s.disc.dispose();
      s.mat.dispose();
    }
    this.pool = [];
  }
}
