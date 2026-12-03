import { Color3, Scene, Vector3 } from '@babylonjs/core';
import type { DebrisPhysics } from '../physics/DebrisPhysics';
import type { AmmoType, CoverObject, LevelConfig, TankState, WorldQualityTier } from '../types';
import { DebrisVFX } from './DebrisVFX';
import { DustVFX } from './DustVFX';
import { ExplosionVFX, type ExplosionEnvContext } from './ExplosionVFX';
import { FireballVFX } from './FireballVFX';
import { ImpactVFX, type ImpactSurfaceKind } from './ImpactVFX';
import { MuzzleFlashVFX } from './MuzzleFlashVFX';
import { isGpuParticlesSupported, ParticleFactory } from './ParticleFactory';
import { ScorchVFX } from './ScorchVFX';
import { ShockwaveVFX } from './ShockwaveVFX';
import { SmokeVFX } from './SmokeVFX';
import { SparkVFX } from './SparkVFX';
import { TankTrailVFX } from './TankTrailVFX';
import { VFXMaterials } from './VFXMaterials';
import { resolveVFXQualityProfile, type VFXQualityProfile } from './VFXQuality';

export class VFXManager {
  private materials: VFXMaterials;
  private particleFactory: ParticleFactory;
  private quality: VFXQualityProfile;

  private fireball: FireballVFX;
  private smoke: SmokeVFX;
  private sparks: SparkVFX;
  private dust: DustVFX;
  private shockwave: ShockwaveVFX;
  private scorch: ScorchVFX;
  private debrisVfx: DebrisVFX;
  private explosion: ExplosionVFX;
  private impact: ImpactVFX;
  private muzzleFlash: MuzzleFlashVFX;
  private tankTrail: TankTrailVFX;

  private elapsedTime = 0;
  private envContext: ExplosionEnvContext = {
    biome: 'grass',
    windX: 0,
    windZ: 0,
    wetness: 0,
    snowCoverage: 0,
    ambientLightScale: 1,
    fogTint: new Color3(0.75, 0.8, 0.85),
  };

  constructor(params: {
    scene: Scene;
    debrisPhysics: DebrisPhysics;
    materials: VFXMaterials;
    tier: WorldQualityTier;
    isSoftwareRenderer: boolean;
    sampleTerrainHeight?: (x: number, z: number) => number;
  }) {
    const { scene, debrisPhysics, materials, tier, isSoftwareRenderer, sampleTerrainHeight } = params;
    this.materials = materials;
    this.particleFactory = new ParticleFactory(scene);
    this.quality = resolveVFXQualityProfile(
      tier,
      isSoftwareRenderer,
      isGpuParticlesSupported()
    );

    this.fireball = new FireballVFX(scene, materials, this.particleFactory, this.quality);
    this.smoke = new SmokeVFX(scene, materials, this.particleFactory, this.quality);
    this.sparks = new SparkVFX(scene, materials, this.particleFactory, this.quality);
    this.dust = new DustVFX(scene, materials, this.particleFactory, this.quality);
    this.shockwave = new ShockwaveVFX(scene, materials);
    this.scorch = new ScorchVFX(scene, materials, this.quality, sampleTerrainHeight);
    this.debrisVfx = new DebrisVFX(debrisPhysics);
    this.explosion = new ExplosionVFX({
      scene,
      materials,
      fireball: this.fireball,
      smoke: this.smoke,
      sparks: this.sparks,
      dust: this.dust,
      shockwave: this.shockwave,
      scorch: this.scorch,
      debris: this.debrisVfx,
      quality: this.quality,
    });
    this.impact = new ImpactVFX({
      sparks: this.sparks,
      smoke: this.smoke,
      dust: this.dust,
      shockwave: this.shockwave,
    });
    this.muzzleFlash = new MuzzleFlashVFX(scene, materials, this.particleFactory, this.quality);
    this.tankTrail = new TankTrailVFX(scene, materials, this.particleFactory, this.quality);
  }

  public getMaterials(): VFXMaterials {
    return this.materials;
  }

  public getQualityProfile(): VFXQualityProfile {
    return this.quality;
  }

  public setQuality(tier: WorldQualityTier, isSoftwareRenderer: boolean): VFXQualityProfile {
    this.quality = resolveVFXQualityProfile(
      tier,
      isSoftwareRenderer,
      isGpuParticlesSupported()
    );
    this.fireball.setQuality(this.quality);
    this.smoke.setQuality(this.quality);
    this.sparks.setQuality(this.quality);
    this.dust.setQuality(this.quality);
    this.scorch.setQuality(this.quality);
    this.explosion.setQuality(this.quality);
    this.muzzleFlash.setQuality(this.quality);
    this.tankTrail.setQuality(this.quality);
    return this.quality;
  }

  public syncEnvironmentContext(ctx: Partial<ExplosionEnvContext>): void {
    Object.assign(this.envContext, ctx);
  }

  public resetLevel(): void {
    this.explosion.clearPending();
    this.smoke.clearSmokeZones();
    this.scorch.clearAll();
    this.tankTrail.clearWrecks();
  }

  public triggerExplosion(params: {
    origin: Vector3;
    normal: Vector3;
    radius: number;
    intensity: number;
    hitWater: boolean;
    isSubmunition?: boolean;
    allowSecondaryBlasts?: boolean;
    covers?: readonly CoverObject[];
    onFlash?: (origin: Vector3, strength: number) => void;
  }): void {
    this.explosion.trigger(params, this.envContext);
  }

  public triggerSurfaceImpact(params: {
    surface: ImpactSurfaceKind;
    origin: Vector3;
    intensity?: number;
  }): void {
    this.impact.spawnSurfaceHit({
      ...params,
      env: this.envContext,
    });
  }

  public triggerMuzzleFlash(params: {
    origin: Vector3;
    forwardDir: Vector3;
    powerScale: number;
  }): void {
    this.muzzleFlash.spawn({
      ...params,
      windX: this.envContext.windX,
      windZ: this.envContext.windZ,
    });
  }

  public triggerClusterSplit(origin: Vector3): void {
    this.sparks.spawnArmorSparks(origin, 16);
    this.smoke.spawnLightPuff(origin, 1.35, this.envContext.windX, this.envContext.windZ, 8);
    this.shockwave.spawn({
      origin,
      maxRadius: 4.5,
      color: new Color3(1.0, 0.72, 0.25),
      duration: 0.26,
      intensity: 0.8,
    });
  }

  public createSmokeZone(id: string, origin: Vector3, radius: number): void {
    this.smoke.createSmokeZone(id, origin, radius);
    this.smoke.spawnLightPuff(origin, 2.2, this.envContext.windX, this.envContext.windZ, 12);
  }

  public removeSmokeZone(id: string): void {
    this.smoke.removeSmokeZone(id);
  }

  public emitTankDrivingEffects(tank: TankState, moveDir: number, dt: number): void {
    this.tankTrail.emitTankDrivingEffects({
      tank,
      moveDir,
      biome: this.envContext.biome,
      wetness: this.envContext.wetness,
      windX: this.envContext.windX,
      windZ: this.envContext.windZ,
      dt,
    });
  }

  public emitProjectileTrail(position: Vector3, ammoType: AmmoType, dt: number): void {
    this.tankTrail.emitProjectileTrail({
      position,
      ammoType,
      windX: this.envContext.windX,
      windZ: this.envContext.windZ,
      dt,
    });
  }

  public startBurningWreck(tankId: string, origin: Vector3): void {
    this.tankTrail.startBurningWreck(tankId, origin);
  }

  public getActiveParticleCount(): number {
    return (
      this.fireball.getActiveParticleCount() +
      this.smoke.getActiveParticleCount() +
      this.sparks.getActiveParticleCount() +
      this.dust.getActiveParticleCount() +
      this.muzzleFlash.getActiveParticleCount() +
      this.tankTrail.getActiveParticleCount()
    );
  }

  public update(dt: number): void {
    this.elapsedTime += dt;
    const ambientTint = new Color3(
      0.55 + 0.45 * this.envContext.ambientLightScale,
      0.55 + 0.45 * this.envContext.ambientLightScale,
      0.58 + 0.42 * this.envContext.ambientLightScale
    );

    this.explosion.update(dt, this.elapsedTime);
    this.fireball.update(dt, this.elapsedTime, this.envContext.windX, this.envContext.windZ);
    this.shockwave.update(dt, this.elapsedTime);
    this.scorch.update(dt);
    this.muzzleFlash.update(dt);
    this.smoke.update(this.envContext.windX, this.envContext.windZ, ambientTint.toColor4(1.0));
    this.tankTrail.update(this.envContext.windX, this.envContext.windZ, this.envContext.wetness);
  }

  public dispose(): void {
    this.explosion.dispose();
    this.fireball.dispose();
    this.smoke.dispose();
    this.sparks.dispose();
    this.dust.dispose();
    this.shockwave.dispose();
    this.scorch.dispose();
    this.muzzleFlash.dispose();
    this.tankTrail.dispose();
    this.materials.dispose();
  }
}
