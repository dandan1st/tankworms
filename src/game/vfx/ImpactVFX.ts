import { Color3, Vector3 } from '@babylonjs/core';
import type { CoverObject } from '../types';
import type { DustVFX } from './DustVFX';
import type { ExplosionEnvContext } from './ExplosionVFX';
import type { ShockwaveVFX } from './ShockwaveVFX';
import type { SmokeVFX } from './SmokeVFX';
import type { SparkVFX } from './SparkVFX';

export type ImpactSurfaceKind =
  | 'tankArmor'
  | 'bunker'
  | 'sandbags'
  | 'crate'
  | 'tree'
  | 'rock'
  | 'ground'
  | 'water';

export function resolveCoverImpactSurface(kind: CoverObject['kind']): ImpactSurfaceKind {
  if (kind === 'bunker') return 'bunker';
  if (kind === 'sandbags') return 'sandbags';
  if (kind === 'crate') return 'crate';
  if (kind === 'tree') return 'tree';
  return 'rock';
}

export class ImpactVFX {
  private sparks: SparkVFX;
  private smoke: SmokeVFX;
  private dust: DustVFX;
  private shockwave: ShockwaveVFX;

  constructor(params: {
    sparks: SparkVFX;
    smoke: SmokeVFX;
    dust: DustVFX;
    shockwave: ShockwaveVFX;
  }) {
    this.sparks = params.sparks;
    this.smoke = params.smoke;
    this.dust = params.dust;
    this.shockwave = params.shockwave;
  }

  public spawnSurfaceHit(params: {
    surface: ImpactSurfaceKind;
    origin: Vector3;
    intensity?: number;
    env: ExplosionEnvContext;
  }): void {
    const { surface, origin, intensity = 1.0, env } = params;

    if (surface === 'tankArmor') {
      this.sparks.spawnArmorSparks(origin, Math.round(22 * intensity));
      this.smoke.spawnLightPuff(origin, 0.9 * intensity, env.windX, env.windZ, 6);
      this.shockwave.spawn({
        origin,
        maxRadius: 3.6 * intensity,
        color: new Color3(1.0, 0.85, 0.45),
        duration: 0.24,
        intensity: 0.85,
      });
      return;
    }

    if (surface === 'bunker' || surface === 'rock') {
      this.sparks.spawnArmorSparks(origin, Math.round(12 * intensity));
      this.dust.spawnDustPuff(origin, 'coastal', env.wetness, Math.round(10 * intensity));
      this.smoke.spawnLightPuff(origin, 1.25 * intensity, env.windX, env.windZ, 7);
      return;
    }

    if (surface === 'sandbags') {
      this.dust.spawnDustPuff(origin, 'sand', env.wetness, Math.round(14 * intensity));
      return;
    }

    if (surface === 'crate' || surface === 'tree') {
      this.sparks.spawnArmorSparks(origin, Math.round(8 * intensity));
      this.dust.spawnDustPuff(origin, env.biome, env.wetness, Math.round(8 * intensity));
      this.smoke.spawnLightPuff(origin, 1.0 * intensity, env.windX, env.windZ, 5);
      return;
    }

    if (surface === 'water') {
      this.dust.spawnWaterSplash(origin, 6 * intensity, env.windX, env.windZ);
      return;
    }

    // Ground impact dust kick
    this.dust.spawnDustPuff(origin, env.biome, env.wetness, Math.round(9 * intensity));
  }
}
