import type { BiomeKind, RgbTuple, WorldWeatherState } from '../world/WorldState';
import type { SurfaceSimulationState } from './SurfaceStateManager';

export interface SeasonalVisualProfile {
  leafFallIntensity: number; // 0..1
  foliageScaleFactor: number; // 0.85..1.12
  grassScaleFactor: number; // 0.72..1.18
  grassDroughtTint: RgbTuple;
  autumnCanopyTint: RgbTuple;
  springCanopyTint: RgbTuple;
  winterBarkFrost: number; // 0..1
  groundDrynessTint: RgbTuple;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function lerp3(a: RgbTuple, b: RgbTuple, t: number): RgbTuple {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

export function computeSeasonalVisualProfile(
  biome: BiomeKind,
  weather: WorldWeatherState,
  surface: SurfaceSimulationState
): SeasonalVisualProfile {
  const autumn = clamp01(surface.autumnProgress);
  const winter = clamp01(surface.winterDormancy);
  const spring = clamp01(surface.springRegrowth);
  const drought = clamp01(surface.soilDryness);

  // Leaf fall rises smoothly in autumn and amplifies with wind speed
  const windBoost = clamp01((weather.windSpeed - 3.0) / 11.0);
  const leafFallIntensity = clamp01(autumn * (0.35 + windBoost * 0.65));

  // Subtle seasonal fullness / regrowth vs winter contraction
  const foliageScaleFactor = 1.0 + spring * 0.08 - winter * 0.08 - drought * 0.06;
  const grassScaleFactor = clamp01((0.88 + spring * 0.24 - winter * 0.16 - drought * 0.14) / 1.15) * 1.15;

  const grassDroughtTint: RgbTuple =
    biome === 'sand'
      ? [0.76, 0.62, 0.36]
      : [0.68, 0.57, 0.29];

  const autumnCanopyTint: RgbTuple = lerp3([0.66, 0.38, 0.14], [0.78, 0.28, 0.11], windBoost * 0.45);
  const springCanopyTint: RgbTuple = [0.27, 0.58, 0.24];

  const groundDrynessTint: RgbTuple =
    biome === 'sand'
      ? [1.06, 0.98, 0.86]
      : biome === 'snow'
        ? [0.92, 0.94, 0.96]
        : [1.02, 0.91, 0.72];

  return {
    leafFallIntensity,
    foliageScaleFactor,
    grassScaleFactor,
    grassDroughtTint,
    autumnCanopyTint,
    springCanopyTint,
    winterBarkFrost: clamp01(winter * 0.4 + surface.snowAccumulation * 0.65),
    groundDrynessTint,
  };
}

export class SeasonalChanges {
  private latestProfile: SeasonalVisualProfile | null = null;

  public update(
    biome: BiomeKind,
    weather: WorldWeatherState,
    surface: SurfaceSimulationState
  ): SeasonalVisualProfile {
    this.latestProfile = computeSeasonalVisualProfile(biome, weather, surface);
    return this.latestProfile;
  }

  public getLatestProfile(): SeasonalVisualProfile | null {
    return this.latestProfile;
  }
}
