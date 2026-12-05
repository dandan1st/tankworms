import { computeMuzzleOrigin, computeMuzzleVelocity, stepProjectile, type ProjectileState } from './ballistics';
import {
  AMMO_SPECS,
  LIVERY_PRESETS,
  type AmmoType,
  type LevelConfig,
  type SmokeZone,
  type TankLivery,
  type TankSpawnPoint,
  type TankState,
  type TankUpgrades,
  type WeatherState,
  type WeatherType,
} from './types';
import { resolveSquadSpawns } from './units/TankSpawning';

export function computeMaxHp(upgrades: TankUpgrades): number {
  return 100 + upgrades.armorLevel * 20;
}

export function computeMaxFuel(upgrades: TankUpgrades): number {
  return 100 + upgrades.engineLevel * 25;
}

export function createInitialAmmoStock(): Record<AmmoType, number> {
  return {
    he: AMMO_SPECS.he.initialStock,
    ap: AMMO_SPECS.ap.initialStock,
    cluster: AMMO_SPECS.cluster.initialStock,
    smoke: AMMO_SPECS.smoke.initialStock,
    airstrike: AMMO_SPECS.airstrike.initialStock,
  };
}

export function createTankSquads(
  playerLivery: TankLivery,
  playerUpgrades: TankUpgrades,
  sampleHeight: (x: number, z: number) => number,
  twoPlayerLocal = false,
  spawnSpec?:
    | readonly [number, number, number, number]
    | readonly TankSpawnPoint[],
  level?: Pick<LevelConfig, 'width' | 'depth' | 'waterLevel' | 'spawnPoints' | 'spawnXs'>
): TankState[] {
  const enemyLivery =
    LIVERY_PRESETS.find((l) => l.id !== playerLivery.id && l.id === 'crimson') ??
    LIVERY_PRESETS[4];
  const enemyUpgrades: TankUpgrades = {
    armorLevel: 1,
    barrelLevel: 1,
    engineLevel: 1,
    ballisticsLevel: 1,
  };

  const pMaxHp = computeMaxHp(playerUpgrades);
  const pMaxFuel = computeMaxFuel(playerUpgrades);
  const eMaxHp = computeMaxHp(enemyUpgrades);
  const eMaxFuel = computeMaxFuel(enemyUpgrades);

  const spawns = resolveSquadSpawns(sampleHeight, spawnSpec, level);

  return spawns.map((sp, idx) => {
    const isPlayer = sp.team === 'player';
    const livery = isPlayer
      ? idx === 2
        ? { ...playerLivery, name: `${playerLivery.name} II` }
        : playerLivery
      : enemyLivery;
    const upgrades = isPlayer ? { ...playerUpgrades } : { ...enemyUpgrades };
    const maxHp = isPlayer ? pMaxHp : eMaxHp;
    const maxFuel = isPlayer ? pMaxFuel : eMaxFuel;

    return {
      id: sp.id,
      name: sp.name,
      team: sp.team,
      isAI: isPlayer ? false : !twoPlayerLocal,
      x: sp.x,
      y: sp.y,
      z: sp.z,
      headingRad: sp.headingRad,
      turretYawRad: 0,
      barrelPitchRad: 0.58,
      power: 74,
      hp: maxHp,
      maxHp,
      fuel: maxFuel,
      maxFuel,
      alive: true,
      livery,
      upgrades,
      ammoStock: createInitialAmmoStock(),
      selectedAmmo: 'he',
      kills: 0,
      damageDealt: 0,
    };
  });
}

export function createWeatherForLevel(
  level: LevelConfig,
  turnNumber: number,
  randomFn: () => number = Math.random
): WeatherState {
  const pool = level.allowedWeathers;
  const type: WeatherType =
    turnNumber === 1
      ? level.defaultWeather
      : pool[Math.floor(randomFn() * pool.length) % pool.length];

  const windDir =
    level.waterBody === 'ocean' ? (randomFn() < 0.72 ? 1 : -1) : randomFn() < 0.5 ? -1 : 1;
  if (type === 'clear') {
    const speed =
      level.waterBody === 'ocean' ? 5.5 + randomFn() * 5.0 : 1.5 + randomFn() * 5.5;
    return {
      type,
      label: level.waterBody === 'ocean' ? 'Coastal Sea Breeze' : 'Clear Skies',
      windX: Number((windDir * speed).toFixed(1)),
      windZ: Number(((randomFn() - 0.5) * 2.0).toFixed(1)),
      visibilityFog: 0.1,
      wetness: level.biome === 'coastal' ? 0.35 : level.waterBody === 'ocean' ? 0.24 : 0.05,
      snowCoverage: level.biome === 'snow' ? 0.85 : 0.0,
      turbulence: 0.05,
    };
  }
  if (type === 'rain') {
    const speed = 5.5 + randomFn() * 7.5;
    return {
      type,
      label: 'Monsoon Squall',
      windX: Number((windDir * speed).toFixed(1)),
      windZ: Number(((randomFn() - 0.5) * 3.2).toFixed(1)),
      visibilityFog: 0.48,
      wetness: 0.92,
      snowCoverage: 0.0,
      turbulence: 0.22,
    };
  }
  if (type === 'sandstorm') {
    const speed = 8.5 + randomFn() * 8.5;
    return {
      type,
      label: 'Desert Sandstorm',
      windX: Number((windDir * speed).toFixed(1)),
      windZ: Number(((randomFn() - 0.5) * 4.0).toFixed(1)),
      visibilityFog: 0.72,
      wetness: 0.0,
      snowCoverage: 0.0,
      turbulence: 0.38,
    };
  }
  // Blizzard
  const speed = 9.0 + randomFn() * 8.5;
  return {
    type: 'blizzard',
    label: 'Arctic Blizzard',
    windX: Number((windDir * speed).toFixed(1)),
    windZ: Number(((randomFn() - 0.5) * 4.2).toFixed(1)),
    visibilityFog: 0.68,
    wetness: 0.25,
    snowCoverage: 1.0,
    turbulence: 0.35,
  };
}

export function getNextAliveTankId(tanks: TankState[], currentId: string): string | null {
  const alive = tanks.filter((t) => t.alive);
  if (alive.length === 0) return null;
  const idx = tanks.findIndex((t) => t.id === currentId);
  for (let offset = 1; offset <= tanks.length; offset++) {
    const candidate = tanks[(idx + offset) % tanks.length];
    if (candidate && candidate.alive) {
      return candidate.id;
    }
  }
  return alive[0].id;
}

export function checkWinnerTeam(tanks: TankState[]): 'player' | 'enemy' | null {
  const playerAlive = tanks.some((t) => t.team === 'player' && t.alive);
  const enemyAlive = tanks.some((t) => t.team === 'enemy' && t.alive);
  if (!enemyAlive && playerAlive) return 'player';
  if (!playerAlive && enemyAlive) return 'enemy';
  if (!playerAlive && !enemyAlive) return 'enemy';
  return null;
}

export function isPointInSmoke(x: number, z: number, smokeZones: SmokeZone[]): boolean {
  return smokeZones.some((s) => Math.hypot(x - s.x, z - s.z) <= s.radius);
}

export function computeAIFiringSolution(
  shooter: TankState,
  targets: TankState[],
  weather: WeatherState,
  smokeZones: SmokeZone[],
  sampleHeight: (x: number, z: number) => number,
  randomFn: () => number = Math.random
): {
  turretYawRad: number;
  barrelPitchRad: number;
  power: number;
  ammoType: AmmoType;
} {
  const aliveTargets = targets.filter((t) => t.alive && t.team !== shooter.team);
  if (aliveTargets.length === 0) {
    return {
      turretYawRad: 0,
      barrelPitchRad: 0.6,
      power: 65,
      ammoType: 'he',
    };
  }

  // Pick closest or lowest-HP target
  const target = aliveTargets.reduce((best, cur) => {
    const dBest = Math.hypot(best.x - shooter.x, best.z - shooter.z);
    const dCur = Math.hypot(cur.x - shooter.x, cur.z - shooter.z);
    return dCur + cur.hp * 0.25 < dBest + best.hp * 0.25 ? cur : best;
  }, aliveTargets[0]);

  const dx = target.x - shooter.x;
  const dz = target.z - shooter.z;
  const desiredWorldYaw = Math.atan2(dz, dx);
  let relYaw = desiredWorldYaw - shooter.headingRad;
  while (relYaw > Math.PI) relYaw -= Math.PI * 2;
  while (relYaw < -Math.PI) relYaw += Math.PI * 2;

  const horizDist = Math.hypot(dx, dz);

  // Choose ammo tactically
  let ammoType: AmmoType = 'he';
  if (shooter.ammoStock.airstrike > 0 && horizDist > 55 && randomFn() < 0.35) {
    ammoType = 'airstrike';
  } else if (shooter.ammoStock.ap > 0 && horizDist < 95 && Math.abs(target.y - shooter.y) < 10 && randomFn() < 0.45) {
    ammoType = 'ap';
  } else if (shooter.ammoStock.cluster > 0 && randomFn() < 0.32) {
    ammoType = 'cluster';
  }

  // Grid search pitch & power across flat & high-angle mortar lobs to clear cliffs/canyons
  let bestErr = Infinity;
  let bestPitch = 0.72;
  let bestPower = 78;

  const pitches = [0.34, 0.48, 0.62, 0.76, 0.9, 1.04, 1.18];
  const powers = [38, 50, 62, 74, 86, 98];

  for (const pitch of pitches) {
    for (const power of powers) {
      const candidateTank = {
        ...shooter,
        turretYawRad: relYaw,
        barrelPitchRad: pitch,
        power,
      };
      let sim: ProjectileState = {
        id: 'ai-sim',
        ownerId: shooter.id,
        ammoType,
        position: computeMuzzleOrigin(candidateTank),
        velocity: computeMuzzleVelocity(candidateTank, ammoType),
        age: 0,
        splitDone: false,
        isSubmunition: false,
      };

      for (let step = 0; step < 135; step++) {
        sim = stepProjectile(sim, weather, 0.08);
        const terrainY = sampleHeight(sim.position.x, sim.position.z);
        if (sim.position.y <= terrainY) {
          const err = Math.hypot(
            sim.position.x - target.x,
            (sim.position.y - target.y) * 0.65,
            sim.position.z - target.z
          );
          if (err < bestErr) {
            bestErr = err;
            bestPitch = pitch;
            bestPower = power;
          }
          break;
        }
      }
    }
  }

  // Smoke penalty & natural wind dispersion so AI feels fair and tactical
  const smokeCovered =
    isPointInSmoke(target.x, target.z, smokeZones) ||
    isPointInSmoke(shooter.x, shooter.z, smokeZones);
  const dispersionScale = smokeCovered ? 14 : 3.2;

  return {
    turretYawRad: relYaw + (randomFn() - 0.5) * (smokeCovered ? 0.25 : 0.04),
    barrelPitchRad: Math.max(0.15, Math.min(1.3, bestPitch + (randomFn() - 0.5) * 0.08)),
    power: Math.max(25, Math.min(100, bestPower + (randomFn() - 0.5) * dispersionScale)),
    ammoType,
  };
}
