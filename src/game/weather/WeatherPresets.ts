import type { LevelConfig, WeatherState, WeatherType } from '../types';
import {
  cloneWorldWeatherState,
  normalizeWindDirection,
  type BiomeKind,
  type PrecipitationType,
  type WeatherPresetId,
  type WorldWeatherState,
} from '../world/WorldState';

export const WEATHER_PRESET_IDS: readonly WeatherPresetId[] = [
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
] as const;

export const WEATHER_PRESETS: Record<WeatherPresetId, WorldWeatherState> = {
  sunny: {
    preset: 'sunny',
    label: 'Clear Skies',
    temperature: 22,
    windSpeed: 3.5,
    windDirection: { x: 0.94, z: 0.34 },
    cloudCoverage: 0.18,
    cloudDensity: 0.25,
    precipitationType: 'none',
    precipitationIntensity: 0,
    fogDensity: 0.0022,
    humidity: 0.42,
    groundWetness: 0.05,
    snowCoverage: 0,
    sunlightIntensity: 1.0,
    fogColor: [0.66, 0.78, 0.88],
    skyTopColor: [0.18, 0.41, 0.72],
    skyHorizonColor: [0.68, 0.81, 0.92],
    sunColor: [1.0, 0.94, 0.84],
    ambientIntensity: 0.82,
    turbulence: 0.05,
  },
  cloudy: {
    preset: 'cloudy',
    label: 'Broken Clouds',
    temperature: 18,
    windSpeed: 5.5,
    windDirection: { x: 0.9, z: -0.44 },
    cloudCoverage: 0.56,
    cloudDensity: 0.52,
    precipitationType: 'none',
    precipitationIntensity: 0,
    fogDensity: 0.0028,
    humidity: 0.58,
    groundWetness: 0.12,
    snowCoverage: 0,
    sunlightIntensity: 0.84,
    fogColor: [0.62, 0.71, 0.8],
    skyTopColor: [0.24, 0.38, 0.58],
    skyHorizonColor: [0.64, 0.73, 0.82],
    sunColor: [0.96, 0.92, 0.86],
    ambientIntensity: 0.86,
    turbulence: 0.1,
  },
  overcast: {
    preset: 'overcast',
    label: 'Heavy Overcast',
    temperature: 14,
    windSpeed: 6.8,
    windDirection: { x: 0.86, z: 0.51 },
    cloudCoverage: 0.88,
    cloudDensity: 0.78,
    precipitationType: 'none',
    precipitationIntensity: 0,
    fogDensity: 0.0036,
    humidity: 0.74,
    groundWetness: 0.28,
    snowCoverage: 0,
    sunlightIntensity: 0.66,
    fogColor: [0.54, 0.61, 0.69],
    skyTopColor: [0.22, 0.29, 0.39],
    skyHorizonColor: [0.53, 0.6, 0.68],
    sunColor: [0.85, 0.88, 0.92],
    ambientIntensity: 0.88,
    turbulence: 0.14,
  },
  rainy: {
    preset: 'rainy',
    label: 'Monsoon Squall',
    temperature: 13,
    windSpeed: 8.8,
    windDirection: { x: 0.95, z: 0.31 },
    cloudCoverage: 0.92,
    cloudDensity: 0.86,
    precipitationType: 'rain',
    precipitationIntensity: 0.72,
    fogDensity: 0.0048,
    humidity: 0.92,
    groundWetness: 0.92,
    snowCoverage: 0,
    sunlightIntensity: 0.68,
    fogColor: [0.46, 0.53, 0.61],
    skyTopColor: [0.18, 0.25, 0.36],
    skyHorizonColor: [0.48, 0.55, 0.64],
    sunColor: [0.82, 0.88, 0.96],
    ambientIntensity: 0.78,
    turbulence: 0.22,
  },
  stormy: {
    preset: 'stormy',
    label: 'Electrical Storm',
    temperature: 11,
    windSpeed: 13.5,
    windDirection: { x: 0.92, z: -0.39 },
    cloudCoverage: 0.98,
    cloudDensity: 0.96,
    precipitationType: 'rain',
    precipitationIntensity: 0.96,
    fogDensity: 0.0058,
    humidity: 0.97,
    groundWetness: 1.0,
    snowCoverage: 0,
    sunlightIntensity: 0.52,
    fogColor: [0.35, 0.41, 0.49],
    skyTopColor: [0.12, 0.17, 0.26],
    skyHorizonColor: [0.37, 0.43, 0.52],
    sunColor: [0.74, 0.82, 0.94],
    ambientIntensity: 0.68,
    turbulence: 0.36,
  },
  snowy: {
    preset: 'snowy',
    label: 'Arctic Blizzard',
    temperature: -11,
    windSpeed: 12.2,
    windDirection: { x: 0.93, z: 0.37 },
    cloudCoverage: 0.9,
    cloudDensity: 0.84,
    precipitationType: 'snow',
    precipitationIntensity: 0.85,
    fogDensity: 0.0068,
    humidity: 0.84,
    groundWetness: 0.25,
    snowCoverage: 1.0,
    sunlightIntensity: 0.76,
    fogColor: [0.74, 0.82, 0.9],
    skyTopColor: [0.15, 0.24, 0.38],
    skyHorizonColor: [0.68, 0.76, 0.86],
    sunColor: [0.88, 0.94, 1.0],
    ambientIntensity: 0.88,
    turbulence: 0.35,
  },
  hail: {
    preset: 'hail',
    label: 'Sleet & Hail Squall',
    temperature: 1,
    windSpeed: 11.4,
    windDirection: { x: 0.89, z: -0.45 },
    cloudCoverage: 0.94,
    cloudDensity: 0.9,
    precipitationType: 'hail',
    precipitationIntensity: 0.82,
    fogDensity: 0.0054,
    humidity: 0.88,
    groundWetness: 0.78,
    snowCoverage: 0.38,
    sunlightIntensity: 0.62,
    fogColor: [0.54, 0.61, 0.7],
    skyTopColor: [0.16, 0.22, 0.34],
    skyHorizonColor: [0.52, 0.6, 0.7],
    sunColor: [0.84, 0.9, 0.98],
    ambientIntensity: 0.76,
    turbulence: 0.32,
  },
  sandstorm: {
    preset: 'sandstorm',
    label: 'Desert Sandstorm',
    temperature: 38,
    windSpeed: 13.0,
    windDirection: { x: 0.96, z: 0.28 },
    cloudCoverage: 0.45,
    cloudDensity: 0.68,
    precipitationType: 'sand',
    precipitationIntensity: 0.88,
    fogDensity: 0.0072,
    humidity: 0.14,
    groundWetness: 0,
    snowCoverage: 0,
    sunlightIntensity: 0.76,
    fogColor: [0.84, 0.68, 0.45],
    skyTopColor: [0.42, 0.32, 0.2],
    skyHorizonColor: [0.82, 0.65, 0.42],
    sunColor: [1.0, 0.82, 0.56],
    ambientIntensity: 0.84,
    turbulence: 0.38,
  },
  spring: {
    preset: 'spring',
    label: 'Spring Breeze',
    temperature: 17,
    windSpeed: 4.4,
    windDirection: { x: 0.91, z: 0.41 },
    cloudCoverage: 0.34,
    cloudDensity: 0.38,
    precipitationType: 'none',
    precipitationIntensity: 0,
    fogDensity: 0.0023,
    humidity: 0.62,
    groundWetness: 0.22,
    snowCoverage: 0,
    sunlightIntensity: 0.96,
    fogColor: [0.68, 0.81, 0.89],
    skyTopColor: [0.19, 0.45, 0.76],
    skyHorizonColor: [0.71, 0.84, 0.92],
    sunColor: [1.0, 0.96, 0.86],
    ambientIntensity: 0.85,
    turbulence: 0.08,
  },
  summer: {
    preset: 'summer',
    label: 'High Summer Sun',
    temperature: 31,
    windSpeed: 3.1,
    windDirection: { x: 0.95, z: -0.31 },
    cloudCoverage: 0.14,
    cloudDensity: 0.22,
    precipitationType: 'none',
    precipitationIntensity: 0,
    fogDensity: 0.0021,
    humidity: 0.38,
    groundWetness: 0.02,
    snowCoverage: 0,
    sunlightIntensity: 1.08,
    fogColor: [0.78, 0.82, 0.74],
    skyTopColor: [0.16, 0.42, 0.78],
    skyHorizonColor: [0.78, 0.85, 0.84],
    sunColor: [1.0, 0.93, 0.78],
    ambientIntensity: 0.88,
    turbulence: 0.05,
  },
  autumn: {
    preset: 'autumn',
    label: 'Autumn Amber Haze',
    temperature: 12,
    windSpeed: 6.2,
    windDirection: { x: 0.88, z: 0.47 },
    cloudCoverage: 0.52,
    cloudDensity: 0.55,
    precipitationType: 'none',
    precipitationIntensity: 0,
    fogDensity: 0.0031,
    humidity: 0.66,
    groundWetness: 0.32,
    snowCoverage: 0,
    sunlightIntensity: 0.88,
    fogColor: [0.74, 0.71, 0.66],
    skyTopColor: [0.24, 0.38, 0.58],
    skyHorizonColor: [0.78, 0.73, 0.65],
    sunColor: [1.0, 0.87, 0.69],
    ambientIntensity: 0.82,
    turbulence: 0.12,
  },
  winter: {
    preset: 'winter',
    label: 'Crisp Alpine Frost',
    temperature: -5,
    windSpeed: 4.8,
    windDirection: { x: 0.9, z: -0.44 },
    cloudCoverage: 0.4,
    cloudDensity: 0.44,
    precipitationType: 'none',
    precipitationIntensity: 0,
    fogDensity: 0.0032,
    humidity: 0.56,
    groundWetness: 0.15,
    snowCoverage: 0.85,
    sunlightIntensity: 0.92,
    fogColor: [0.74, 0.82, 0.9],
    skyTopColor: [0.16, 0.28, 0.46],
    skyHorizonColor: [0.76, 0.84, 0.92],
    sunColor: [0.9, 0.95, 1.0],
    ambientIntensity: 0.86,
    turbulence: 0.08,
  },
  scorched: {
    preset: 'scorched',
    label: 'Scorched Desert Heat',
    temperature: 43,
    windSpeed: 4.9,
    windDirection: { x: 0.97, z: 0.24 },
    cloudCoverage: 0.08,
    cloudDensity: 0.16,
    precipitationType: 'none',
    precipitationIntensity: 0,
    fogDensity: 0.0028,
    humidity: 0.09,
    groundWetness: 0,
    snowCoverage: 0,
    sunlightIntensity: 1.12,
    fogColor: [0.85, 0.71, 0.52],
    skyTopColor: [0.24, 0.44, 0.68],
    skyHorizonColor: [0.91, 0.76, 0.56],
    sunColor: [1.0, 0.86, 0.68],
    ambientIntensity: 0.9,
    turbulence: 0.1,
  },
};

export function getWeatherPreset(id: WeatherPresetId): WorldWeatherState {
  const cloned = cloneWorldWeatherState(WEATHER_PRESETS[id]);
  cloned.windDirection = normalizeWindDirection(cloned.windDirection.x, cloned.windDirection.z);
  return cloned;
}

export function resolvePresetFromGameplayWeather(
  weatherType: WeatherType,
  biome: BiomeKind
): WeatherPresetId {
  if (weatherType === 'rain') return 'rainy';
  if (weatherType === 'sandstorm') return 'sandstorm';
  if (weatherType === 'blizzard') return 'snowy';
  if (biome === 'snow') return 'winter';
  if (biome === 'sand') return 'scorched';
  if (biome === 'coastal') return 'spring';
  return 'sunny';
}

export function mapPresetToGameplayWeatherType(
  preset: WeatherPresetId,
  precipitationType: PrecipitationType
): WeatherType {
  if (preset === 'sandstorm' || precipitationType === 'sand') return 'sandstorm';
  if (preset === 'snowy' || preset === 'winter' || precipitationType === 'snow') return 'blizzard';
  if (
    preset === 'rainy' ||
    preset === 'stormy' ||
    preset === 'hail' ||
    precipitationType === 'rain' ||
    precipitationType === 'hail'
  ) {
    return 'rain';
  }
  return 'clear';
}

export function createTargetWeatherFromGameplay(
  weather: WeatherState,
  level: LevelConfig
): WorldWeatherState {
  const presetId = resolvePresetFromGameplayWeather(weather.type, level.biome);
  const base = getWeatherPreset(presetId);
  const speed = Math.hypot(weather.windX, weather.windZ);
  const direction = normalizeWindDirection(weather.windX, weather.windZ);

  return {
    ...base,
    label: weather.label,
    windSpeed: Number(speed.toFixed(2)),
    windDirection: direction,
    groundWetness: weather.wetness,
    snowCoverage: weather.snowCoverage,
    turbulence: weather.turbulence,
    fogColor:
      weather.type === 'sandstorm'
        ? [0.84, 0.68, 0.45]
        : [level.fogColor[0], level.fogColor[1], level.fogColor[2]],
    fogDensity:
      level.fogDensity +
      (weather.type === 'sandstorm'
        ? 0.0046
        : weather.type === 'blizzard'
          ? 0.0042
          : weather.type === 'rain'
            ? 0.0028
            : 0),
    skyTopColor:
      weather.type === 'clear'
        ? [level.skyTopColor[0], level.skyTopColor[1], level.skyTopColor[2]]
        : base.skyTopColor,
    skyHorizonColor:
      weather.type === 'clear'
        ? [level.skyHorizonColor[0], level.skyHorizonColor[1], level.skyHorizonColor[2]]
        : base.skyHorizonColor,
    sunColor: [level.sunColor[0], level.sunColor[1], level.sunColor[2]],
  };
}
