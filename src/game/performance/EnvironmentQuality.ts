import type { GraphicsSettings, WorldQualityTier } from '../types';
import type { WorldConfig } from '../world/WorldConfig';

export type { WorldQualityTier };

export interface EnvironmentQualitySettings {
  tier: WorldQualityTier;
  // Rendering & Anti-Aliasing
  renderScale: number;
  msaaSamples: 1 | 2 | 4;
  fxaa: boolean;
  sharpen: boolean;
  anisotropy: 2 | 4 | 8 | 16;
  // Shadows
  enableShadows: boolean;
  shadowMapSize: 512 | 1024 | 2048 | 4096;
  shadowSoftness: number; // 0 = hard/low, 1 = medium PCF, 2 = soft PCF
  shadowDistance: number;
  // Post-processing & Reflections
  enableSSAO: boolean;
  ssaoRatio: 0.5 | 0.75 | 1.0;
  enableBloom: boolean;
  enableMotionBlur: boolean;
  enableSSR: boolean;
  enablePlanarWaterReflections: boolean;
  waterReflectionSize: 256 | 512 | 1024;
  // World & Simulation Density
  particleLimit: number;
  skyUpdateIntervalSeconds: number;
  terrainColorRefreshThreshold: number;
  defaultTransitionDurationSeconds: number;
  cloudDriftScale: number;
  enableDynamicCloudOpacity: boolean;
  cloudLayers: number;
  groundMistCount: number;
  subdivisions: number;
  enableDebris: boolean;
  enablePuddles: boolean;
  enableLightning: boolean;
  natureDensityScale: number;
  grassTuftCount: number;
  lodDistanceScale: number;
}

const QUALITY_PROFILES: Record<WorldQualityTier, EnvironmentQualitySettings> = {
  low: {
    tier: 'low',
    renderScale: 0.85,
    msaaSamples: 1,
    fxaa: false,
    sharpen: false,
    anisotropy: 2,
    enableShadows: true,
    shadowMapSize: 512,
    shadowSoftness: 0,
    shadowDistance: 190,
    enableSSAO: false,
    ssaoRatio: 0.5,
    enableBloom: false,
    enableMotionBlur: false,
    enableSSR: false,
    enablePlanarWaterReflections: false,
    waterReflectionSize: 256,
    particleLimit: 220,
    skyUpdateIntervalSeconds: 0.25,
    terrainColorRefreshThreshold: 0.08,
    defaultTransitionDurationSeconds: 4.5,
    cloudDriftScale: 0.75,
    enableDynamicCloudOpacity: true,
    cloudLayers: 2,
    groundMistCount: 10,
    subdivisions: 18,
    enableDebris: true,
    enablePuddles: true,
    enableLightning: true,
    natureDensityScale: 0.55,
    grassTuftCount: 150,
    lodDistanceScale: 0.75,
  },
  medium: {
    tier: 'medium',
    renderScale: 1.0,
    msaaSamples: 2,
    fxaa: false,
    sharpen: false,
    anisotropy: 4,
    enableShadows: true,
    shadowMapSize: 1024,
    shadowSoftness: 1,
    shadowDistance: 240,
    enableSSAO: true,
    ssaoRatio: 0.75,
    enableBloom: true,
    enableMotionBlur: false,
    enableSSR: false,
    enablePlanarWaterReflections: true,
    waterReflectionSize: 512,
    particleLimit: 520,
    skyUpdateIntervalSeconds: 0.14,
    terrainColorRefreshThreshold: 0.05,
    defaultTransitionDurationSeconds: 4.5,
    cloudDriftScale: 1.0,
    enableDynamicCloudOpacity: true,
    cloudLayers: 3,
    groundMistCount: 22,
    subdivisions: 26,
    enableDebris: true,
    enablePuddles: true,
    enableLightning: true,
    natureDensityScale: 0.8,
    grassTuftCount: 320,
    lodDistanceScale: 1.0,
  },
  high: {
    tier: 'high',
    renderScale: 1.0,
    msaaSamples: 4,
    fxaa: false,
    sharpen: false,
    anisotropy: 8,
    enableShadows: true,
    shadowMapSize: 2048,
    shadowSoftness: 1,
    shadowDistance: 280,
    enableSSAO: true,
    ssaoRatio: 1.0,
    enableBloom: true,
    enableMotionBlur: false,
    enableSSR: true,
    enablePlanarWaterReflections: true,
    waterReflectionSize: 512,
    particleLimit: 900,
    skyUpdateIntervalSeconds: 0.08,
    terrainColorRefreshThreshold: 0.035,
    defaultTransitionDurationSeconds: 4.5,
    cloudDriftScale: 1.0,
    enableDynamicCloudOpacity: true,
    cloudLayers: 3,
    groundMistCount: 34,
    subdivisions: 32,
    enableDebris: true,
    enablePuddles: true,
    enableLightning: true,
    natureDensityScale: 1.0,
    grassTuftCount: 520,
    lodDistanceScale: 1.2,
  },
  ultra: {
    tier: 'ultra',
    renderScale: 1.0,
    msaaSamples: 4,
    fxaa: false,
    sharpen: false,
    anisotropy: 16,
    enableShadows: true,
    shadowMapSize: 4096,
    shadowSoftness: 2,
    shadowDistance: 340,
    enableSSAO: true,
    ssaoRatio: 1.0,
    enableBloom: true,
    enableMotionBlur: false,
    enableSSR: true,
    enablePlanarWaterReflections: true,
    waterReflectionSize: 1024,
    particleLimit: 1500,
    skyUpdateIntervalSeconds: 0.05,
    terrainColorRefreshThreshold: 0.025,
    defaultTransitionDurationSeconds: 4.5,
    cloudDriftScale: 1.0,
    enableDynamicCloudOpacity: true,
    cloudLayers: 3,
    groundMistCount: 48,
    subdivisions: 38,
    enableDebris: true,
    enablePuddles: true,
    enableLightning: true,
    natureDensityScale: 1.35,
    grassTuftCount: 820,
    lodDistanceScale: 1.5,
  },
};

export function getEnvironmentQualityProfile(
  tier: WorldQualityTier,
  isSoftwareRenderer: boolean
): EnvironmentQualitySettings {
  if (isSoftwareRenderer) {
    return {
      ...QUALITY_PROFILES.low,
      renderScale: 1.0,
    };
  }
  return { ...QUALITY_PROFILES[tier] };
}

export function qualityProfileToGraphicsSettings(
  profileOrTier: EnvironmentQualitySettings | WorldQualityTier,
  isSoftware = false
): GraphicsSettings {
  const profile =
    typeof profileOrTier === 'string'
      ? getEnvironmentQualityProfile(profileOrTier, isSoftware)
      : profileOrTier;

  return {
    shadows: profile.enableShadows,
    shadowMapSize: profile.shadowMapSize,
    ssao: profile.enableSSAO,
    ssaoRatio: profile.ssaoRatio,
    bloom: profile.enableBloom,
    fxaa: profile.fxaa,
    msaaSamples: profile.msaaSamples,
    motionBlur: profile.enableMotionBlur,
    ssr: profile.enableSSR,
    planarWaterReflections: profile.enablePlanarWaterReflections,
    waterReflectionSize: profile.waterReflectionSize,
    renderScale: profile.renderScale,
    sharpen: profile.sharpen,
  };
}

export function detectMatchingQualityTier(
  graphics: GraphicsSettings,
  isSoftwareRenderer = false
): WorldQualityTier | 'custom' {
  if (isSoftwareRenderer) return 'low';
  const tiers: WorldQualityTier[] = ['low', 'medium', 'high', 'ultra'];
  for (const tier of tiers) {
    const preset = qualityProfileToGraphicsSettings(tier, false);
    if (
      preset.shadows === graphics.shadows &&
      preset.shadowMapSize === graphics.shadowMapSize &&
      preset.ssao === graphics.ssao &&
      preset.ssaoRatio === graphics.ssaoRatio &&
      preset.bloom === graphics.bloom &&
      preset.fxaa === graphics.fxaa &&
      preset.msaaSamples === graphics.msaaSamples &&
      preset.motionBlur === graphics.motionBlur &&
      preset.ssr === graphics.ssr &&
      preset.planarWaterReflections === graphics.planarWaterReflections &&
      preset.waterReflectionSize === graphics.waterReflectionSize &&
      Math.abs(preset.renderScale - graphics.renderScale) < 0.01 &&
      preset.sharpen === graphics.sharpen
    ) {
      return tier;
    }
  }
  return 'custom';
}

export class EnvironmentQualityManager {
  private profile: EnvironmentQualitySettings;

  constructor(config: WorldConfig) {
    this.profile = getEnvironmentQualityProfile(config.qualityTier, config.isSoftwareRenderer);
  }

  public getProfile(): EnvironmentQualitySettings {
    return { ...this.profile };
  }

  public updateConfig(config: WorldConfig): EnvironmentQualitySettings {
    this.profile = getEnvironmentQualityProfile(config.qualityTier, config.isSoftwareRenderer);
    return this.getProfile();
  }
}
