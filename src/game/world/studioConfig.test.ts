import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createDefaultStudioConfig,
  cloneStudioConfig,
  resetStudioSection,
  rgbToHex,
  hexToRgb,
  windVectorToDeg,
  isBuiltInPresetId,
  saveCustomPreset,
  renameCustomPreset,
  duplicateCustomPreset,
  deleteCustomPreset,
  loadCustomPresets,
  persistCustomPresets,
  exportStudioPresetJson,
  validateAndParseStudioJson,
  validateStudioPayloadObject,
  BUILTIN_WEATHER_PRESET_IDS,
  type StorageLike,
  type FullStudioPresetPayload,
  type CustomStudioPreset,
} from './StudioConfig';
import {
  createDefaultWeatherOverrides,
  createDefaultReactionSettings,
} from '../environment/SurfaceStateManager';

function makeMockStorage(initialData: Record<string, string> = {}): StorageLike {
  const map = new Map<string, string>(Object.entries(initialData));
  return {
    getItem(key: string) {
      return map.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
  };
}

function makeSamplePayload(): FullStudioPresetPayload {
  return {
    version: 1,
    weatherPreset: 'snowy',
    timeOfDay: 'overcast',
    qualityTier: 'high',
    overrides: {
      ...createDefaultWeatherOverrides(),
      temperatureOverride: -8,
      windSpeedOverride: 14,
    },
    reactionSettings: createDefaultReactionSettings(),
    studioConfig: createDefaultStudioConfig(),
  };
}

test('createDefaultStudioConfig produces complete and valid default sections', () => {
  const cfg = createDefaultStudioConfig();
  assert.equal(cfg.atmosphere.timeTransitionSeconds, 1.4);
  assert.equal(cfg.atmosphere.sunElevationDegOverride, null);
  assert.equal(cfg.lighting.ambientIntensityScale, 1.0);
  assert.equal(cfg.cloudsAndFog.cloudCoverageOverride, null);
  assert.equal(cfg.nature.treeDensityScale, 1.0);
  assert.equal(cfg.nature.speciesDensityScales.pine, 1.0);
  assert.equal(cfg.weatherParticles.particleDensityScale, 1.0);
  assert.equal(cfg.weatherParticles.lightningEnabled, true);
  assert.equal(cfg.waterTerrain.waterLevelOffset, 0);
  assert.equal(cfg.audio.audioEnabled, true);
  assert.equal(cfg.audio.masterVolume, 1.0);
});

test('cloneStudioConfig deep-clones nested objects and arrays without shared references', () => {
  const original = createDefaultStudioConfig();
  original.atmosphere.sunColorOverride = [0.9, 0.8, 0.7];
  original.nature.speciesDensityScales.pine = 1.8;

  const clone = cloneStudioConfig(original);
  assert.deepEqual(clone, original);

  // Modify clone and ensure original is unaffected
  assert.ok(clone.atmosphere.sunColorOverride);
  assert.ok(original.atmosphere.sunColorOverride);
  clone.atmosphere.sunColorOverride[0] = 0.1;
  clone.nature.speciesDensityScales.pine = 0.5;
  assert.equal(original.atmosphere.sunColorOverride[0], 0.9);
  assert.equal(original.nature.speciesDensityScales.pine, 1.8);
});

test('resetStudioSection restores individual section to defaults without disturbing other sections', () => {
  const cfg = createDefaultStudioConfig();
  cfg.cloudsAndFog.cloudHeightOffset = 18;
  cfg.audio.masterVolume = 0.42;

  const resetAudio = resetStudioSection(cfg, 'audio');
  assert.equal(resetAudio.audio.masterVolume, 1.0);
  assert.equal(resetAudio.cloudsAndFog.cloudHeightOffset, 18);
});

test('rgbToHex and hexToRgb convert accurately and round-trip cleanly', () => {
  assert.equal(rgbToHex([1, 1, 1]), '#ffffff');
  assert.equal(rgbToHex([0, 0, 0]), '#000000');
  assert.equal(rgbToHex([1, 0, 0]), '#ff0000');

  const rgb = hexToRgb('#ffaa00');
  assert.ok(rgb);
  assert.equal(Math.round(rgb[0] * 255), 255);
  assert.equal(Math.round(rgb[1] * 255), 170);
  assert.equal(Math.round(rgb[2] * 255), 0);

  assert.equal(hexToRgb('invalid'), null);
  assert.equal(hexToRgb('#123'), null);
});

test('windVectorToDeg converts vector directions to normalized degrees [0..360)', () => {
  assert.equal(windVectorToDeg(1, 0), 0);
  assert.equal(windVectorToDeg(0, 1), 90);
  assert.equal(windVectorToDeg(-1, 0), 180);
  assert.equal(windVectorToDeg(0, -1), 270);
});

test('isBuiltInPresetId distinguishes built-ins from custom preset names', () => {
  for (const id of BUILTIN_WEATHER_PRESET_IDS) {
    assert.equal(isBuiltInPresetId(id), true);
  }
  assert.equal(isBuiltInPresetId('my-custom-preset'), false);
  assert.equal(isBuiltInPresetId('arctic_storm'), false);
});

test('saveCustomPreset prevents overwriting or colliding with built-in presets', () => {
  const store = makeMockStorage();
  const presets: CustomStudioPreset[] = [];
  const payload = makeSamplePayload();

  // Attempt to use built-in name
  const collide = saveCustomPreset(presets, 'sunny', payload, undefined, store);
  assert.equal(collide.ok, false);
  if (!collide.ok) {
    assert.match(collide.error, /protected built-in/);
  }

  // Attempt empty name
  const empty = saveCustomPreset(presets, '   ', payload, undefined, store);
  assert.equal(empty.ok, false);

  // Valid save
  const saved = saveCustomPreset(presets, 'Frostbite Highlands', payload, undefined, store);
  assert.equal(saved.ok, true);
  if (saved.ok) {
    assert.equal(saved.presets.length, 1);
    assert.equal(saved.saved.name, 'Frostbite Highlands');
    assert.equal(saved.saved.payload.weatherPreset, 'snowy');
  }
});

test('duplicateCustomPreset and renameCustomPreset work and enforce uniqueness', () => {
  const store = makeMockStorage();
  let presets: CustomStudioPreset[] = [];
  const payload = makeSamplePayload();

  const res1 = saveCustomPreset(presets, 'Alpha Spec', payload, undefined, store);
  assert.equal(res1.ok, true);
  if (!res1.ok) return;
  presets = res1.presets;

  // Duplicate
  const dup = duplicateCustomPreset(presets, { name: 'Alpha Spec', payload }, store);
  assert.equal(dup.ok, true);
  if (!dup.ok) return;
  assert.equal(dup.presets.length, 2);
  assert.equal(dup.created.name, 'Alpha Spec Copy');
  presets = dup.presets;

  // Rename
  const ren = renameCustomPreset(presets, presets[0].id, 'Bravo Spec', store);
  assert.equal(ren.ok, true);
  if (!ren.ok) return;
  assert.equal(ren.presets[0].name, 'Bravo Spec');

  // Attempt to rename to built-in
  const renBuiltIn = renameCustomPreset(presets, presets[0].id, 'sunny', store);
  assert.equal(renBuiltIn.ok, false);
});

test('deleteCustomPreset removes target custom preset and protects built-ins', () => {
  const store = makeMockStorage();
  const payload = makeSamplePayload();
  const res = saveCustomPreset([], 'To Delete', payload, undefined, store);
  assert.equal(res.ok, true);
  if (!res.ok) return;

  const del = deleteCustomPreset(res.presets, res.saved.id, store);
  assert.equal(del.ok, true);
  if (!del.ok) return;
  assert.equal(del.presets.length, 0);

  const delBuiltIn = deleteCustomPreset(res.presets, 'sunny', store);
  assert.equal(delBuiltIn.ok, false);
});

test('exportStudioPresetJson and validateAndParseStudioJson round-trip perfectly', () => {
  const payload = makeSamplePayload();
  const json = exportStudioPresetJson(payload);
  assert.ok(typeof json === 'string');

  const parsed = validateAndParseStudioJson(json);
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.data.weatherPreset, 'snowy');
    assert.equal(parsed.data.timeOfDay, 'overcast');
    assert.equal(parsed.data.qualityTier, 'high');
    assert.equal(parsed.data.overrides.temperatureOverride, -8);
    assert.equal(parsed.data.overrides.windSpeedOverride, 14);
  }
});

test('validateAndParseStudioJson catches corrupted syntax and invalid fields with helpful errors', () => {
  // Empty text
  assert.equal(validateAndParseStudioJson('').ok, false);

  // Syntax error
  const syntaxErr = validateAndParseStudioJson('{ "broken": ');
  assert.equal(syntaxErr.ok, false);
  if (!syntaxErr.ok) {
    assert.match(syntaxErr.error, /Invalid JSON syntax/);
  }

  // Not an object
  assert.equal(validateStudioPayloadObject([1, 2, 3]).ok, false);

  // Unsupported preset version
  const badVer = validateStudioPayloadObject({ version: 99 });
  assert.equal(badVer.ok, false);

  // Invalid enum
  const badEnum = validateStudioPayloadObject({
    version: 1,
    weatherPreset: 'nuclear_winter',
  });
  assert.equal(badEnum.ok, false);
  if (!badEnum.ok) {
    assert.match(badEnum.error, /weatherPreset/);
  }

  // Out of range number
  const outOfRange = validateStudioPayloadObject({
    version: 1,
    weatherPreset: 'sunny',
    reactionSettings: {
      reactionIntensity: 999, // Max is 2.5
    },
  });
  assert.equal(outOfRange.ok, false);
  if (!outOfRange.ok) {
    assert.match(outOfRange.error, /reactionIntensity/);
  }
});
