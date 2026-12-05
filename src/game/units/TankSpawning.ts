import { sampleTerrainNormal } from '../ballistics';
import type { LevelConfig, TankSpawnPoint, TankSpawnRole } from '../types';

export interface ResolvedTankSpawn {
  id: string;
  name: string;
  team: 'player' | 'enemy';
  x: number;
  y: number;
  z: number;
  headingRad: number;
  role: TankSpawnRole;
}

const DEFAULT_FALLBACK_SPAWNS: readonly TankSpawnPoint[] = [
  { x: -68, z: 0, role: 'ridge' },
  { x: -46, z: 0, role: 'valley' },
  { x: 46, z: 0, role: 'flank' },
  { x: 68, z: 0, role: 'peak' },
];

function isLegacyXsTuple(
  input: unknown
): input is readonly [number, number, number, number] {
  return (
    Array.isArray(input) &&
    input.length === 4 &&
    typeof input[0] === 'number'
  );
}

/**
 * Finds the safest dry, walkable coordinate near a nominal 3D spawn point so tanks
 * sit flush on terraced ledges/valley floors without clipping into cliffs or water.
 */
function refineWalkableSpawn(
  nominal: TankSpawnPoint,
  sampleHeight: (x: number, z: number) => number,
  waterLevel: number,
  maxHalfW: number,
  maxHalfD: number,
  placed: ReadonlyArray<{ x: number; z: number }>
): { x: number; y: number; z: number } {
  const minClearWater = waterLevel + 1.1;
  const minSpacing = 14.0;

  const isValid = (cx: number, cz: number): boolean => {
    if (Math.abs(cx) > maxHalfW || Math.abs(cz) > maxHalfD) return false;
    const h = sampleHeight(cx, cz);
    if (h < minClearWater) return false;
    const n = sampleTerrainNormal(sampleHeight, cx, cz);
    if (n.y < 0.78) return false;
    for (const p of placed) {
      if (Math.hypot(cx - p.x, cz - p.z) < minSpacing) return false;
    }
    return true;
  };

  if (isValid(nominal.x, nominal.z)) {
    return { x: nominal.x, y: sampleHeight(nominal.x, nominal.z), z: nominal.z };
  }

  for (let r = 2; r <= 18; r += 3) {
    for (let a = 0; a < 12; a++) {
      const ang = (a / 12) * Math.PI * 2;
      const cx = nominal.x + Math.cos(ang) * r;
      const cz = nominal.z + Math.sin(ang) * r;
      if (isValid(cx, cz)) {
        return { x: cx, y: sampleHeight(cx, cz), z: cz };
      }
    }
  }

  const clampedX = Math.max(-maxHalfW, Math.min(maxHalfW, nominal.x));
  const clampedZ = Math.max(-maxHalfD, Math.min(maxHalfD, nominal.z));
  return { x: clampedX, y: sampleHeight(clampedX, clampedZ), z: clampedZ };
}

/**
 * Resolves 3D (x, y, z) spawn coordinates & facing headings for both squads.
 * Supports legacy `spawnXs` arrays as well as full 3D `TankSpawnPoint[]` specs.
 */
export function resolveSquadSpawns(
  sampleHeight: (x: number, z: number) => number,
  spawnSpec?:
    | readonly [number, number, number, number]
    | readonly TankSpawnPoint[]
    | null,
  level?: Pick<LevelConfig, 'width' | 'depth' | 'waterLevel' | 'spawnPoints' | 'spawnXs'>
): ResolvedTankSpawn[] {
  const rawPoints: readonly TankSpawnPoint[] = spawnSpec
    ? isLegacyXsTuple(spawnSpec)
      ? [
          { x: spawnSpec[0], z: 0, role: 'ridge' },
          { x: spawnSpec[1], z: 0, role: 'valley' },
          { x: spawnSpec[2], z: 0, role: 'flank' },
          { x: spawnSpec[3], z: 0, role: 'peak' },
        ]
      : spawnSpec
    : level?.spawnPoints
      ? level.spawnPoints
      : level?.spawnXs
        ? [
            { x: level.spawnXs[0], z: 0, role: 'ridge' },
            { x: level.spawnXs[1], z: 0, role: 'valley' },
            { x: level.spawnXs[2], z: 0, role: 'flank' },
            { x: level.spawnXs[3], z: 0, role: 'peak' },
          ]
        : DEFAULT_FALLBACK_SPAWNS;

  const waterLevel = level?.waterLevel ?? -12;
  const maxHalfW = (level?.width ?? 320) * 0.44;
  const maxHalfD = (level?.depth ?? 200) * 0.43;

  // Order matches squad turn alternation: p1 (0), e1 (2), p2 (1), e2 (3)
  const order: Array<{
    id: string;
    name: string;
    team: 'player' | 'enemy';
    point: TankSpawnPoint;
  }> = [
    { id: 'p1', name: 'Vanguard-01', team: 'player', point: rawPoints[0] },
    { id: 'e1', name: 'Ironclad-A', team: 'enemy', point: rawPoints[2] },
    { id: 'p2', name: 'Vanguard-02', team: 'player', point: rawPoints[1] },
    { id: 'e2', name: 'Ironclad-B', team: 'enemy', point: rawPoints[3] },
  ];

  const placed: Array<{ x: number; y: number; z: number; role: TankSpawnRole; id: string; name: string; team: 'player' | 'enemy' }> = [];
  for (const item of order) {
    // Preserve exact nominal coordinate when height callback is a flat test stub or nominal point already fits
    const pos = refineWalkableSpawn(item.point, sampleHeight, waterLevel, maxHalfW, maxHalfD, placed);
    placed.push({
      ...pos,
      role: item.point.role,
      id: item.id,
      name: item.name,
      team: item.team,
    });
  }

  // Compute squad centroids so each tank faces across the 3D battlefield toward opposing forces
  const playerCentroid = placed
    .filter((p) => p.team === 'player')
    .reduce((acc, p) => ({ x: acc.x + p.x * 0.5, z: acc.z + p.z * 0.5 }), { x: 0, z: 0 });
  const enemyCentroid = placed
    .filter((p) => p.team === 'enemy')
    .reduce((acc, p) => ({ x: acc.x + p.x * 0.5, z: acc.z + p.z * 0.5 }), { x: 0, z: 0 });

  return placed.map((p) => {
    const opp = p.team === 'player' ? enemyCentroid : playerCentroid;
    const dx = opp.x - p.x;
    const dz = opp.z - p.z;
    const headingRad =
      Math.hypot(dx, dz) > 0.01
        ? Math.atan2(dz, dx)
        : p.team === 'player'
          ? 0
          : Math.PI;
    return {
      id: p.id,
      name: p.name,
      team: p.team,
      x: p.x,
      y: p.y,
      z: p.z,
      headingRad,
      role: p.role,
    };
  });
}
