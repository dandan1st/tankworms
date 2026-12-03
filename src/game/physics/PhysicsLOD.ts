import type { WorldQualityTier } from '../types';

export interface PhysicsLODProfile {
  maxActiveDebrisBodies: number;
  maxPooledDebrisBodies: number;
  maxFragmentSpawnsPerExplosion: number;
  maxSubStepPerFrame: number;
  sleepLinearSpeed: number;
  sleepAngularSpeed: number;
  settleTimeSeconds: number;
  activeDistanceMeters: number;
  debrisVsDebrisCollision: boolean;
}

export interface PhysicsTrackedBody {
  id: string;
  active: boolean;
  sleeping: boolean;
  ageSeconds: number;
  maxLifeSeconds: number;
  lowSpeedSeconds: number;
  position: { x: number; y: number; z: number };
  linearSpeed: number;
  angularSpeed: number;
  priority: number;
}

export interface PhysicsLODDecision {
  shouldSleep: boolean;
  shouldRecycle: boolean;
}

const LOD_PROFILES: Record<WorldQualityTier, PhysicsLODProfile> = {
  low: {
    maxActiveDebrisBodies: 24,
    maxPooledDebrisBodies: 32,
    maxFragmentSpawnsPerExplosion: 8,
    maxSubStepPerFrame: 1,
    sleepLinearSpeed: 0.42,
    sleepAngularSpeed: 0.65,
    settleTimeSeconds: 0.65,
    activeDistanceMeters: 135,
    debrisVsDebrisCollision: false,
  },
  medium: {
    maxActiveDebrisBodies: 48,
    maxPooledDebrisBodies: 64,
    maxFragmentSpawnsPerExplosion: 14,
    maxSubStepPerFrame: 2,
    sleepLinearSpeed: 0.3,
    sleepAngularSpeed: 0.5,
    settleTimeSeconds: 0.9,
    activeDistanceMeters: 175,
    debrisVsDebrisCollision: false,
  },
  high: {
    maxActiveDebrisBodies: 76,
    maxPooledDebrisBodies: 96,
    maxFragmentSpawnsPerExplosion: 20,
    maxSubStepPerFrame: 2,
    sleepLinearSpeed: 0.22,
    sleepAngularSpeed: 0.4,
    settleTimeSeconds: 1.15,
    activeDistanceMeters: 220,
    debrisVsDebrisCollision: true,
  },
  ultra: {
    maxActiveDebrisBodies: 112,
    maxPooledDebrisBodies: 140,
    maxFragmentSpawnsPerExplosion: 28,
    maxSubStepPerFrame: 3,
    sleepLinearSpeed: 0.18,
    sleepAngularSpeed: 0.35,
    settleTimeSeconds: 1.4,
    activeDistanceMeters: 280,
    debrisVsDebrisCollision: true,
  },
};

export function getPhysicsLODProfile(
  tier: WorldQualityTier,
  isSoftwareRenderer: boolean
): PhysicsLODProfile {
  if (isSoftwareRenderer) {
    return {
      ...LOD_PROFILES.low,
      maxActiveDebrisBodies: 16,
      maxPooledDebrisBodies: 24,
      maxFragmentSpawnsPerExplosion: 6,
      activeDistanceMeters: 120,
    };
  }
  return { ...LOD_PROFILES[tier] };
}

export function evaluateBodyLOD(
  body: PhysicsTrackedBody,
  cameraPos: { x: number; y: number; z: number },
  profile: PhysicsLODProfile
): PhysicsLODDecision {
  if (!body.active) {
    return { shouldSleep: true, shouldRecycle: false };
  }

  if (body.ageSeconds >= body.maxLifeSeconds) {
    return { shouldSleep: true, shouldRecycle: true };
  }

  const dx = body.position.x - cameraPos.x;
  const dy = body.position.y - cameraPos.y;
  const dz = body.position.z - cameraPos.z;
  const distSq = dx * dx + dy * dy + dz * dz;
  if (distSq > profile.activeDistanceMeters * profile.activeDistanceMeters && body.ageSeconds > 0.6) {
    return { shouldSleep: true, shouldRecycle: body.ageSeconds > 1.8 };
  }

  const belowLinear = body.linearSpeed <= profile.sleepLinearSpeed;
  const belowAngular = body.angularSpeed <= profile.sleepAngularSpeed;
  if (belowLinear && belowAngular && body.lowSpeedSeconds >= profile.settleTimeSeconds) {
    return { shouldSleep: true, shouldRecycle: false };
  }

  return { shouldSleep: false, shouldRecycle: false };
}

export function selectEvictionIndices(
  bodies: readonly PhysicsTrackedBody[],
  maxActive: number
): number[] {
  const activeIndices: number[] = [];
  for (let i = 0; i < bodies.length; i++) {
    if (bodies[i].active) activeIndices.push(i);
  }
  if (activeIndices.length <= maxActive) return [];

  activeIndices.sort((a, b) => {
    const ba = bodies[a];
    const bb = bodies[b];
    if (ba.sleeping !== bb.sleeping) return ba.sleeping ? -1 : 1;
    if (ba.priority !== bb.priority) return ba.priority - bb.priority;
    return bb.ageSeconds - ba.ageSeconds;
  });

  const excess = activeIndices.length - maxActive;
  return activeIndices.slice(0, excess);
}

export class PhysicsLODController {
  private profile: PhysicsLODProfile;

  constructor(tier: WorldQualityTier, isSoftwareRenderer: boolean) {
    this.profile = getPhysicsLODProfile(tier, isSoftwareRenderer);
  }

  public getProfile(): PhysicsLODProfile {
    return { ...this.profile };
  }

  public setQuality(tier: WorldQualityTier, isSoftwareRenderer: boolean): PhysicsLODProfile {
    this.profile = getPhysicsLODProfile(tier, isSoftwareRenderer);
    return this.getProfile();
  }

  public evaluate(
    body: PhysicsTrackedBody,
    cameraPos: { x: number; y: number; z: number }
  ): PhysicsLODDecision {
    return evaluateBodyLOD(body, cameraPos, this.profile);
  }

  public getEvictionIndices(bodies: readonly PhysicsTrackedBody[]): number[] {
    return selectEvictionIndices(bodies, this.profile.maxActiveDebrisBodies);
  }
}
