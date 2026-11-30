import test from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS } from './levels';
import {
  checkWinnerTeam,
  computeAIFiringSolution,
  computeMaxFuel,
  computeMaxHp,
  createTankSquads,
  createWeatherForLevel,
  getNextAliveTankId,
} from './rules';
import { LIVERY_PRESETS } from './types';

test('squad initialization respects upgrade stats and spawn positions', () => {
  const upgrades = { armorLevel: 2, barrelLevel: 1, engineLevel: 3, ballisticsLevel: 1 };
  const tanks = createTankSquads(LIVERY_PRESETS[0], upgrades, () => 2.5);

  assert.equal(tanks.length, 4);
  const p1 = tanks[0];
  assert.equal(p1.maxHp, computeMaxHp(upgrades));
  assert.equal(p1.maxFuel, computeMaxFuel(upgrades));
  assert.equal(p1.y, 2.5);
  assert.ok(p1.x < 0, 'Player tanks spawn on left flank');
  assert.ok(tanks[1].x > 0, 'Enemy tanks spawn on right flank');
});

test('turn rotation skips defeated tanks and detects winner accurately', () => {
  const upgrades = { armorLevel: 0, barrelLevel: 0, engineLevel: 0, ballisticsLevel: 0 };
  const tanks = createTankSquads(LIVERY_PRESETS[0], upgrades, () => 0);

  // Defeat enemy 1
  tanks[1].alive = false;
  tanks[1].hp = 0;

  assert.equal(getNextAliveTankId(tanks, 'p1'), 'p2');
  assert.equal(checkWinnerTeam(tanks), null);

  // Defeat enemy 2
  tanks[3].alive = false;
  tanks[3].hp = 0;
  assert.equal(checkWinnerTeam(tanks), 'player');
});

test('weather generator creates level-appropriate dynamic wind and surface wetness/snow', () => {
  const desert = LEVELS[1];
  const glacial = LEVELS[2];

  const desertWeather = createWeatherForLevel(desert, 1, () => 0.4);
  const glacialWeather = createWeatherForLevel(glacial, 1, () => 0.6);

  assert.equal(desertWeather.type, 'sandstorm');
  assert.ok(Math.abs(desertWeather.windX) >= 8.5);
  assert.equal(glacialWeather.type, 'blizzard');
  assert.equal(glacialWeather.snowCoverage, 1.0);
});

test('AI firing solver produces valid angles and power toward opposing team', () => {
  const upgrades = { armorLevel: 0, barrelLevel: 0, engineLevel: 0, ballisticsLevel: 1 };
  const tanks = createTankSquads(LIVERY_PRESETS[0], upgrades, () => 1.0);
  const weather = createWeatherForLevel(LEVELS[0], 1, () => 0.5);

  const solution = computeAIFiringSolution(
    tanks[1], // e1 at +46 facing PI (left)
    tanks,
    weather,
    [],
    () => 1.0,
    () => 0.5
  );

  assert.ok(solution.barrelPitchRad >= 0.15 && solution.barrelPitchRad <= 1.3);
  assert.ok(solution.power >= 25 && solution.power <= 100);
});
