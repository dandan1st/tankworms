import { getEnvironmentQualityProfile } from '../performance/EnvironmentQuality';
import type { WorldQualityTier } from '../types';

export interface VFXQualityProfile {
  tier: WorldQualityTier;
  isSoftwareRenderer: boolean;
  useGpuParticles: boolean;
  enableGlow: boolean;
  enableHeatDistortion: boolean;
  enableSecondaryBlasts: boolean;
  maxConcurrentExplosions: number;
  particleDensityScale: number;
  sparkCountPerExplosion: number;
  smokeCountPerExplosion: number;
  dustCountPerExplosion: number;
  fireCountPerExplosion: number;
  maxScorchDecals: number;
  trailEmitRate: number;
  exhaustEmitRate: number;
  wreckFireEmitRate: number;
  wreckSmokeEmitRate: number;
  smokeZoneEmitRate: number;
}

const BASE_VFX_PROFILES: Record<WorldQualityTier, Omit<VFXQualityProfile, 'isSoftwareRenderer' | 'useGpuParticles'>> = {
  low: {
    tier: 'low',
    enableGlow: false,
    enableHeatDistortion: false,
    enableSecondaryBlasts: true,
    maxConcurrentExplosions: 4,
    particleDensityScale: 0.55,
    sparkCountPerExplosion: 16,
    smokeCountPerExplosion: 16,
    dustCountPerExplosion: 14,
    fireCountPerExplosion: 12,
    maxScorchDecals: 14,
    trailEmitRate: 18,
    exhaustEmitRate: 6,
    wreckFireEmitRate: 10,
    wreckSmokeEmitRate: 12,
    smokeZoneEmitRate: 18,
  },
  medium: {
    tier: 'medium',
    enableGlow: true,
    enableHeatDistortion: false,
    enableSecondaryBlasts: true,
    maxConcurrentExplosions: 6,
    particleDensityScale: 0.85,
    sparkCountPerExplosion: 30,
    smokeCountPerExplosion: 28,
    dustCountPerExplosion: 24,
    fireCountPerExplosion: 22,
    maxScorchDecals: 24,
    trailEmitRate: 30,
    exhaustEmitRate: 10,
    wreckFireEmitRate: 16,
    wreckSmokeEmitRate: 20,
    smokeZoneEmitRate: 28,
  },
  high: {
    tier: 'high',
    enableGlow: true,
    enableHeatDistortion: true,
    enableSecondaryBlasts: true,
    maxConcurrentExplosions: 8,
    particleDensityScale: 1.0,
    sparkCountPerExplosion: 46,
    smokeCountPerExplosion: 40,
    dustCountPerExplosion: 34,
    fireCountPerExplosion: 32,
    maxScorchDecals: 36,
    trailEmitRate: 42,
    exhaustEmitRate: 14,
    wreckFireEmitRate: 24,
    wreckSmokeEmitRate: 28,
    smokeZoneEmitRate: 40,
  },
  ultra: {
    tier: 'ultra',
    enableGlow: true,
    enableHeatDistortion: true,
    enableSecondaryBlasts: true,
    maxConcurrentExplosions: 12,
    particleDensityScale: 1.35,
    sparkCountPerExplosion: 68,
    smokeCountPerExplosion: 56,
    dustCountPerExplosion: 48,
    fireCountPerExplosion: 46,
    maxScorchDecals: 48,
    trailEmitRate: 60,
    exhaustEmitRate: 20,
    wreckFireEmitRate: 32,
    wreckSmokeEmitRate: 38,
    smokeZoneEmitRate: 56,
  },
};

export function resolveVFXQualityProfile(
  tier: WorldQualityTier,
  isSoftwareRenderer: boolean,
  gpuParticlesSupported: boolean
): VFXQualityProfile {
  const envProfile = getEnvironmentQualityProfile(tier, isSoftwareRenderer);
  const effectiveTier = envProfile.tier;
  const base = BASE_VFX_PROFILES[effectiveTier];

  if (isSoftwareRenderer) {
    return {
      ...BASE_VFX_PROFILES.low,
      tier: 'low',
      isSoftwareRenderer: true,
      useGpuParticles: false,
      enableGlow: false,
      enableHeatDistortion: false,
      maxConcurrentExplosions: 3,
      particleDensityScale: 0.45,
      sparkCountPerExplosion: 12,
      smokeCountPerExplosion: 12,
      dustCountPerExplosion: 10,
      fireCountPerExplosion: 10,
      maxScorchDecals: 10,
      trailEmitRate: 14,
      exhaustEmitRate: 4,
      wreckFireEmitRate: 8,
      wreckSmokeEmitRate: 10,
      smokeZoneEmitRate: 14,
    };
  }

  return {
    ...base,
    isSoftwareRenderer: false,
    useGpuParticles: gpuParticlesSupported && effectiveTier !== 'low',
    enableGlow: base.enableGlow && envProfile.enableBloom,
  };
}
