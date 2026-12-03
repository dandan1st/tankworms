import test from 'node:test';
import assert from 'node:assert/strict';
import { NullEngine, Scene } from '@babylonjs/core';
import {
  buildWaterGeometryData,
  scanWaterBasinBounds,
} from './WaterGeometry';
import {
  computeWavesFromWind,
  DEFAULT_WATER_PARAMS,
  inferWaterBodyKind,
  normalizeWaterPresetId,
  WATER_BODY_SCALES,
  WATER_PRESETS,
} from './WaterPresets';
import { fillGerstnerWaves, WaterSystem } from './WaterSystem';

test('WaterPresets: provides Calm, Open sea, Storm, and Sunset presets matching WATER.html parameters', () => {
  assert.equal(normalizeWaterPresetId('Calm'), 'calm');
  assert.equal(normalizeWaterPresetId('Open sea'), 'open-sea');
  assert.equal(normalizeWaterPresetId('Storm'), 'storm');
  assert.equal(normalizeWaterPresetId('stormy'), 'storm');
  assert.equal(normalizeWaterPresetId('Sunset'), 'sunset');

  assert.equal(WATER_PRESETS.calm.windSpeed, 3);
  assert.equal(WATER_PRESETS.calm.cloudCover, 0.15);
  assert.equal(WATER_PRESETS.storm.windSpeed, 21);
  assert.equal(WATER_PRESETS.storm.rain, 0.8);
  assert.equal(WATER_PRESETS.sunset.sunElevationDeg, 3.5);
  assert.equal(DEFAULT_WATER_PARAMS.windSpeed, 10);
});

test('computeWavesFromWind: scales waveHeight, wavelength, chop, foam, and ripple from wind and rain', () => {
  const calm = computeWavesFromWind(3, 0);
  const openSea = computeWavesFromWind(10, 0);
  const storm = computeWavesFromWind(21, 0.8);

  assert.ok(calm.waveHeight < openSea.waveHeight);
  assert.ok(openSea.waveHeight < storm.waveHeight);
  assert.ok(calm.wavelength < openSea.wavelength);
  assert.ok(openSea.wavelength < storm.wavelength);
  assert.ok(calm.chop < openSea.chop);
  assert.ok(openSea.chop <= storm.chop);
  assert.equal(calm.foam, 0);
  assert.ok(openSea.foam > 0.3 && openSea.foam < storm.foam);
  assert.equal(storm.foam, 1);
  assert.ok(storm.ripple > openSea.ripple);
});

test('fillGerstnerWaves: populates 8 directional Gerstner wave entries with monotonic k and decaying amplitude', () => {
  const waves = new Array<number>(32).fill(0);
  const hSum = fillGerstnerWaves(
    {
      waveHeight: 1.4,
      wavelength: 44,
      windDirectionDeg: 255,
      spreadDeg: 35,
    },
    'ocean',
    waves
  );

  assert.ok(hSum > 0);
  for (let i = 0; i < 8; i++) {
    const wx = waves[i * 4];
    const wz = waves[i * 4 + 1];
    const k = waves[i * 4 + 2];
    const a = waves[i * 4 + 3];
    const dirLen = Math.hypot(wx, wz);
    assert.ok(Math.abs(dirLen - 1) < 1e-6, `Wave ${i} direction is normalized`);
    assert.ok(k > 0 && a > 0);
    if (i > 0) {
      assert.ok(k > waves[(i - 1) * 4 + 2], `Wave ${i} wavenumber increases across cascade`);
      assert.ok(a < waves[(i - 1) * 4 + 3], `Wave ${i} amplitude decays across cascade`);
    }
  }

  // Inland rivers/lakes scale down wave height relative to open ocean
  const riverWaves = new Array<number>(32).fill(0);
  const riverSum = fillGerstnerWaves(
    {
      waveHeight: 1.4,
      wavelength: 44,
      windDirectionDeg: 255,
      spreadDeg: 35,
    },
    'river',
    riverWaves
  );
  assert.ok(riverSum < hSum * WATER_BODY_SCALES.river.heightScale * 1.05);
});

test('inferWaterBodyKind maps Tankworms biomes accurately', () => {
  assert.equal(inferWaterBodyKind('coastal', 'iron-archipelago'), 'coastal');
  assert.equal(inferWaterBodyKind('grass', 'verdant-valley'), 'river');
  assert.equal(inferWaterBodyKind('sand', 'scorched-dunes'), 'lake');
  assert.equal(inferWaterBodyKind('snow', 'glacial-ridge'), 'lake');
  assert.equal(inferWaterBodyKind('sand', 'pacific-beachhead', 'ocean'), 'ocean');
});

test('WaterGeometry: generates optimized ocean, coastal, and bounded basin meshes well below 400x400', () => {
  // Terrain with a river trench through x in [-28, 28]
  const sampleRiver = (x: number, _z: number) => (Math.abs(x) < 26 ? -4.2 : 5.5);

  const bounds = scanWaterBasinBounds(220, 110, -2.6, sampleRiver);
  assert.ok(bounds.minX > -60 && bounds.maxX < 60, 'Basin scan tightens X bounds around channel');

  const riverGeo = buildWaterGeometryData({
    kind: 'river',
    waterLevel: -2.6,
    width: 220,
    depth: 110,
    quality: 'high',
    sampleHeight: sampleRiver,
  });
  assert.ok(riverGeo.triangleCount > 100);
  assert.ok(riverGeo.vertexCount < 15000, 'Bounded river mesh is far lighter than 400x400');

  const coastalGeo = buildWaterGeometryData({
    kind: 'coastal',
    waterLevel: -2.6,
    width: 220,
    depth: 110,
    quality: 'high',
    oceanRadius: 560,
    sampleHeight: (x, z) => (Math.hypot(x, z) < 35 ? 4.0 : -6.0),
  });
  assert.ok(coastalGeo.triangleCount > 500);
  assert.ok(coastalGeo.vertexCount < 15000);

  const leftOceanGeo = buildWaterGeometryData({
    kind: 'ocean',
    waterLevel: -0.2,
    width: 220,
    depth: 110,
    quality: 'high',
    oceanRadius: 850,
    oceanSide: 'left',
    sampleHeight: (x) => (x < -8 ? -5.0 : 4.5),
  });
  let hasFarLeftSea = false;
  let hasFarRightOpenSea = false;
  for (let i = 0; i < leftOceanGeo.vertexCount; i++) {
    const vx = leftOceanGeo.positions[i * 3];
    if (vx < -200 && leftOceanGeo.isOpenSeaVertex[i] === 1) hasFarLeftSea = true;
    if (vx > 140 && leftOceanGeo.isOpenSeaVertex[i] === 1) hasFarRightOpenSea = true;
  }
  assert.equal(hasFarLeftSea, true, 'Dominant left ocean stretches to far-left horizon');
  assert.equal(hasFarRightOpenSea, false, 'Dry right-side mainland does not spawn open-sea vertices');

  const oceanSw = buildWaterGeometryData({
    kind: 'ocean',
    waterLevel: 0,
    width: 240,
    depth: 140,
    quality: 'high',
    isSoftwareRenderer: true,
  });
  const oceanUltra = buildWaterGeometryData({
    kind: 'ocean',
    waterLevel: 0,
    width: 240,
    depth: 140,
    quality: 'ultra',
    isSoftwareRenderer: false,
  });
  assert.ok(
    oceanSw.vertexCount < oceanUltra.vertexCount,
    'Software renderer automatically uses lighter low-tier grid resolution'
  );
});

test('WaterSystem: integrates presets, wind, environment weather state, and wave sampling on Babylon Scene', () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);

  const water = new WaterSystem({
    scene,
    geometry: {
      kind: 'coastal',
      waterLevel: -2.6,
      width: 220,
      depth: 110,
      quality: 'medium',
      isSoftwareRenderer: false,
      oceanRadius: 500,
      sampleHeight: (x, z) => (Math.hypot(x, z) < 30 ? 3.5 : -5.5),
    },
    initialPreset: 'open-sea',
  });

  water.setPreset('storm');
  assert.equal(water.getActivePreset(), 'storm');
  assert.equal(water.getParams().rain, 0.8);

  water.setWind(14, { x: 0.8, z: 0.6 });
  assert.equal(water.getParams().windSpeed, 14);

  water.updateWeather({
    windSpeed: 18,
    windDirection: { x: -0.7, z: 0.7 },
    rainIntensity: 0.65,
    cloudCover: 0.8,
    sunDirection: [0.4, 0.5, 0.7],
    sunIntensity: 0.75,
    sunColor: [0.95, 0.85, 0.7],
    skyZenithColor: [0.18, 0.3, 0.48],
    skyHorizonColor: [0.55, 0.65, 0.72],
    fogDensity: 0.004,
    fogColor: [0.52, 0.62, 0.7],
    timeOfDay: 'sunset',
    biome: 'coastal',
  });
  water.update(0.25);

  const sampleA = water.sampleWave(10, 15);
  water.update(0.6);
  const sampleB = water.sampleWave(10, 15);

  assert.ok(Number.isFinite(sampleA.y) && Number.isFinite(sampleB.y));
  assert.notEqual(sampleA.y, sampleB.y, 'Wave height advances with simulation time');
  assert.ok(sampleB.ny > 0, 'Wave normal points upward');

  water.setWaterLevel(-1.8);
  assert.equal(water.getEffectiveWaterLevel(), -1.8);
  assert.equal(water.getMesh().position.y, -1.8);

  water.dispose();
  scene.dispose();
  engine.dispose();
});


