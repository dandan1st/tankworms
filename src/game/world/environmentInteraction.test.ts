import test from 'node:test';
import assert from 'node:assert/strict';
import { computeAmbientDebrisProfile } from '../environment/EnvironmentReactions';
import { computeGroundVertexColor } from '../environment/GroundEffects';
import { computeIceVisualParams } from '../environment/IceSystem';
import { computeSeasonalVisualProfile } from '../environment/SeasonalChanges';
import {
  applyOverridesToWeatherState,
  createDefaultReactionSettings,
  createDefaultWeatherOverrides,
  createInitialSurfaceState,
  SurfaceStateManager,
} from '../environment/SurfaceStateManager';
import { computeVegetationReactionState } from '../environment/VegetationReactions';
import { computeWaterVisualParams } from '../environment/WaterSystem';
import { computeSeasonalNaturePalette } from '../nature/NatureMaterials';
import { getWeatherPreset } from '../weather/WeatherPresets';

test('SurfaceStateManager accumulates rain wetness/puddles and reverses cleanly when sunny', () => {
  const settings = createDefaultReactionSettings();
  const overrides = createDefaultWeatherOverrides();
  const sunny = getWeatherPreset('sunny');
  const rainy = getWeatherPreset('rainy');

  const manager = new SurfaceStateManager('grass', sunny, overrides);
  assert.equal(manager.getState().puddleLevel, 0);

  for (let i = 0; i < 20; i++) {
    manager.step(0.5, 'grass', rainy, settings, overrides);
  }
  const wetState = manager.getState();
  assert.ok(wetState.groundWetness > 0.7, 'Rain increases ground wetness');
  assert.ok(wetState.puddleLevel > 0.4, 'Rain fills terrain puddles');
  assert.ok(wetState.mudLevel > 0.35, 'Rain creates mud level');
  assert.ok(wetState.foliageWetness > 0.55, 'Rain wets foliage');

  const hotSunny = { ...sunny, temperature: 31, windSpeed: 9 };
  for (let i = 0; i < 65; i++) {
    manager.step(0.5, 'grass', hotSunny, settings, overrides);
  }
  const dryState = manager.getState();
  assert.ok(dryState.groundWetness < 0.15, 'Warm wind evaporates wetness');
  assert.equal(dryState.puddleLevel, 0, 'Puddles evaporate in dry sun');
});

test('SurfaceStateManager gradually freezes water in sub-zero winter and thaws when warm', () => {
  const settings = createDefaultReactionSettings();
  const overrides = createDefaultWeatherOverrides();
  const sunny = getWeatherPreset('sunny');
  const winter = getWeatherPreset('winter');

  const manager = new SurfaceStateManager('grass', sunny, overrides);
  assert.equal(manager.getState().iceFreezeProgress, 0);

  for (let i = 0; i < 30; i++) {
    manager.step(0.5, 'grass', winter, settings, overrides);
  }
  const frozen = manager.getState();
  assert.ok(frozen.iceFreezeProgress > 0.7, 'Sub-zero winter freezes water surface');
  assert.ok(frozen.snowAccumulation > 0.5, 'Winter builds snow accumulation');
  assert.ok(frozen.iceFrostLevel > 0.4, 'Frost builds on frozen surface');
  assert.ok(frozen.branchSnowLoad > 0.4, 'Snow gathers on branches');

  const warm = { ...sunny, temperature: 24 };
  for (let i = 0; i < 50; i++) {
    manager.step(0.5, 'grass', warm, settings, overrides);
  }
  const thawed = manager.getState();
  assert.ok(thawed.iceFreezeProgress < 0.1, 'Warm conditions thaw ice smoothly');
  assert.ok(thawed.snowAccumulation < 0.1, 'Warm conditions melt snow');
});

test('SurfaceStateManager tracks sandstorm deposition and drought stress', () => {
  const settings = createDefaultReactionSettings();
  const overrides = createDefaultWeatherOverrides();
  const sandstorm = getWeatherPreset('sandstorm');
  const scorched = getWeatherPreset('scorched');

  const manager = new SurfaceStateManager('grass', getWeatherPreset('sunny'), overrides);
  for (let i = 0; i < 20; i++) {
    manager.step(0.5, 'grass', sandstorm, settings, overrides);
  }
  assert.ok(manager.getState().sandDeposition > 0.6, 'Sandstorm deposits wind-blown sand');

  for (let i = 0; i < 25; i++) {
    manager.step(0.5, 'grass', scorched, settings, overrides);
  }
  assert.ok(manager.getState().soilDryness > 0.7, 'Scorched heat increases soil dryness');
});

test('computeWaterVisualParams and computeIceVisualParams respond to storms, freeze, and editor overrides', () => {
  const settings = createDefaultReactionSettings();
  const sunny = getWeatherPreset('sunny');
  const stormy = getWeatherPreset('stormy');
  const winter = getWeatherPreset('winter');

  const calmSurface = createInitialSurfaceState('coastal', sunny);
  const calmWater = computeWaterVisualParams('coastal', sunny, calmSurface, settings);

  const stormSurface = createInitialSurfaceState('coastal', stormy);
  const stormWater = computeWaterVisualParams('coastal', stormy, stormSurface, settings);

  assert.ok(stormWater.roughness > calmWater.roughness, 'Stormy water is rougher');
  assert.ok(stormWater.waveAmplitude > calmWater.waveAmplitude, 'Stormy waves are taller');
  assert.ok(stormWater.rainRippleRate > 0.5, 'Stormy water produces rain ripples');

  const customWater = computeWaterVisualParams('coastal', sunny, calmSurface, {
    ...settings,
    waterRoughnessOverride: 0.72,
    waterTransparencyOverride: 0.45,
    waterReflectionScale: 1.4,
  });
  assert.equal(customWater.roughness, 0.72);
  assert.equal(customWater.alpha, 0.45);
  assert.ok(customWater.reflectionLevel > calmWater.reflectionLevel);

  const winterSurface = createInitialSurfaceState('snow', winter);
  winterSurface.iceFreezeProgress = 0.9;
  winterSurface.iceFrostLevel = 0.75;
  const ice = computeIceVisualParams(winter, winterSurface);
  assert.equal(ice.enabled, true);
  assert.ok(ice.roughness > 0.45, 'Frosted ice becomes less glassy than wet clear ice');
});

test('computeGroundVertexColor handles wetness, windward vs leeward snow drifts, drought, and crater scorch', () => {
  const winter = getWeatherPreset('winter');
  const winterSurf = createInitialSurfaceState('grass', winter);
  winterSurf.snowAccumulation = 0.75;
  const seasonalWinter = computeSeasonalVisualProfile('grass', winter, winterSurf);

  const leeward = computeGroundVertexColor({
    biome: 'grass',
    height: 4,
    waterLevel: -2.6,
    normalX: -winter.windDirection.x * 0.25,
    normalY: 0.94,
    normalZ: -winter.windDirection.z * 0.25,
    x: 10,
    z: 4,
    scorch: 0,
    weather: winter,
    surface: winterSurf,
    seasonal: seasonalWinter,
  });
  const steepCliff = computeGroundVertexColor({
    biome: 'grass',
    height: 10,
    waterLevel: -2.6,
    normalX: 0.85,
    normalY: 0.5,
    normalZ: 0.1,
    x: 10,
    z: 4,
    scorch: 0,
    weather: winter,
    surface: winterSurf,
    seasonal: seasonalWinter,
  });
  assert.ok(leeward[2] > steepCliff[2], 'Leeward gentle terrain holds more snow than steep cliffs');

  const scorched = computeGroundVertexColor({
    biome: 'grass',
    height: 4,
    waterLevel: -2.6,
    normalX: 0,
    normalY: 1,
    normalZ: 0,
    x: 0,
    z: 0,
    scorch: 0.95,
    weather: winter,
    surface: winterSurf,
    seasonal: seasonalWinter,
  });
  assert.ok(scorched[0] < 0.3 && scorched[2] < 0.3, 'Blast crater scorch remains dark over terrain');
});

test('Seasonal, vegetation, nature palette, and ambient debris react consistently', () => {
  const settings = createDefaultReactionSettings();
  const autumn = getWeatherPreset('autumn');
  const autumnWindy = applyOverridesToWeatherState(autumn, {
    ...createDefaultWeatherOverrides(),
    windSpeedOverride: 10,
  });
  const autumnSurf = createInitialSurfaceState('grass', autumnWindy);
  const seasonal = computeSeasonalVisualProfile('grass', autumnWindy, autumnSurf);
  assert.ok(seasonal.leafFallIntensity > 0.4, 'Windy autumn drives falling leaves');

  const veg = computeVegetationReactionState(autumnWindy, autumnSurf, seasonal, settings);
  const palette = computeSeasonalNaturePalette('grass', autumnWindy, veg);
  assert.ok(palette.deciduousFoliage[0] > palette.deciduousFoliage[1], 'Autumn foliage turns warm amber/red');

  const debris = computeAmbientDebrisProfile('grass', autumnWindy, autumnSurf, seasonal, settings, 'high');
  assert.equal(debris.mode, 'leaves');
  assert.ok(debris.emitRate > 15);

  const spring = getWeatherPreset('spring');
  const springSurf = createInitialSurfaceState('grass', spring);
  const springSeasonal = computeSeasonalVisualProfile('grass', spring, springSurf);
  assert.ok(
    springSeasonal.grassScaleFactor > seasonal.grassScaleFactor,
    'Spring regrowth produces taller grass than autumn/drought'
  );
});
