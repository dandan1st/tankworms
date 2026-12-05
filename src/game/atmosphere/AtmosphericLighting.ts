import {
  Color3,
  ColorCurves,
  DefaultRenderingPipeline,
  DirectionalLight,
  HemisphericLight,
  Scene,
} from '@babylonjs/core';
import type { AtmosphereStudioConfig, LightingStudioConfig } from '../world/StudioConfig';
import type { BiomeKind, RgbTuple, WorldWeatherState } from '../world/WorldState';
import type { CinematicSkyFrameOutput } from './CinematicSkyModel';
import type { SunProfile, TimeOfDayPreset } from './SunSystem';

export interface AtmosphericLightingResult {
  sunIntensity: number;
  hemiIntensity: number;
  hemiDiffuse: RgbTuple;
  hemiGroundColor: RgbTuple;
  ambientColor: RgbTuple;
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
  baseHemiIntensity: number,
  atmStudio?: Partial<AtmosphereStudioConfig>,
  lightStudio?: Partial<LightingStudioConfig>,
  skyFrame?: CinematicSkyFrameOutput | null
): AtmosphericLightingResult {
  // Storm & heavy cloud attenuation of direct sunlight
  const stormAttenuation = clamp(
    1 - weather.cloudCoverage * 0.28 - weather.cloudDensity * 0.24 - weather.precipitationIntensity * 0.2,
    0.34,
    1.12
  );

  const flash = clamp(lightningFlash, 0, 1);
  const sunScale = atmStudio?.sunIntensityScale ?? 1.0;

  let sunIntensity: number;
  if (skyFrame) {
    const physicalRatio = clamp(skyFrame.keyIntensity / 3.1, 0.0, 1.35);
    sunIntensity =
      (baseSunIntensity *
        (0.25 + 0.75 * weather.sunlightIntensity) *
        physicalRatio *
        stormAttenuation +
        flash * baseSunIntensity * 1.45) *
      sunScale;
  } else {
    sunIntensity =
      (baseSunIntensity *
        weather.sunlightIntensity *
        sunProfile.directIntensityScale *
        stormAttenuation +
        flash * baseSunIntensity * 1.45) *
      sunScale;
  }

  // Balanced ambient fill: preserves shaded tank silhouettes even under heavy overcast/storms
  const todAmbientBias =
    timeOfDay === 'sunrise' || timeOfDay === 'sunset'
      ? 0.88
      : timeOfDay === 'overcast'
        ? 1.06
        : 1.0;

  const hemiScale = lightStudio?.hemiIntensityScale ?? 1.0;
  const ambientScale = lightStudio?.ambientIntensityScale ?? 1.0;
  const ambientHemiMod = 0.65 + 0.35 * ambientScale;
  const skyHemiRatio = skyFrame ? clamp(skyFrame.hemiIntensity / 0.78, 0.14, 1.45) : 1.0;

  const baseHemi = clamp(
    baseHemiIntensity * weather.ambientIntensity * todAmbientBias * skyHemiRatio + flash * 0.65,
    skyFrame ? 0.1 : baseHemiIntensity * 0.55,
    baseHemiIntensity * 1.5
  );
  const hemiIntensity = clamp(baseHemi * hemiScale * ambientHemiMod, 0.06, baseHemiIntensity * 3.0);

  // Sky-colored diffuse fill blended with horizon & volumetric sky integration
  const legacyFill: RgbTuple = [
    clamp(weather.skyHorizonColor[0] * 0.55 + weather.skyTopColor[0] * 0.2 + 0.28, 0.32, 1),
    clamp(weather.skyHorizonColor[1] * 0.55 + weather.skyTopColor[1] * 0.2 + 0.28, 0.35, 1),
    clamp(weather.skyHorizonColor[2] * 0.55 + weather.skyTopColor[2] * 0.2 + 0.3, 0.38, 1),
  ];
  const skyFillBase: RgbTuple = lightStudio?.hemiDiffuseOverride
    ? [...lightStudio.hemiDiffuseOverride]
    : skyFrame
      ? lerp3(legacyFill, skyFrame.hemiDiffuseNormalized, 0.75)
      : legacyFill;
  const hemiDiffuse =
    flash > 0.01 ? lerp3(skyFillBase, [0.85, 0.92, 1.0], flash * 0.7) : skyFillBase;

  // Ground bounce shifts toward snow reflection when snowCoverage rises, or muted dark wet mud in rain
  let groundColor: RgbTuple;
  if (lightStudio?.hemiGroundOverride) {
    groundColor = [...lightStudio.hemiGroundOverride];
  } else {
    const baseGround = getBiomeGroundBase(biome);
    const wetDarken = 1 - weather.groundWetness * 0.22;
    groundColor = [
      baseGround[0] * wetDarken,
      baseGround[1] * wetDarken,
      baseGround[2] * wetDarken,
    ];
    if (weather.snowCoverage > 0.15) {
      groundColor = lerp3(groundColor, [0.46, 0.53, 0.62], weather.snowCoverage * 0.75);
    }
    if (skyFrame) {
      groundColor = lerp3(groundColor, skyFrame.hemiGroundNormalized, 0.45);
    } else if (timeOfDay === 'sunrise' || timeOfDay === 'sunset') {
      groundColor = lerp3(groundColor, [0.44, 0.3, 0.24], 0.35);
    }
  }

  // Scene ambient fill (tinted by studio override or neutral sky ambient)
  const ambientColor: RgbTuple = lightStudio?.ambientColorOverride
    ? [
        clamp(lightStudio.ambientColorOverride[0] * 0.28 * ambientScale, 0, 1),
        clamp(lightStudio.ambientColorOverride[1] * 0.28 * ambientScale, 0, 1),
        clamp(lightStudio.ambientColorOverride[2] * 0.28 * ambientScale, 0, 1),
      ]
    : ambientScale !== 1.0
      ? [
          clamp(skyFillBase[0] * 0.18 * Math.max(0, ambientScale - 0.5), 0, 1),
          clamp(skyFillBase[1] * 0.18 * Math.max(0, ambientScale - 0.5), 0, 1),
          clamp(skyFillBase[2] * 0.18 * Math.max(0, ambientScale - 0.5), 0, 1),
        ]
      : [0, 0, 0];

  // Post-processing exposure/contrast tuning (expanded range supports Blue hour / Moonlit night)
  const exposureBias = lightStudio?.exposureBias ?? 1.0;
  const contrastMul = lightStudio?.contrast ?? 1.0;
  const exposure = clamp(
    (1.04 + (weather.sunlightIntensity - 0.85) * 0.08 - weather.cloudDensity * 0.05 + flash * 0.18) *
      exposureBias,
    0.2,
    4.2
  );
  const contrast = clamp(
    (1.12 - weather.fogDensity * 14 + weather.sunlightIntensity * 0.03) * contrastMul,
    0.55,
    1.85
  );

  return {
    sunIntensity,
    hemiIntensity,
    hemiDiffuse,
    hemiGroundColor: groundColor,
    ambientColor,
    exposure,
    contrast,
  };
}

export class AtmosphericLighting {
  private scene: Scene | null = null;
  private sunLight: DirectionalLight | null = null;
  private hemiLight: HemisphericLight | null = null;
  private defaultPipeline: DefaultRenderingPipeline | null = null;
  private baseSunIntensity = 2.8;
  private baseHemiIntensity = 0.82;
  private colorCurves = new ColorCurves();

  public attach(params: {
    scene?: Scene | null;
    sunLight: DirectionalLight | null;
    hemiLight: HemisphericLight | null;
    defaultPipeline?: DefaultRenderingPipeline | null;
    baseSunIntensity: number;
    baseHemiIntensity: number;
  }): void {
    this.scene = params.scene ?? null;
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
    lightningFlash = 0,
    atmStudio?: Partial<AtmosphereStudioConfig>,
    lightStudio?: Partial<LightingStudioConfig>,
    baseBloomEnabled?: boolean,
    skyFrame?: CinematicSkyFrameOutput | null
  ): AtmosphericLightingResult {
    const result = computeAtmosphericLighting(
      weather,
      sunProfile,
      timeOfDay,
      biome,
      lightningFlash,
      this.baseSunIntensity,
      this.baseHemiIntensity,
      atmStudio,
      lightStudio,
      skyFrame
    );

    if (this.scene) {
      this.scene.ambientColor = new Color3(
        result.ambientColor[0],
        result.ambientColor[1],
        result.ambientColor[2]
      );
    }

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

    if (this.defaultPipeline) {
      if (lightStudio) {
        if (lightStudio.bloomEnabled !== undefined && lightStudio.bloomEnabled !== null) {
          this.defaultPipeline.bloomEnabled = lightStudio.bloomEnabled;
        } else if (baseBloomEnabled !== undefined) {
          this.defaultPipeline.bloomEnabled = baseBloomEnabled;
        }
        if (lightStudio.bloomWeight !== undefined) {
          this.defaultPipeline.bloomWeight = lightStudio.bloomWeight;
        }
        if (lightStudio.bloomThreshold !== undefined) {
          this.defaultPipeline.bloomThreshold = lightStudio.bloomThreshold;
        }

        const grain = lightStudio.filmGrainIntensity ?? 0;
        if (grain > 0.005) {
          this.defaultPipeline.grainEnabled = true;
          this.defaultPipeline.grain.animated = true;
          this.defaultPipeline.grain.intensity = grain * 18;
        } else {
          this.defaultPipeline.grainEnabled = false;
        }
      }

      if (this.defaultPipeline.imageProcessingEnabled) {
        const ip = this.defaultPipeline.imageProcessing;
        ip.exposure = result.exposure;
        ip.contrast = result.contrast;

        if (lightStudio) {
          if (lightStudio.vignetteWeight !== undefined) {
            ip.vignetteWeight = lightStudio.vignetteWeight;
            ip.vignetteEnabled = lightStudio.vignetteWeight > 0.01;
          }

          const sat = lightStudio.saturation ?? 0;
          const temp = lightStudio.colorTempShift ?? 0;
          if (Math.abs(sat) > 0.2 || Math.abs(temp) > 0.2) {
            this.colorCurves.globalSaturation = sat;
            if (Math.abs(temp) > 0.2) {
              const warm = temp > 0;
              this.colorCurves.highlightsHue = warm ? 34 : 212;
              this.colorCurves.highlightsDensity = Math.min(80, Math.abs(temp) * 1.1);
              this.colorCurves.shadowsHue = warm ? 34 : 212;
              this.colorCurves.shadowsDensity = Math.min(60, Math.abs(temp) * 0.55);
            } else {
              this.colorCurves.highlightsDensity = 0;
              this.colorCurves.shadowsDensity = 0;
            }
            ip.colorCurves = this.colorCurves;
            ip.colorCurvesEnabled = true;
          } else {
            ip.colorCurvesEnabled = false;
          }
        }
      }
    }

    return result;
  }

  public dispose(): void {
    this.scene = null;
    this.sunLight = null;
    this.hemiLight = null;
    this.defaultPipeline = null;
  }
}

