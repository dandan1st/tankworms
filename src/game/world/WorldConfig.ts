import { getEnvironmentQualityProfile } from '../performance/EnvironmentQuality';
import type { WorldQualityTier } from '../types';

export type { WorldQualityTier };

export interface WorldConfig {
  qualityTier: WorldQualityTier;
  isSoftwareRenderer: boolean;
  maxWeatherParticles: number;
  skyUpdateIntervalSeconds: number;
  terrainColorRefreshThreshold: number;
  defaultTransitionDurationSeconds: number;
  cloudDriftScale: number;
  enableDynamicCloudOpacity: boolean;
  cloudLayers: number;
  groundMistCount: number;
  natureDensityScale: number;
  grassTuftCount: number;
  enableLightning: boolean;
  shadowMapSize: 512 | 1024 | 2048 | 4096;
  shadowSoftness: number; // 0 = hard/low, 1 = medium PCF, 2 = soft PCF
  shadowDistance: number;
  lodDistanceScale: number;
  waterReflectionSize: 256 | 512 | 1024;
  anisotropy: 2 | 4 | 8 | 16;
}

export function createWorldConfig(
  isSoftwareRenderer: boolean,
  overrides: Partial<WorldConfig> = {}
): WorldConfig {
  const qualityTier: WorldQualityTier = isSoftwareRenderer
    ? 'low'
    : overrides.qualityTier ?? 'medium';

  const profile = getEnvironmentQualityProfile(qualityTier, isSoftwareRenderer);

  return {
    qualityTier: profile.tier,
    isSoftwareRenderer,
    maxWeatherParticles: profile.particleLimit,
    skyUpdateIntervalSeconds: profile.skyUpdateIntervalSeconds,
    terrainColorRefreshThreshold: profile.terrainColorRefreshThreshold,
    defaultTransitionDurationSeconds: profile.defaultTransitionDurationSeconds,
    cloudDriftScale: profile.cloudDriftScale,
    enableDynamicCloudOpacity: profile.enableDynamicCloudOpacity,
    cloudLayers: profile.cloudLayers,
    groundMistCount: profile.groundMistCount,
    natureDensityScale: profile.natureDensityScale,
    grassTuftCount: profile.grassTuftCount,
    enableLightning: profile.enableLightning,
    shadowMapSize: profile.shadowMapSize,
    shadowSoftness: profile.shadowSoftness,
    shadowDistance: profile.shadowDistance,
    lodDistanceScale: profile.lodDistanceScale,
    waterReflectionSize: profile.waterReflectionSize,
    anisotropy: profile.anisotropy,
    ...overrides,
  };
}
