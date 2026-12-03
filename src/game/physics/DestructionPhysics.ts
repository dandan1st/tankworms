import { Vector3 } from '@babylonjs/core';
import type { CoverObject, LevelConfig, TankState } from '../types';
import type { DebrisMaterialKind, DebrisPhysics } from './DebrisPhysics';
import type { HavokManager } from './HavokManager';

export function resolveCoverDebrisMaterial(
  kind: CoverObject['kind'],
  biome: LevelConfig['biome']
): DebrisMaterialKind {
  if (kind === 'bunker') return 'concrete';
  if (kind === 'sandbags') return 'sandbag';
  if (kind === 'crate') return 'wood';
  if (kind === 'tree') return biome === 'sand' ? 'wood' : 'foliage';
  return 'rock';
}

export class DestructionPhysics {
  private havok: HavokManager;
  private debris: DebrisPhysics;
  private destroyedIds = new Set<string>();

  constructor(havok: HavokManager, debris: DebrisPhysics) {
    this.havok = havok;
    this.debris = debris;
  }

  public resetLevel(): void {
    this.destroyedIds.clear();
    this.debris.clearAll();
  }

  public handleCoverDestroyed(params: {
    cover: CoverObject;
    blastOrigin: Vector3;
    blastRadius: number;
    biome: LevelConfig['biome'];
    covers: readonly CoverObject[];
  }): boolean {
    const { cover, blastOrigin, blastRadius, biome, covers } = params;
    const key = `cover:${cover.id}`;
    if (this.destroyedIds.has(key)) return false;
    this.destroyedIds.add(key);

    this.havok.removeCoverCollider(cover.id);

    const origin = new Vector3(cover.x, cover.y + cover.height * 0.45, cover.z);
    const matKind = resolveCoverDebrisMaterial(cover.kind, biome);

    if (cover.kind === 'tree') {
      this.debris.spawnFragments({
        origin,
        count: 6,
        blastCenter: blastOrigin,
        blastRadius: Math.max(blastRadius, 12),
        baseImpulse: 22,
        upwardLift: 1.0,
        spreadRadius: 1.2,
        materialKind: 'wood',
        scale: 1.15,
        priority: 2,
        covers,
        ignoreCoverId: cover.id,
      });
      this.debris.spawnFragments({
        origin: new Vector3(cover.x, cover.y + cover.height * 0.72, cover.z),
        count: 6,
        blastCenter: blastOrigin,
        blastRadius: Math.max(blastRadius, 12),
        baseImpulse: 18,
        upwardLift: 1.15,
        spreadRadius: 1.8,
        materialKind: 'foliage',
        scale: 1.05,
        priority: 1,
        covers,
        ignoreCoverId: cover.id,
      });
    } else if (cover.kind === 'crate') {
      this.debris.spawnFragments({
        origin,
        count: 10,
        blastCenter: blastOrigin,
        blastRadius: Math.max(blastRadius, 12),
        baseImpulse: 28,
        upwardLift: 1.1,
        spreadRadius: 1.1,
        materialKind: 'wood',
        scale: 1.0,
        priority: 2,
        covers,
        ignoreCoverId: cover.id,
      });
    } else {
      this.debris.spawnFragments({
        origin,
        count: cover.kind === 'bunker' ? 14 : 10,
        blastCenter: blastOrigin,
        blastRadius: Math.max(blastRadius, 14),
        baseImpulse: cover.kind === 'bunker' ? 32 : 24,
        upwardLift: 0.95,
        spreadRadius: Math.max(1.2, cover.radius * 0.65),
        materialKind: matKind,
        scale: cover.kind === 'bunker' ? 1.3 : 1.05,
        priority: 2,
        covers,
        ignoreCoverId: cover.id,
      });
    }

    return true;
  }

  public handleTankDestroyed(params: {
    tank: TankState;
    blastOrigin: Vector3;
    blastRadius: number;
    covers: readonly CoverObject[];
  }): boolean {
    const { tank, blastOrigin, blastRadius, covers } = params;
    const key = `tank:${tank.id}`;
    if (this.destroyedIds.has(key)) return false;
    this.destroyedIds.add(key);

    this.havok.removeTankShield(tank.id);

    const origin = new Vector3(tank.x, tank.y + 1.25, tank.z);
    this.debris.spawnFragments({
      origin,
      count: 14,
      blastCenter: blastOrigin,
      blastRadius: Math.max(blastRadius, 15),
      baseImpulse: 38,
      upwardLift: 1.25,
      spreadRadius: 1.6,
      materialKind: 'metal',
      scale: 1.28,
      priority: 3,
      covers,
    });

    return true;
  }
}
