import { Vector3 } from '@babylonjs/core';
import type { CoverObject } from '../types';

export interface RadialBlastInput {
  targetPos: { x: number; y: number; z: number };
  blastCenter: { x: number; y: number; z: number };
  blastRadius: number;
  baseImpulse: number;
  upwardLift: number;
  mass: number;
  occluded?: boolean;
}

export interface RadialBlastResult {
  impulse: { x: number; y: number; z: number };
  angularImpulse: { x: number; y: number; z: number };
  falloff: number;
  distance: number;
}

export function isBlastOccludedByCover(
  blastCenter: { x: number; y: number; z: number },
  targetPos: { x: number; y: number; z: number },
  covers: readonly CoverObject[],
  ignoreCoverId?: string
): boolean {
  const dx = targetPos.x - blastCenter.x;
  const dz = targetPos.z - blastCenter.z;
  const segLenSq = dx * dx + dz * dz;
  if (segLenSq < 0.25) return false;

  for (const c of covers) {
    if (c.destroyed || c.id === ignoreCoverId) continue;
    const cx = c.x - blastCenter.x;
    const cz = c.z - blastCenter.z;
    const t = Math.max(0, Math.min(1, (cx * dx + cz * dz) / segLenSq));
    if (t <= 0.08 || t >= 0.92) continue;
    const closestX = blastCenter.x + dx * t;
    const closestZ = blastCenter.z + dz * t;
    const perpDist = Math.hypot(c.x - closestX, c.z - closestZ);
    if (perpDist <= c.radius * 0.9) {
      return true;
    }
  }
  return false;
}

export function computeRadialBlastImpulse(
  input: RadialBlastInput,
  jitter: { rx: number; ry: number; rz: number } = { rx: 0.4, ry: -0.3, rz: 0.5 }
): RadialBlastResult {
  const dx = input.targetPos.x - input.blastCenter.x;
  const dy = input.targetPos.y - input.blastCenter.y;
  const dz = input.targetPos.z - input.blastCenter.z;
  const dist = Math.hypot(dx, dy, dz);
  const safeRadius = Math.max(1.0, input.blastRadius);

  if (dist > safeRadius) {
    return {
      impulse: { x: 0, y: 0, z: 0 },
      angularImpulse: { x: 0, y: 0, z: 0 },
      falloff: 0,
      distance: dist,
    };
  }

  const rawFalloff = Math.max(0, 1 - dist / safeRadius);
  const falloff = Math.pow(rawFalloff, 1.35) * (input.occluded ? 0.45 : 1.0);
  const invLen = dist > 0.05 ? 1 / dist : 0;
  const dirX = dist > 0.05 ? dx * invLen : jitter.rx * 0.35;
  const dirY = dist > 0.05 ? Math.max(0.2, dy * invLen) : 0.9;
  const dirZ = dist > 0.05 ? dz * invLen : jitter.rz * 0.35;

  const massScale = Math.max(0.5, Math.sqrt(Math.max(0.2, input.mass)));
  const mag = input.baseImpulse * falloff * massScale;

  return {
    impulse: {
      x: dirX * mag,
      y: (dirY + input.upwardLift * (0.4 + 0.6 * falloff)) * mag * 0.72,
      z: dirZ * mag,
    },
    angularImpulse: {
      x: jitter.rx * mag * 0.38,
      y: jitter.ry * mag * 0.38,
      z: jitter.rz * mag * 0.38,
    },
    falloff,
    distance: dist,
  };
}

export function applyVectorImpulseSafe(
  target: {
    applyImpulse: (impulse: Vector3, location: Vector3) => void;
    applyAngularImpulse: (angularImpulse: Vector3) => void;
  },
  location: Vector3,
  result: RadialBlastResult
): void {
  if (result.falloff <= 0.001) return;
  target.applyImpulse(
    new Vector3(result.impulse.x, result.impulse.y, result.impulse.z),
    location
  );
  target.applyAngularImpulse(
    new Vector3(result.angularImpulse.x, result.angularImpulse.y, result.angularImpulse.z)
  );
}
