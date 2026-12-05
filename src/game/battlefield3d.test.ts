import test from 'node:test';
import assert from 'node:assert/strict';
import { sampleHeightFromGrid, sampleTerrainNormal } from './ballistics';
import {
  BattlefieldCameraController,
  computeSphericalCameraTransform,
} from './camera/BattlefieldCameraController';
import { detectTerrainOcclusionAlongRay } from './camera/TerrainVisibilityController';
import {
  generateLevelCover,
  generateLevelHeightmap,
  getLevelById,
  LEVELS,
} from './levels';
import {
  computeAIFiringSolution,
  createTankSquads,
  createWeatherForLevel,
} from './rules';
import { LIVERY_PRESETS } from './types';

test('all 8 levels feature wide/deep 3D multi-level terrain and safe 3D tank spawns', () => {
  assert.equal(LEVELS.length, 8);
  const upgrades = { armorLevel: 1, barrelLevel: 1, engineLevel: 1, ballisticsLevel: 1 };

  for (const level of LEVELS) {
    assert.ok(level.width >= 280, `${level.id} width should be wide (>= 280m)`);
    assert.ok(level.depth >= 180, `${level.id} depth should be deep (>= 180m)`);
    const vertCount = (level.gridX + 1) * (level.gridZ + 1);
    assert.ok(vertCount <= 65535, `${level.id} must fit Uint16Array index buffer`);

    const heights = generateLevelHeightmap(level);
    let minH = Infinity;
    let maxH = -Infinity;
    for (let i = 0; i < heights.length; i++) {
      assert.ok(Number.isFinite(heights[i]), `${level.id} height must be finite`);
      if (heights[i] < minH) minH = heights[i];
      if (heights[i] > maxH) maxH = heights[i];
    }
    assert.ok(
      maxH - minH >= 15,
      `${level.id} must have substantial multi-level relief (got ${(maxH - minH).toFixed(1)}m)`
    );

    const sampleH = (x: number, z: number) => sampleHeightFromGrid(heights, level, x, z);
    const tanks = createTankSquads(
      LIVERY_PRESETS[0],
      upgrades,
      sampleH,
      false,
      level.spawnPoints ?? level.spawnXs,
      level
    );
    assert.equal(tanks.length, 4);

    // Tanks must not be confined to Z=0 line and must sit safely on dry ground
    const zs = tanks.map((t) => t.z);
    const zSpan = Math.max(...zs) - Math.min(...zs);
    assert.ok(zSpan >= 30, `${level.id} tanks must spread across Z depth (span=${zSpan})`);

    for (let i = 0; i < tanks.length; i++) {
      const a = tanks[i];
      assert.ok(a.y >= level.waterLevel + 1.0, `${level.id} ${a.id} must be dry`);
      const n = sampleTerrainNormal(sampleH, a.x, a.z);
      assert.ok(n.y >= 0.75, `${level.id} ${a.id} spawn slope too steep (ny=${n.y})`);
      for (let j = i + 1; j < tanks.length; j++) {
        const b = tanks[j];
        assert.ok(
          Math.hypot(a.x - b.x, a.z - b.z) >= 14,
          `${level.id} ${a.id} & ${b.id} overlap too closely`
        );
      }
    }

    const covers = generateLevelCover(level, sampleH);
    assert.ok(covers.length >= 10, `${level.id} should populate 3D cover & scenery`);
  }
});

test('new deep desert canyons, deep highland valley, and caldera showcase strong elevation contrasts', () => {
  const canyons = getLevelById('redrock-canyons');
  assert.equal(canyons.biome, 'sand');
  const canyonHeights = generateLevelHeightmap(canyons);
  const sampleCanyon = (x: number, z: number) =>
    sampleHeightFromGrid(canyonHeights, canyons, x, z);

  // High mesa rims vs deep canyon floor
  const rimH = sampleCanyon(-102, -46);
  const gorgeH = sampleCanyon(0, 14);
  assert.ok(rimH - gorgeH >= 14, `Expected canyon wall relief >= 14m (rim=${rimH}, gorge=${gorgeH})`);

  const valley = getLevelById('ironbound-valley');
  assert.equal(valley.biome, 'grass');
  const valleyHeights = generateLevelHeightmap(valley);
  const sampleValley = (x: number, z: number) =>
    sampleHeightFromGrid(valleyHeights, valley, x, z);

  const floorH = sampleValley(0, 0);
  const peakH = sampleValley(-84, 54);
  assert.ok(peakH - floorH >= 15, `Expected valley wall relief >= 15m (peak=${peakH}, floor=${floorH})`);

  const caldera = getLevelById('obsidian-caldera');
  const calderaHeights = generateLevelHeightmap(caldera);
  const sampleCaldera = (x: number, z: number) =>
    sampleHeightFromGrid(calderaHeights, caldera, x, z);
  assert.ok(sampleCaldera(-84, -36) - sampleCaldera(0, 0) >= 10);
});

test('360-degree camera orbits freely around all quadrants while preventing terrain clipping', () => {
  const level = getLevelById('redrock-canyons');
  const steepRidge = (x: number, z: number) =>
    Math.hypot(x - 20, z - 20) < 18 ? 28 : 2;

  const angles = [0, Math.PI * 0.5, Math.PI, Math.PI * 1.5, Math.PI * 2.25];
  const camXs: number[] = [];
  const camZs: number[] = [];

  for (const yaw of angles) {
    const res = computeSphericalCameraTransform({
      focus: { x: 0, y: 4, z: 0 },
      yawRad: yaw,
      pitchRad: 0.25,
      distance: 40,
      level,
      sampleHeight: steepRidge,
    });
    camXs.push(res.position.x);
    camZs.push(res.position.z);
    assert.ok(
      res.position.y >= steepRidge(res.position.x, res.position.z) + 2.0,
      'Camera must stay above terrain at all orbit angles'
    );
  }

  // Must span both positive & negative X and Z quadrants across 360° orbit
  assert.ok(Math.max(...camXs) > 30 && Math.min(...camXs) < -30);
  assert.ok(Math.max(...camZs) > 30 && Math.min(...camZs) < -30);

  const ctrl = new BattlefieldCameraController();
  ctrl.orbitBy(600, -100);
  ctrl.zoomBy(-400);
  const state = ctrl.getState();
  assert.ok(Math.abs(state.yawRad) > Math.PI, 'Yaw orbits freely past +-180 degrees');
});

test('terrain sightline occlusion detector flags obstructing peaks and clears when orbited', () => {
  const mountainWall = (x: number, z: number) =>
    Math.abs(x) < 12 && Math.abs(z) < 20 ? 22 : 0;

  // Camera on -Z side looking through mountainWall toward tank on +Z side
  const blocked = detectTerrainOcclusionAlongRay(
    { x: 0, y: 12, z: -40 },
    { x: 0, y: 2, z: 40 },
    mountainWall
  );
  assert.equal(blocked.occluded, true);
  assert.ok(blocked.maxPenetrationMeters > 8);

  // Camera orbited around to +Z side looking cleanly at the tank without mountain in between
  const clear = detectTerrainOcclusionAlongRay(
    { x: 0, y: 18, z: 75 },
    { x: 0, y: 2, z: 40 },
    mountainWall
  );
  assert.equal(clear.occluded, false);
});

test('AI firing solver finds valid 3D high-elevation lob solutions over deep canyon walls', () => {
  const level = getLevelById('redrock-canyons');
  const heights = generateLevelHeightmap(level);
  const sampleH = (x: number, z: number) => sampleHeightFromGrid(heights, level, x, z);
  const tanks = createTankSquads(
    LIVERY_PRESETS[0],
    { armorLevel: 0, barrelLevel: 0, engineLevel: 0, ballisticsLevel: 1 },
    sampleH,
    false,
    level.spawnPoints,
    level
  );
  const weather = createWeatherForLevel(level, 1, () => 0.5);

  const solution = computeAIFiringSolution(
    tanks[1], // canyon/peak AI
    tanks,
    weather,
    [],
    sampleH,
    () => 0.5
  );

  assert.ok(solution.barrelPitchRad >= 0.15 && solution.barrelPitchRad <= 1.3);
  assert.ok(solution.power >= 25 && solution.power <= 100);
});
