import test from 'node:test';
import assert from 'node:assert/strict';
import { computeAtmosphericLighting } from '../atmosphere/AtmosphericLighting';
import { computeCloudVisualParams } from '../atmosphere/CloudSystem';
import { computeSkyPalette } from '../atmosphere/SkyManager';
import { computeSunProfile } from '../atmosphere/SunSystem';
import { getBiomeTreeSpecies, isScenicPlacementSafe } from '../nature/NatureManager';
import { computeGrassLodFactor } from '../nature/GrassSystem';
import { computeSeasonalNaturePalette } from '../nature/NatureMaterials';
import { computeDistanceLodBand } from '../performance/EnvironmentLOD';
import type { CoverObject } from '../types';
import { computeAtmosphericFogParams } from '../weather/FogSystem';
import {
  computeWeatherParticleProfile,
  StormLightningScheduler,
} from '../weather/WeatherParticles';
import { getWeatherPreset } from '../weather/WeatherPresets';
import { computeWindSample } from '../weather/WindSystem';

test('Phase 2 SunSystem & AtmosphericLighting: sunrise/daytime/sunset/overcast and storm darkening', () => {
  const sunny = getWeatherPreset('sunny');
  const stormy = getWeatherPreset('stormy');
  const baseDir: [number, number, number] = [-0.55, -0.72, 0.42];

  const daySun = computeSunProfile('daytime', baseDir, sunny);
  const sunriseSun = computeSunProfile('sunrise', baseDir, sunny);
  const sunsetSun = computeSunProfile('sunset', baseDir, sunny);
  const overcastSun = computeSunProfile('overcast', baseDir, sunny);

  assert.ok(daySun.sunVisibility > 0.75);
  assert.ok(sunriseSun.elevationRad < daySun.elevationRad);
  assert.ok(sunsetSun.elevationRad < daySun.elevationRad);
  assert.ok(sunriseSun.warmthFactor > 0.75 && sunsetSun.warmthFactor > 0.8);
  assert.ok(overcastSun.sunVisibility < 0.2);

  const dayLighting = computeAtmosphericLighting(sunny, daySun, 'daytime', 'grass', 0, 2.8, 0.82);
  const stormSun = computeSunProfile('daytime', baseDir, stormy);
  const stormLighting = computeAtmosphericLighting(stormy, stormSun, 'daytime', 'grass', 0, 2.8, 0.82);
  const flashLighting = computeAtmosphericLighting(stormy, stormSun, 'daytime', 'grass', 0.9, 2.8, 0.82);

  // Storm clouds naturally darken direct sunlight while preserving ambient tank readability
  assert.ok(stormLighting.sunIntensity < dayLighting.sunIntensity * 0.6);
  assert.ok(stormLighting.hemiIntensity >= 0.82 * 0.55);
  assert.ok(flashLighting.sunIntensity > stormLighting.sunIntensity);

  // Sunset sky palette warms horizon compared to daytime
  const daySky = computeSkyPalette(sunny, 'daytime');
  const sunsetSky = computeSkyPalette(sunny, 'sunset');
  assert.ok(sunsetSky.horizon[0] > daySky.horizon[0]);

  const clearClouds = computeCloudVisualParams(sunny, daySun, 'high', 1);
  const stormClouds = computeCloudVisualParams(stormy, stormSun, 'high', 1);
  assert.ok(stormClouds.coverage > clearClouds.coverage);
  assert.ok(stormClouds.brightColor[0] < clearClouds.brightColor[0]);
});

test('Phase 3 WindSystem, FogSystem, WeatherParticles & StormLightningScheduler', () => {
  const stormy = getWeatherPreset('stormy');
  const rain = getWeatherPreset('rainy');
  const hail = getWeatherPreset('hail');
  const sand = getWeatherPreset('sandstorm');
  const snow = getWeatherPreset('snowy');

  const wind = computeWindSample(stormy, 4.2);
  assert.ok(wind.speed > 0);
  assert.ok(wind.gustFactor >= 0.55);

  const fogStorm = computeAtmosphericFogParams(stormy, null, 'daytime');
  const fogClear = computeAtmosphericFogParams(getWeatherPreset('sunny'), null, 'daytime');
  assert.ok(fogStorm.fogDensity > fogClear.fogDensity);
  assert.ok(fogStorm.mistAlpha > fogClear.mistAlpha);

  const rainP = computeWeatherParticleProfile(rain, wind, 900, 'high');
  const hailP = computeWeatherParticleProfile(hail, wind, 900, 'high');
  const sandP = computeWeatherParticleProfile(sand, wind, 900, 'high');
  const snowP = computeWeatherParticleProfile(snow, wind, 900, 'high');
  const lowRainP = computeWeatherParticleProfile(rain, wind, 220, 'low');

  assert.ok(hailP.minVelY < rainP.minVelY); // Hail falls faster than rain
  assert.ok(rainP.minVelY < snowP.minVelY); // Rain falls faster than snow
  assert.ok(Math.abs(sandP.minVelX) > Math.abs(sandP.minVelY)); // Sandstorm blows primarily laterally
  assert.ok(lowRainP.emitRate < rainP.emitRate);

  // Lightning triggers and schedules delayed thunder at ~343 m/s
  let seq = 0;
  const fixedRng = () => {
    const vals = [0.2, 0.8, 0.5];
    return vals[seq++ % vals.length];
  };
  const scheduler = new StormLightningScheduler(fixedRng);
  const res = scheduler.update(6.5, stormy, true);
  assert.ok(res.lightningTriggered);
  assert.ok(res.flashIntensity > 0);
  assert.ok(
    res.lightningTriggered.thunderDelaySeconds >= 0.8 &&
      res.lightningTriggered.thunderDelaySeconds <= 4.5
  );

  // Advance clock until delayed thunder fires
  let thunderFired = false;
  for (let i = 0; i < 60; i++) {
    const step = scheduler.update(0.1, stormy, true);
    if (step.thunderTriggered) {
      thunderFired = true;
      break;
    }
  }
  assert.equal(thunderFired, true);
});

test('Phase 4 NatureMaterials seasonal shifts & NatureManager safe placement rules', () => {
  const springPal = computeSeasonalNaturePalette('grass', getWeatherPreset('spring'));
  const autumnPal = computeSeasonalNaturePalette('grass', getWeatherPreset('autumn'));
  const winterPal = computeSeasonalNaturePalette('grass', getWeatherPreset('winter'));
  const rainyPal = computeSeasonalNaturePalette('grass', getWeatherPreset('rainy'));

  // Autumn shifts deciduous foliage to warm amber/russet (R > G)
  assert.ok(autumnPal.deciduousFoliage[0] > springPal.deciduousFoliage[0]);
  assert.ok(autumnPal.deciduousFoliage[0] > autumnPal.deciduousFoliage[1]);
  // Winter frost brightens grass tips & stones
  assert.ok(winterPal.grassTip[2] > springPal.grassTip[2]);
  // Rain lowers bark & stone roughness for wet sheen
  assert.ok(rainyPal.barkRoughness < springPal.barkRoughness);
  assert.ok(rainyPal.stoneRoughness < springPal.stoneRoughness);

  const mockCover: CoverObject = {
    id: 'c1',
    kind: 'bunker',
    x: -32,
    y: 1.5,
    z: 0.4,
    radius: 3.2,
    height: 3.4,
    hp: 95,
    maxHp: 95,
    destroyed: false,
    rotationY: 0,
    scale: 1,
  };

  // Combat lane |z| < 7.5 blocked
  assert.equal(isScenicPlacementSafe(0, 2.0, 2.0, -2.6, [mockCover]), false);
  // Spawn pad blocked
  assert.equal(isScenicPlacementSafe(-68, 8.5, 2.0, -2.6, [mockCover]), false);
  // Underwater blocked
  assert.equal(isScenicPlacementSafe(10, 24, -2.5, -2.6, [mockCover]), false);
  // Valid flank hillside accepted
  assert.equal(isScenicPlacementSafe(10, 24, 3.0, -2.6, [mockCover]), true);

  assert.equal(getBiomeTreeSpecies('sand', 1), 'broadleaf');
  assert.equal(getBiomeTreeSpecies('snow', 2), 'spruce');
});

test('EnvironmentLOD & GrassSystem: multi-tier distance bands and smooth density thinning', () => {
  assert.equal(computeDistanceLodBand(20 * 20, 100, 200, 1.0), 'near');
  assert.equal(computeDistanceLodBand(80 * 80, 100, 200, 1.0), 'mid');
  assert.equal(computeDistanceLodBand(150 * 150, 100, 200, 1.0), 'far');
  assert.equal(computeDistanceLodBand(220 * 220, 100, 200, 1.0), 'culled');
  assert.equal(computeDistanceLodBand(220 * 220, 100, 200, 1.5), 'far');

  const midSq = 100 * 100;
  const farSq = 160 * 160;
  assert.equal(computeGrassLodFactor(50 * 50, midSq, farSq, 3), 1);
  assert.equal(computeGrassLodFactor(165 * 165, midSq, farSq, 0), 0);

  // Outer band smoothly tapers even indices and culls odd indices after 35% of outer transition
  const outerSq = 145 * 145;
  assert.equal(computeGrassLodFactor(outerSq, midSq, farSq, 1), 0);
  const kept = computeGrassLodFactor(outerSq, midSq, farSq, 0);
  assert.ok(kept > 0.2 && kept < 1.0);
});

