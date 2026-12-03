import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PhysicsLODController,
  evaluateBodyLOD,
  getPhysicsLODProfile,
  selectEvictionIndices,
  type PhysicsTrackedBody,
} from './PhysicsLOD';
import { computeRadialBlastImpulse, isBlastOccludedByCover } from './ExplosionPhysics';
import { resolveCoverDebrisMaterial } from './DestructionPhysics';
import { resolveVFXQualityProfile } from '../vfx/VFXQuality';
import { resolveCoverImpactSurface } from '../vfx/ImpactVFX';
import { getBiomeDustColors } from '../vfx/DustVFX';
import type { CoverObject } from '../types';

test('PhysicsLOD profiles scale properly and enforce conservative software renderer limits', () => {
  const sw = getPhysicsLODProfile('ultra', true);
  const low = getPhysicsLODProfile('low', false);
  const ultra = getPhysicsLODProfile('ultra', false);

  assert.equal(sw.debrisVsDebrisCollision, false);
  assert.ok(sw.maxActiveDebrisBodies <= low.maxActiveDebrisBodies);
  assert.ok(ultra.maxActiveDebrisBodies > low.maxActiveDebrisBodies);
  assert.ok(ultra.activeDistanceMeters > low.activeDistanceMeters);
});

test('evaluateBodyLOD sleeps settled or distant bodies and recycles expired debris', () => {
  const profile = getPhysicsLODProfile('medium', false);
  const cam = { x: 0, y: 10, z: 0 };

  const activeBody: PhysicsTrackedBody = {
    id: 'b1',
    active: true,
    sleeping: false,
    ageSeconds: 0.4,
    maxLifeSeconds: 10,
    lowSpeedSeconds: 0.1,
    position: { x: 10, y: 5, z: 4 },
    linearSpeed: 8.5,
    angularSpeed: 2.2,
    priority: 1,
  };
  assert.deepEqual(evaluateBodyLOD(activeBody, cam, profile), {
    shouldSleep: false,
    shouldRecycle: false,
  });

  const settledBody: PhysicsTrackedBody = {
    ...activeBody,
    linearSpeed: 0.05,
    angularSpeed: 0.04,
    lowSpeedSeconds: profile.settleTimeSeconds + 0.1,
  };
  assert.deepEqual(evaluateBodyLOD(settledBody, cam, profile), {
    shouldSleep: true,
    shouldRecycle: false,
  });

  const expiredBody: PhysicsTrackedBody = {
    ...activeBody,
    ageSeconds: activeBody.maxLifeSeconds + 0.01,
  };
  assert.deepEqual(evaluateBodyLOD(expiredBody, cam, profile), {
    shouldSleep: true,
    shouldRecycle: true,
  });

  const farAgedBody: PhysicsTrackedBody = {
    ...activeBody,
    ageSeconds: 2.5,
    position: { x: profile.activeDistanceMeters + 40, y: 0, z: 0 },
  };
  assert.deepEqual(evaluateBodyLOD(farAgedBody, cam, profile), {
    shouldSleep: true,
    shouldRecycle: true,
  });
});

test('selectEvictionIndices prefers sleeping, low-priority, older debris first', () => {
  const bodies: PhysicsTrackedBody[] = [
    {
      id: 'moving-high',
      active: true,
      sleeping: false,
      ageSeconds: 1.0,
      maxLifeSeconds: 10,
      lowSpeedSeconds: 0,
      position: { x: 0, y: 0, z: 0 },
      linearSpeed: 5,
      angularSpeed: 1,
      priority: 3,
    },
    {
      id: 'sleeping-low-old',
      active: true,
      sleeping: true,
      ageSeconds: 6.0,
      maxLifeSeconds: 10,
      lowSpeedSeconds: 2,
      position: { x: 0, y: 0, z: 0 },
      linearSpeed: 0,
      angularSpeed: 0,
      priority: 1,
    },
    {
      id: 'moving-low-old',
      active: true,
      sleeping: false,
      ageSeconds: 4.0,
      maxLifeSeconds: 10,
      lowSpeedSeconds: 0,
      position: { x: 0, y: 0, z: 0 },
      linearSpeed: 2,
      angularSpeed: 1,
      priority: 1,
    },
  ];

  const evict1 = selectEvictionIndices(bodies, 2);
  assert.deepEqual(evict1, [1]);

  const lod = new PhysicsLODController('high', false);
  lod.setQuality('low', true);
  assert.equal(lod.getProfile().maxActiveDebrisBodies, 16);
});

test('ExplosionPhysics computes distance falloff, upward lift, and cover occlusion', () => {
  const near = computeRadialBlastImpulse({
    targetPos: { x: 2, y: 1, z: 0 },
    blastCenter: { x: 0, y: 0, z: 0 },
    blastRadius: 12,
    baseImpulse: 30,
    upwardLift: 1.0,
    mass: 1.5,
  });
  const far = computeRadialBlastImpulse({
    targetPos: { x: 9, y: 1, z: 0 },
    blastCenter: { x: 0, y: 0, z: 0 },
    blastRadius: 12,
    baseImpulse: 30,
    upwardLift: 1.0,
    mass: 1.5,
  });
  const outside = computeRadialBlastImpulse({
    targetPos: { x: 15, y: 1, z: 0 },
    blastCenter: { x: 0, y: 0, z: 0 },
    blastRadius: 12,
    baseImpulse: 30,
    upwardLift: 1.0,
    mass: 1.5,
  });

  assert.ok(near.falloff > far.falloff);
  assert.ok(near.impulse.y > 0);
  assert.equal(outside.falloff, 0);
  assert.equal(outside.impulse.x, 0);

  const occluded = computeRadialBlastImpulse({
    targetPos: { x: 6, y: 1, z: 0 },
    blastCenter: { x: 0, y: 0, z: 0 },
    blastRadius: 12,
    baseImpulse: 30,
    upwardLift: 1.0,
    mass: 1.5,
    occluded: true,
  });
  const unoccluded = computeRadialBlastImpulse({
    targetPos: { x: 6, y: 1, z: 0 },
    blastCenter: { x: 0, y: 0, z: 0 },
    blastRadius: 12,
    baseImpulse: 30,
    upwardLift: 1.0,
    mass: 1.5,
    occluded: false,
  });
  assert.ok(occluded.falloff < unoccluded.falloff);

  const covers: CoverObject[] = [
    {
      id: 'wall-1',
      kind: 'bunker',
      x: 5,
      y: 0,
      z: 0,
      radius: 2.5,
      height: 3,
      rotationY: 0,
      scale: 1,
      hp: 100,
      maxHp: 100,
      destroyed: false,
    },
  ];
  assert.equal(
    isBlastOccludedByCover({ x: 0, y: 0, z: 0 }, { x: 10, y: 0, z: 0 }, covers),
    true
  );
  assert.equal(
    isBlastOccludedByCover({ x: 0, y: 0, z: 0 }, { x: 10, y: 0, z: 0 }, covers, 'wall-1'),
    false
  );
  assert.equal(
    isBlastOccludedByCover({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 10 }, covers),
    false
  );
});

test('VFX quality profile and material/biome helpers match hardware vs software constraints', () => {
  const sw = resolveVFXQualityProfile('ultra', true, true);
  assert.equal(sw.isSoftwareRenderer, true);
  assert.equal(sw.useGpuParticles, false);
  assert.equal(sw.enableGlow, false);
  assert.equal(sw.enableHeatDistortion, false);

  const ultraGpu = resolveVFXQualityProfile('ultra', false, true);
  assert.equal(ultraGpu.useGpuParticles, true);
  assert.equal(ultraGpu.enableGlow, true);
  assert.equal(ultraGpu.enableHeatDistortion, true);

  const low = resolveVFXQualityProfile('low', false, true);
  assert.equal(low.useGpuParticles, false);

  assert.equal(resolveCoverDebrisMaterial('bunker', 'grass'), 'concrete');
  assert.equal(resolveCoverDebrisMaterial('tree', 'sand'), 'wood');
  assert.equal(resolveCoverDebrisMaterial('tree', 'grass'), 'foliage');
  assert.equal(resolveCoverImpactSurface('crate'), 'crate');

  const drySand = getBiomeDustColors('sand', 0);
  const wetSand = getBiomeDustColors('sand', 1);
  assert.ok(wetSand.c1.r < drySand.c1.r);
});
