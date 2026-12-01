import type { WorldConfig, WorldQualityTier } from '../world/WorldConfig';

export interface EnvironmentQualitySettings {
  tier: WorldQualityTier;
  enableShadows: boolean;
  shadowMapSize: number;
  enableSSAO: boolean;
  enableBloom: boolean;
  enableMotionBlur: boolean;
  enableSSR: boolean;
  particleLimit: number;
  subdivisions: number;
  enableDebris: boolean;
  enablePuddles: boolean;
}

export function getEnvironmentQualityProfile(tier: WorldQualityTier, isSoftwareRenderer: boolean): EnvironmentQualitySettings {
  if (isSoftwareRenderer || tier === 'low') {
    return {
      tier: 'low',
      enableShadows: true,
      shadowMapSize: 512,
      enableSSAO: false,
      enableBloom: false,
      enableMotionBlur: false,
      enableSSR: false,
      particleLimit: 32,
      subdivisions: 18,
      enableDebris: false,
      enablePuddles: false,
    };
  }

  if (tier === 'medium') {
    return {
      tier: 'medium',
      enableShadows: true,
      shadowMapSize: 1024,
      enableSSAO: true,
      enableBloom: true,
      enableMotionBlur: false,
      enableSSR: false,
      particleLimit: 96,
      subdivisions: 26,
      enableDebris: true,
      enablePuddles: true,
    };
  }

  return {
    tier: 'high',
    enableShadows: true,
    shadowMapSize: 2048,
    enableSSAO: true,
    enableBloom: true,
    enableMotionBlur: true,
    enableSSR: true,
    particleLimit: 220,
    subdivisions: 34,
    enableDebris: true,
    enablePuddles: true,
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
