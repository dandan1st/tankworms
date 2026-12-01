import type { NatureManager } from '../nature/NatureManager';
import type { WindSample } from '../weather/WindSystem';
import type { BiomeKind, WorldWeatherState } from '../world/WorldState';
import type { SeasonalVisualProfile } from './SeasonalChanges';
import type { SurfaceSimulationState, WeatherReactionSettings } from './SurfaceStateManager';

export interface VegetationReactionState {
  windBendScale: number;
  foliageWetness: number;
  branchSnowLoad: number;
  foliageScaleFactor: number;
  grassScaleFactor: number;
  autumnProgress: number;
  winterDormancy: number;
  springRegrowth: number;
  soilDryness: number;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

export function computeVegetationReactionState(
  weather: WorldWeatherState,
  surface: SurfaceSimulationState,
  seasonal: SeasonalVisualProfile,
  settings: WeatherReactionSettings
): VegetationReactionState {
  const windNorm = clamp01(weather.windSpeed / 14);
  return {
    windBendScale: Math.max(0, Math.min(2.2, settings.windResponseScale * (0.75 + windNorm * 0.55))),
    foliageWetness: clamp01(surface.foliageWetness),
    branchSnowLoad: clamp01(surface.branchSnowLoad),
    foliageScaleFactor: seasonal.foliageScaleFactor,
    grassScaleFactor: seasonal.grassScaleFactor,
    autumnProgress: clamp01(surface.autumnProgress),
    winterDormancy: clamp01(surface.winterDormancy),
    springRegrowth: clamp01(surface.springRegrowth),
    soilDryness: clamp01(surface.soilDryness),
  };
}

export class VegetationReactions {
  private latestState: VegetationReactionState | null = null;
  private lastAppliedHash = '';

  public getLatestState(): VegetationReactionState | null {
    return this.latestState;
  }

  public update(params: {
    biome: BiomeKind;
    weather: WorldWeatherState;
    wind: WindSample;
    surface: SurfaceSimulationState;
    seasonal: SeasonalVisualProfile;
    settings: WeatherReactionSettings;
    natureManager: NatureManager | null;
    focusX: number;
    focusZ: number;
    dt: number;
  }): VegetationReactionState {
    const {
      biome,
      weather,
      wind,
      surface,
      seasonal,
      settings,
      natureManager,
      focusX,
      focusZ,
      dt,
    } = params;

    const reaction = computeVegetationReactionState(weather, surface, seasonal, settings);
    this.latestState = reaction;

    if (natureManager) {
      // Scale wind vectors naturally for bending response
      const bentWind: WindSample = {
        ...wind,
        x: wind.x * reaction.windBendScale,
        z: wind.z * reaction.windBendScale,
        speed: wind.speed * reaction.windBendScale,
      };
      natureManager.update(bentWind, focusX, focusZ, dt, reaction.grassScaleFactor);

      // Quantize material refresh to avoid unnecessary GPU buffer re-uploads
      const key = `${biome}|${weather.preset}|${Math.round(reaction.foliageWetness * 16)}|${Math.round(reaction.branchSnowLoad * 16)}|${Math.round(reaction.autumnProgress * 12)}|${Math.round(reaction.soilDryness * 12)}|${Math.round(reaction.springRegrowth * 12)}`;
      if (key !== this.lastAppliedHash) {
        this.lastAppliedHash = key;
        natureManager.applyWeather(weather, reaction);
      }
    }

    return reaction;
  }

  public reset(): void {
    this.lastAppliedHash = '';
  }
}
