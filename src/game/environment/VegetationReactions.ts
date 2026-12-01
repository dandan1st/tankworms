import type { NatureManager } from '../nature/NatureManager';
import type { WindSample } from '../weather/WindSystem';
import type { NatureStudioConfig } from '../world/StudioConfig';
import type { BiomeKind, WorldWeatherState } from '../world/WorldState';
import type { SeasonalVisualProfile } from './SeasonalChanges';
import type { SurfaceSimulationState, WeatherReactionSettings } from './SurfaceStateManager';

export interface VegetationReactionState {
  windBendScale: number;
  foliageFlutterScale: number;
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
  settings: WeatherReactionSettings,
  natureStudio?: Pick<NatureStudioConfig, 'foliageFlutterScale' | 'grassHeightScale' | 'vegetationSnowOverride'>
): VegetationReactionState {
  const windNorm = clamp01(weather.windSpeed / 14);
  const branchSnow =
    typeof natureStudio?.vegetationSnowOverride === 'number'
      ? clamp01(natureStudio.vegetationSnowOverride)
      : clamp01(surface.branchSnowLoad);
  const grassMul = natureStudio ? natureStudio.grassHeightScale : 1.0;
  const flutterMul = natureStudio ? natureStudio.foliageFlutterScale : 1.0;

  return {
    windBendScale: Math.max(0, Math.min(2.5, settings.windResponseScale * (0.75 + windNorm * 0.55))),
    foliageFlutterScale: Math.max(0, Math.min(3.0, flutterMul)),
    foliageWetness: clamp01(surface.foliageWetness),
    branchSnowLoad: branchSnow,
    foliageScaleFactor: seasonal.foliageScaleFactor,
    grassScaleFactor: seasonal.grassScaleFactor * grassMul,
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
    natureStudio?: NatureStudioConfig;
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
      natureStudio,
    } = params;

    const reaction = computeVegetationReactionState(
      weather,
      surface,
      seasonal,
      settings,
      natureStudio
    );
    this.latestState = reaction;

    if (natureManager) {
      // Scale wind vectors naturally for bending response
      const bentWind: WindSample = {
        ...wind,
        x: wind.x * reaction.windBendScale,
        z: wind.z * reaction.windBendScale,
        speed: wind.speed * reaction.windBendScale,
      };
      natureManager.update(
        bentWind,
        focusX,
        focusZ,
        dt,
        reaction.grassScaleFactor,
        reaction.foliageFlutterScale
      );

      // Quantize material refresh to avoid unnecessary GPU buffer re-uploads
      const key = `${biome}|${weather.preset}|${Math.round(reaction.foliageWetness * 16)}|${Math.round(reaction.branchSnowLoad * 24)}|${Math.round(reaction.autumnProgress * 12)}|${Math.round(reaction.soilDryness * 12)}|${Math.round(reaction.springRegrowth * 12)}`;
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
