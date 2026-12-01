import type { BiomeKind, WeatherPresetId, WorldWeatherState } from '../world/WorldState';

export type SeasonOverride = 'auto' | 'spring' | 'summer' | 'autumn' | 'winter' | 'drought';

export interface WeatherReactionSettings {
  reactionIntensity: number; // 0..2 global multiplier
  wetnessAccumRate: number; // 0..2
  snowAccumRate: number; // 0..2
  freezeRate: number; // 0..2
  sandAccumRate: number; // 0..2
  droughtRate: number; // 0..2
  windResponseScale: number; // 0..2
  waterRoughnessOverride: number | null; // 0.02..0.85 or null for auto
  waterTransparencyOverride: number | null; // 0.25..0.98 or null for auto
  waterReflectionScale: number; // 0..1.5
  waterTintStrength: number; // 0..1.5
}

export interface WeatherOverrideParams {
  seasonOverride: SeasonOverride;
  temperatureOverride: number | null; // Celsius or null
  windSpeedOverride: number | null; // m/s or null
  windAngleDegOverride: number | null; // 0..360 or null
  precipitationIntensityOverride: number | null; // 0..1 or null
  freezeOverride: number | null; // 0..1 or null for dynamic temperature freezing
}

export interface SurfaceSimulationState {
  groundWetness: number; // 0..1
  puddleLevel: number; // 0..1
  mudLevel: number; // 0..1
  snowAccumulation: number; // 0..1
  iceFreezeProgress: number; // 0..1
  iceFrostLevel: number; // 0..1
  sandDeposition: number; // 0..1
  soilDryness: number; // 0..1
  foliageWetness: number; // 0..1
  branchSnowLoad: number; // 0..1
  autumnProgress: number; // 0..1
  winterDormancy: number; // 0..1
  springRegrowth: number; // 0..1
  effectiveTemperatureC: number;
}

export function createDefaultReactionSettings(): WeatherReactionSettings {
  return {
    reactionIntensity: 1.0,
    wetnessAccumRate: 1.0,
    snowAccumRate: 1.0,
    freezeRate: 1.0,
    sandAccumRate: 1.0,
    droughtRate: 1.0,
    windResponseScale: 1.0,
    waterRoughnessOverride: null,
    waterTransparencyOverride: null,
    waterReflectionScale: 1.0,
    waterTintStrength: 1.0,
  };
}

export function createDefaultWeatherOverrides(): WeatherOverrideParams {
  return {
    seasonOverride: 'auto',
    temperatureOverride: null,
    windSpeedOverride: null,
    windAngleDegOverride: null,
    precipitationIntensityOverride: null,
    freezeOverride: null,
  };
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function moveToward(current: number, target: number, maxStep: number): number {
  if (current < target) return Math.min(target, current + maxStep);
  if (current > target) return Math.max(target, current - maxStep);
  return target;
}

export function resolveEffectiveSeason(
  preset: WeatherPresetId,
  biome: BiomeKind,
  temperatureC: number,
  override: SeasonOverride
): Exclude<SeasonOverride, 'auto'> {
  if (override !== 'auto') return override;
  if (preset === 'spring') return 'spring';
  if (preset === 'autumn') return 'autumn';
  if (preset === 'winter' || preset === 'snowy' || temperatureC <= 1 || biome === 'snow') {
    return 'winter';
  }
  if (preset === 'scorched' || preset === 'sandstorm' || (biome === 'sand' && temperatureC >= 28)) {
    return 'drought';
  }
  if (preset === 'summer' || temperatureC >= 26) return 'summer';
  return 'spring';
}

export function applyOverridesToWeatherState(
  weather: WorldWeatherState,
  overrides: WeatherOverrideParams
): WorldWeatherState {
  const out: WorldWeatherState = {
    ...weather,
    windDirection: { ...weather.windDirection },
    fogColor: [...weather.fogColor],
    skyTopColor: [...weather.skyTopColor],
    skyHorizonColor: [...weather.skyHorizonColor],
    sunColor: [...weather.sunColor],
  };

  if (typeof overrides.temperatureOverride === 'number') {
    out.temperature = overrides.temperatureOverride;
  }
  if (typeof overrides.windSpeedOverride === 'number') {
    out.windSpeed = Math.max(0, Math.min(25, overrides.windSpeedOverride));
  }
  if (typeof overrides.windAngleDegOverride === 'number') {
    const rad = (overrides.windAngleDegOverride * Math.PI) / 180;
    out.windDirection = { x: Math.cos(rad), z: Math.sin(rad) };
  }
  if (typeof overrides.precipitationIntensityOverride === 'number') {
    out.precipitationIntensity = clamp01(overrides.precipitationIntensityOverride);
    if (out.precipitationIntensity > 0.04 && out.precipitationType === 'none') {
      if (overrides.seasonOverride === 'drought' || out.temperature >= 32) {
        out.precipitationType = 'sand';
      } else if (out.temperature <= 1) {
        out.precipitationType = 'snow';
      } else {
        out.precipitationType = 'rain';
      }
    }
  }
  return out;
}

export function createInitialSurfaceState(
  biome: BiomeKind,
  weather: WorldWeatherState,
  overrides: WeatherOverrideParams = createDefaultWeatherOverrides()
): SurfaceSimulationState {
  const eff = applyOverridesToWeatherState(weather, overrides);
  const season = resolveEffectiveSeason(eff.preset, biome, eff.temperature, overrides.seasonOverride);

  const isCold = eff.temperature <= 0 || biome === 'snow' || season === 'winter';
  const freezeInit =
    typeof overrides.freezeOverride === 'number'
      ? clamp01(overrides.freezeOverride)
      : isCold
        ? clamp01((1.5 - eff.temperature) / 12 + eff.snowCoverage * 0.45)
        : 0;

  const isDrought = season === 'drought' || eff.preset === 'scorched' || eff.preset === 'sandstorm';
  const snowInit =
    biome === 'snow'
      ? Math.max(0.78, eff.snowCoverage)
      : season === 'winter'
        ? Math.max(0.58, eff.snowCoverage)
        : eff.snowCoverage;

  return {
    groundWetness: clamp01(eff.groundWetness),
    puddleLevel: clamp01((eff.groundWetness - 0.45) * 1.45),
    mudLevel: clamp01((eff.groundWetness - 0.3) * 1.2),
    snowAccumulation: clamp01(snowInit),
    iceFreezeProgress: freezeInit,
    iceFrostLevel: clamp01(freezeInit * 0.7 + snowInit * 0.4),
    sandDeposition:
      eff.precipitationType === 'sand'
        ? clamp01(0.42 + eff.precipitationIntensity * 0.5)
        : biome === 'sand'
          ? 0.45
          : 0,
    soilDryness: isDrought ? 0.85 : clamp01(1 - eff.groundWetness * 1.2 - eff.humidity * 0.45),
    foliageWetness: clamp01(eff.groundWetness * 0.9),
    branchSnowLoad: clamp01(snowInit * 0.92),
    autumnProgress: season === 'autumn' ? 1 : 0,
    winterDormancy: season === 'winter' ? 1 : 0,
    springRegrowth: season === 'spring' ? 1 : 0,
    effectiveTemperatureC: eff.temperature,
  };
}

export class SurfaceStateManager {
  private state: SurfaceSimulationState;

  constructor(
    biome: BiomeKind,
    initialWeather: WorldWeatherState,
    overrides: WeatherOverrideParams = createDefaultWeatherOverrides()
  ) {
    this.state = createInitialSurfaceState(biome, initialWeather, overrides);
  }

  public getState(): SurfaceSimulationState {
    return { ...this.state };
  }

  public reset(
    biome: BiomeKind,
    weather: WorldWeatherState,
    overrides: WeatherOverrideParams = createDefaultWeatherOverrides()
  ): void {
    this.state = createInitialSurfaceState(biome, weather, overrides);
  }

  public step(
    dt: number,
    biome: BiomeKind,
    rawWeather: WorldWeatherState,
    settings: WeatherReactionSettings,
    overrides: WeatherOverrideParams
  ): SurfaceSimulationState {
    const safeDt = Math.max(0, Math.min(2.0, dt));
    const intensity = Math.max(0, Math.min(2.5, settings.reactionIntensity));
    const weather = applyOverridesToWeatherState(rawWeather, overrides);
    const season = resolveEffectiveSeason(
      weather.preset,
      biome,
      weather.temperature,
      overrides.seasonOverride
    );

    const s = this.state;
    s.effectiveTemperatureC = weather.temperature;

    // 1. Rain & Moisture Accumulation / Drying
    const isRainOrHail =
      (weather.precipitationType === 'rain' || weather.precipitationType === 'hail') &&
      weather.precipitationIntensity > 0.05;
    const rainPower = isRainOrHail ? weather.precipitationIntensity : 0;

    const wetTarget = clamp01(
      Math.max(
        weather.groundWetness * 0.85,
        rainPower > 0 ? 0.45 + rainPower * 0.55 : 0
      )
    );
    const evapRate =
      (0.025 + Math.max(0, weather.temperature) * 0.0022 + weather.windSpeed * 0.0025) *
      (1.15 - weather.humidity * 0.55) *
      (season === 'drought' ? 1.85 : 1.0);
    const wetRate =
      rainPower > 0
        ? (0.14 + rainPower * 0.24) * settings.wetnessAccumRate * intensity
        : evapRate * intensity;

    s.groundWetness = moveToward(s.groundWetness, wetTarget, wetRate * safeDt);
    s.foliageWetness = moveToward(
      s.foliageWetness,
      rainPower > 0 ? clamp01(0.4 + rainPower * 0.6) : s.groundWetness * 0.65,
      (rainPower > 0 ? 0.22 : evapRate * 1.4) * intensity * safeDt
    );

    // Puddles form when soil saturates (>0.48) and evaporate smoothly when dry
    const puddleTarget =
      rainPower > 0.05
        ? clamp01((s.groundWetness - 0.35) * 1.55)
        : clamp01((s.groundWetness - 0.62) * 1.3);
    const puddleRate =
      (puddleTarget > s.puddleLevel
        ? (0.09 + rainPower * 0.16) * settings.wetnessAccumRate
        : evapRate * 0.85) * intensity;
    s.puddleLevel = moveToward(s.puddleLevel, puddleTarget, puddleRate * safeDt);

    // Mud lingers slightly longer than puddles on soft ground
    const mudTarget =
      biome === 'snow' && weather.temperature < 0
        ? 0
        : clamp01((s.groundWetness - 0.28) * 1.35 * (biome === 'sand' ? 0.45 : 1.0));
    s.mudLevel = moveToward(s.mudLevel, mudTarget, wetRate * 0.72 * safeDt);

    // 2. Snow Accumulation & Melting
    const isSnowing = weather.precipitationType === 'snow' && weather.precipitationIntensity > 0.05;
    const belowZero = weather.temperature <= 1.0;
    const snowTarget =
      isSnowing && belowZero
        ? clamp01(Math.max(weather.snowCoverage, 0.55 + weather.precipitationIntensity * 0.45))
        : belowZero
          ? clamp01(Math.max(weather.snowCoverage, season === 'winter' ? 0.78 : s.snowAccumulation))
          : 0;

    const meltRate = Math.max(0.015, (weather.temperature - 1.0) * 0.016 + weather.sunlightIntensity * 0.02);
    const snowRate =
      snowTarget > s.snowAccumulation
        ? (0.08 + weather.precipitationIntensity * 0.18) * settings.snowAccumRate * intensity
        : meltRate * intensity;
    s.snowAccumulation = moveToward(s.snowAccumulation, snowTarget, snowRate * safeDt);

    // Melting snow boosts ground wetness slightly!
    if (snowTarget < s.snowAccumulation && weather.temperature > 1.0) {
      s.groundWetness = clamp01(s.groundWetness + 0.03 * intensity * safeDt);
    }

    s.branchSnowLoad = moveToward(
      s.branchSnowLoad,
      clamp01(s.snowAccumulation * (1 - Math.min(0.45, Math.max(0, (weather.windSpeed - 12) * 0.03)))),
      snowRate * 1.15 * safeDt
    );

    // 3. Water Freezing & Thawing
    if (typeof overrides.freezeOverride === 'number') {
      s.iceFreezeProgress = moveToward(
        s.iceFreezeProgress,
        clamp01(overrides.freezeOverride),
        0.55 * intensity * safeDt
      );
    } else {
      const freezeTarget =
        weather.temperature <= 0
          ? clamp01((0.5 - weather.temperature) / 10 + (season === 'winter' ? 0.35 : 0))
          : 0;
      const freezeStepRate =
        weather.temperature <= 0
          ? (0.045 + Math.abs(weather.temperature) * 0.014) * settings.freezeRate * intensity
          : (0.05 + weather.temperature * 0.018) * settings.freezeRate * intensity;
      s.iceFreezeProgress = moveToward(s.iceFreezeProgress, freezeTarget, freezeStepRate * safeDt);
    }

    const frostTarget = clamp01(s.iceFreezeProgress * 0.55 + s.snowAccumulation * 0.55);
    s.iceFrostLevel = moveToward(
      s.iceFrostLevel,
      frostTarget,
      0.16 * Math.max(0.5, settings.freezeRate) * intensity * safeDt
    );

    // 4. Sandstorm Deposition & Weathering
    const isSandstorm =
      weather.precipitationType === 'sand' && weather.precipitationIntensity > 0.05;
    const sandTarget = isSandstorm
      ? clamp01(0.45 + weather.precipitationIntensity * 0.55)
      : biome === 'sand'
        ? 0.42
        : 0;
    const sandRate = isSandstorm
      ? (0.12 + weather.precipitationIntensity * 0.22) * settings.sandAccumRate * intensity
      : (0.04 + rainPower * 0.14) * settings.sandAccumRate * intensity;
    s.sandDeposition = moveToward(s.sandDeposition, sandTarget, sandRate * safeDt);

    // 5. Drought & Soil Drying
    const droughtTarget =
      season === 'drought' || weather.preset === 'scorched'
        ? clamp01(0.75 + Math.max(0, (weather.temperature - 28) / 25) - s.groundWetness * 0.6)
        : clamp01(Math.max(0, (weather.temperature - 22) / 30) * (1 - weather.humidity * 0.7) * (1 - s.groundWetness));
    const droughtStep =
      (droughtTarget > s.soilDryness ? 0.09 * settings.droughtRate : 0.16 + rainPower * 0.24) *
      intensity;
    s.soilDryness = moveToward(s.soilDryness, droughtTarget, droughtStep * safeDt);

    // 6. Smooth Seasonal Weights
    const seasonRate = 0.24 * Math.max(0.4, intensity);
    s.autumnProgress = moveToward(s.autumnProgress, season === 'autumn' ? 1 : 0, seasonRate * safeDt);
    s.winterDormancy = moveToward(s.winterDormancy, season === 'winter' ? 1 : 0, seasonRate * safeDt);
    s.springRegrowth = moveToward(s.springRegrowth, season === 'spring' ? 1 : 0, seasonRate * safeDt);

    return this.getState();
  }
}
