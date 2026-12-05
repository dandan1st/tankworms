import type {
  AtmosphereStudioConfig,
  CloudsFogStudioConfig,
  LightingStudioConfig,
} from '../world/StudioConfig';
import type { WorldQualityTier } from '../world/WorldConfig';
import type { BiomeKind, RgbTuple, WorldWeatherState } from '../world/WorldState';
import type { TimeOfDayPreset } from './SunSystem';

export const SKY_SUN_INTENSITY = 22;
export const SKY_MOON_RATIO = 0.04;
export const SKY_CLOUD_SUN_MUL = 1.8;

const D2R = Math.PI / 180;
const RG = 6360;
const RA = 6420;
const BETA_R: RgbTuple = [5.8e-3, 13.5e-3, 33.1e-3];
const BETA_M = 21e-3;
const BETA_O: RgbTuple = [0.65e-3, 1.881e-3, 0.085e-3];

export type CinematicSkyPresetId =
  | 'Clear midday'
  | 'Cumulus afternoon'
  | 'Golden hour'
  | 'Dramatic sunset'
  | 'Dawn'
  | 'Overcast'
  | 'Thunderstorm'
  | 'Blue hour'
  | 'Moonlit night';

export const CINEMATIC_SKY_PRESET_IDS: readonly CinematicSkyPresetId[] = [
  'Clear midday',
  'Cumulus afternoon',
  'Golden hour',
  'Dramatic sunset',
  'Dawn',
  'Overcast',
  'Thunderstorm',
  'Blue hour',
  'Moonlit night',
];

export interface CinematicSkyParams {
  hour: number;
  heading: number;
  lat: number;
  season: number;
  moonPhase: number;
  sunSize: number;
  ray: number;
  mie: number;
  mieG: number;
  ozone: number;
  cover: number;
  type: number;
  dens: number;
  base: number;
  thick: number;
  scale: number;
  erode: number;
  ambK: number;
  silver: number;
  wind: number;
  windDir: number;
  evolve: number;
  cirrus: number;
  alto: number;
  lightning: number;
  rain: number;
  sea: number;
}

export interface CinematicSkyPostPreset {
  exposure: number;
  bloom: number;
  contrast: number;
  saturation: number;
  vignette: number;
  grain: number;
}

export interface CinematicSkyPresetSpec {
  id: CinematicSkyPresetId;
  params: Partial<CinematicSkyParams>;
  post: Partial<CinematicSkyPostPreset>;
}

export const BASE_CINEMATIC_SKY_PARAMS: CinematicSkyParams = {
  hour: 13.8,
  heading: 200,
  lat: 35,
  season: 0,
  moonPhase: 0.5,
  sunSize: 1.6,
  ray: 1.0,
  mie: 1.0,
  mieG: 0.76,
  ozone: 1.0,
  cover: 0.4,
  type: 0.5,
  dens: 1.1,
  base: 1.4,
  thick: 2.0,
  scale: 1.0,
  erode: 0.7,
  ambK: 1.0,
  silver: 0.6,
  wind: 1.2,
  windDir: 70,
  evolve: 1.0,
  cirrus: 0.2,
  alto: 0.0,
  lightning: 0.0,
  rain: 0.0,
  sea: 0.0,
};

export const BASE_CINEMATIC_POST_PRESET: CinematicSkyPostPreset = {
  exposure: 1.0,
  bloom: 0.35,
  contrast: 1.06,
  saturation: 1.05,
  vignette: 0.35,
  grain: 0.15,
};

export const CINEMATIC_SKY_PRESETS: Record<CinematicSkyPresetId, CinematicSkyPresetSpec> = {
  'Clear midday': {
    id: 'Clear midday',
    params: { hour: 12.3, cover: 0.07, type: 0.45, mie: 0.55, cirrus: 0.12, sea: 0.6 },
    post: { exposure: 0.95 },
  },
  'Cumulus afternoon': {
    id: 'Cumulus afternoon',
    params: {
      hour: 14.7,
      cover: 0.44,
      type: 0.5,
      dens: 1.2,
      thick: 2.4,
      mie: 0.9,
      erode: 0.75,
      cirrus: 0.22,
      alto: 0.05,
    },
    post: {},
  },
  'Golden hour': {
    id: 'Golden hour',
    params: {
      hour: 17.15,
      cover: 0.4,
      type: 0.5,
      mie: 1.5,
      cirrus: 0.45,
      alto: 0.25,
      silver: 0.9,
    },
    post: { bloom: 0.45 },
  },
  'Dramatic sunset': {
    id: 'Dramatic sunset',
    params: {
      hour: 17.88,
      cover: 0.5,
      type: 0.3,
      base: 1.9,
      thick: 1.5,
      dens: 1.05,
      mie: 2.2,
      ozone: 1.3,
      cirrus: 0.8,
      alto: 0.75,
      silver: 1.0,
    },
    post: { exposure: 0.9, bloom: 0.55, saturation: 1.15 },
  },
  Dawn: {
    id: 'Dawn',
    params: {
      hour: 6.03,
      cover: 0.42,
      type: 0.25,
      base: 1.0,
      thick: 1.1,
      mie: 1.7,
      cirrus: 0.6,
      alto: 0.3,
      sea: 0.45,
    },
    post: { exposure: 1.15, bloom: 0.4 },
  },
  Overcast: {
    id: 'Overcast',
    params: {
      hour: 13.5,
      cover: 0.95,
      type: 0.08,
      base: 1.0,
      thick: 2.2,
      dens: 1.6,
      erode: 0.35,
      mie: 2.2,
      cirrus: 0.0,
      sea: 1.1,
      ambK: 1.1,
    },
    post: { exposure: 1.2, bloom: 0.12, saturation: 0.85 },
  },
  Thunderstorm: {
    id: 'Thunderstorm',
    params: {
      hour: 15.9,
      cover: 0.9,
      type: 1.0,
      base: 0.8,
      thick: 5.2,
      dens: 2.1,
      scale: 1.5,
      erode: 0.85,
      mie: 3.2,
      ambK: 0.55,
      wind: 3.0,
      lightning: 1.0,
      rain: 0.9,
      sea: 2.4,
      cirrus: 0.0,
    },
    post: { exposure: 0.9, contrast: 1.12, saturation: 0.8, vignette: 0.5 },
  },
  'Blue hour': {
    id: 'Blue hour',
    params: {
      hour: 18.42,
      cover: 0.3,
      type: 0.4,
      base: 2.0,
      thick: 1.5,
      ozone: 1.6,
      cirrus: 0.6,
      alto: 0.4,
    },
    post: { exposure: 1.7 },
  },
  'Moonlit night': {
    id: 'Moonlit night',
    params: {
      hour: 21.2,
      moonPhase: 0.5,
      cover: 0.35,
      type: 0.45,
      mie: 0.8,
      cirrus: 0.3,
      sea: 0.6,
    },
    post: { exposure: 2.3, bloom: 0.5, saturation: 1.1 },
  },
};

export interface SkyRaymarchQuality {
  steps: number;
  atmN: number;
}

export function getSkyRaymarchQuality(
  tier: WorldQualityTier,
  isSoftwareRenderer: boolean,
  stepsOverride?: 36 | 56 | 80 | 112 | null
): SkyRaymarchQuality {
  if (stepsOverride) {
    const atmN =
      stepsOverride >= 112 ? 24 : stepsOverride >= 80 ? 18 : stepsOverride >= 56 ? 14 : 10;
    return { steps: stepsOverride, atmN };
  }
  if (isSoftwareRenderer) {
    return { steps: 24, atmN: 8 };
  }
  switch (tier) {
    case 'low':
      return { steps: 36, atmN: 10 };
    case 'medium':
      return { steps: 56, atmN: 14 };
    case 'high':
      return { steps: 80, atmN: 18 };
    case 'ultra':
      return { steps: 112, atmN: 24 };
  }
}

export function presetToStudioPatches(presetId: CinematicSkyPresetId): {
  atmosphere: Partial<AtmosphereStudioConfig>;
  cloudsAndFog: Partial<CloudsFogStudioConfig>;
  lighting: Partial<LightingStudioConfig>;
} {
  const spec = CINEMATIC_SKY_PRESETS[presetId];
  const p = { ...BASE_CINEMATIC_SKY_PARAMS, ...spec.params };
  const post = { ...BASE_CINEMATIC_POST_PRESET, ...spec.post };

  return {
    atmosphere: {
      skyHourOverride: p.hour,
      moonPhase: p.moonPhase,
      rayleighScale: p.ray,
      mieScale: p.mie,
      mieAnisotropyG: p.mieG,
      ozoneScale: p.ozone,
      sunSize: p.sunSize,
      sunElevationDegOverride: null,
      sunAzimuthDegOverride: null,
    },
    cloudsAndFog: {
      cloudCoverageOverride: p.cover,
      cloudDensityOverride: clamp01((p.dens - 0.2) / 2.8),
      cloudType: p.type,
      cloudDensityScale: p.dens,
      cloudBaseKm: p.base,
      cloudThicknessKm: p.thick,
      cloudScale: p.scale,
      cloudErosion: p.erode,
      cloudAmbientK: p.ambK,
      cloudSilverLining: p.silver,
      cloudEvolution: p.evolve,
      cloudSpeedScale: Number((p.wind / 1.2).toFixed(2)),
      cloudDirectionDegOverride: p.windDir,
      cirrusCoverage: p.cirrus,
      altocumulusCoverage: p.alto,
      skyLightningOverride: p.lightning,
      skyRainCurtainsOverride: p.rain,
      skySeaRipplesOverride: p.sea,
    },
    lighting: {
      exposureBias: post.exposure,
      bloomWeight: Number((post.bloom * 0.6).toFixed(2)),
      contrast: post.contrast,
      saturation: Math.round((post.saturation - 1) * 100),
      vignetteWeight: Number((post.vignette * 3.0).toFixed(2)),
      filmGrainIntensity: post.grain,
    },
  };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function clamp01(v: number): number {
  return clamp(v, 0, 1);
}

function smoothstep(a: number, b: number, x: number): number {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}

function dot3(a: readonly [number, number, number], b: readonly [number, number, number]): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function normalize3(x: number, y: number, z: number): RgbTuple {
  const len = Math.hypot(x, y, z) || 1;
  return [x / len, y / len, z / len];
}

function raySphere(
  p: readonly [number, number, number],
  d: readonly [number, number, number],
  R: number
): [number, number] | null {
  const b = dot3(p, d);
  const c = dot3(p, p) - R * R;
  const D = b * b - c;
  if (D < 0) return null;
  const s = Math.sqrt(D);
  return [-b - s, -b + s];
}

function lightTau(
  p: readonly [number, number, number],
  L: readonly [number, number, number]
): [number, number, number] | null {
  const r = Math.hypot(p[0], p[1], p[2]);
  const k = RG / r;
  const ch = -Math.sqrt(Math.max(1 - k * k, 0));
  if (dot3(p, L) / r < ch) return null;
  const hit = raySphere(p, L, RA);
  if (!hit) return null;
  const len = hit[1];
  let R = 0;
  let M = 0;
  let O = 0;
  const n = 16;
  for (let j = 0; j < n; j++) {
    const a0 = j / n;
    const a1 = (j + 1) / n;
    const s0 = len * a0 * a0;
    const s1 = len * a1 * a1;
    const sm = (s0 + s1) * 0.5;
    const sd = s1 - s0;
    const h = Math.hypot(p[0] + L[0] * sm, p[1] + L[1] * sm, p[2] + L[2] * sm) - RG;
    R += Math.exp(-h / 8) * sd;
    M += Math.exp(-h / 1.2) * sd;
    O += Math.max(0, 1 - Math.abs(h - 25) / 15) * sd;
  }
  return [R, M, O];
}

function transAt(
  od: readonly [number, number, number] | null,
  rayScale: number,
  mieScale: number,
  ozoneScale: number
): RgbTuple {
  if (!od) return [0, 0, 0];
  return [
    Math.exp(-(BETA_R[0] * rayScale * od[0] + BETA_M * 1.11 * mieScale * od[1] + BETA_O[0] * ozoneScale * od[2])),
    Math.exp(-(BETA_R[1] * rayScale * od[0] + BETA_M * 1.11 * mieScale * od[1] + BETA_O[1] * ozoneScale * od[2])),
    Math.exp(-(BETA_R[2] * rayScale * od[0] + BETA_M * 1.11 * mieScale * od[1] + BETA_O[2] * ozoneScale * od[2])),
  ];
}

export function sunAtAltitude(
  hKm: number,
  L: readonly [number, number, number],
  rayScale: number,
  mieScale: number,
  ozoneScale: number
): RgbTuple {
  return transAt(lightTau([0, RG + hKm, 0], L), rayScale, mieScale, ozoneScale);
}

export function computeSkyRadiance(
  d: readonly [number, number, number],
  L: readonly [number, number, number],
  I: number,
  rayScale: number,
  mieScale: number,
  mieG: number,
  ozoneScale: number
): RgbTuple {
  const p0: [number, number, number] = [0, RG + 0.002, 0];
  const hit = raySphere(p0, d, RA);
  if (!hit) return [0, 0, 0];
  const tmax = hit[1];
  const n = 16;
  const mu = dot3(d, L);
  const sR = [0, 0, 0];
  const sM = [0, 0, 0];
  let oR = 0;
  let oM = 0;
  let oO = 0;

  for (let i = 0; i < n; i++) {
    const u0 = i / n;
    const u1 = (i + 1) / n;
    const t0 = tmax * u0 * u0;
    const t1 = tmax * u1 * u1;
    const tm = (t0 + t1) * 0.5;
    const ds = t1 - t0;
    const px = p0[0] + d[0] * tm;
    const py = p0[1] + d[1] * tm;
    const pz = p0[2] + d[2] * tm;
    const h = Math.hypot(px, py, pz) - RG;
    const dR = Math.exp(-h / 8) * ds;
    const dM = Math.exp(-h / 1.2) * ds;
    const dO = Math.max(0, 1 - Math.abs(h - 25) / 15) * ds;
    oR += dR;
    oM += dM;
    oO += dO;
    const lt = lightTau([px, py, pz], L);
    if (!lt) continue;
    for (let c = 0; c < 3; c++) {
      const att = Math.exp(
        -(
          BETA_R[c] * rayScale * (oR + lt[0]) +
          BETA_M * 1.11 * mieScale * (oM + lt[1]) +
          BETA_O[c] * ozoneScale * (oO + lt[2])
        )
      );
      sR[c] += dR * att;
      sM[c] += dM * att;
    }
  }

  const pR = (3 / (16 * Math.PI)) * (1 + mu * mu);
  const denom = Math.pow(Math.max(1e-4, 1 + mieG * mieG - 2 * mieG * mu), 1.5);
  const pM =
    (3 / (8 * Math.PI)) * (((1 - mieG * mieG) * (1 + mu * mu)) / ((2 + mieG * mieG) * denom));

  return [
    I * (sR[0] * BETA_R[0] * rayScale * pR + sM[0] * BETA_M * mieScale * pM),
    I * (sR[1] * BETA_R[1] * rayScale * pR + sM[1] * BETA_M * mieScale * pM),
    I * (sR[2] * BETA_R[2] * rayScale * pR + sM[2] * BETA_M * mieScale * pM),
  ];
}

export function computeCelestialBodyDir(
  hour: number,
  latDeg: number,
  seasonDeg: number,
  headingDeg: number,
  phaseOffset = 0
): RgbTuple {
  const lat = latDeg * D2R;
  const dec = seasonDeg * D2R;
  const h = ((hour + phaseOffset * 24 - 12) / 12) * Math.PI;
  const a = headingDeg * D2R;
  const east = -Math.cos(dec) * Math.sin(h);
  const north = Math.cos(lat) * Math.sin(dec) - Math.sin(lat) * Math.cos(dec) * Math.cos(h);
  const up = Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(h);
  return normalize3(
    east * Math.cos(a) + north * Math.sin(a),
    up,
    -east * Math.sin(a) + north * Math.cos(a)
  );
}

export function resolveCinematicSkyParams(
  weather: WorldWeatherState,
  timeOfDay: TimeOfDayPreset,
  biome: BiomeKind,
  studio?: {
    atmosphere?: Partial<AtmosphereStudioConfig>;
    cloudsAndFog?: Partial<CloudsFogStudioConfig>;
  }
): CinematicSkyParams {
  const atm = studio?.atmosphere;
  const cf = studio?.cloudsAndFog;

  // Map gameplay TimeOfDayPreset into target solar clock hours when Auto
  let autoHour = 14.3;
  if (timeOfDay === 'sunrise') autoHour = 6.08;
  else if (timeOfDay === 'sunset') autoHour = 17.78;
  else if (timeOfDay === 'overcast') autoHour = 13.5;
  else if (weather.preset === 'stormy') autoHour = 15.6;

  const isStorm = weather.preset === 'stormy' || weather.precipitationType === 'hail';
  const isRain = weather.precipitationType === 'rain';
  const isSnow = weather.precipitationType === 'snow';
  const isSand = weather.precipitationType === 'sand' || weather.preset === 'scorched';
  const isOvercast = weather.preset === 'overcast' || timeOfDay === 'overcast';

  const autoCover = clamp01(weather.cloudCoverage);
  const autoType = isStorm
    ? 0.96
    : isOvercast
      ? 0.14
      : isRain
        ? 0.35
        : isSnow
          ? 0.22
          : isSand
            ? 0.25
            : 0.48;
  const autoDens = isStorm
    ? 2.05
    : isRain
      ? 1.65
      : isOvercast
        ? 1.55
        : isSnow
          ? 1.38
          : 0.85 + weather.cloudDensity * 0.75;
  const autoBase = isStorm ? 0.85 : isRain || isOvercast ? 1.05 : 1.45;
  const autoThick = isStorm ? 4.8 : isRain ? 3.1 : isOvercast ? 2.2 : 2.1;
  const autoErode = isOvercast ? 0.36 : isStorm ? 0.85 : 0.72;
  const autoAmbK = isStorm ? 0.58 : isOvercast ? 1.12 : 1.0;
  const autoSilver = isStorm ? 0.55 : isOvercast ? 0.28 : 0.72;
  const autoScale = isStorm ? 1.45 : 1.0;

  const scattering = atm?.atmosphericScattering ?? 1.0;
  const autoRay = clamp(scattering * (isSnow ? 0.94 : isSand ? 0.78 : 1.0), 0.3, 3.0);
  const autoMie = clamp(
    scattering *
      (isSand
        ? 4.6
        : isStorm
          ? 2.8
          : isRain
            ? 2.1
            : isOvercast
              ? 1.95
              : 0.55 + weather.humidity * 0.95 + weather.fogDensity * 70),
    0.1,
    8.0
  );
  const autoCirrus = isStorm || isOvercast ? 0.0 : isSnow ? 0.28 : 0.24;
  const autoAlto = isRain || isSnow ? 0.25 : weather.cloudCoverage > 0.45 ? 0.18 : 0.06;
  const autoRain = isRain || isStorm ? clamp01(weather.precipitationIntensity * 0.92) : 0;
  const autoLightning = isStorm ? 0.85 : 0;
  const autoSea = biome === 'coastal' ? clamp(0.65 + weather.windSpeed * 0.05, 0.3, 1.8) : 0.0;

  const windMag = Math.hypot(weather.windDirection.x, weather.windDirection.z);
  const autoWindDir =
    windMag > 1e-4
      ? ((Math.atan2(weather.windDirection.x, weather.windDirection.z) * 180) / Math.PI + 360) % 360
      : 70;
  const autoWind = clamp((0.65 + weather.windSpeed * 0.18) * (cf?.cloudSpeedScale ?? 1.0), 0, 8);

  const rawDensityOverride = cf?.cloudDensityOverride;
  const densFromPct =
    rawDensityOverride !== undefined && rawDensityOverride !== null
      ? 0.2 + rawDensityOverride * 2.8
      : autoDens;
  const effectiveDens =
    cf?.cloudDensityScale !== undefined && cf.cloudDensityScale !== null
      ? cf.cloudDensityScale
      : densFromPct;

  const heightOffsetKm = (cf?.cloudHeightOffset ?? 0) * 0.04;
  const effectiveBase = clamp((cf?.cloudBaseKm ?? autoBase) + heightOffsetKm, 0.4, 6.0);

  return {
    hour: atm?.skyHourOverride ?? autoHour,
    heading: atm?.skyHeadingDeg ?? BASE_CINEMATIC_SKY_PARAMS.heading,
    lat: atm?.skyLatitudeDeg ?? BASE_CINEMATIC_SKY_PARAMS.lat,
    season: atm?.skySeasonDeg ?? BASE_CINEMATIC_SKY_PARAMS.season,
    moonPhase: atm?.moonPhase ?? BASE_CINEMATIC_SKY_PARAMS.moonPhase,
    sunSize: atm?.sunSize ?? BASE_CINEMATIC_SKY_PARAMS.sunSize,
    ray: atm?.rayleighScale ?? autoRay,
    mie: atm?.mieScale ?? autoMie,
    mieG: atm?.mieAnisotropyG ?? BASE_CINEMATIC_SKY_PARAMS.mieG,
    ozone: atm?.ozoneScale ?? BASE_CINEMATIC_SKY_PARAMS.ozone,
    cover: cf?.cloudCoverageOverride ?? autoCover,
    type: cf?.cloudType ?? autoType,
    dens: clamp(effectiveDens, 0.2, 3.0),
    base: effectiveBase,
    thick: clamp(cf?.cloudThicknessKm ?? autoThick, 0.4, 6.0),
    scale: clamp(cf?.cloudScale ?? autoScale, 0.4, 3.0),
    erode: clamp01(cf?.cloudErosion ?? autoErode),
    ambK: clamp(cf?.cloudAmbientK ?? autoAmbK, 0, 2.0),
    silver: clamp01(cf?.cloudSilverLining ?? autoSilver),
    wind: autoWind,
    windDir: cf?.cloudDirectionDegOverride ?? autoWindDir,
    evolve: clamp(cf?.cloudEvolution ?? BASE_CINEMATIC_SKY_PARAMS.evolve, 0, 3.0),
    cirrus: clamp01(cf?.cirrusCoverage ?? autoCirrus),
    alto: clamp01(cf?.altocumulusCoverage ?? autoAlto),
    lightning: clamp01(cf?.skyLightningOverride ?? autoLightning),
    rain: clamp01(cf?.skyRainCurtainsOverride ?? autoRain),
    sea: clamp(cf?.skySeaRipplesOverride ?? autoSea, 0, 3.0),
  };
}

export interface CinematicSkyFrameOutput {
  sunDir: RgbTuple;
  moonDir: RgbTuple;
  keyDir: RgbTuple;
  useSun: boolean;
  sunI: number;
  moonI: number;
  night: number;
  lCol: RgbTuple;
  lHi: RgbTuple;
  amb: RgbTuple;
  sunDisc: RgbTuple;
  twiA: RgbTuple;
  twiB: RgbTuple;
  lightDirection: RgbTuple;
  keyColorNormalized: RgbTuple;
  keyIntensity: number;
  hemiDiffuseNormalized: RgbTuple;
  hemiGroundNormalized: RgbTuple;
  hemiIntensity: number;
  horizonPalette: RgbTuple;
  topPalette: RgbTuple;
}

export function computeCinematicSkyFrame(
  p: CinematicSkyParams,
  sunElevationDegOverride?: number | null,
  sunAzimuthDegOverride?: number | null
): CinematicSkyFrameOutput {
  let S = computeCelestialBodyDir(p.hour, p.lat, p.season, p.heading, 0);

  // Respect explicit Studio sun elevation / azimuth overrides
  if (
    (sunElevationDegOverride !== undefined && sunElevationDegOverride !== null) ||
    (sunAzimuthDegOverride !== undefined && sunAzimuthDegOverride !== null)
  ) {
    const baseElev = (Math.asin(clamp(S[1], -1, 1)) * 180) / Math.PI;
    const baseAz = (Math.atan2(S[2], S[0]) * 180) / Math.PI;
    const elevDeg =
      sunElevationDegOverride !== undefined && sunElevationDegOverride !== null
        ? clamp(sunElevationDegOverride, -15, 89)
        : baseElev;
    const azDeg =
      sunAzimuthDegOverride !== undefined && sunAzimuthDegOverride !== null
        ? sunAzimuthDegOverride
        : baseAz;
    const er = elevDeg * D2R;
    const ar = azDeg * D2R;
    const ce = Math.cos(er);
    S = normalize3(Math.cos(ar) * ce, Math.sin(er), Math.sin(ar) * ce);
  }

  const M = computeCelestialBodyDir(p.hour, p.lat, p.season, p.heading, p.moonPhase);
  const illum = 0.5 * (1 - dot3(S, M));
  const sunI = S[1] > -0.32 ? SKY_SUN_INTENSITY : 0;
  const moonI = M[1] > -0.3 ? SKY_SUN_INTENSITY * SKY_MOON_RATIO * illum : 0;

  const hLo = p.base + p.thick * 0.4;
  const sunLoRaw = sunAtAltitude(hLo, S, p.ray, p.mie, p.ozone);
  const sunHiRaw = sunAtAltitude(8, S, p.ray, p.mie, p.ozone);
  const sunLo: RgbTuple = [
    sunLoRaw[0] * SKY_CLOUD_SUN_MUL,
    sunLoRaw[1] * SKY_CLOUD_SUN_MUL,
    sunLoRaw[2] * SKY_CLOUD_SUN_MUL,
  ];
  const sunHi: RgbTuple = [
    sunHiRaw[0] * SKY_CLOUD_SUN_MUL,
    sunHiRaw[1] * SKY_CLOUD_SUN_MUL,
    sunHiRaw[2] * SKY_CLOUD_SUN_MUL,
  ];

  const mt: RgbTuple = [0.8, 0.9, 1.1];
  const mAmt = (moonI / SKY_SUN_INTENSITY) * SKY_CLOUD_SUN_MUL;
  const moonLoRaw = sunAtAltitude(hLo, M, p.ray, p.mie, p.ozone);
  const moonHiRaw = sunAtAltitude(8, M, p.ray, p.mie, p.ozone);
  const moonLo: RgbTuple = [
    moonLoRaw[0] * mAmt * mt[0],
    moonLoRaw[1] * mAmt * mt[1],
    moonLoRaw[2] * mAmt * mt[2],
  ];
  const moonHi: RgbTuple = [
    moonHiRaw[0] * mAmt * mt[0],
    moonHiRaw[1] * mAmt * mt[1],
    moonHiRaw[2] * mAmt * mt[2],
  ];

  const lum = (c: RgbTuple) => (c[0] + c[1] + c[2]) / 3;
  const useSun = lum(sunLo) >= lum(moonLo);
  const keyDir = useSun ? S : M;
  const night = 1 - smoothstep(-0.2, 0.02, S[1]);

  // Hemispherical ambient integration of the scattering atmosphere
  const horLen = Math.hypot(S[0], S[2]);
  const az: [number, number] = horLen > 1e-3 ? [S[0] / horLen, S[2] / horLen] : [0, 1];
  const c25 = Math.cos(0.44);
  const s25 = Math.sin(0.44);
  const ambOf = (L: RgbTuple, I: number): RgbTuple => {
    if (I < 1e-4) return [0, 0, 0];
    const z = computeSkyRadiance([0, 1, 0], L, I, p.ray, p.mie, p.mieG, p.ozone);
    const a = computeSkyRadiance(
      [az[0] * c25, s25, az[1] * c25],
      L,
      I,
      p.ray,
      p.mie,
      p.mieG,
      p.ozone
    );
    const b = computeSkyRadiance(
      [-az[0] * c25, s25, -az[1] * c25],
      L,
      I,
      p.ray,
      p.mie,
      p.mieG,
      p.ozone
    );
    return [
      ((2 * z[0] + a[0] + b[0]) / 4) * 1.15,
      ((2 * z[1] + a[1] + b[1]) / 4) * 1.15,
      ((2 * z[2] + a[2] + b[2]) / 4) * 1.15,
    ];
  };

  const aS = ambOf(S, sunI);
  const aM = ambOf(M, moonI);
  const amb: RgbTuple = [
    aS[0] + aM[0] + 0.0035 * night * 0.6,
    aS[1] + aM[1] + 0.006 * night * 0.6,
    aS[2] + aM[2] + 0.014 * night * 0.6,
  ];

  const discRaw = sunAtAltitude(0.002, S, p.ray, p.mie, p.ozone);
  const discMul = 42 * (S[1] > -0.012 ? 1 : 0);
  const sunDisc: RgbTuple = [discRaw[0] * discMul, discRaw[1] * discMul, discRaw[2] * discMul];

  const eDeg = Math.asin(clamp(S[1], -1, 1)) / D2R;
  const wA = Math.exp(-Math.pow((eDeg + 4) / 6, 2)) * (1 - smoothstep(2, 12, eDeg));
  const wB = Math.exp(-Math.pow((eDeg + 1.5) / 3.5, 2)) * (1 - smoothstep(3, 14, eDeg));
  const twiA: RgbTuple = [0.05 * wA, 0.09 * wA, 0.22 * wA];
  const twiBMul = wB * 0.45 * (0.6 + 0.2 * p.mie);
  const twiB: RgbTuple = [0.55 * twiBMul, 0.22 * twiBMul, 0.08 * twiBMul];

  amb[0] += twiA[0] * 0.8;
  amb[1] += twiA[1] * 0.8;
  amb[2] += twiA[2] * 0.8;

  const kc = useSun ? sunLo : moonLo;
  const km = Math.max(kc[0], kc[1], kc[2], 1e-4);
  const keyColorNormalized: RgbTuple = [kc[0] / km, kc[1] / km, kc[2] / km];
  const keyIntensity =
    Math.min(km * 2.2, 5) * (keyDir[1] > -0.02 ? Math.min(1, (keyDir[1] + 0.02) * 12) : 0);

  const am = Math.max(amb[0], amb[1], amb[2], 1e-4);
  const hemiDiffuseNormalized: RgbTuple = [
    Math.min(amb[0] / am, 1),
    Math.min(amb[1] / am, 1),
    Math.min(amb[2] / am, 1),
  ];
  const hemiGroundNormalized: RgbTuple = [
    hemiDiffuseNormalized[0] * 0.35,
    hemiDiffuseNormalized[1] * 0.3,
    hemiDiffuseNormalized[2] * 0.25,
  ];
  const hemiIntensity = Math.min(Math.max(amb[0], amb[1], amb[2]) * 1.6, 1.5);

  // Derive sky palette proxies for FogSystem / WaterSystem synchronization
  const zenithS = computeSkyRadiance([0, 1, 0], S, sunI, p.ray, p.mie, p.mieG, p.ozone);
  const horizonS = computeSkyRadiance(
    [az[0] * 0.99, 0.14, az[1] * 0.99],
    S,
    sunI,
    p.ray,
    p.mie,
    p.mieG,
    p.ozone
  );
  const mapTone = (v: number) => clamp01(v / (1 + v));
  const topPalette: RgbTuple = [
    mapTone(zenithS[0] + twiA[0] * 0.7 + 0.008 * night),
    mapTone(zenithS[1] + twiA[1] * 0.7 + 0.014 * night),
    mapTone(zenithS[2] + twiA[2] * 0.7 + 0.028 * night),
  ];
  const horizonPalette: RgbTuple = [
    mapTone(horizonS[0] + twiB[0] * 0.9 + twiA[0] * 0.6 + 0.012 * night),
    mapTone(horizonS[1] + twiB[1] * 0.9 + twiA[1] * 0.6 + 0.018 * night),
    mapTone(horizonS[2] + twiB[2] * 0.9 + twiA[2] * 0.6 + 0.03 * night),
  ];

  return {
    sunDir: S,
    moonDir: M,
    keyDir,
    useSun,
    sunI,
    moonI,
    night,
    lCol: useSun ? sunLo : moonLo,
    lHi: useSun ? sunHi : moonHi,
    amb,
    sunDisc,
    twiA,
    twiB,
    lightDirection: [-keyDir[0], -keyDir[1], -keyDir[2]],
    keyColorNormalized,
    keyIntensity,
    hemiDiffuseNormalized,
    hemiGroundNormalized,
    hemiIntensity,
    horizonPalette,
    topPalette,
  };
}
