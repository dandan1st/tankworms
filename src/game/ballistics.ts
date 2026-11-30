import {
  AMMO_SPECS,
  type AmmoType,
  type LevelConfig,
  type TankState,
  type WeatherState,
} from './types';

export const GRAVITY = 19.6; // Snappy arcade-realistic artillery gravity (m/s^2)
export const BASE_MUZZLE_SPEED = 48.0; // Base speed at 100% power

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
  const spreadOffsets = [-7.5, -3.8, 0, 3.8, 7.5];
  return spreadOffsets.map((dvx, idx) => ({
    id: `${parent.id}-sub-${idx}`,
    ownerId: parent.ownerId,
    ammoType: 'cluster',
    position: { ...parent.position },
    velocity: {
      x: parent.velocity.x + dvx,
      y: Math.min(parent.velocity.y, -2.5) - Math.abs(dvx) * 0.25,
      z: parent.velocity.z + (idx - 2) * 1.1,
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
        heights[idx] = Math.max(-16, heights[idx] - carve);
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
