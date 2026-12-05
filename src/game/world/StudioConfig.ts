import {
  CINEMATIC_SKY_PRESET_IDS,
  type CinematicSkyPresetId,
} from '../atmosphere/CinematicSkyModel';
import type { TimeOfDayPreset } from '../atmosphere/SunSystem';
import {
  createDefaultReactionSettings,
  createDefaultWeatherOverrides,
  type SeasonOverride,
  type WeatherOverrideParams,
  type WeatherReactionSettings,
} from '../environment/SurfaceStateManager';
import type { ProceduralTreeSpecies } from '../nature/TreeGenerator';
import type { WorldQualityTier } from './WorldConfig';
import type { PrecipitationType, RgbTuple, WeatherPresetId } from './WorldState';

export interface AtmosphereStudioConfig {
  timeTransitionSeconds: number; // 0..30
  sunElevationDegOverride: number | null; // -15..89 or null
  sunAzimuthDegOverride: number | null; // -180..180 or null
  sunIntensityScale: number; // 0.2..2.2
  sunColorOverride: RgbTuple | null; // [0..1, 0..1, 0..1] or null
  atmosphericScattering: number; // 0.2..2.0
  // Cinematic volumetric sky controls
  skyPreset: CinematicSkyPresetId | null; // null = Auto (syncs with weather + time-of-day)
  skyHourOverride: number | null; // 0..24 or null = Auto
  skyHeadingDeg: number; // 0..360
  skyLatitudeDeg: number; // 0..75
  skySeasonDeg: number; // -23.5..23.5
  moonPhase: number; // 0..1
  sunSize: number; // 0.5..5.0
  rayleighScale: number | null; // 0.3..3.0 or null = Auto
  mieScale: number | null; // 0.1..8.0 or null = Auto
  mieAnisotropyG: number; // 0.5..0.95
  ozoneScale: number | null; // 0..3.0 or null = Auto
  skyTimelapseSpeed: number; // 0..2.0 hours/sec
}

export interface LightingStudioConfig {
  ambientIntensityScale: number; // 0.2..2.0
  ambientColorOverride: RgbTuple | null; // scene.ambientColor tint
  hemiIntensityScale: number; // 0.2..2.0
  hemiDiffuseOverride: RgbTuple | null;
  hemiGroundOverride: RgbTuple | null;
  shadowResolution: 512 | 1024 | 2048 | 4096 | null; // null = follow quality tier
  shadowSoftness: number | null; // 0..2 or null
  shadowDistance: number | null; // 120..420 or null
  bloomEnabled: boolean | null; // null = follow graphics/quality
  bloomWeight: number; // 0..1.5
  bloomThreshold: number; // 0.2..1.5
  exposureBias: number; // 0.2..4.0
  contrast: number; // 0.75..1.5
  saturation: number; // -100..100
  colorTempShift: number; // -50..50
  vignetteWeight: number; // 0..4.0
  filmGrainIntensity: number; // 0..1.0
}

export interface CloudsFogStudioConfig {
  cloudCoverageOverride: number | null; // 0..1 or null
  cloudDensityOverride: number | null; // 0..1 or null
  cloudHeightOffset: number; // -15..25
  cloudSpeedScale: number; // 0..6
  cloudDirectionDegOverride: number | null; // 0..360 or null
  fogDensityOverride: number | null; // 0.0005..0.025 or null
  fogColorOverride: RgbTuple | null;
  mistDensityScale: number; // 0..2.5
  mistHeightOffset: number; // -2..8
  // Volumetric & high-altitude sky clouds + storm/sea
  cloudType: number | null; // 0..1 (stratus to storm) or null
  cloudDensityScale: number | null; // 0.2..3.0 or null
  cloudBaseKm: number | null; // 0.4..6.0 or null
  cloudThicknessKm: number | null; // 0.4..6.0 or null
  cloudScale: number | null; // 0.4..3.0 or null
  cloudErosion: number | null; // 0..1.0 or null
  cloudAmbientK: number | null; // 0..2.0 or null
  cloudSilverLining: number | null; // 0..1.0 or null
  cloudEvolution: number; // 0..3.0
  cirrusCoverage: number | null; // 0..1.0 or null
  altocumulusCoverage: number | null; // 0..1.0 or null
  skyLightningOverride: number | null; // 0..1.0 or null
  skyRainCurtainsOverride: number | null; // 0..1.0 or null
  skySeaRipplesOverride: number | null; // 0..3.0 or null
  skyRaymarchStepsOverride: 36 | 56 | 80 | 112 | null; // null = Auto by quality tier
}

export interface NatureStudioConfig {
  treeDensityScale: number; // 0..2
  speciesDensityScales: Record<ProceduralTreeSpecies, number>; // 0..2 each
  treeSizeScale: number; // 0.5..1.8
  treeSizeVariation: number; // 0..1
  grassDensityScale: number; // 0..2
  grassHeightScale: number; // 0.4..2.0
  grassVariation: number; // 0..1
  shrubDensityScale: number; // 0..2
  rockDensityScale: number; // 0..2
  foliageFlutterScale: number; // 0..2.5
  vegetationSnowOverride: number | null; // 0..1 or null
}

export interface WeatherParticlesStudioConfig {
  particleDensityScale: number; // 0..2.5
  particleSizeScale: number; // 0.4..2.2
  particleSpeedScale: number; // 0.3..2.2
  particleLifetimeScale: number; // 0.4..2.2
  particleWindInfluence: number; // 0..2.5
  rainSplashScale: number; // 0..2.5
  groundImpactScale: number; // 0..2.5
  lightningEnabled: boolean;
  lightningFrequencyScale: number; // 0.2..3.0
  lightningIntensityScale: number; // 0.2..2.2
  thunderFrequencyScale: number; // 0.2..2.5
  thunderDelayScale: number; // 0.2..2.0
}

export interface WaterTerrainStudioConfig {
  waterLevelOffset: number; // -2.5..2.5
  waterWaveIntensity: number; // 0..2.5
  iceThicknessScale: number; // 0.3..2.0
  iceCrackVisibility: number; // 0..2.2
  puddleDistribution: number; // 0..2.0
  puddleDepthScale: number; // 0.2..2.0
}

export interface AudioStudioConfig {
  audioEnabled: boolean;
  masterVolume: number; // 0..1
  rainVolume: number; // 0..1.5
  windVolume: number; // 0..1.5
  stormThunderVolume: number; // 0..1.5
  snowSandAmbienceVolume: number; // 0..1.5
}

export interface EnvironmentStudioConfig {
  atmosphere: AtmosphereStudioConfig;
  lighting: LightingStudioConfig;
  cloudsAndFog: CloudsFogStudioConfig;
  nature: NatureStudioConfig;
  weatherParticles: WeatherParticlesStudioConfig;
  waterTerrain: WaterTerrainStudioConfig;
  audio: AudioStudioConfig;
}

export type StudioSectionKey = keyof EnvironmentStudioConfig;

export interface EnvironmentDiagnostics {
  fps: number;
  avgFrameTimeMs: number;
  worstFrameTimeMs: number;
  cpuFrameTimeMs?: number;
  gpuRenderTimeMs?: number;
  simulationTimeMs?: number;
  simulationCatchupSteps?: number;
  simulationTimeAccMs?: number;
  drawCalls: number;
  activeMeshes: number;
  totalMeshes: number;
  activeParticles: number;
  vegetationInstances: {
    trees: number;
    shrubs: number;
    rocks: number;
    grass: number;
    total: number;
  };
  qualityTier: WorldQualityTier;
  texturesCount: number;
  geometriesCount: number;
  jsHeapMB: number | null;
  isSoftwareRenderer: boolean;
  rendererName: string;
  isEmbeddedPreview: boolean;
  simulationTimestep: number;
}

export interface FullStudioPresetPayload {
  version: 1;
  weatherPreset: WeatherPresetId;
  timeOfDay: TimeOfDayPreset;
  qualityTier: WorldQualityTier;
  overrides: WeatherOverrideParams;
  reactionSettings: WeatherReactionSettings;
  studioConfig: EnvironmentStudioConfig;
}

export interface CustomStudioPreset {
  id: string;
  name: string;
  builtIn: false;
  createdAt: number;
  updatedAt: number;
  payload: FullStudioPresetPayload;
}

export const BUILTIN_WEATHER_PRESET_IDS: readonly WeatherPresetId[] = [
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

export const VALID_TIME_OF_DAY_PRESETS: readonly TimeOfDayPreset[] = [
  'sunrise',
  'daytime',
  'sunset',
  'overcast',
];

export const VALID_QUALITY_TIERS: readonly WorldQualityTier[] = [
  'low',
  'medium',
  'high',
  'ultra',
];

export const VALID_SEASON_OVERRIDES: readonly SeasonOverride[] = [
  'auto',
  'spring',
  'summer',
  'autumn',
  'winter',
  'drought',
];

export const VALID_PRECIP_OVERRIDES: readonly ('auto' | PrecipitationType)[] = [
  'auto',
  'none',
  'rain',
  'snow',
  'hail',
  'sand',
];

export const TREE_SPECIES_LIST: readonly ProceduralTreeSpecies[] = [
  'pine',
  'spruce',
  'fir',
  'broadleaf',
  'dead',
  'log',
];

export function createDefaultStudioSection<K extends StudioSectionKey>(
  section: K
): EnvironmentStudioConfig[K] {
  const full = createDefaultStudioConfig();
  return cloneStudioConfig(full)[section];
}

export function createDefaultStudioConfig(): EnvironmentStudioConfig {
  return {
    atmosphere: {
      timeTransitionSeconds: 1.4,
      sunElevationDegOverride: null,
      sunAzimuthDegOverride: null,
      sunIntensityScale: 1.0,
      sunColorOverride: null,
      atmosphericScattering: 1.0,
      skyPreset: null,
      skyHourOverride: null,
      skyHeadingDeg: 200,
      skyLatitudeDeg: 35,
      skySeasonDeg: 0,
      moonPhase: 0.5,
      sunSize: 1.6,
      rayleighScale: null,
      mieScale: null,
      mieAnisotropyG: 0.76,
      ozoneScale: null,
      skyTimelapseSpeed: 0,
    },
    lighting: {
      ambientIntensityScale: 1.0,
      ambientColorOverride: null,
      hemiIntensityScale: 1.0,
      hemiDiffuseOverride: null,
      hemiGroundOverride: null,
      shadowResolution: null,
      shadowSoftness: null,
      shadowDistance: null,
      bloomEnabled: null,
      bloomWeight: 0.24,
      bloomThreshold: 0.9,
      exposureBias: 1.0,
      contrast: 1.0,
      saturation: 0,
      colorTempShift: 0,
      vignetteWeight: 1.0,
      filmGrainIntensity: 0.0,
    },
    cloudsAndFog: {
      cloudCoverageOverride: null,
      cloudDensityOverride: null,
      cloudHeightOffset: 0,
      cloudSpeedScale: 1.0,
      cloudDirectionDegOverride: null,
      fogDensityOverride: null,
      fogColorOverride: null,
      mistDensityScale: 1.0,
      mistHeightOffset: 0,
      cloudType: null,
      cloudDensityScale: null,
      cloudBaseKm: null,
      cloudThicknessKm: null,
      cloudScale: null,
      cloudErosion: null,
      cloudAmbientK: null,
      cloudSilverLining: null,
      cloudEvolution: 1.0,
      cirrusCoverage: null,
      altocumulusCoverage: null,
      skyLightningOverride: null,
      skyRainCurtainsOverride: null,
      skySeaRipplesOverride: null,
      skyRaymarchStepsOverride: null,
    },
    nature: {
      treeDensityScale: 1.0,
      speciesDensityScales: {
        pine: 1.0,
        spruce: 1.0,
        fir: 1.0,
        broadleaf: 1.0,
        dead: 1.0,
        log: 1.0,
      },
      treeSizeScale: 1.0,
      treeSizeVariation: 0.56,
      grassDensityScale: 1.0,
      grassHeightScale: 1.0,
      grassVariation: 0.85,
      shrubDensityScale: 1.0,
      rockDensityScale: 1.0,
      foliageFlutterScale: 1.0,
      vegetationSnowOverride: null,
    },
    weatherParticles: {
      particleDensityScale: 1.0,
      particleSizeScale: 1.0,
      particleSpeedScale: 1.0,
      particleLifetimeScale: 1.0,
      particleWindInfluence: 1.0,
      rainSplashScale: 1.0,
      groundImpactScale: 1.0,
      lightningEnabled: true,
      lightningFrequencyScale: 1.0,
      lightningIntensityScale: 1.0,
      thunderFrequencyScale: 1.0,
      thunderDelayScale: 1.0,
    },
    waterTerrain: {
      waterLevelOffset: 0,
      waterWaveIntensity: 1.0,
      iceThicknessScale: 1.0,
      iceCrackVisibility: 1.0,
      puddleDistribution: 1.0,
      puddleDepthScale: 1.0,
    },
    audio: {
      audioEnabled: true,
      masterVolume: 1.0,
      rainVolume: 1.0,
      windVolume: 1.0,
      stormThunderVolume: 1.0,
      snowSandAmbienceVolume: 1.0,
    },
  };
}

function cloneRgb(rgb: RgbTuple | null): RgbTuple | null {
  return rgb ? [rgb[0], rgb[1], rgb[2]] : null;
}

export function cloneStudioConfig(cfg: EnvironmentStudioConfig): EnvironmentStudioConfig {
  return {
    atmosphere: {
      ...cfg.atmosphere,
      sunColorOverride: cloneRgb(cfg.atmosphere.sunColorOverride),
    },
    lighting: {
      ...cfg.lighting,
      ambientColorOverride: cloneRgb(cfg.lighting.ambientColorOverride),
      hemiDiffuseOverride: cloneRgb(cfg.lighting.hemiDiffuseOverride),
      hemiGroundOverride: cloneRgb(cfg.lighting.hemiGroundOverride),
    },
    cloudsAndFog: {
      ...cfg.cloudsAndFog,
      fogColorOverride: cloneRgb(cfg.cloudsAndFog.fogColorOverride),
    },
    nature: {
      ...cfg.nature,
      speciesDensityScales: { ...cfg.nature.speciesDensityScales },
    },
    weatherParticles: { ...cfg.weatherParticles },
    waterTerrain: { ...cfg.waterTerrain },
    audio: { ...cfg.audio },
  };
}

export function resetStudioSection(
  cfg: EnvironmentStudioConfig,
  section: StudioSectionKey
): EnvironmentStudioConfig {
  const next = cloneStudioConfig(cfg);
  const def = createDefaultStudioConfig();
  return {
    ...next,
    [section]: def[section],
  };
}

export function rgbToHex(rgb: RgbTuple): string {
  const toHex = (c: number) =>
    Math.max(0, Math.min(255, Math.round(c * 255)))
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(rgb[0])}${toHex(rgb[1])}${toHex(rgb[2])}`;
}

export function hexToRgb(hex: string): RgbTuple | null {
  const clean = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return [r, g, b];
}

export function windVectorToDeg(x: number, z: number): number {
  const deg = (Math.atan2(z, x) * 180) / Math.PI;
  const norm = ((Math.round(deg) % 360) + 360) % 360;
  return norm;
}

// ============================================================
// Preset Persistence & Built-in Preset Protection
// ============================================================

export const CUSTOM_PRESETS_STORAGE_KEY = 'iron_trajectory_env_studio_presets_v1';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function getStorage(storage?: StorageLike): StorageLike | null {
  if (storage) return storage;
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  return null;
}

export function isBuiltInPresetId(id: string): boolean {
  return (BUILTIN_WEATHER_PRESET_IDS as readonly string[]).includes(id);
}

export function loadCustomPresets(storage?: StorageLike): CustomStudioPreset[] {
  const store = getStorage(storage);
  if (!store) return [];
  try {
    const raw = store.getItem(CUSTOM_PRESETS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const result: CustomStudioPreset[] = [];
    for (const item of parsed) {
      if (
        item &&
        typeof item === 'object' &&
        typeof item.id === 'string' &&
        !isBuiltInPresetId(item.id) &&
        typeof item.name === 'string' &&
        item.name.trim().length > 0
      ) {
        const validated = validateStudioPayloadObject(item.payload);
        if (validated.ok) {
          result.push({
            id: item.id,
            name: item.name.trim(),
            builtIn: false,
            createdAt: typeof item.createdAt === 'number' ? item.createdAt : Date.now(),
            updatedAt: typeof item.updatedAt === 'number' ? item.updatedAt : Date.now(),
            payload: validated.data,
          });
        }
      }
    }
    return result;
  } catch {
    return [];
  }
}

export function persistCustomPresets(
  presets: CustomStudioPreset[],
  storage?: StorageLike
): void {
  const store = getStorage(storage);
  if (!store) return;
  try {
    store.setItem(CUSTOM_PRESETS_STORAGE_KEY, JSON.stringify(presets));
  } catch {
    // Ignore quota errors
  }
}

export function saveCustomPreset(
  presets: CustomStudioPreset[],
  name: string,
  payload: FullStudioPresetPayload,
  overwriteId?: string,
  storage?: StorageLike
): { ok: true; presets: CustomStudioPreset[]; saved: CustomStudioPreset } | { ok: false; error: string } {
  const cleanName = name.trim();
  if (!cleanName) {
    return { ok: false, error: 'Preset name cannot be empty.' };
  }
  if (isBuiltInPresetId(cleanName.toLowerCase())) {
    return {
      ok: false,
      error: `"${cleanName}" is a protected built-in preset name. Choose a distinct custom name.`,
    };
  }
  if (overwriteId && isBuiltInPresetId(overwriteId)) {
    return { ok: false, error: 'Built-in presets are protected and cannot be overwritten.' };
  }

  const now = Date.now();
  const nextList = [...presets];
  if (overwriteId) {
    const idx = nextList.findIndex((p) => p.id === overwriteId);
    if (idx >= 0) {
      const updated: CustomStudioPreset = {
        ...nextList[idx],
        name: cleanName,
        updatedAt: now,
        payload: cloneFullPresetPayload(payload),
      };
      nextList[idx] = updated;
      persistCustomPresets(nextList, storage);
      return { ok: true, presets: nextList, saved: updated };
    }
  }

  const id = `custom-${now}-${Math.random().toString(36).slice(2, 7)}`;
  const created: CustomStudioPreset = {
    id,
    name: cleanName,
    builtIn: false,
    createdAt: now,
    updatedAt: now,
    payload: cloneFullPresetPayload(payload),
  };
  nextList.push(created);
  persistCustomPresets(nextList, storage);
  return { ok: true, presets: nextList, saved: created };
}

export function renameCustomPreset(
  presets: CustomStudioPreset[],
  id: string,
  nextName: string,
  storage?: StorageLike
): { ok: true; presets: CustomStudioPreset[] } | { ok: false; error: string } {
  if (isBuiltInPresetId(id)) {
    return { ok: false, error: 'Built-in presets cannot be renamed.' };
  }
  const cleanName = nextName.trim();
  if (!cleanName) {
    return { ok: false, error: 'Preset name cannot be empty.' };
  }
  if (isBuiltInPresetId(cleanName.toLowerCase())) {
    return { ok: false, error: `"${cleanName}" is reserved for a built-in preset.` };
  }
  const idx = presets.findIndex((p) => p.id === id);
  if (idx < 0) {
    return { ok: false, error: 'Custom preset not found.' };
  }
  const nextList = presets.map((p) =>
    p.id === id ? { ...p, name: cleanName, updatedAt: Date.now() } : p
  );
  persistCustomPresets(nextList, storage);
  return { ok: true, presets: nextList };
}

export function duplicateCustomPreset(
  presets: CustomStudioPreset[],
  sourcePreset: { name: string; payload: FullStudioPresetPayload },
  storage?: StorageLike
): { ok: true; presets: CustomStudioPreset[]; created: CustomStudioPreset } | { ok: false; error: string } {
  const baseName = `${sourcePreset.name} Copy`;
  const existingNames = new Set(presets.map((p) => p.name.toLowerCase()));
  let candidate = baseName;
  let counter = 2;
  while (existingNames.has(candidate.toLowerCase()) || isBuiltInPresetId(candidate.toLowerCase())) {
    candidate = `${baseName} ${counter++}`;
  }
  const res = saveCustomPreset(presets, candidate, sourcePreset.payload, undefined, storage);
  if (!res.ok) return res;
  return { ok: true, presets: res.presets, created: res.saved };
}

export function deleteCustomPreset(
  presets: CustomStudioPreset[],
  id: string,
  storage?: StorageLike
): { ok: true; presets: CustomStudioPreset[] } | { ok: false; error: string } {
  if (isBuiltInPresetId(id)) {
    return { ok: false, error: 'Built-in presets are protected and cannot be deleted.' };
  }
  const nextList = presets.filter((p) => p.id !== id);
  persistCustomPresets(nextList, storage);
  return { ok: true, presets: nextList };
}

export function cloneFullPresetPayload(
  payload: FullStudioPresetPayload
): FullStudioPresetPayload {
  return {
    version: 1,
    weatherPreset: payload.weatherPreset,
    timeOfDay: payload.timeOfDay,
    qualityTier: payload.qualityTier,
    overrides: { ...payload.overrides },
    reactionSettings: { ...payload.reactionSettings },
    studioConfig: cloneStudioConfig(payload.studioConfig),
  };
}

// ============================================================
// JSON Import / Export & Schema Validation
// ============================================================

export function exportStudioPresetJson(payload: FullStudioPresetPayload): string {
  return JSON.stringify(payload, null, 2);
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function validateNumberField(
  obj: Record<string, unknown>,
  key: string,
  fallback: number,
  min: number,
  max: number,
  errors: string[],
  allowNull = false
): number | null {
  const val = obj[key];
  if (val === undefined) return fallback;
  if (allowNull && val === null) return null;
  if (typeof val !== 'number' || !Number.isFinite(val)) {
    errors.push(`"${key}" must be a finite number${allowNull ? ' or null' : ''}.`);
    return fallback;
  }
  if (val < min || val > max) {
    errors.push(`"${key}" (${val}) is out of range [${min}, ${max}].`);
    return fallback;
  }
  return val;
}

function validateNullableNumberField(
  obj: Record<string, unknown>,
  key: string,
  fallback: number | null,
  min: number,
  max: number,
  errors: string[]
): number | null {
  const val = obj[key];
  if (val === undefined) return fallback;
  if (val === null) return null;
  if (typeof val !== 'number' || !Number.isFinite(val)) {
    errors.push(`"${key}" must be a finite number or null.`);
    return fallback;
  }
  if (val < min || val > max) {
    errors.push(`"${key}" (${val}) is out of range [${min}, ${max}].`);
    return fallback;
  }
  return val;
}

function validateBoolField(
  obj: Record<string, unknown>,
  key: string,
  fallback: boolean,
  errors: string[]
): boolean {
  const val = obj[key];
  if (val === undefined) return fallback;
  if (typeof val !== 'boolean') {
    errors.push(`"${key}" must be a boolean.`);
    return fallback;
  }
  return val;
}

function validateNullableBoolField(
  obj: Record<string, unknown>,
  key: string,
  fallback: boolean | null,
  errors: string[]
): boolean | null {
  const val = obj[key];
  if (val === undefined) return fallback;
  if (val === null) return null;
  if (typeof val !== 'boolean') {
    errors.push(`"${key}" must be a boolean or null.`);
    return fallback;
  }
  return val;
}

function validateRgbNullable(
  obj: Record<string, unknown>,
  key: string,
  errors: string[]
): RgbTuple | null {
  const val = obj[key];
  if (val === undefined || val === null) return null;
  if (
    !Array.isArray(val) ||
    val.length !== 3 ||
    val.some((c) => typeof c !== 'number' || !Number.isFinite(c) || c < 0 || c > 1)
  ) {
    errors.push(`"${key}" must be null or [r, g, b] with values in [0, 1].`);
    return null;
  }
  return [val[0] as number, val[1] as number, val[2] as number];
}

function validateEnumField<T extends string>(
  obj: Record<string, unknown>,
  key: string,
  allowed: readonly T[],
  fallback: T,
  errors: string[]
): T {
  const val = obj[key];
  if (val === undefined) return fallback;
  if (typeof val !== 'string' || !(allowed as readonly string[]).includes(val)) {
    errors.push(`"${key}" must be one of: ${allowed.join(', ')}.`);
    return fallback;
  }
  return val as T;
}

export function validateStudioPayloadObject(
  raw: unknown
): { ok: true; data: FullStudioPresetPayload } | { ok: false; error: string } {
  if (!isPlainObject(raw)) {
    return { ok: false, error: 'Root preset payload must be a JSON object.' };
  }

  const errors: string[] = [];
  if (raw.version !== undefined && raw.version !== 1) {
    errors.push(`Unsupported preset version "${String(raw.version)}" (expected 1).`);
  }

  const weatherPreset = validateEnumField(
    raw,
    'weatherPreset',
    BUILTIN_WEATHER_PRESET_IDS,
    'sunny',
    errors
  );
  const timeOfDay = validateEnumField(
    raw,
    'timeOfDay',
    VALID_TIME_OF_DAY_PRESETS,
    'daytime',
    errors
  );
  const qualityTier = validateEnumField(
    raw,
    'qualityTier',
    VALID_QUALITY_TIERS,
    'high',
    errors
  );

  const defOverrides = createDefaultWeatherOverrides();
  const rawOverrides = raw.overrides === undefined ? {} : raw.overrides;
  if (!isPlainObject(rawOverrides)) {
    errors.push('"overrides" must be an object.');
  }
  const ovObj = isPlainObject(rawOverrides) ? rawOverrides : {};
  const overrides: WeatherOverrideParams = {
    seasonOverride: validateEnumField(
      ovObj,
      'seasonOverride',
      VALID_SEASON_OVERRIDES,
      defOverrides.seasonOverride,
      errors
    ),
    precipitationTypeOverride: validateEnumField(
      ovObj,
      'precipitationTypeOverride',
      VALID_PRECIP_OVERRIDES,
      defOverrides.precipitationTypeOverride,
      errors
    ),
    temperatureOverride: validateNullableNumberField(ovObj, 'temperatureOverride', null, -40, 60, errors),
    windSpeedOverride: validateNullableNumberField(ovObj, 'windSpeedOverride', null, 0, 35, errors),
    windAngleDegOverride: validateNullableNumberField(ovObj, 'windAngleDegOverride', null, 0, 360, errors),
    precipitationIntensityOverride: validateNullableNumberField(
      ovObj,
      'precipitationIntensityOverride',
      null,
      0,
      1,
      errors
    ),
    freezeOverride: validateNullableNumberField(ovObj, 'freezeOverride', null, 0, 1, errors),
    groundWetnessOverride: validateNullableNumberField(ovObj, 'groundWetnessOverride', null, 0, 1, errors),
    mudLevelOverride: validateNullableNumberField(ovObj, 'mudLevelOverride', null, 0, 1, errors),
    snowAccumulationOverride: validateNullableNumberField(ovObj, 'snowAccumulationOverride', null, 0, 1, errors),
    sandDepositionOverride: validateNullableNumberField(ovObj, 'sandDepositionOverride', null, 0, 1, errors),
  };

  const defReact = createDefaultReactionSettings();
  const rawReact = raw.reactionSettings === undefined ? {} : raw.reactionSettings;
  if (!isPlainObject(rawReact)) {
    errors.push('"reactionSettings" must be an object.');
  }
  const rObj = isPlainObject(rawReact) ? rawReact : {};
  const reactionSettings: WeatherReactionSettings = {
    reactionIntensity: validateNumberField(rObj, 'reactionIntensity', defReact.reactionIntensity, 0, 2.5, errors)!,
    wetnessAccumRate: validateNumberField(rObj, 'wetnessAccumRate', defReact.wetnessAccumRate, 0, 2.5, errors)!,
    snowAccumRate: validateNumberField(rObj, 'snowAccumRate', defReact.snowAccumRate, 0, 2.5, errors)!,
    freezeRate: validateNumberField(rObj, 'freezeRate', defReact.freezeRate, 0, 2.5, errors)!,
    sandAccumRate: validateNumberField(rObj, 'sandAccumRate', defReact.sandAccumRate, 0, 2.5, errors)!,
    droughtRate: validateNumberField(rObj, 'droughtRate', defReact.droughtRate, 0, 2.5, errors)!,
    windResponseScale: validateNumberField(rObj, 'windResponseScale', defReact.windResponseScale, 0, 2.5, errors)!,
    waterRoughnessOverride: validateNullableNumberField(rObj, 'waterRoughnessOverride', null, 0.02, 0.9, errors),
    waterTransparencyOverride: validateNullableNumberField(rObj, 'waterTransparencyOverride', null, 0.1, 1.0, errors),
    waterReflectionScale: validateNumberField(rObj, 'waterReflectionScale', defReact.waterReflectionScale, 0, 2.0, errors)!,
    waterTintStrength: validateNumberField(rObj, 'waterTintStrength', defReact.waterTintStrength, 0.1, 2.0, errors)!,
  };

  const defStudio = createDefaultStudioConfig();
  const rawStudio = raw.studioConfig === undefined ? {} : raw.studioConfig;
  if (!isPlainObject(rawStudio)) {
    errors.push('"studioConfig" must be an object.');
  }
  const sObj = isPlainObject(rawStudio) ? rawStudio : {};

  const atmObj = isPlainObject(sObj.atmosphere) ? sObj.atmosphere : {};
  if (sObj.atmosphere !== undefined && !isPlainObject(sObj.atmosphere)) {
    errors.push('"studioConfig.atmosphere" must be an object.');
  }
  let skyPresetVal: CinematicSkyPresetId | null = null;
  if (atmObj.skyPreset !== undefined && atmObj.skyPreset !== null) {
    if (
      typeof atmObj.skyPreset === 'string' &&
      (CINEMATIC_SKY_PRESET_IDS as readonly string[]).includes(atmObj.skyPreset)
    ) {
      skyPresetVal = atmObj.skyPreset as CinematicSkyPresetId;
    } else {
      errors.push('"skyPreset" must be null or a valid cinematic sky preset.');
    }
  }
  const atmosphere: AtmosphereStudioConfig = {
    timeTransitionSeconds: validateNumberField(
      atmObj,
      'timeTransitionSeconds',
      defStudio.atmosphere.timeTransitionSeconds,
      0,
      30,
      errors
    )!,
    sunElevationDegOverride: validateNullableNumberField(atmObj, 'sunElevationDegOverride', null, -15, 89, errors),
    sunAzimuthDegOverride: validateNullableNumberField(atmObj, 'sunAzimuthDegOverride', null, -180, 180, errors),
    sunIntensityScale: validateNumberField(atmObj, 'sunIntensityScale', defStudio.atmosphere.sunIntensityScale, 0.1, 3.0, errors)!,
    sunColorOverride: validateRgbNullable(atmObj, 'sunColorOverride', errors),
    atmosphericScattering: validateNumberField(atmObj, 'atmosphericScattering', defStudio.atmosphere.atmosphericScattering, 0.1, 2.5, errors)!,
    skyPreset: skyPresetVal,
    skyHourOverride: validateNullableNumberField(atmObj, 'skyHourOverride', null, 0, 24, errors),
    skyHeadingDeg: validateNumberField(atmObj, 'skyHeadingDeg', defStudio.atmosphere.skyHeadingDeg, 0, 360, errors)!,
    skyLatitudeDeg: validateNumberField(atmObj, 'skyLatitudeDeg', defStudio.atmosphere.skyLatitudeDeg, 0, 75, errors)!,
    skySeasonDeg: validateNumberField(atmObj, 'skySeasonDeg', defStudio.atmosphere.skySeasonDeg, -23.5, 23.5, errors)!,
    moonPhase: validateNumberField(atmObj, 'moonPhase', defStudio.atmosphere.moonPhase, 0, 1, errors)!,
    sunSize: validateNumberField(atmObj, 'sunSize', defStudio.atmosphere.sunSize, 0.5, 5.0, errors)!,
    rayleighScale: validateNullableNumberField(atmObj, 'rayleighScale', null, 0.3, 3.0, errors),
    mieScale: validateNullableNumberField(atmObj, 'mieScale', null, 0.1, 8.0, errors),
    mieAnisotropyG: validateNumberField(atmObj, 'mieAnisotropyG', defStudio.atmosphere.mieAnisotropyG, 0.5, 0.95, errors)!,
    ozoneScale: validateNullableNumberField(atmObj, 'ozoneScale', null, 0, 3.0, errors),
    skyTimelapseSpeed: validateNumberField(atmObj, 'skyTimelapseSpeed', defStudio.atmosphere.skyTimelapseSpeed, 0, 2.0, errors)!,
  };

  const litObj = isPlainObject(sObj.lighting) ? sObj.lighting : {};
  if (sObj.lighting !== undefined && !isPlainObject(sObj.lighting)) {
    errors.push('"studioConfig.lighting" must be an object.');
  }
  let shadowRes: 512 | 1024 | 2048 | 4096 | null = null;
  if (litObj.shadowResolution !== undefined && litObj.shadowResolution !== null) {
    if (
      litObj.shadowResolution === 512 ||
      litObj.shadowResolution === 1024 ||
      litObj.shadowResolution === 2048 ||
      litObj.shadowResolution === 4096
    ) {
      shadowRes = litObj.shadowResolution;
    } else {
      errors.push('"shadowResolution" must be null, 512, 1024, 2048, or 4096.');
    }
  }
  const lighting: LightingStudioConfig = {
    ambientIntensityScale: validateNumberField(litObj, 'ambientIntensityScale', defStudio.lighting.ambientIntensityScale, 0.1, 3.0, errors)!,
    ambientColorOverride: validateRgbNullable(litObj, 'ambientColorOverride', errors),
    hemiIntensityScale: validateNumberField(litObj, 'hemiIntensityScale', defStudio.lighting.hemiIntensityScale, 0.1, 3.0, errors)!,
    hemiDiffuseOverride: validateRgbNullable(litObj, 'hemiDiffuseOverride', errors),
    hemiGroundOverride: validateRgbNullable(litObj, 'hemiGroundOverride', errors),
    shadowResolution: shadowRes,
    shadowSoftness: validateNullableNumberField(litObj, 'shadowSoftness', null, 0, 2, errors),
    shadowDistance: validateNullableNumberField(litObj, 'shadowDistance', null, 80, 500, errors),
    bloomEnabled: validateNullableBoolField(litObj, 'bloomEnabled', null, errors),
    bloomWeight: validateNumberField(litObj, 'bloomWeight', defStudio.lighting.bloomWeight, 0, 2.0, errors)!,
    bloomThreshold: validateNumberField(litObj, 'bloomThreshold', defStudio.lighting.bloomThreshold, 0.1, 2.0, errors)!,
    exposureBias: validateNumberField(litObj, 'exposureBias', defStudio.lighting.exposureBias, 0.2, 4.0, errors)!,
    contrast: validateNumberField(litObj, 'contrast', defStudio.lighting.contrast, 0.5, 1.8, errors)!,
    saturation: validateNumberField(litObj, 'saturation', defStudio.lighting.saturation, -100, 100, errors)!,
    colorTempShift: validateNumberField(litObj, 'colorTempShift', defStudio.lighting.colorTempShift, -80, 80, errors)!,
    vignetteWeight: validateNumberField(litObj, 'vignetteWeight', defStudio.lighting.vignetteWeight, 0, 4.5, errors)!,
    filmGrainIntensity: validateNumberField(litObj, 'filmGrainIntensity', defStudio.lighting.filmGrainIntensity, 0, 1.0, errors)!,
  };

  const cfObj = isPlainObject(sObj.cloudsAndFog) ? sObj.cloudsAndFog : {};
  if (sObj.cloudsAndFog !== undefined && !isPlainObject(sObj.cloudsAndFog)) {
    errors.push('"studioConfig.cloudsAndFog" must be an object.');
  }
  let skyStepsVal: 36 | 56 | 80 | 112 | null = null;
  if (cfObj.skyRaymarchStepsOverride !== undefined && cfObj.skyRaymarchStepsOverride !== null) {
    if (
      cfObj.skyRaymarchStepsOverride === 36 ||
      cfObj.skyRaymarchStepsOverride === 56 ||
      cfObj.skyRaymarchStepsOverride === 80 ||
      cfObj.skyRaymarchStepsOverride === 112
    ) {
      skyStepsVal = cfObj.skyRaymarchStepsOverride;
    } else {
      errors.push('"skyRaymarchStepsOverride" must be null, 36, 56, 80, or 112.');
    }
  }
  const cloudsAndFog: CloudsFogStudioConfig = {
    cloudCoverageOverride: validateNullableNumberField(cfObj, 'cloudCoverageOverride', null, 0, 1, errors),
    cloudDensityOverride: validateNullableNumberField(cfObj, 'cloudDensityOverride', null, 0, 1, errors),
    cloudHeightOffset: validateNumberField(cfObj, 'cloudHeightOffset', defStudio.cloudsAndFog.cloudHeightOffset, -25, 35, errors)!,
    cloudSpeedScale: validateNumberField(cfObj, 'cloudSpeedScale', defStudio.cloudsAndFog.cloudSpeedScale, 0, 8, errors)!,
    cloudDirectionDegOverride: validateNullableNumberField(cfObj, 'cloudDirectionDegOverride', null, 0, 360, errors),
    fogDensityOverride: validateNullableNumberField(cfObj, 'fogDensityOverride', null, 0.0002, 0.04, errors),
    fogColorOverride: validateRgbNullable(cfObj, 'fogColorOverride', errors),
    mistDensityScale: validateNumberField(cfObj, 'mistDensityScale', defStudio.cloudsAndFog.mistDensityScale, 0, 3.0, errors)!,
    mistHeightOffset: validateNumberField(cfObj, 'mistHeightOffset', defStudio.cloudsAndFog.mistHeightOffset, -4, 12, errors)!,
    cloudType: validateNullableNumberField(cfObj, 'cloudType', null, 0, 1, errors),
    cloudDensityScale: validateNullableNumberField(cfObj, 'cloudDensityScale', null, 0.2, 3.0, errors),
    cloudBaseKm: validateNullableNumberField(cfObj, 'cloudBaseKm', null, 0.4, 6.0, errors),
    cloudThicknessKm: validateNullableNumberField(cfObj, 'cloudThicknessKm', null, 0.4, 6.0, errors),
    cloudScale: validateNullableNumberField(cfObj, 'cloudScale', null, 0.4, 3.0, errors),
    cloudErosion: validateNullableNumberField(cfObj, 'cloudErosion', null, 0, 1.0, errors),
    cloudAmbientK: validateNullableNumberField(cfObj, 'cloudAmbientK', null, 0, 2.0, errors),
    cloudSilverLining: validateNullableNumberField(cfObj, 'cloudSilverLining', null, 0, 1.0, errors),
    cloudEvolution: validateNumberField(cfObj, 'cloudEvolution', defStudio.cloudsAndFog.cloudEvolution, 0, 3.0, errors)!,
    cirrusCoverage: validateNullableNumberField(cfObj, 'cirrusCoverage', null, 0, 1.0, errors),
    altocumulusCoverage: validateNullableNumberField(cfObj, 'altocumulusCoverage', null, 0, 1.0, errors),
    skyLightningOverride: validateNullableNumberField(cfObj, 'skyLightningOverride', null, 0, 1.0, errors),
    skyRainCurtainsOverride: validateNullableNumberField(cfObj, 'skyRainCurtainsOverride', null, 0, 1.0, errors),
    skySeaRipplesOverride: validateNullableNumberField(cfObj, 'skySeaRipplesOverride', null, 0, 3.0, errors),
    skyRaymarchStepsOverride: skyStepsVal,
  };

  const natObj = isPlainObject(sObj.nature) ? sObj.nature : {};
  if (sObj.nature !== undefined && !isPlainObject(sObj.nature)) {
    errors.push('"studioConfig.nature" must be an object.');
  }
  const spObj = isPlainObject(natObj.speciesDensityScales) ? natObj.speciesDensityScales : {};
  if (natObj.speciesDensityScales !== undefined && !isPlainObject(natObj.speciesDensityScales)) {
    errors.push('"studioConfig.nature.speciesDensityScales" must be an object.');
  }
  const nature: NatureStudioConfig = {
    treeDensityScale: validateNumberField(natObj, 'treeDensityScale', defStudio.nature.treeDensityScale, 0, 2.5, errors)!,
    speciesDensityScales: {
      pine: validateNumberField(spObj, 'pine', 1, 0, 2.5, errors)!,
      spruce: validateNumberField(spObj, 'spruce', 1, 0, 2.5, errors)!,
      fir: validateNumberField(spObj, 'fir', 1, 0, 2.5, errors)!,
      broadleaf: validateNumberField(spObj, 'broadleaf', 1, 0, 2.5, errors)!,
      dead: validateNumberField(spObj, 'dead', 1, 0, 2.5, errors)!,
      log: validateNumberField(spObj, 'log', 1, 0, 2.5, errors)!,
    },
    treeSizeScale: validateNumberField(natObj, 'treeSizeScale', defStudio.nature.treeSizeScale, 0.4, 2.2, errors)!,
    treeSizeVariation: validateNumberField(natObj, 'treeSizeVariation', defStudio.nature.treeSizeVariation, 0, 1.5, errors)!,
    grassDensityScale: validateNumberField(natObj, 'grassDensityScale', defStudio.nature.grassDensityScale, 0, 2.5, errors)!,
    grassHeightScale: validateNumberField(natObj, 'grassHeightScale', defStudio.nature.grassHeightScale, 0.3, 2.5, errors)!,
    grassVariation: validateNumberField(natObj, 'grassVariation', defStudio.nature.grassVariation, 0, 1.5, errors)!,
    shrubDensityScale: validateNumberField(natObj, 'shrubDensityScale', defStudio.nature.shrubDensityScale, 0, 2.5, errors)!,
    rockDensityScale: validateNumberField(natObj, 'rockDensityScale', defStudio.nature.rockDensityScale, 0, 2.5, errors)!,
    foliageFlutterScale: validateNumberField(natObj, 'foliageFlutterScale', defStudio.nature.foliageFlutterScale, 0, 3.0, errors)!,
    vegetationSnowOverride: validateNullableNumberField(natObj, 'vegetationSnowOverride', null, 0, 1, errors),
  };

  const wpObj = isPlainObject(sObj.weatherParticles) ? sObj.weatherParticles : {};
  if (sObj.weatherParticles !== undefined && !isPlainObject(sObj.weatherParticles)) {
    errors.push('"studioConfig.weatherParticles" must be an object.');
  }
  const weatherParticles: WeatherParticlesStudioConfig = {
    particleDensityScale: validateNumberField(wpObj, 'particleDensityScale', defStudio.weatherParticles.particleDensityScale, 0, 3.0, errors)!,
    particleSizeScale: validateNumberField(wpObj, 'particleSizeScale', defStudio.weatherParticles.particleSizeScale, 0.3, 3.0, errors)!,
    particleSpeedScale: validateNumberField(wpObj, 'particleSpeedScale', defStudio.weatherParticles.particleSpeedScale, 0.2, 3.0, errors)!,
    particleLifetimeScale: validateNumberField(wpObj, 'particleLifetimeScale', defStudio.weatherParticles.particleLifetimeScale, 0.2, 3.0, errors)!,
    particleWindInfluence: validateNumberField(wpObj, 'particleWindInfluence', defStudio.weatherParticles.particleWindInfluence, 0, 3.0, errors)!,
    rainSplashScale: validateNumberField(wpObj, 'rainSplashScale', defStudio.weatherParticles.rainSplashScale, 0, 3.0, errors)!,
    groundImpactScale: validateNumberField(wpObj, 'groundImpactScale', defStudio.weatherParticles.groundImpactScale, 0, 3.0, errors)!,
    lightningEnabled: validateBoolField(wpObj, 'lightningEnabled', defStudio.weatherParticles.lightningEnabled, errors),
    lightningFrequencyScale: validateNumberField(wpObj, 'lightningFrequencyScale', defStudio.weatherParticles.lightningFrequencyScale, 0.1, 4.0, errors)!,
    lightningIntensityScale: validateNumberField(wpObj, 'lightningIntensityScale', defStudio.weatherParticles.lightningIntensityScale, 0.1, 3.0, errors)!,
    thunderFrequencyScale: validateNumberField(wpObj, 'thunderFrequencyScale', defStudio.weatherParticles.thunderFrequencyScale, 0.1, 4.0, errors)!,
    thunderDelayScale: validateNumberField(wpObj, 'thunderDelayScale', defStudio.weatherParticles.thunderDelayScale, 0.1, 3.0, errors)!,
  };

  const wtObj = isPlainObject(sObj.waterTerrain) ? sObj.waterTerrain : {};
  if (sObj.waterTerrain !== undefined && !isPlainObject(sObj.waterTerrain)) {
    errors.push('"studioConfig.waterTerrain" must be an object.');
  }
  const waterTerrain: WaterTerrainStudioConfig = {
    waterLevelOffset: validateNumberField(wtObj, 'waterLevelOffset', defStudio.waterTerrain.waterLevelOffset, -3.5, 3.5, errors)!,
    waterWaveIntensity: validateNumberField(wtObj, 'waterWaveIntensity', defStudio.waterTerrain.waterWaveIntensity, 0, 3.0, errors)!,
    iceThicknessScale: validateNumberField(wtObj, 'iceThicknessScale', defStudio.waterTerrain.iceThicknessScale, 0.2, 2.5, errors)!,
    iceCrackVisibility: validateNumberField(wtObj, 'iceCrackVisibility', defStudio.waterTerrain.iceCrackVisibility, 0, 3.0, errors)!,
    puddleDistribution: validateNumberField(wtObj, 'puddleDistribution', defStudio.waterTerrain.puddleDistribution, 0, 2.5, errors)!,
    puddleDepthScale: validateNumberField(wtObj, 'puddleDepthScale', defStudio.waterTerrain.puddleDepthScale, 0.1, 2.5, errors)!,
  };

  const audObj = isPlainObject(sObj.audio) ? sObj.audio : {};
  if (sObj.audio !== undefined && !isPlainObject(sObj.audio)) {
    errors.push('"studioConfig.audio" must be an object.');
  }
  const audio: AudioStudioConfig = {
    audioEnabled: validateBoolField(audObj, 'audioEnabled', defStudio.audio.audioEnabled, errors),
    masterVolume: validateNumberField(audObj, 'masterVolume', defStudio.audio.masterVolume, 0, 1, errors)!,
    rainVolume: validateNumberField(audObj, 'rainVolume', defStudio.audio.rainVolume, 0, 1.5, errors)!,
    windVolume: validateNumberField(audObj, 'windVolume', defStudio.audio.windVolume, 0, 1.5, errors)!,
    stormThunderVolume: validateNumberField(audObj, 'stormThunderVolume', defStudio.audio.stormThunderVolume, 0, 1.5, errors)!,
    snowSandAmbienceVolume: validateNumberField(audObj, 'snowSandAmbienceVolume', defStudio.audio.snowSandAmbienceVolume, 0, 1.5, errors)!,
  };

  if (errors.length > 0) {
    return { ok: false, error: errors[0] };
  }

  return {
    ok: true,
    data: {
      version: 1,
      weatherPreset,
      timeOfDay,
      qualityTier,
      overrides,
      reactionSettings,
      studioConfig: {
        atmosphere,
        lighting,
        cloudsAndFog,
        nature,
        weatherParticles,
        waterTerrain,
        audio,
      },
    },
  };
}

export function validateAndParseStudioJson(
  jsonText: string
): { ok: true; data: FullStudioPresetPayload } | { ok: false; error: string } {
  const trimmed = jsonText.trim();
  if (!trimmed) {
    return { ok: false, error: 'Preset JSON is empty.' };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch (err) {
    return {
      ok: false,
      error: `Invalid JSON syntax: ${err instanceof Error ? err.message : 'parse error'}.`,
    };
  }
  return validateStudioPayloadObject(parsed);
}
