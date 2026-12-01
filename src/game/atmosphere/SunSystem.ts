import { Color3, DirectionalLight, Vector3 } from '@babylonjs/core';
import type { RgbTuple, WorldWeatherState } from '../world/WorldState';

export type TimeOfDayPreset = 'sunrise' | 'daytime' | 'sunset' | 'overcast';

export interface SunProfile {
  timeOfDay: TimeOfDayPreset;
  lightDirection: [number, number, number];
  skyDirection: [number, number, number];
  elevationRad: number;
  sunColor: RgbTuple;
  haloColor: RgbTuple;
  sunVisibility: number; // 0..1 disc + corona strength in sky
  directIntensityScale: number;
  warmthFactor: number; // 0..1 (high at sunrise/sunset/sandstorm)
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function normalizeVec3(x: number, y: number, z: number): [number, number, number] {
  const len = Math.hypot(x, y, z) || 1;
  return [x / len, y / len, z / len];
}

function lerp3(a: RgbTuple, b: RgbTuple, t: number): RgbTuple {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

/**
 * Pure calculation for sun position, solar disc visibility, and directional color
 * across sunrise, daytime, sunset, and overcast configurations modulated by WorldWeatherState.
 */
export function computeSunProfile(
  timeOfDay: TimeOfDayPreset,
  levelSunDirection: readonly [number, number, number],
  weather: WorldWeatherState,
  lightningFlash = 0
): SunProfile {
  // Base downward light direction from level config
  const baseLight = normalizeVec3(
    levelSunDirection[0],
    levelSunDirection[1],
    levelSunDirection[2]
  );

  // Determine target light direction & tint per TimeOfDayPreset
  let targetLight = baseLight;
  let presetSunTint: RgbTuple = weather.sunColor;
  let presetHaloTint: RgbTuple = [1.0, 0.88, 0.65];
  let presetIntensityScale = 1.0;
  let warmth = weather.precipitationType === 'sand' || weather.preset === 'scorched' ? 0.65 : 0.18;

  if (timeOfDay === 'sunrise') {
    targetLight = normalizeVec3(-0.78, -0.24, 0.58);
    presetSunTint = [1.0, 0.74, 0.44];
    presetHaloTint = [1.0, 0.58, 0.34];
    presetIntensityScale = 0.84;
    warmth = 0.88;
  } else if (timeOfDay === 'sunset') {
    targetLight = normalizeVec3(0.8, -0.2, 0.56);
    presetSunTint = [1.0, 0.62, 0.34];
    presetHaloTint = [0.96, 0.45, 0.28];
    presetIntensityScale = 0.78;
    warmth = 0.94;
  } else if (timeOfDay === 'overcast') {
    targetLight = normalizeVec3(-0.35, -0.84, 0.42);
    presetSunTint = [0.84, 0.88, 0.93];
    presetHaloTint = [0.76, 0.8, 0.86];
    presetIntensityScale = 0.62;
    warmth = 0.05;
  } else {
    // Daytime blends level sun direction with weather sunColor
    const horizonGlow =
      weather.precipitationType === 'sand'
        ? ([0.96, 0.7, 0.42] as RgbTuple)
        : ([1.0, 0.88, 0.66] as RgbTuple);
    presetHaloTint = horizonGlow;
  }

  // Blend weather sunColor with time-of-day tint
  const effectiveSunColor =
    timeOfDay === 'daytime'
      ? weather.sunColor
      : lerp3(weather.sunColor, presetSunTint, 0.72);

  // Cloud & precipitation occlusion for solar disc visibility
  const cloudOcclusion = clamp01(1 - weather.cloudCoverage * 0.82 - weather.cloudDensity * 0.25);
  const precipOcclusion = clamp01(1 - weather.precipitationIntensity * 0.85);
  const overcastScale = timeOfDay === 'overcast' ? 0.14 : 1.0;
  const sunVisibility = clamp01(
    cloudOcclusion * precipOcclusion * overcastScale * Math.min(1.15, weather.sunlightIntensity)
  );

  // Sky direction points UP toward the sun disc in the sky dome
  const skyDirection: [number, number, number] = [
    -targetLight[0],
    -targetLight[1],
    -targetLight[2],
  ];
  const elevationRad = Math.asin(Math.max(-1, Math.min(1, skyDirection[1])));

  // Lightning pulse briefly spikes direct light with cool electric-blue tint
  const flash = clamp01(lightningFlash);
  const finalColor =
    flash > 0.01 ? lerp3(effectiveSunColor, [0.82, 0.9, 1.0], Math.min(0.85, flash)) : effectiveSunColor;

  return {
    timeOfDay,
    lightDirection: targetLight,
    skyDirection,
    elevationRad,
    sunColor: finalColor,
    haloColor: presetHaloTint,
    sunVisibility,
    directIntensityScale: presetIntensityScale,
    warmthFactor: clamp01(warmth),
  };
}

export class SunSystem {
  private sunLight: DirectionalLight | null = null;
  private timeOfDay: TimeOfDayPreset = 'daytime';
  private baseDirection: [number, number, number] = [-0.55, -0.72, 0.42];
  private baseSunIntensity = 2.8;

  private readonly dirScratch = new Vector3();
  private readonly posScratch = new Vector3();

  public attach(
    sunLight: DirectionalLight | null,
    baseDirection: readonly [number, number, number],
    baseSunIntensity: number
  ): void {
    this.sunLight = sunLight;
    this.baseDirection = [baseDirection[0], baseDirection[1], baseDirection[2]];
    this.baseSunIntensity = baseSunIntensity;
  }

  public setBaseLevelSun(
    baseDirection: readonly [number, number, number],
    baseSunIntensity: number
  ): void {
    this.baseDirection = [baseDirection[0], baseDirection[1], baseDirection[2]];
    this.baseSunIntensity = baseSunIntensity;
  }

  public setTimeOfDay(preset: TimeOfDayPreset): void {
    this.timeOfDay = preset;
  }

  public getTimeOfDay(): TimeOfDayPreset {
    return this.timeOfDay;
  }

  public getBaseSunIntensity(): number {
    return this.baseSunIntensity;
  }

  public update(weather: WorldWeatherState, lightningFlash = 0): SunProfile {
    const profile = computeSunProfile(
      this.timeOfDay,
      this.baseDirection,
      weather,
      lightningFlash
    );

    if (this.sunLight) {
      this.dirScratch.set(
        profile.lightDirection[0],
        profile.lightDirection[1],
        profile.lightDirection[2]
      );
      this.sunLight.direction.copyFrom(this.dirScratch);

      // Position sun shadow camera opposite light direction above center arena
      this.posScratch.set(
        profile.skyDirection[0] * 125,
        Math.max(38, profile.skyDirection[1] * 125),
        profile.skyDirection[2] * 125
      );
      this.sunLight.position.copyFrom(this.posScratch);

      this.sunLight.diffuse = new Color3(
        profile.sunColor[0],
        profile.sunColor[1],
        profile.sunColor[2]
      );
      this.sunLight.specular = new Color3(
        Math.min(1, profile.sunColor[0] * 0.9 + 0.1),
        Math.min(1, profile.sunColor[1] * 0.9 + 0.1),
        Math.min(1, profile.sunColor[2] * 0.9 + 0.1)
      );
    }

    return profile;
  }

  public dispose(): void {
    this.sunLight = null;
  }
}
