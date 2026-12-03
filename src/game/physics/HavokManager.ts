import { HavokPlugin, Mesh, Scene, TransformNode, Vector3 } from '@babylonjs/core';
import type { HavokPhysicsWithBindings } from '@babylonjs/havok';
import {
  PHYSICS_GROUP_COVER,
  PHYSICS_GROUP_DEBRIS,
  PhysicsBodyFactory,
  type PhysicsBodyHandle,
} from './PhysicsBodyFactory';
import { PhysicsLODController, type PhysicsLODProfile } from './PhysicsLOD';
import type { CoverObject, TankState, WorldQualityTier } from '../types';

export type HavokInitState = 'uninitialized' | 'initializing' | 'ready' | 'fallback';

let havokModulePromise: Promise<HavokPhysicsWithBindings | null> | null = null;
let cachedHavokInstance: HavokPhysicsWithBindings | null = null;

/**
 * Initializes the Havok WASM binary once per browser session.
 * Never throws or blocks rendering if WebAssembly / Havok fails to load.
 */
export async function initializeHavokOnce(): Promise<HavokPhysicsWithBindings | null> {
  if (cachedHavokInstance) return cachedHavokInstance;
  if (havokModulePromise) return havokModulePromise;

  havokModulePromise = (async () => {
    try {
      const mod = await import('@babylonjs/havok');
      const HavokPhysics = mod.default;

      let wasmUrl: string | undefined;
      try {
        const wasmImport = await import('@babylonjs/havok/lib/esm/HavokPhysics.wasm?url');
        wasmUrl = wasmImport.default;
      } catch {
        wasmUrl = undefined;
      }

      const instance = await HavokPhysics(
        wasmUrl
          ? {
              locateFile: (file: string) => (file.endsWith('.wasm') ? wasmUrl! : file),
            }
          : undefined
      );
      cachedHavokInstance = instance;
      return instance;
    } catch (err) {
      console.warn('[HavokManager] Havok WASM unavailable, using kinematic physics fallback.', err);
      return null;
    }
  })();

  return havokModulePromise;
}

export class HavokManager {
  private scene: Scene;
  private lod: PhysicsLODController;
  private bodyFactory: PhysicsBodyFactory;
  private plugin: HavokPlugin | null = null;
  private state: HavokInitState = 'uninitialized';
  private disposed = false;

  private terrainCollider: PhysicsBodyHandle | null = null;
  private coverColliders = new Map<string, PhysicsBodyHandle>();
  private tankShields = new Map<string, PhysicsBodyHandle>();
  private onReadyCallbacks: Array<() => void> = [];

  constructor(scene: Scene, tier: WorldQualityTier, isSoftwareRenderer: boolean) {
    this.scene = scene;
    this.lod = new PhysicsLODController(tier, isSoftwareRenderer);
    this.bodyFactory = new PhysicsBodyFactory(scene);
  }

  public getState(): HavokInitState {
    return this.state;
  }

  public isReady(): boolean {
    return this.state === 'ready' && this.plugin !== null && this.scene.getPhysicsEngine() !== null;
  }

  public getPlugin(): HavokPlugin | null {
    return this.plugin;
  }

  public getBodyFactory(): PhysicsBodyFactory {
    return this.bodyFactory;
  }

  public getLODController(): PhysicsLODController {
    return this.lod;
  }

  public getLODProfile(): PhysicsLODProfile {
    return this.lod.getProfile();
  }

  public setQuality(tier: WorldQualityTier, isSoftwareRenderer: boolean): PhysicsLODProfile {
    const profile = this.lod.setQuality(tier, isSoftwareRenderer);
    const engine = this.scene.getPhysicsEngine();
    if (engine) {
      engine.setSubTimeStep(profile.maxSubStepPerFrame > 1 ? 1 / 120 : 1 / 60);
    }
    return profile;
  }

  public onReady(cb: () => void): void {
    if (this.disposed) return;
    if (this.isReady()) {
      cb();
      return;
    }
    this.onReadyCallbacks.push(cb);
  }

  /**
   * Starts asynchronous WASM initialization without blocking first frame rendering.
   */
  public startAsyncInit(): void {
    if (this.state !== 'uninitialized' || this.disposed) return;
    this.state = 'initializing';

    void initializeHavokOnce().then((hk) => {
      if (this.disposed) return;
      if (!hk) {
        this.state = 'fallback';
        this.onReadyCallbacks.length = 0;
        return;
      }

      try {
        const plugin = new HavokPlugin(true, hk);
        const ok = this.scene.enablePhysics(new Vector3(0, -19.6, 0), plugin);
        if (!ok) {
          this.state = 'fallback';
          this.onReadyCallbacks.length = 0;
          return;
        }
        this.plugin = plugin;
        const engine = this.scene.getPhysicsEngine();
        if (engine) {
          const profile = this.lod.getProfile();
          engine.setSubTimeStep(profile.maxSubStepPerFrame > 1 ? 1 / 120 : 1 / 60);
        }
        this.state = 'ready';
        console.log('[HavokManager] Havok Physics V2 initialized cleanly (WebGL2 compatible).');
        const cbs = this.onReadyCallbacks.splice(0, this.onReadyCallbacks.length);
        for (const cb of cbs) cb();
      } catch (err) {
        console.warn('[HavokManager] Failed enabling Physics V2 on scene, keeping fallback.', err);
        this.state = 'fallback';
        this.onReadyCallbacks.length = 0;
      }
    });
  }

  public rebuildTerrainCollider(terrainMesh: Mesh | null): void {
    this.terrainCollider?.dispose();
    this.terrainCollider = null;
    if (!this.isReady() || !terrainMesh) return;
    this.terrainCollider = this.bodyFactory.createTerrainStaticBody(terrainMesh);
  }

  public syncStaticCoverColliders(
    covers: readonly CoverObject[],
    getNode: (id: string) => TransformNode | undefined
  ): void {
    this.clearCoverColliders();
    if (!this.isReady()) return;

    for (const c of covers) {
      if (c.destroyed) continue;
      const node = getNode(c.id);
      if (!node) continue;
      const w = Math.max(1.2, c.radius * 1.45);
      const h = Math.max(1.2, c.height);
      const handle = this.bodyFactory.createStaticBoxCollider({
        node,
        centerOffset: new Vector3(0, h * 0.5, 0),
        extents: new Vector3(w, h, w),
        membershipMask: PHYSICS_GROUP_COVER,
        collideMask: PHYSICS_GROUP_DEBRIS,
        friction: c.kind === 'sandbags' ? 0.9 : 0.72,
        restitution: c.kind === 'sandbags' ? 0.08 : 0.22,
      });
      if (handle) {
        this.coverColliders.set(c.id, handle);
      }
    }
  }

  public removeCoverCollider(coverId: string): void {
    const handle = this.coverColliders.get(coverId);
    if (handle) {
      handle.dispose();
      this.coverColliders.delete(coverId);
    }
  }

  public clearCoverColliders(): void {
    this.coverColliders.forEach((h) => h.dispose());
    this.coverColliders.clear();
  }

  public syncTankShields(
    tanks: readonly TankState[],
    getNode: (id: string) => TransformNode | undefined
  ): void {
    this.clearTankShields();
    if (!this.isReady()) return;
    for (const t of tanks) {
      if (!t.alive) continue;
      const node = getNode(t.id);
      if (!node) continue;
      const handle = this.bodyFactory.createKinematicTankShield(node, new Vector3(5.0, 2.2, 3.1));
      if (handle) {
        this.tankShields.set(t.id, handle);
      }
    }
  }

  public removeTankShield(tankId: string): void {
    const handle = this.tankShields.get(tankId);
    if (handle) {
      handle.dispose();
      this.tankShields.delete(tankId);
    }
  }

  public clearTankShields(): void {
    this.tankShields.forEach((h) => h.dispose());
    this.tankShields.clear();
  }

  public clearLevelColliders(): void {
    this.terrainCollider?.dispose();
    this.terrainCollider = null;
    this.clearCoverColliders();
    this.clearTankShields();
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.onReadyCallbacks.length = 0;
    this.clearLevelColliders();
    if (this.scene.getPhysicsEngine()) {
      this.scene.disablePhysicsEngine();
    }
    this.plugin = null;
    this.state = 'uninitialized';
  }
}
