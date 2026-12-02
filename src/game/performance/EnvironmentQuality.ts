import type { GraphicsSettings } from '../types';
import type { WorldConfig, WorldQualityTier } from '../world/WorldConfig';

export interface EnvironmentQualitySettings {
  tier: WorldQualityTier;
  enableShadows: boolean;
  shadowMapSize: number;
  shadowSoftness: number;
  shadowDistance: number;
  enableSSAO: boolean;
  enableBloom: boolean;
  enableMotionBlur: boolean;
  enableSSR: boolean;
  particleLimit: number;
  subdivisions: number;
  enableDebris: boolean;
  enablePuddles: boolean;
  natureDensityScale: number;
  grassTuftCount: number;
  lodDistanceScale: number;
}

export function getEnvironmentQualityProfile(
  tier: WorldQualityTier,
  isSoftwareRenderer: boolean
): EnvironmentQualitySettings {
  if (isSoftwareRenderer || tier === 'low') {
    return {
      tier: isSoftwareRenderer ? 'low' : tier,
      enableShadows: true,
      shadowMapSize: 512,
      shadowSoftness: 0,
      shadowDistance: 190,
      enableSSAO: false,
      enableBloom: false,
      enableMotionBlur: false,
      enableSSR: false,
      particleLimit: 220,
      subdivisions: 18,
      enableDebris: true,
      enablePuddles: true,
      natureDensityScale: 0.55,
      grassTuftCount: 150,
      lodDistanceScale: 0.75,
    };
  }

  if (tier === 'medium') {
    return {
      tier: 'medium',
      enableShadows: true,
      shadowMapSize: 1024,
      shadowSoftness: 1,
      shadowDistance: 240,
      enableSSAO: true,
      enableBloom: true,
      enableMotionBlur: false,
      enableSSR: false,
      particleLimit: 520,
      subdivisions: 26,
      enableDebris: true,
      enablePuddles: true,
      natureDensityScale: 0.8,
      grassTuftCount: 320,
      lodDistanceScale: 1.0,
    };
  }

  if (tier === 'ultra') {
    return {
      tier: 'ultra',
      enableShadows: true,
      shadowMapSize: 4096,
      shadowSoftness: 2,
      shadowDistance: 340,
      enableSSAO: true,
      enableBloom: true,
      enableMotionBlur: true,
      enableSSR: true,
      particleLimit: 1500,
      subdivisions: 38,
      enableDebris: true,
      enablePuddles: true,
      natureDensityScale: 1.35,
      grassTuftCount: 820,
      lodDistanceScale: 1.5,
    };
  }

  return {
    tier: 'high',
    enableShadows: true,
    shadowMapSize: 2048,
    shadowSoftness: 1,
    shadowDistance: 280,
    enableSSAO: true,
    enableBloom: true,
    enableMotionBlur: true,
    enableSSR: true,
    particleLimit: 900,
    subdivisions: 32,
    enableDebris: true,
    enablePuddles: true,
    natureDensityScale: 1.0,
    grassTuftCount: 520,
    lodDistanceScale: 1.2,
  };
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
    ssao: profile.enableSSAO,
    bloom: profile.enableBloom,
    motionBlur: profile.enableMotionBlur,
    rayTracedReflections: profile.enableSSR || profile.tier !== 'low',
    renderScale: profile.tier === 'low' ? 0.85 : 1,
  };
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
