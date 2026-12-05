import { Material, PBRMaterial, Vector3, Vector4 } from '@babylonjs/core';
import type { TankState } from '../types';

export interface OcclusionRayResult {
  occluded: boolean;
  maxPenetrationMeters: number;
  firstBlockingT: number;
}

/**
 * Pure ray-heightfield occlusion detector along camera -> target sightline.
 * Returns true if any mountain ridge or canyon wall stands significantly above the sightline.
 */
export function detectTerrainOcclusionAlongRay(
  cameraPos: { x: number; y: number; z: number },
  targetPos: { x: number; y: number; z: number },
  sampleHeight: (x: number, z: number) => number,
  samples = 18,
  clearanceMargin = 0.75
): OcclusionRayResult {
  const dx = targetPos.x - cameraPos.x;
  const dy = targetPos.y - cameraPos.y;
  const dz = targetPos.z - cameraPos.z;
  const dist = Math.hypot(dx, dy, dz);
  if (dist < 4.0) {
    return { occluded: false, maxPenetrationMeters: 0, firstBlockingT: 1 };
  }

  let maxPen = 0;
  let firstBlockingT = 1;
  let occluded = false;

  for (let i = 1; i < samples; i++) {
    const t = 0.08 + (i / samples) * 0.84;
    const rx = cameraPos.x + dx * t;
    const ry = cameraPos.y + dy * t;
    const rz = cameraPos.z + dz * t;
    const terrainY = sampleHeight(rx, rz);
    const pen = terrainY - (ry + clearanceMargin);
    if (pen > 0) {
      occluded = true;
      if (t < firstBlockingT) firstBlockingT = t;
      if (pen > maxPen) maxPen = pen;
    }
  }

  return { occluded, maxPenetrationMeters: maxPen, firstBlockingT };
}

/**
 * Tracks sightline terrain occlusion for alive units and drives localized
 * sightline cutaway uniforms in `createTerrainPBRCustomMaterial` so mountains
 * between the camera and tanks never permanently hide combat units.
 */
export class TerrainVisibilityController {
  private weights = new Map<string, number>();
  private readonly zeroVec4 = new Vector4(0, 0, 0, 0);
  private readonly targetUniforms: [Vector4, Vector4, Vector4, Vector4] = [
    new Vector4(0, 0, 0, 0),
    new Vector4(0, 0, 0, 0),
    new Vector4(0, 0, 0, 0),
    new Vector4(0, 0, 0, 0),
  ];
  private readonly contactUniforms: [Vector4, Vector4, Vector4, Vector4] = [
    new Vector4(0, -100, 0, 0),
    new Vector4(0, -100, 0, 0),
    new Vector4(0, -100, 0, 0),
    new Vector4(0, -100, 0, 0),
  ];

  public reset(): void {
    this.weights.clear();
  }

  public getTankOcclusionWeight(tankId: string): number {
    return this.weights.get(tankId) ?? 0;
  }

  public update(params: {
    dt: number;
    cameraPos: Vector3;
    tanks: readonly TankState[];
    activeTankId: string;
    sampleHeight: (x: number, z: number) => number;
    terrainMat: Material | null;
  }): void {
    const { dt, cameraPos, tanks, activeTankId, sampleHeight, terrainMat } = params;

    // Prioritize active tank first, then nearest alive tanks
    const ordered = [...tanks]
      .filter((t) => t.alive)
      .sort((a, b) => {
        if (a.id === activeTankId) return -1;
        if (b.id === activeTankId) return 1;
        const da = Math.hypot(a.x - cameraPos.x, a.z - cameraPos.z);
        const db = Math.hypot(b.x - cameraPos.x, b.z - cameraPos.z);
        return da - db;
      })
      .slice(0, 4);

    const aliveIds = new Set(ordered.map((t) => t.id));
    for (const key of Array.from(this.weights.keys())) {
      if (!aliveIds.has(key)) this.weights.delete(key);
    }

    for (let i = 0; i < 4; i++) {
      const tank = ordered[i];
      if (!tank) {
        this.targetUniforms[i].copyFrom(this.zeroVec4);
        this.contactUniforms[i].set(0, -100, 0, 0);
        continue;
      }

      const targetCenter = { x: tank.x, y: tank.y + 1.35, z: tank.z };
      const res = detectTerrainOcclusionAlongRay(
        cameraPos,
        targetCenter,
        sampleHeight,
        18,
        0.65
      );
      const desiredWeight = res.occluded ? 1.0 : 0.0;
      const prevWeight = this.weights.get(tank.id) ?? 0;
      const rate = desiredWeight > prevWeight ? 11.5 : 7.5;
      const alpha = 1 - Math.exp(-rate * Math.max(0.001, dt));
      const nextWeight = prevWeight + (desiredWeight - prevWeight) * alpha;
      const cleanWeight = nextWeight < 0.01 ? 0 : nextWeight > 0.99 ? 1 : nextWeight;
      this.weights.set(tank.id, cleanWeight);

      this.targetUniforms[i].set(
        targetCenter.x,
        targetCenter.y,
        targetCenter.z,
        cleanWeight
      );
      this.contactUniforms[i].set(tank.x, tank.y, tank.z, 3.2);
    }

    this.applyToTerrainMaterial(terrainMat, cameraPos);
  }

  private applyToTerrainMaterial(terrainMat: Material | null, cameraPos: Vector3): void {
    if (!terrainMat || !(terrainMat instanceof PBRMaterial)) return;
    const anyMat = terrainMat as PBRMaterial & {
      getEffect?: () => {
        setVector3?: (name: string, val: Vector3) => void;
        setVector4?: (name: string, val: Vector4) => void;
        setFloat?: (name: string, val: number) => void;
      } | null;
      _newUniformInstances?: Record<string, unknown>;
    };

    if (anyMat._newUniformInstances) {
      const camU = anyMat._newUniformInstances['vec3-uOccCameraPos'];
      if (camU instanceof Vector3) {
        camU.copyFrom(cameraPos);
      } else {
        anyMat._newUniformInstances['vec3-uOccCameraPos'] = cameraPos.clone();
      }
      for (let i = 0; i < 4; i++) {
        const key = `vec4-uOccTarget${i}`;
        const cur = anyMat._newUniformInstances[key];
        if (cur instanceof Vector4) {
          cur.copyFrom(this.targetUniforms[i]);
        } else {
          anyMat._newUniformInstances[key] = this.targetUniforms[i].clone();
        }
        const cKey = `vec4-uContactObj${i}`;
        const cCur = anyMat._newUniformInstances[cKey];
        if (cCur instanceof Vector4) {
          cCur.copyFrom(this.contactUniforms[i]);
        } else {
          anyMat._newUniformInstances[cKey] = this.contactUniforms[i].clone();
        }
      }
      anyMat._newUniformInstances['float-uOccCutoutRadius'] = 11.5;
    }

    const effect = anyMat.getEffect?.();
    if (effect && effect.setVector3 && effect.setVector4 && effect.setFloat) {
      effect.setVector3('uOccCameraPos', cameraPos);
      effect.setVector4('uOccTarget0', this.targetUniforms[0]);
      effect.setVector4('uOccTarget1', this.targetUniforms[1]);
      effect.setVector4('uOccTarget2', this.targetUniforms[2]);
      effect.setVector4('uOccTarget3', this.targetUniforms[3]);
      effect.setVector4('uContactObj0', this.contactUniforms[0]);
      effect.setVector4('uContactObj1', this.contactUniforms[1]);
      effect.setVector4('uContactObj2', this.contactUniforms[2]);
      effect.setVector4('uContactObj3', this.contactUniforms[3]);
      effect.setFloat('uOccCutoutRadius', 11.5);
    }
  }
}
