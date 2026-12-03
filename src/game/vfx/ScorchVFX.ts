import {
  Mesh,
  MeshBuilder,
  Quaternion,
  Scene,
  ShaderMaterial,
  Vector3,
  VertexBuffer,
} from '@babylonjs/core';
import type { VFXMaterials } from './VFXMaterials';
import type { VFXQualityProfile } from './VFXQuality';

interface ActiveScorch {
  disc: Mesh;
  mat: ShaderMaterial;
  baseXZ: Float32Array;
  age: number;
  coolDuration: number;
  fadeDuration: number;
  active: boolean;
}

export class ScorchVFX {
  private scene: Scene;
  private materials: VFXMaterials;
  private pool: ActiveScorch[] = [];
  private quality: VFXQualityProfile;
  private sampleTerrainHeight?: (x: number, z: number) => number;
  private writeCursor = 0;

  constructor(
    scene: Scene,
    materials: VFXMaterials,
    quality: VFXQualityProfile,
    sampleTerrainHeight?: (x: number, z: number) => number
  ) {
    this.scene = scene;
    this.materials = materials;
    this.quality = quality;
    this.sampleTerrainHeight = sampleTerrainHeight;
    this.ensurePoolCapacity(quality.maxScorchDecals);
  }

  private ensurePoolCapacity(targetCount: number): void {
    while (this.pool.length < targetCount) {
      const i = this.pool.length;
      const disc = MeshBuilder.CreateGround(
        `vfx-scorch-decal-${i}`,
        { width: 2, height: 2, subdivisions: 8, updatable: true },
        this.scene
      );
      const rawPos = disc.getVerticesData(VertexBuffer.PositionKind);
      const baseXZ = new Float32Array(rawPos ? rawPos.length : 0);
      if (rawPos) {
        baseXZ.set(rawPos);
      }

      const mat = this.materials.createScorchDecalMaterial(`vfx-scorch-mat-${i}`);
      disc.material = mat;
      disc.isVisible = false;
      disc.isPickable = false;
      this.pool.push({
        disc,
        mat,
        baseXZ,
        age: 0,
        coolDuration: 4.5,
        fadeDuration: 36,
        active: false,
      });
    }
  }

  public setQuality(quality: VFXQualityProfile): void {
    this.quality = quality;
    this.ensurePoolCapacity(quality.maxScorchDecals);
    for (let i = quality.maxScorchDecals; i < this.pool.length; i++) {
      this.pool[i].active = false;
      this.pool[i].disc.isVisible = false;
    }
  }

  public spawn(params: {
    origin: Vector3;
    normal: Vector3;
    radius: number;
    seed: number;
  }): void {
    const { origin, normal, radius, seed } = params;
    const cap = Math.max(1, Math.min(this.pool.length, this.quality.maxScorchDecals));
    let slot = this.pool.slice(0, cap).find((s) => !s.active);
    if (!slot) {
      slot = this.pool[this.writeCursor % cap];
      this.writeCursor++;
    }

    slot.active = true;
    slot.age = 0;
    slot.coolDuration = 3.8 + (seed % 1.5);
    slot.fadeDuration = 38.0;

    const decalRadius = Math.max(1.4, radius * 0.92);

    if (this.sampleTerrainHeight && slot.baseXZ.length >= 3) {
      // Drape grid vertices directly onto the carved terrain surface so crater bowls never clip
      const displaced = new Float32Array(slot.baseXZ.length);
      for (let idx = 0; idx < slot.baseXZ.length; idx += 3) {
        const lx = slot.baseXZ[idx] * decalRadius;
        const lz = slot.baseXZ[idx + 2] * decalRadius;
        const wx = origin.x + lx;
        const wz = origin.z + lz;
        const wy = this.sampleTerrainHeight(wx, wz) + 0.12;
        displaced[idx] = lx;
        displaced[idx + 1] = wy - origin.y;
        displaced[idx + 2] = lz;
      }
      slot.disc.updateVerticesData(VertexBuffer.PositionKind, displaced);
      slot.disc.rotationQuaternion = null;
      slot.disc.rotation.set(0, 0, 0);
      slot.disc.scaling.setAll(1);
      slot.disc.position.copyFrom(origin);
    } else {
      const n = normal.clone().normalize();
      const up = Vector3.Up();
      const dot = Math.max(-1, Math.min(1, Vector3.Dot(up, n)));
      const q = new Quaternion();
      if (Math.abs(dot + 1) < 1e-4) {
        Quaternion.RotationAxisToRef(Vector3.Right(), Math.PI, q);
      } else if (Math.abs(dot - 1) > 1e-4) {
        const axis = Vector3.Cross(up, n).normalize();
        Quaternion.RotationAxisToRef(axis, Math.acos(dot), q);
      }
      slot.disc.rotationQuaternion = q;
      slot.disc.position.copyFrom(origin).addInPlace(n.scale(0.08));
      slot.disc.scaling.set(decalRadius, 1, decalRadius);
    }

    slot.mat.setFloat('uSeed', seed);
    slot.mat.setFloat('uCooling', 1.0);
    slot.mat.setFloat('uOpacity', 0.95);
    slot.disc.isVisible = true;
  }

  public clearAll(): void {
    for (const s of this.pool) {
      s.active = false;
      s.disc.isVisible = false;
    }
  }

  public update(dt: number): void {
    for (const s of this.pool) {
      if (!s.active) continue;
      s.age += dt;
      if (s.age >= s.fadeDuration) {
        s.active = false;
        s.disc.isVisible = false;
        continue;
      }
      const cooling = Math.max(0, 1 - s.age / s.coolDuration);
      const opacity =
        s.age > s.fadeDuration * 0.65
          ? 0.95 * (1 - (s.age - s.fadeDuration * 0.65) / (s.fadeDuration * 0.35))
          : 0.95;
      s.mat.setFloat('uCooling', cooling);
      s.mat.setFloat('uOpacity', Math.max(0, opacity));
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
