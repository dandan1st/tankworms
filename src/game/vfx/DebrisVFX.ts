import { Vector3 } from '@babylonjs/core';
import type { DebrisMaterialKind, DebrisPhysics } from '../physics/DebrisPhysics';
import type { CoverObject, LevelConfig } from '../types';

export function resolveBiomeGroundDebrisMaterial(biome: LevelConfig['biome']): DebrisMaterialKind {
  if (biome === 'sand') return 'sandbag';
  if (biome === 'coastal') return 'rock';
  if (biome === 'snow') return 'rock';
  return 'dirt';
}

export class DebrisVFX {
  private debrisPhysics: DebrisPhysics;

  constructor(debrisPhysics: DebrisPhysics) {
    this.debrisPhysics = debrisPhysics;
  }

  public spawnCraterEjecta(params: {
    origin: Vector3;
    radius: number;
    biome: LevelConfig['biome'];
    intensity: number;
    covers?: readonly CoverObject[];
    isSubmunition?: boolean;
  }): void {
    const { origin, radius, biome, intensity, covers, isSubmunition = false } = params;
    const count = Math.max(3, Math.round((isSubmunition ? 5 : 10) * intensity));
    const matKind = resolveBiomeGroundDebrisMaterial(biome);

    this.debrisPhysics.spawnFragments({
      origin,
      count,
      blastCenter: origin,
      blastRadius: Math.max(8, radius),
      baseImpulse: 22 * intensity,
      upwardLift: 1.15,
      spreadRadius: Math.min(2.2, radius * 0.25),
      materialKind: matKind,
      scale: isSubmunition ? 0.78 : 1.05,
      priority: 1,
      covers,
    });
  }
}
