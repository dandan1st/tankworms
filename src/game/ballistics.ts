import {
  AMMO_SPECS,
  type AmmoType,
  type LevelConfig,
  type TankState,
  type WeatherState,
} from './types';

export const GRAVITY = 19.6; // Snappy arcade-realistic artillery gravity (m/s^2)
export const BASE_MUZZLE_SPEED = 56.0; // Base speed at 100% power for wide multi-level 3D arenas

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface ProjectileState {
  id: string;
  ownerId: string;
  ammoType: AmmoType;
  position: Vec3;
  velocity: Vec3;
  age: number;
  splitDone: boolean;
  isSubmunition: boolean;
}

export function computeMuzzleVelocity(
  tank: Pick<TankState, 'headingRad' | 'turretYawRad' | 'barrelPitchRad' | 'power' | 'upgrades'>,
  ammoType: AmmoType
): Vec3 {
  const spec = AMMO_SPECS[ammoType];
  const barrelBonus = 1 + tank.upgrades.barrelLevel * 0.06;
  const speed =
    BASE_MUZZLE_SPEED * (0.28 + 0.72 * (tank.power / 100)) * spec.muzzleSpeedScale * barrelBonus;

  const worldYaw = tank.headingRad + tank.turretYawRad;
  const cosPitch = Math.cos(tank.barrelPitchRad);
  const sinPitch = Math.sin(tank.barrelPitchRad);

  return {
    x: Math.cos(worldYaw) * cosPitch * speed,
    y: sinPitch * speed,
    z: Math.sin(worldYaw) * cosPitch * speed,
  };
}

export function computeMuzzleOrigin(
  tank: Pick<TankState, 'x' | 'y' | 'z' | 'headingRad' | 'turretYawRad' | 'barrelPitchRad'>
): Vec3 {
  const worldYaw = tank.headingRad + tank.turretYawRad;
  const barrelLen = 3.6;
  const turretHeight = 1.65;
  const cosPitch = Math.cos(tank.barrelPitchRad);
  const sinPitch = Math.sin(tank.barrelPitchRad);

  return {
    x: tank.x + Math.cos(worldYaw) * cosPitch * barrelLen,
    y: tank.y + turretHeight + sinPitch * barrelLen,
    z: tank.z + Math.sin(worldYaw) * cosPitch * barrelLen,
  };
}

export function stepProjectile(
  proj: ProjectileState,
  weather: WeatherState,
  dt: number
): ProjectileState {
  const spec = AMMO_SPECS[proj.ammoType];
  const windAccelX = weather.windX * 0.55 * spec.windSensitivity;
  const windAccelZ = weather.windZ * 0.45 * spec.windSensitivity;

  // Mild quadratic air drag
  const drag = 0.012 * spec.windSensitivity;
  const vx = proj.velocity.x + (windAccelX - proj.velocity.x * drag) * dt;
  const vy = proj.velocity.y - (GRAVITY + proj.velocity.y * drag) * dt;
  const vz = proj.velocity.z + (windAccelZ - proj.velocity.z * drag) * dt;

  return {
    ...proj,
    position: {
      x: proj.position.x + vx * dt,
      y: proj.position.y + vy * dt,
      z: proj.position.z + vz * dt,
    },
    velocity: { x: vx, y: vy, z: vz },
    age: proj.age + dt,
  };
}

export function sampleBallisticArc(
  tank: Pick<
    TankState,
    'x' | 'y' | 'z' | 'headingRad' | 'turretYawRad' | 'barrelPitchRad' | 'power' | 'upgrades'
  >,
  ammoType: AmmoType,
  weather: WeatherState,
  sampleHeight: (x: number, z: number) => number,
  maxSteps = 44
): Vec3[] {
  // Ballistics computer upgrade increases how far the dotted trajectory arc extends
  const stepBudget = Math.min(maxSteps, 16 + tank.upgrades.ballisticsLevel * 9);
  const dt = 0.085;
  let sim: ProjectileState = {
    id: 'preview',
    ownerId: 'preview',
    ammoType,
    position: computeMuzzleOrigin(tank),
    velocity: computeMuzzleVelocity(tank, ammoType),
    age: 0,
    splitDone: false,
    isSubmunition: false,
  };

  const points: Vec3[] = [{ ...sim.position }];
  for (let i = 0; i < stepBudget; i++) {
    sim = stepProjectile(sim, weather, dt);
    points.push({ ...sim.position });
    if (sim.position.y <= sampleHeight(sim.position.x, sim.position.z)) {
      break;
    }
  }
  return points;
}

export function spawnClusterSubmunitions(parent: ProjectileState): ProjectileState[] {
  const horiz = Math.hypot(parent.velocity.x, parent.velocity.z) || 1;
  const fwdX = parent.velocity.x / horiz;
  const fwdZ = parent.velocity.z / horiz;
  const rightX = -fwdZ;
  const rightZ = fwdX;

  const offsets: Array<[number, number]> = [
    [0, 0],
    [-6.2, -3.4],
    [6.2, -3.4],
    [-3.6, 5.8],
    [3.6, 5.8],
  ];

  return offsets.map(([dFwd, dSide], idx) => ({
    id: `${parent.id}-sub-${idx}`,
    ownerId: parent.ownerId,
    ammoType: 'cluster',
    position: { ...parent.position },
    velocity: {
      x: parent.velocity.x + fwdX * dFwd + rightX * dSide,
      y: Math.min(parent.velocity.y, -2.5) - Math.hypot(dFwd, dSide) * 0.2,
      z: parent.velocity.z + fwdZ * dFwd + rightZ * dSide,
    },
    age: 0,
    splitDone: true,
    isSubmunition: true,
  }));
}

export function sampleHeightFromGrid(
  heights: Float32Array,
  level: Pick<LevelConfig, 'width' | 'depth' | 'gridX' | 'gridZ'>,
  worldX: number,
  worldZ: number
): number {
  const cols = level.gridX + 1;
  const u = Math.max(0, Math.min(1, worldX / level.width + 0.5)) * level.gridX;
  const v = Math.max(0, Math.min(1, worldZ / level.depth + 0.5)) * level.gridZ;

  const x0 = Math.floor(u);
  const z0 = Math.floor(v);
  const x1 = Math.min(level.gridX, x0 + 1);
  const z1 = Math.min(level.gridZ, z0 + 1);

  const tx = u - x0;
  const tz = v - z0;

  const h00 = heights[z0 * cols + x0];
  const h10 = heights[z0 * cols + x1];
  const h01 = heights[z1 * cols + x0];
  const h11 = heights[z1 * cols + x1];

  const h0 = h00 + (h10 - h00) * tx;
  const h1 = h01 + (h11 - h01) * tx;
  return h0 + (h1 - h0) * tz;
}

export function sampleTerrainNormal(
  sampleHeight: (x: number, z: number) => number,
  x: number,
  z: number
): Vec3 {
  const eps = 0.85;
  const hL = sampleHeight(x - eps, z);
  const hR = sampleHeight(x + eps, z);
  const hD = sampleHeight(x, z - eps);
  const hU = sampleHeight(x, z + eps);

  const nx = hL - hR;
  const ny = 2 * eps;
  const nz = hD - hU;
  const len = Math.hypot(nx, ny, nz) || 1;
  return { x: nx / len, y: ny / len, z: nz / len };
}

export function carveCraterInHeightmap(
  heights: Float32Array,
  scorchMask: Float32Array | null,
  level: Pick<LevelConfig, 'width' | 'depth' | 'gridX' | 'gridZ'>,
  impactX: number,
  impactZ: number,
  radius: number,
  depth: number
): number {
  const cols = level.gridX + 1;
  const minX = Math.max(0, Math.floor(((impactX - radius * 1.35) / level.width + 0.5) * level.gridX));
  const maxX = Math.min(level.gridX, Math.ceil(((impactX + radius * 1.35) / level.width + 0.5) * level.gridX));
  const minZ = Math.max(0, Math.floor(((impactZ - radius * 1.35) / level.depth + 0.5) * level.gridZ));
  const maxZ = Math.min(level.gridZ, Math.ceil(((impactZ + radius * 1.35) / level.depth + 0.5) * level.gridZ));

  let verticesModified = 0;
  for (let rz = minZ; rz <= maxZ; rz++) {
    const vz = (rz / level.gridZ - 0.5) * level.depth;
    for (let cx = minX; cx <= maxX; cx++) {
      const vx = (cx / level.gridX - 0.5) * level.width;
      const dist = Math.hypot(vx - impactX, vz - impactZ);
      const idx = rz * cols + cx;

      if (dist < radius) {
        const norm = dist / radius;
        // Parabolic bowl + subtle raised crater rim near norm ~ 0.88..1.15
        const carve = Math.cos(norm * Math.PI * 0.5) * depth;
        heights[idx] = Math.max(-22, heights[idx] - carve);
        if (scorchMask) {
          scorchMask[idx] = Math.min(1, scorchMask[idx] + (1 - norm * 0.7) * 0.92);
        }
        verticesModified++;
      } else if (dist < radius * 1.25) {
        const rimT = (dist - radius) / (radius * 0.25);
        const rimLift = Math.sin(rimT * Math.PI) * depth * 0.14;
        heights[idx] += rimLift;
        if (scorchMask) {
          scorchMask[idx] = Math.min(1, scorchMask[idx] + (1 - rimT) * 0.35);
        }
      }
    }
  }
  return verticesModified;
}

export interface TerrainRegionBounds {
  minCx: number;
  maxCx: number;
  minRz: number;
  maxRz: number;
  cols: number;
  rows: number;
}

/**
 * Computes clamped vertex-grid bounds covering a circular crater plus a border ring
 * so local position, normal, and vertex-color updates match full-mesh recomputation.
 */
export function computeTerrainRegionBounds(
  level: Pick<LevelConfig, 'width' | 'depth' | 'gridX' | 'gridZ'>,
  cx: number,
  cz: number,
  radius: number,
  borderCells = 2
): TerrainRegionBounds {
  const pad = radius * 1.35 + 1.5;
  const minCx = Math.max(
    0,
    Math.floor(((cx - pad) / level.width + 0.5) * level.gridX) - borderCells
  );
  const maxCx = Math.min(
    level.gridX,
    Math.ceil(((cx + pad) / level.width + 0.5) * level.gridX) + borderCells
  );
  const minRz = Math.max(
    0,
    Math.floor(((cz - pad) / level.depth + 0.5) * level.gridZ) - borderCells
  );
  const maxRz = Math.min(
    level.gridZ,
    Math.ceil(((cz + pad) / level.depth + 0.5) * level.gridZ) + borderCells
  );
  return {
    minCx,
    maxCx,
    minRz,
    maxRz,
    cols: level.gridX + 1,
    rows: level.gridZ + 1,
  };
}

/**
 * Incrementally updates cached position Y values and smooth area-weighted vertex normals
 * strictly within `bounds`, avoiding full-mesh allocations and VertexData.ComputeNormals.
 */
export function updateTerrainRegionPositionsAndNormals(
  heights: Float32Array,
  positions: Float32Array,
  normals: Float32Array,
  level: Pick<LevelConfig, 'gridX' | 'gridZ'>,
  bounds: TerrainRegionBounds
): void {
  const { minCx, maxCx, minRz, maxRz, cols } = bounds;
  const posMinRz = Math.max(0, minRz - 1);
  const posMaxRz = Math.min(level.gridZ, maxRz + 1);
  const posMinCx = Math.max(0, minCx - 1);
  const posMaxCx = Math.min(level.gridX, maxCx + 1);

  for (let rz = posMinRz; rz <= posMaxRz; rz++) {
    const rowOff = rz * cols;
    for (let cx = posMinCx; cx <= posMaxCx; cx++) {
      const idx = rowOff + cx;
      positions[idx * 3 + 1] = heights[idx];
    }
  }

  // Clear normals inside target region before accumulating adjacent triangle face normals
  for (let rz = minRz; rz <= maxRz; rz++) {
    const rowOff = rz * cols;
    for (let cx = minCx; cx <= maxCx; cx++) {
      const o = (rowOff + cx) * 3;
      normals[o] = 0;
      normals[o + 1] = 0;
      normals[o + 2] = 0;
    }
  }

  const quadMinRz = Math.max(0, minRz - 1);
  const quadMaxRz = Math.min(level.gridZ - 1, maxRz);
  const quadMinCx = Math.max(0, minCx - 1);
  const quadMaxCx = Math.min(level.gridX - 1, maxCx);

  const addIfInBounds = (vIdx: number, nx: number, ny: number, nz: number) => {
    const vRz = Math.floor(vIdx / cols);
    const vCx = vIdx - vRz * cols;
    if (vCx >= minCx && vCx <= maxCx && vRz >= minRz && vRz <= maxRz) {
      const o = vIdx * 3;
      normals[o] += nx;
      normals[o + 1] += ny;
      normals[o + 2] += nz;
    }
  };

  for (let rz = quadMinRz; rz <= quadMaxRz; rz++) {
    for (let cx = quadMinCx; cx <= quadMaxCx; cx++) {
      const a = rz * cols + cx;
      const b = a + 1;
      const c = (rz + 1) * cols + cx;
      const d = c + 1;

      const ax = positions[a * 3];
      const ay = positions[a * 3 + 1];
      const az = positions[a * 3 + 2];
      const bx = positions[b * 3];
      const by = positions[b * 3 + 1];
      const bz = positions[b * 3 + 2];
      const cxp = positions[c * 3];
      const cyp = positions[c * 3 + 1];
      const czp = positions[c * 3 + 2];
      const dxp = positions[d * 3];
      const dyp = positions[d * 3 + 1];
      const dzp = positions[d * 3 + 2];

      // Triangle 1: (a, b, c) -> (a - b) x (c - b) matches Babylon VertexData.ComputeNormals
      const p12x = ax - bx;
      const p12y = ay - by;
      const p12z = az - bz;
      const p32x = cxp - bx;
      const p32y = cyp - by;
      const p32z = czp - bz;
      let n1x = p12y * p32z - p12z * p32y;
      let n1y = p12z * p32x - p12x * p32z;
      let n1z = p12x * p32y - p12y * p32x;
      const len1 = Math.hypot(n1x, n1y, n1z) || 1;
      n1x /= len1;
      n1y /= len1;
      n1z /= len1;
      addIfInBounds(a, n1x, n1y, n1z);
      addIfInBounds(b, n1x, n1y, n1z);
      addIfInBounds(c, n1x, n1y, n1z);

      // Triangle 2: (b, d, c) -> (b - d) x (c - d) matches Babylon VertexData.ComputeNormals
      const q12x = bx - dxp;
      const q12y = by - dyp;
      const q12z = bz - dzp;
      const q32x = cxp - dxp;
      const q32y = cyp - dyp;
      const q32z = czp - dzp;
      let n2x = q12y * q32z - q12z * q32y;
      let n2y = q12z * q32x - q12x * q32z;
      let n2z = q12x * q32y - q12y * q32x;
      const len2 = Math.hypot(n2x, n2y, n2z) || 1;
      n2x /= len2;
      n2y /= len2;
      n2z /= len2;
      addIfInBounds(b, n2x, n2y, n2z);
      addIfInBounds(d, n2x, n2y, n2z);
      addIfInBounds(c, n2x, n2y, n2z);
    }
  }

  for (let rz = minRz; rz <= maxRz; rz++) {
    const rowOff = rz * cols;
    for (let cx = minCx; cx <= maxCx; cx++) {
      const o = (rowOff + cx) * 3;
      const nx = normals[o];
      const ny = normals[o + 1];
      const nz = normals[o + 2];
      const len = Math.hypot(nx, ny, nz) || 1;
      normals[o] = nx / len;
      normals[o + 1] = ny / len;
      normals[o + 2] = nz / len;
    }
  }
}

export function calculateBlastDamage(
  impact: Vec3,
  targetPos: Vec3,
  ammoType: AmmoType,
  attackerBarrelLevel: number,
  defenderArmorLevel: number
): { damage: number; directHit: boolean } {
  const spec = AMMO_SPECS[ammoType];
  const dist = Math.hypot(targetPos.x - impact.x, targetPos.y - impact.y, targetPos.z - impact.z);
  if (dist > spec.blastRadius) {
    return { damage: 0, directHit: false };
  }
  const directHit = dist < 2.6;
  const falloff = directHit ? 1 : Math.pow(1 - dist / spec.blastRadius, 1.35);
  const attackerBonus = 1 + attackerBarrelLevel * 0.08;
  // Armor mitigation reduced by ammo armor penetration
  const rawMitigation = defenderArmorLevel * 0.1;
  const effectiveMitigation = rawMitigation * (1 - spec.armorPenetration);
  const rawDamage = spec.baseDamage * falloff * attackerBonus * (1 - effectiveMitigation);
  return {
    damage: Math.max(1, Math.round(rawDamage)),
    directHit,
  };
}
