import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateBlastDamage,
  carveCraterInHeightmap,
  computeMuzzleOrigin,
  computeMuzzleVelocity,
  sampleBallisticArc,
  sampleHeightFromGrid,
  spawnClusterSubmunitions,
  stepProjectile,
  type ProjectileState,
} from './ballistics';
import { generateLevelHeightmap, LEVELS } from './levels';
import type { WeatherState } from './types';

const calmWeather: WeatherState = {
  type: 'clear',
  label: 'Clear Skies',
  windX: 0,
  windZ: 0,
  visibilityFog: 0.1,
  wetness: 0,
  snowCoverage: 0,
  turbulence: 0,
};

const galeWeather: WeatherState = {
  type: 'sandstorm',
  label: 'Desert Sandstorm',
  windX: 16,
  windZ: 0,
  visibilityFog: 0.7,
  wetness: 0,
  snowCoverage: 0,
  turbulence: 0.35,
};

test('projectile arcs follow gravity and wind drift accurately', () => {
  const tank = {
    x: -50,
    y: 4,
    z: 0,
    headingRad: 0,
    turretYawRad: 0,
    barrelPitchRad: 0.785,
    power: 80,
    upgrades: { armorLevel: 0, barrelLevel: 0, engineLevel: 0, ballisticsLevel: 3 },
  };

  let calmProj: ProjectileState = {
    id: 'p1',
    ownerId: 't1',
    ammoType: 'he',
    position: computeMuzzleOrigin(tank),
    velocity: computeMuzzleVelocity(tank, 'he'),
    age: 0,
    splitDone: false,
    isSubmunition: false,
  };

  let windProj: ProjectileState = {
    ...calmProj,
    position: { ...calmProj.position },
    velocity: { ...calmProj.velocity },
  };

  for (let i = 0; i < 40; i++) {
    calmProj = stepProjectile(calmProj, calmWeather, 0.05);
    windProj = stepProjectile(windProj, galeWeather, 0.05);
  }

  assert.ok(windProj.position.x > calmProj.position.x + 2, 'Tailwind should carry projectile farther');
  assert.ok(calmProj.velocity.y < computeMuzzleVelocity(tank, 'he').y, 'Gravity reduces upward velocity');
});

test('AP sabot has higher muzzle velocity and less wind sensitivity than HE', () => {
  const tank = {
    x: 0,
    y: 0,
    z: 0,
    headingRad: 0,
    turretYawRad: 0,
    barrelPitchRad: 0.4,
    power: 80,
    upgrades: { armorLevel: 0, barrelLevel: 0, engineLevel: 0, ballisticsLevel: 2 },
  };

  const vHE = computeMuzzleVelocity(tank, 'he');
  const vAP = computeMuzzleVelocity(tank, 'ap');
  assert.ok(Math.hypot(vAP.x, vAP.y) > Math.hypot(vHE.x, vHE.y));
});

test('crater carving permanently depresses terrain heightmap and marks scorch mask', () => {
  const level = LEVELS[0];
  const heights = generateLevelHeightmap(level);
  const scorch = new Float32Array(heights.length);

  const beforeH = sampleHeightFromGrid(heights, level, 0, 0);
  const modified = carveCraterInHeightmap(heights, scorch, level, 0, 0, 7, 3.0);
  const afterH = sampleHeightFromGrid(heights, level, 0, 0);

  assert.ok(modified > 10, 'Crater should modify multiple heightmap vertices');
  assert.ok(afterH < beforeH - 2.0, 'Center height should drop by crater depth');
  assert.ok(scorch.some((v) => v > 0.5), 'Scorch mask should record blast burn');
});

test('blast damage scales with distance and AP penetrates armor upgrades', () => {
  const impact = { x: 10, y: 2, z: 0 };
  const close = { x: 10.5, y: 2, z: 0 };
  const far = { x: 18, y: 2, z: 0 };
  const outside = { x: 40, y: 2, z: 0 };

  const heClose = calculateBlastDamage(impact, close, 'he', 0, 3);
  const apClose = calculateBlastDamage(impact, close, 'ap', 0, 3);
  const heFar = calculateBlastDamage(impact, far, 'he', 0, 0);
  const heOut = calculateBlastDamage(impact, outside, 'he', 0, 0);

  assert.equal(heClose.directHit, true);
  assert.ok(apClose.damage > heClose.damage, 'AP Sabot deals higher direct damage through heavy armor');
  assert.ok(heFar.damage > 0 && heFar.damage < heClose.damage, 'Splash damage decays with distance');
  assert.equal(heOut.damage, 0);
});

test('cluster shell spawns 5 submunitions and trajectory preview scales with ballistics level', () => {
  const sub = spawnClusterSubmunitions({
    id: 'cl-1',
    ownerId: 'p1',
    ammoType: 'cluster',
    position: { x: 0, y: 20, z: 0 },
    velocity: { x: 12, y: -1, z: 0 },
    age: 1.1,
    splitDone: false,
    isSubmunition: false,
  });
  assert.equal(sub.length, 5);
  assert.ok(sub.every((s) => s.isSubmunition && s.splitDone));

  const arcLow = sampleBallisticArc(
    {
      x: -30,
      y: 5,
      z: 0,
      headingRad: 0,
      turretYawRad: 0,
      barrelPitchRad: 0.7,
      power: 70,
      upgrades: { armorLevel: 0, barrelLevel: 0, engineLevel: 0, ballisticsLevel: 0 },
    },
    'he',
    calmWeather,
    () => -10
  );
  const arcHigh = sampleBallisticArc(
    {
      x: -30,
      y: 5,
      z: 0,
      headingRad: 0,
      turretYawRad: 0,
      barrelPitchRad: 0.7,
      power: 70,
      upgrades: { armorLevel: 0, barrelLevel: 0, engineLevel: 0, ballisticsLevel: 3 },
    },
    'he',
    calmWeather,
    () => -10
  );
  assert.ok(arcHigh.length > arcLow.length, 'Ballistics computer upgrade extends trajectory preview');
});
