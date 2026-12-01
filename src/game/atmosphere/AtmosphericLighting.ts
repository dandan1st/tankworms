import {
  Color3,
  DefaultRenderingPipeline,
  DirectionalLight,
  HemisphericLight,
} from '@babylonjs/core';
import type { BiomeKind, RgbTuple, WorldWeatherState } from '../world/WorldState';
import type { SunProfile, TimeOfDayPreset } from './SunSystem';

export interface AtmosphericLightingResult {
  sunIntensity: number;
  hemiIntensity: number;
  hemiDiffuse: RgbTuple;
  hemiGroundColor: RgbTuple;
  exposure: number;
  contrast: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function lerp3(a: RgbTuple, b: RgbTuple, t: number): RgbTuple {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

function getBiomeGroundBase(biome: BiomeKind): RgbTuple {
  if (biome === 'sand') return [0.42, 0.32, 0.22];
  if (biome === 'snow') return [0.36, 0.44, 0.54];
  if (biome === 'coastal') return [0.25, 0.35, 0.4];
  return [0.28, 0.34, 0.25];
}

/**
 * Pure lighting balance calculator.
 * Ensures storm clouds naturally darken direct light while maintaining tank/terrain readability
 * via balanced sky-colored hemispheric ambient fill.
 */
export function computeAtmosphericLighting(
  weather: WorldWeatherState,
  sunProfile: SunProfile,
  timeOfDay: TimeOfDayPreset,
  biome: BiomeKind,
  lightningFlash: number,
  baseSunIntensity: number,
  baseHemiIntensity: number
): AtmosphericLightingResult {
  // Storm & heavy cloud attenuation of direct sunlight
  const stormAttenuation = clamp(
    1 - weather.cloudCoverage * 0.28 - weather.cloudDensity * 0.24 - weather.precipitationIntensity * 0.2,
    0.34,
    1.12
  );

  const flash = clamp(lightningFlash, 0, 1);
  const sunIntensity =
    baseSunIntensity *
      weather.sunlightIntensity *
      sunProfile.directIntensityScale *
      stormAttenuation +
    flash * baseSunIntensity * 1.45;

  // Balanced ambient fill: preserves shaded tank silhouettes even under heavy overcast/storms
  const todAmbientBias =
    timeOfDay === 'sunrise' || timeOfDay === 'sunset'
      ? 0.88
      : timeOfDay === 'overcast'
        ? 1.06
        : 1.0;

  const hemiIntensity = clamp(
    baseHemiIntensity * weather.ambientIntensity * todAmbientBias + flash * 0.65,
    baseHemiIntensity * 0.55,
    baseHemiIntensity * 1.35
  );

  // Sky-colored diffuse fill blended with horizon & storm slate
  const skyFillBase: RgbTuple = [
    clamp(weather.skyHorizonColor[0] * 0.55 + weather.skyTopColor[0] * 0.2 + 0.28, 0.32, 1),
    clamp(weather.skyHorizonColor[1] * 0.55 + weather.skyTopColor[1] * 0.2 + 0.28, 0.35, 1),
    clamp(weather.skyHorizonColor[2] * 0.55 + weather.skyTopColor[2] * 0.2 + 0.3, 0.38, 1),
  ];
  const hemiDiffuse =
    flash > 0.01 ? lerp3(skyFillBase, [0.85, 0.92, 1.0], flash * 0.7) : skyFillBase;

  // Ground bounce shifts toward snow reflection when snowCoverage rises, or muted dark wet mud in rain
  const baseGround = getBiomeGroundBase(biome);
  const wetDarken = 1 - weather.groundWetness * 0.22;
  let groundColor: RgbTuple = [
    baseGround[0] * wetDarken,
    baseGround[1] * wetDarken,
    baseGround[2] * wetDarken,
  ];
  if (weather.snowCoverage > 0.15) {
    groundColor = lerp3(groundColor, [0.46, 0.53, 0.62], weather.snowCoverage * 0.75);
  }
  if (timeOfDay === 'sunrise' || timeOfDay === 'sunset') {
    groundColor = lerp3(groundColor, [0.44, 0.3, 0.24], 0.35);
  }

  // Post-processing exposure/contrast tuning (subtle, never crushes shadows or blows out highlights)
  const exposure = clamp(
    1.04 + (weather.sunlightIntensity - 0.85) * 0.08 - weather.cloudDensity * 0.05 + flash * 0.18,
    0.92,
    1.25
  );
  const contrast = clamp(1.12 - weather.fogDensity * 14 + weather.sunlightIntensity * 0.03, 1.0, 1.2);

  return {
    sunIntensity,
    hemiIntensity,
    hemiDiffuse,
    hemiGroundColor: groundColor,
    exposure,
    contrast,
  };
}

export class AtmosphericLighting {
  private sunLight: DirectionalLight | null = null;
  private hemiLight: HemisphericLight | null = null;
  private defaultPipeline: DefaultRenderingPipeline | null = null;
  private baseSunIntensity = 2.8;
  private baseHemiIntensity = 0.82;

  public attach(params: {
    sunLight: DirectionalLight | null;
    hemiLight: HemisphericLight | null;
    defaultPipeline?: DefaultRenderingPipeline | null;
    baseSunIntensity: number;
    baseHemiIntensity: number;
  }): void {
    this.sunLight = params.sunLight;
    this.hemiLight = params.hemiLight;
    this.defaultPipeline = params.defaultPipeline ?? null;
    this.baseSunIntensity = params.baseSunIntensity;
    this.baseHemiIntensity = params.baseHemiIntensity;
  }

  public setPipeline(pipeline: DefaultRenderingPipeline | null): void {
    this.defaultPipeline = pipeline;
  }

  public setBaseIntensities(sun: number, hemi: number): void {
    this.baseSunIntensity = sun;
    this.baseHemiIntensity = hemi;
  }

  public apply(
    weather: WorldWeatherState,
    sunProfile: SunProfile,
    timeOfDay: TimeOfDayPreset,
    biome: BiomeKind,
    lightningFlash = 0
  ): AtmosphericLightingResult {
    const result = computeAtmosphericLighting(
      weather,
      sunProfile,
      timeOfDay,
      biome,
      lightningFlash,
      this.baseSunIntensity,
      this.baseHemiIntensity
    );

    if (this.sunLight) {
      this.sunLight.intensity = result.sunIntensity;
    }

    if (this.hemiLight) {
      this.hemiLight.intensity = result.hemiIntensity;
      this.hemiLight.diffuse = new Color3(
        result.hemiDiffuse[0],
        result.hemiDiffuse[1],
        result.hemiDiffuse[2]
      );
      this.hemiLight.groundColor = new Color3(
        result.hemiGroundColor[0],
        result.hemiGroundColor[1],
        result.hemiGroundColor[2]
      );
    }

    if (this.defaultPipeline?.imageProcessingEnabled) {
      this.defaultPipeline.imageProcessing.exposure = result.exposure;
      this.defaultPipeline.imageProcessing.contrast = result.contrast;
    }

    return result;
  }

  public dispose(): void {
    this.sunLight = null;
    this.hemiLight = null;
    this.defaultPipeline = null;
  }
}
