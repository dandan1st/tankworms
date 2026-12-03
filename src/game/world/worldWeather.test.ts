import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS } from '../levels';
import { createWeatherForLevel } from '../rules';
import { WeatherManager } from '../weather/WeatherManager';
import {
  getWeatherPreset,
  WEATHER_PRESET_IDS,
  WEATHER_PRESETS,
} from '../weather/WeatherPresets';
import { interpolateWorldWeatherState } from '../weather/WeatherTransition';
import { createWorldConfig } from './WorldConfig';
import { WorldController } from './WorldController';
import { WorldEventBus } from './WorldEvents';
import type { WeatherPresetId } from './WorldState';

const REQUIRED_PRESETS: WeatherPresetId[] = [
  'sunny',
  'cloudy',
  'overcast',
  'rainy',
  'stormy',
  'snowy',
  'hail',
  'sandstorm',
  'spring',
  'summer',
  'autumn',
  'winter',
  'scorched',
];

test('WeatherPresets: defines all 13 required presets with complete WorldWeatherState fields', () => {
  assert.equal(WEATHER_PRESET_IDS.length, 13);
  for (const id of REQUIRED_PRESETS) {
    assert.ok(WEATHER_PRESETS[id], `Missing weather preset: ${id}`);
    const state = getWeatherPreset(id);
    assert.equal(state.preset, id);
    assert.equal(typeof state.temperature, 'number');
    assert.ok(state.windSpeed >= 0);
    const dirLen = Math.hypot(state.windDirection.x, state.windDirection.z);
    assert.ok(Math.abs(dirLen - 1) < 1e-4, `Wind direction must be unit vector for ${id}`);
    assert.ok(state.cloudCoverage >= 0 && state.cloudCoverage <= 1);
    assert.ok(state.cloudDensity >= 0 && state.cloudDensity <= 1);
    assert.ok(state.precipitationIntensity >= 0 && state.precipitationIntensity <= 1);
    assert.ok(state.fogDensity > 0);
    assert.ok(state.humidity >= 0 && state.humidity <= 1);
    assert.ok(state.groundWetness >= 0 && state.groundWetness <= 1);
    assert.ok(state.snowCoverage >= 0 && state.snowCoverage <= 1);
    assert.ok(state.sunlightIntensity > 0);
  }
});

test('WeatherTransition: interpolates smoothly between distant presets and cross-fades precipitation types', () => {
  const rainy = getWeatherPreset('rainy');
  const snowy = getWeatherPreset('snowy');

  const q1 = interpolateWorldWeatherState(rainy, snowy, 0.25);
  assert.ok(q1.temperature < rainy.temperature && q1.temperature > snowy.temperature);
  assert.ok(q1.groundWetness < rainy.groundWetness && q1.groundWetness > snowy.groundWetness);
  assert.ok(q1.snowCoverage > rainy.snowCoverage && q1.snowCoverage < snowy.snowCoverage);
  assert.equal(q1.precipitationType, 'rain');
  assert.ok(q1.precipitationIntensity < rainy.precipitationIntensity);

  const q3 = interpolateWorldWeatherState(rainy, snowy, 0.75);
  assert.equal(q3.precipitationType, 'snow');
  assert.ok(q3.precipitationIntensity > 0 && q3.precipitationIntensity < snowy.precipitationIntensity);

  const end = interpolateWorldWeatherState(rainy, snowy, 1.0);
  assert.equal(end.preset, 'snowy');
  assert.equal(end.temperature, snowy.temperature);
  assert.equal(end.snowCoverage, snowy.snowCoverage);
});

test('WeatherManager: emits lifecycle events and smoothly interpolates over update steps', () => {
  const events = new WorldEventBus();
  const started: string[] = [];
  const completed: string[] = [];
  let updateCount = 0;

  events.on('weather:transitionStart', (e) => started.push(`${e.from}->${e.to}`));
  events.on('weather:updated', () => {
    updateCount++;
  });
  events.on('weather:transitionComplete', (e) => completed.push(e.preset));

  const manager = new WeatherManager('sunny', events, 2.0);
  manager.transitionToPreset('stormy', { durationSeconds: 2.0 });

  assert.equal(started.length, 1);
  assert.equal(started[0], 'sunny->stormy');
  assert.equal(manager.isTransitioning(), true);

  const step1 = manager.update(0.5);
  assert.equal(step1.changed, true);
  assert.ok(step1.state.cloudCoverage > getWeatherPreset('sunny').cloudCoverage);
  assert.ok(step1.state.cloudCoverage < getWeatherPreset('stormy').cloudCoverage);

  manager.update(0.5);
  manager.update(1.0);

  assert.equal(manager.isTransitioning(), false);
  assert.equal(manager.getCurrentWeather().preset, 'stormy');
  assert.equal(completed.includes('stormy'), true);
  assert.ok(updateCount >= 3);

  manager.dispose();
  events.clear();
});

test('WorldController: coordinates shared state, quality config, gameplay weather shifts, and safe disposal', () => {
  const swConfig = createWorldConfig(true);
  const hwConfig = createWorldConfig(false);
  assert.equal(swConfig.qualityTier, 'low');
  assert.equal(hwConfig.qualityTier, 'medium');
  assert.ok(swConfig.maxWeatherParticles < hwConfig.maxWeatherParticles);

  const level = LEVELS[0]; // verdant-valley
  const controller = new WorldController(level, false);
  const initialState = controller.getState();
  assert.equal(initialState.levelId, level.id);
  assert.equal(initialState.biome, level.biome);
  assert.equal(initialState.isTransitioning, false);

  const gameplayShift = createWeatherForLevel(LEVELS[1], 1, () => 0.5); // sandstorm
  controller.applyGameplayWeather(gameplayShift, LEVELS[1], { durationSeconds: 3.0 });

  assert.equal(controller.getState().isTransitioning, true);
  for (let i = 0; i < 15; i++) controller.update(0.1);
  const mid = controller.getWeatherState();
  assert.ok(mid.temperature > getWeatherPreset('sunny').temperature);
  assert.ok(mid.temperature < getWeatherPreset('sandstorm').temperature);

  for (let i = 0; i < 15; i++) controller.update(0.1);
  assert.equal(controller.getState().isTransitioning, false);
  assert.equal(controller.getWeatherState().preset, 'sandstorm');

  let disposedFired = false;
  controller.getEvents().on('world:disposed', () => {
    disposedFired = true;
  });
  controller.dispose();
  assert.equal(disposedFired, true);
});
