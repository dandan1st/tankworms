import type { WeatherType } from '../types';

export type BiomeKind = 'grass' | 'sand' | 'snow' | 'coastal';

export type PrecipitationType = 'none' | 'rain' | 'snow' | 'hail' | 'sand';

export type WeatherPresetId =
  | 'sunny'
  | 'cloudy'
  | 'overcast'
  | 'rainy'
  | 'stormy'
  | 'snowy'
  | 'hail'
  | 'sandstorm'
  | 'spring'
  | 'summer'
  | 'autumn'
  | 'winter'
  | 'scorched';

export type RgbTuple = [number, number, number];

export interface WindDirection {
  x: number;
  z: number;
}

export interface WorldWeatherState {
  preset: WeatherPresetId;
  label: string;
  temperature: number; // Celsius
  windSpeed: number; // m/s
  windDirection: WindDirection; // Normalized XZ unit vector
  cloudCoverage: number; // 0..1
  cloudDensity: number; // 0..1
  precipitationType: PrecipitationType;
  precipitationIntensity: number; // 0..1
  fogDensity: number; // Exponential fog density
  humidity: number; // 0..1
  groundWetness: number; // 0..1
  snowCoverage: number; // 0..1
  sunlightIntensity: number; // 0..1.5 multiplier
  fogColor: RgbTuple;
  skyTopColor: RgbTuple;
  skyHorizonColor: RgbTuple;
  sunColor: RgbTuple;
  ambientIntensity: number; // 0..1.5
  turbulence: number; // 0..1
}

export interface WorldState {
  levelId: string;
  biome: BiomeKind;
  elapsedSeconds: number;
  weather: WorldWeatherState;
  targetPreset: WeatherPresetId;
  transitionProgress: number; // 0..1
  isTransitioning: boolean;
  activeGameplayWeatherType: WeatherType;
}

export function cloneWorldWeatherState(state: WorldWeatherState): WorldWeatherState {
  return {
    ...state,
    windDirection: { x: state.windDirection.x, z: state.windDirection.z },
    fogColor: [state.fogColor[0], state.fogColor[1], state.fogColor[2]],
    skyTopColor: [state.skyTopColor[0], state.skyTopColor[1], state.skyTopColor[2]],
    skyHorizonColor: [
      state.skyHorizonColor[0],
      state.skyHorizonColor[1],
      state.skyHorizonColor[2],
    ],
    sunColor: [state.sunColor[0], state.sunColor[1], state.sunColor[2]],
  };
}

export function normalizeWindDirection(x: number, z: number): WindDirection {
  const len = Math.hypot(x, z);
  if (len < 1e-5) {
    return { x: 1, z: 0 };
  }
  return { x: x / len, z: z / len };
}

export function createInitialWorldState(
  levelId: string,
  biome: BiomeKind,
  initialWeather: WorldWeatherState,
  activeGameplayWeatherType: WeatherType
): WorldState {
  return {
    levelId,
    biome,
    elapsedSeconds: 0,
    weather: cloneWorldWeatherState(initialWeather),
    targetPreset: initialWeather.preset,
    transitionProgress: 1,
    isTransitioning: false,
    activeGameplayWeatherType,
  };
}
