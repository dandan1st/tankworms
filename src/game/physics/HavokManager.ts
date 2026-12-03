import { HavokPlugin, Mesh, Scene, TransformNode, Vector3 } from '@babylonjs/core';
import type { HavokPhysicsWithBindings } from '@babylonjs/havok';
import {
  PHYSICS_GROUP_COVER,
  PHYSICS_GROUP_DEBRIS,
  PhysicsBodyFactory,
  type PhysicsBodyHandle,
} from './PhysicsBodyFactory';
import { PhysicsLODController, type PhysicsLODProfile } from './PhysicsLOD';
import type { CoverObject, LevelConfig, TankState, WorldQualityTier } from '../types';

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
  private terrainSectorColliders: Array<PhysicsBodyHandle | null> = [];
  private dirtySectorQueue: number[] = [];
  private dirtySectorDelay = 0;
  private terrainGridLevel: LevelConfig | null = null;
  private terrainHeightSampler: ((x: number, z: number) => number) | null = null;
  private static readonly SECTOR_COLS = 4;
  private static readonly SECTOR_ROWS = 2;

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
    this.clearTerrainColliders();
    if (!this.isReady() || !terrainMesh) return;
    this.terrainCollider = this.bodyFactory.createTerrainStaticBody(terrainMesh);
  }

  /**
   * Builds a 4x2 grid of coarse (2:1 downsampled) Havok terrain sector colliders
   * so crater impacts can mark & refresh only local patches without rebuilding 25k+ tris.
   */
  public rebuildTerrainCollidersFromGrid(
    level: LevelConfig,
    sampleHeight: (x: number, z: number) => number
  ): void {
    this.clearTerrainColliders();
    this.terrainGridLevel = level;
    this.terrainHeightSampler = sampleHeight;
    if (!this.isReady()) return;

    const total = HavokManager.SECTOR_COLS * HavokManager.SECTOR_ROWS;
    this.terrainSectorColliders = new Array<PhysicsBodyHandle | null>(total).fill(null);
    for (let s = 0; s < total; s++) {
      this.rebuildSector(s);
    }
  }

  /**
   * Queues localized Havok terrain collider sectors overlapping a crater without blocking the impact frame.
   */
  public markTerrainRegionDirty(cx: number, cz: number, radius: number): void {
    if (!this.terrainGridLevel || !this.terrainHeightSampler) return;
    // If legacy single-mesh collider was active instead of partitioned sectors, switch cleanly once on first crater
    if (this.terrainCollider) {
      this.rebuildTerrainCollidersFromGrid(this.terrainGridLevel, this.terrainHeightSampler);
      return;
    }

    const { width, depth } = this.terrainGridLevel;
    const pad = radius + 4.5;
    const normMinX = (cx - pad) / width + 0.5;
    const normMaxX = (cx + pad) / width + 0.5;
    const normMinZ = (cz - pad) / depth + 0.5;
    const normMaxZ = (cz + pad) / depth + 0.5;

    const minSx = Math.max(0, Math.min(HavokManager.SECTOR_COLS - 1, Math.floor(normMinX * HavokManager.SECTOR_COLS)));
    const maxSx = Math.max(0, Math.min(HavokManager.SECTOR_COLS - 1, Math.floor(normMaxX * HavokManager.SECTOR_COLS)));
    const minSz = Math.max(0, Math.min(HavokManager.SECTOR_ROWS - 1, Math.floor(normMinZ * HavokManager.SECTOR_ROWS)));
    const maxSz = Math.max(0, Math.min(HavokManager.SECTOR_ROWS - 1, Math.floor(normMaxZ * HavokManager.SECTOR_ROWS)));

    for (let sz = minSz; sz <= maxSz; sz++) {
      for (let sx = minSx; sx <= maxSx; sx++) {
        const idx = sz * HavokManager.SECTOR_COLS + sx;
        if (!this.dirtySectorQueue.includes(idx)) {
          this.dirtySectorQueue.push(idx);
        }
      }
    }
    this.dirtySectorDelay = 0.14;
  }

  /**
   * Processes at most one queued terrain collider sector per frame after explosion impact settles.
   */
  public stepDeferredUpdates(dt: number): void {
    if (this.dirtySectorQueue.length === 0 || !this.isReady() || !this.terrainGridLevel) return;
    if (this.dirtySectorDelay > 0) {
      this.dirtySectorDelay -= dt;
      return;
    }
    const nextSector = this.dirtySectorQueue.shift();
    if (nextSector !== undefined) {
      this.rebuildSector(nextSector);
    }
  }

  private rebuildSector(sectorIndex: number): void {
    const level = this.terrainGridLevel;
    const sampleH = this.terrainHeightSampler;
    if (!level || !sampleH || !this.isReady()) return;

    const old = this.terrainSectorColliders[sectorIndex];
    if (old) {
      old.dispose();
      this.terrainSectorColliders[sectorIndex] = null;
    }

    const sx = sectorIndex % HavokManager.SECTOR_COLS;
    const sz = Math.floor(sectorIndex / HavokManager.SECTOR_COLS);

    // Coarse 2:1 grid (~20x20 cells per sector = ~800 triangles vs 25,600 for whole terrain)
    const cellsX = Math.max(8, Math.round(level.gridX / (HavokManager.SECTOR_COLS * 2)));
    const cellsZ = Math.max(8, Math.round(level.gridZ / (HavokManager.SECTOR_ROWS * 2)));
    const cols = cellsX + 1;
    const rows = cellsZ + 1;

    const x0 = ((sx / HavokManager.SECTOR_COLS) - 0.5) * level.width;
    const x1 = (((sx + 1) / HavokManager.SECTOR_COLS) - 0.5) * level.width;
    const z0 = ((sz / HavokManager.SECTOR_ROWS) - 0.5) * level.depth;
    const z1 = (((sz + 1) / HavokManager.SECTOR_ROWS) - 0.5) * level.depth;

    const positions = new Float32Array(cols * rows * 3);
    const indices = new Uint16Array(cellsX * cellsZ * 6);

    for (let r = 0; r < rows; r++) {
      const z = z0 + (r / cellsZ) * (z1 - z0);
      for (let c = 0; c < cols; c++) {
        const x = x0 + (c / cellsX) * (x1 - x0);
        const o = (r * cols + c) * 3;
        positions[o] = x;
        positions[o + 1] = sampleH(x, z);
        positions[o + 2] = z;
      }
    }

    let ii = 0;
    for (let r = 0; r < cellsZ; r++) {
      for (let c = 0; c < cellsX; c++) {
        const a = r * cols + c;
        const b = a + 1;
        const cIdx = (r + 1) * cols + c;
        const d = cIdx + 1;
        indices[ii++] = a;
        indices[ii++] = b;
        indices[ii++] = cIdx;
        indices[ii++] = b;
        indices[ii++] = d;
        indices[ii++] = cIdx;
      }
    }

    this.terrainSectorColliders[sectorIndex] = this.bodyFactory.createTerrainSectorStaticBody(
      `havok-terrain-sector-${sectorIndex}`,
      positions,
      indices
    );
  }

  private clearTerrainColliders(): void {
    this.terrainCollider?.dispose();
    this.terrainCollider = null;
    for (const h of this.terrainSectorColliders) {
      h?.dispose();
    }
    this.terrainSectorColliders = [];
    this.dirtySectorQueue = [];
    this.dirtySectorDelay = 0;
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
    this.clearTerrainColliders();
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
