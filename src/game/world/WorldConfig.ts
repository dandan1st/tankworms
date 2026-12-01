export type WorldQualityTier = 'low' | 'medium' | 'high';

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
}

export function createWorldConfig(
  isSoftwareRenderer: boolean,
  overrides: Partial<WorldConfig> = {}
): WorldConfig {
  const qualityTier: WorldQualityTier =
    overrides.qualityTier ?? (isSoftwareRenderer ? 'low' : 'high');

  const defaultsByTier: Record<WorldQualityTier, Omit<WorldConfig, 'isSoftwareRenderer'>> = {
    low: {
      qualityTier: 'low',
      maxWeatherParticles: 220,
      skyUpdateIntervalSeconds: 0.25,
      terrainColorRefreshThreshold: 0.08,
      defaultTransitionDurationSeconds: 4.5,
      cloudDriftScale: 0.75,
      enableDynamicCloudOpacity: true,
      cloudLayers: 2,
      groundMistCount: 10,
      natureDensityScale: 0.55,
      grassTuftCount: 150,
      enableLightning: true,
    },
    medium: {
      qualityTier: 'medium',
      maxWeatherParticles: 520,
      skyUpdateIntervalSeconds: 0.14,
      terrainColorRefreshThreshold: 0.05,
      defaultTransitionDurationSeconds: 4.5,
      cloudDriftScale: 1.0,
      enableDynamicCloudOpacity: true,
      cloudLayers: 3,
      groundMistCount: 22,
      natureDensityScale: 0.8,
      grassTuftCount: 320,
      enableLightning: true,
    },
    high: {
      qualityTier: 'high',
      maxWeatherParticles: 900,
      skyUpdateIntervalSeconds: 0.08,
      terrainColorRefreshThreshold: 0.035,
      defaultTransitionDurationSeconds: 4.5,
      cloudDriftScale: 1.0,
      enableDynamicCloudOpacity: true,
      cloudLayers: 3,
      groundMistCount: 34,
      natureDensityScale: 1.0,
      grassTuftCount: 520,
      enableLightning: true,
    },
  };

  return {
    isSoftwareRenderer,
    ...defaultsByTier[qualityTier],
    ...overrides,
  };
}
