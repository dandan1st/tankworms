import type { WaterBodyKind, WaterParams, WaterPresetId } from './WaterTypes';

export const DEFAULT_WATER_PARAMS: WaterParams = {
  windSpeed: 10,
  autoWaves: true,
  waveHeight: 1.2,
  wavelength: 44,
  chop: 0.55,
  speed: 1,
  windDirectionDeg: 255,
  spreadDeg: 35,
  ripple: 0.75,
  foam: 0.43,
  scatter: 0.9,
  deepColor: '#052b3d',
  shallowColor: '#1d7f8c',
  sunElevationDeg: 28,
  sunAzimuthDeg: 15,
  sunIntensity: 1,
  sunColor: '#fff1d6',
  skyZenithColor: '#3f7fc4',
  skyHorizonColor: '#c9ddee',
  cloudCover: 0.35,
  rain: 0,
  haze: 1,
  exposure: 1,
  toneMapOutput: true,
  pause: false,
  opacity: 1.0,
  reflectionScale: 1.0,
  roughnessBias: 0.0,
  shoreFoamStrength: 0.65,
};

export const WATER_PRESETS: Record<WaterPresetId, Partial<WaterParams>> = {
  calm: {
    windSpeed: 3,
    cloudCover: 0.15,
    sunElevationDeg: 42,
    rain: 0,
  },
  'open-sea': {},
  storm: {
    windSpeed: 21,
    cloudCover: 1,
    rain: 0.8,
    sunElevationDeg: 16,
    sunIntensity: 0.55,
    skyZenithColor: '#34414b',
    skyHorizonColor: '#6d7a84',
    deepColor: '#0a2230',
    shallowColor: '#2f5a63',
    haze: 1.8,
    exposure: 0.95,
    spreadDeg: 25,
  },
  sunset: {
    windSpeed: 6,
    sunElevationDeg: 3.5,
    cloudCover: 0.45,
    rain: 0,
    sunColor: '#ff8a4a',
    skyZenithColor: '#2a3563',
    skyHorizonColor: '#ff9a62',
    deepColor: '#05202e',
    shallowColor: '#2b6f78',
    haze: 1.3,
    exposure: 1.1,
  },
};

export interface WaterBodyScaleProfile {
  heightScale: number;
  wavelengthScale: number;
  chopScale: number;
  shoreDampDepth: number;
}

export const WATER_BODY_SCALES: Record<WaterBodyKind, WaterBodyScaleProfile> = {
  ocean: {
    heightScale: 1.0,
    wavelengthScale: 1.0,
    chopScale: 1.0,
    shoreDampDepth: 2.0,
  },
  coastal: {
    heightScale: 0.68,
    wavelengthScale: 0.72,
    chopScale: 0.92,
    shoreDampDepth: 1.8,
  },
  river: {
    heightScale: 0.34,
    wavelengthScale: 0.42,
    chopScale: 0.85,
    shoreDampDepth: 1.35,
  },
  lake: {
    heightScale: 0.3,
    wavelengthScale: 0.38,
    chopScale: 0.78,
    shoreDampDepth: 1.25,
  },
};

export function normalizeWaterPresetId(preset: string): WaterPresetId {
  const key = preset.trim().toLowerCase().replace(/[\s_]+/g, '-');
  if (key === 'calm') return 'calm';
  if (key === 'storm' || key === 'stormy') return 'storm';
  if (key === 'sunset') return 'sunset';
  return 'open-sea';
}

export function inferWaterBodyKind(
  biome: 'grass' | 'sand' | 'snow' | 'coastal',
  levelId?: string,
  explicitWaterBody?: WaterBodyKind
): WaterBodyKind {
  if (explicitWaterBody) return explicitWaterBody;
  if (levelId === 'pacific-beachhead' || levelId === 'sea-shore') return 'ocean';
  if (biome === 'coastal' || levelId === 'iron-archipelago') return 'coastal';
  if (biome === 'grass' || levelId === 'verdant-valley') return 'river';
  return 'lake';
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

/**
 * Exact wind-driven wave derivation from WATER.html:
 * windSpeed -> waveHeight, wavelength, chop, foam, ripple.
 */
export function computeWavesFromWind(
  windSpeed: number,
  rain = 0
): Pick<WaterParams, 'waveHeight' | 'wavelength' | 'chop' | 'foam' | 'ripple'> {
  const U = Math.max(0, windSpeed);
  const r = clamp(rain, 0, 1);
  return {
    waveHeight: Number(clamp(0.012 * U * U, 0.05, 3.5).toFixed(2)),
    wavelength: Math.round(12 + U * 3.2),
    chop: Number(clamp(0.1 + U * 0.045, 0, 1).toFixed(2)),
    foam: Number(clamp((U - 4) / 14, 0, 1).toFixed(2)),
    ripple: Number(clamp(0.35 + U * 0.04 + r * 0.5, 0, 1.5).toFixed(2)),
  };
}
