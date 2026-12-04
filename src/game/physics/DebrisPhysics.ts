import {
  Mesh,
  MeshBuilder,
  PhysicsMotionType,
  PhysicsPrestepType,
  Quaternion,
  Scene,
  Vector3,
} from '@babylonjs/core';
import type { CoverObject } from '../types';
import type { VFXMaterials } from '../vfx/VFXMaterials';
import {
  applyVectorImpulseSafe,
  computeRadialBlastImpulse,
  isBlastOccludedByCover,
} from './ExplosionPhysics';
import type { HavokManager } from './HavokManager';
import {
  RIGID_BODY_PRESETS,
  type DebrisCollisionShapeKind,
  type PhysicsBodyHandle,
} from './PhysicsBodyFactory';
import type { PhysicsTrackedBody } from './PhysicsLOD';

export type DebrisMaterialKind = 'rock' | 'concrete' | 'metal' | 'wood' | 'sandbag' | 'foliage' | 'dirt';

interface PooledDebrisPiece {
  tracked: PhysicsTrackedBody;
  mesh: Mesh;
  halfExtents: Vector3;
  shapeKind: DebrisCollisionShapeKind;
  materialKind: DebrisMaterialKind;
  physicsHandle: PhysicsBodyHandle | null;
  warmupFrames: number;
  kinematicVel: Vector3;
  kinematicAngVel: Vector3;
}

export interface DebrisSpawnRequest {
  origin: Vector3;
  count: number;
  blastCenter: Vector3;
  blastRadius: number;
  baseImpulse: number;
  upwardLift?: number;
  spreadRadius?: number;
  materialKind: DebrisMaterialKind;
  scale?: number;
  priority?: number;
  covers?: readonly CoverObject[];
  ignoreCoverId?: string;
}

export class DebrisPhysics {
  private scene: Scene;
  private havok: HavokManager;
  private materials: VFXMaterials;
  private pool: PooledDebrisPiece[] = [];
  private maxPoolSize: number;
  private writeCursor = 0;

  private readonly tmpVel = new Vector3();
  private readonly tmpAng = new Vector3();

  constructor(scene: Scene, havok: HavokManager, materials: VFXMaterials) {
    this.scene = scene;
    this.havok = havok;
    this.materials = materials;
    this.maxPoolSize = havok.getLODProfile().maxPooledDebrisBodies;
    this.buildPool(this.maxPoolSize);

    // Attach Havok dynamic rigid bodies lazily once WASM resolves
    this.havok.onReady(() => {
      this.attachHavokBodiesToPool();
    });
  }

  private createProceduralFragmentMesh(index: number): {
    mesh: Mesh;
    shapeKind: DebrisCollisionShapeKind;
    halfExtents: Vector3;
  } {
    const variant = index % 4;
    let mesh: Mesh;
    let shapeKind: DebrisCollisionShapeKind;
    let halfExtents: Vector3;

    if (variant === 0) {
      // Jagged irregular rock/concrete chunk
      mesh = MeshBuilder.CreatePolyhedron(
        `vfx-debris-poly-${index}`,
        { type: 1, size: 0.34 },
        this.scene
      );
      mesh.scaling.set(1.15, 0.78, 0.92);
      shapeKind = 'convexHull';
      halfExtents = new Vector3(0.38, 0.28, 0.32);
    } else if (variant === 1) {
      // Splintered plank / armor plate
      mesh = MeshBuilder.CreateBox(
        `vfx-debris-plate-${index}`,
        { width: 0.85, height: 0.2, depth: 0.42 },
        this.scene
      );
      shapeKind = 'box';
      halfExtents = new Vector3(0.425, 0.1, 0.21);
    } else if (variant === 2) {
      // Cylindrical structural beam / log / barrel fragment
      mesh = MeshBuilder.CreateCylinder(
        `vfx-debris-cyl-${index}`,
        { diameterTop: 0.24, diameterBottom: 0.34, height: 0.72, tessellation: 7 },
        this.scene
      );
      shapeKind = 'cylinder';
      halfExtents = new Vector3(0.18, 0.36, 0.18);
    } else {
      // Compact rubble clod
      mesh = MeshBuilder.CreateIcoSphere(
        `vfx-debris-clod-${index}`,
        { radius: 0.28, subdivisions: 1 },
        this.scene
      );
      mesh.scaling.set(1.1, 0.75, 0.95);
      shapeKind = 'sphere';
      halfExtents = new Vector3(0.28, 0.24, 0.28);
    }

    mesh.material = this.materials.getDebrisMaterial('rock');
    mesh.isVisible = false;
    mesh.isPickable = false;
    mesh.rotationQuaternion = Quaternion.Identity();
    mesh.position.set(0, -200, 0);

    return { mesh, shapeKind, halfExtents };
  }

  private buildPool(targetCount: number): void {
    while (this.pool.length < targetCount) {
      const idx = this.pool.length;
      const { mesh, shapeKind, halfExtents } = this.createProceduralFragmentMesh(idx);
      const piece: PooledDebrisPiece = {
        tracked: {
          id: `debris-${idx}`,
          active: false,
          sleeping: true,
          ageSeconds: 0,
          maxLifeSeconds: 6.5,
          lowSpeedSeconds: 0,
          position: { x: 0, y: -200, z: 0 },
          linearSpeed: 0,
          angularSpeed: 0,
          priority: 1,
        },
        mesh,
        halfExtents,
        shapeKind,
        materialKind: 'rock',
        physicsHandle: null,
        warmupFrames: 0,
        kinematicVel: Vector3.Zero(),
        kinematicAngVel: Vector3.Zero(),
      };
      if (this.havok.isReady()) {
        this.attachBodyToPiece(piece);
      }
      this.pool.push(piece);
    }
  }

  private attachBodyToPiece(piece: PooledDebrisPiece): void {
    if (piece.physicsHandle || !this.havok.isReady()) return;
    const lodProfile = this.havok.getLODProfile();
    const preset = RIGID_BODY_PRESETS[piece.materialKind === 'dirt' ? 'rock' : piece.materialKind];
    const handle = this.havok.getBodyFactory().createDynamicDebrisBody({
      mesh: piece.mesh,
      shapeKind: piece.shapeKind,
      halfExtents: piece.halfExtents,
      preset,
      debrisVsDebris: lodProfile.debrisVsDebrisCollision,
      startsAsleep: true,
    });
    if (handle) {
      handle.body.setMotionType(PhysicsMotionType.STATIC);
      handle.body.disableSync = true;
      piece.physicsHandle = handle;
    }
  }

  private attachHavokBodiesToPool(): void {
    if (!this.havok.isReady()) return;
    for (const p of this.pool) {
      this.attachBodyToPiece(p);
    }
  }

  public syncQuality(): void {
    const lodProfile = this.havok.getLODProfile();
    this.maxPoolSize = lodProfile.maxPooledDebrisBodies;
    if (this.pool.length < this.maxPoolSize) {
      this.buildPool(this.maxPoolSize);
    }
    this.enforceMaxActive();
  }

  public spawnFragments(req: DebrisSpawnRequest): void {
    const lodProfile = this.havok.getLODProfile();
    const spawnCount = Math.max(
      1,
      Math.min(lodProfile.maxFragmentSpawnsPerExplosion, Math.round(req.count))
    );
    const spread = req.spreadRadius ?? 1.4;
    const scale = req.scale ?? 1.0;
    const presetKey = req.materialKind === 'dirt' ? 'rock' : req.materialKind;
    const preset = RIGID_BODY_PRESETS[presetKey];

    for (let i = 0; i < spawnCount; i++) {
      const piece = this.acquireSlot();
      if (!piece) break;

      const angle = (i / spawnCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.7;
      const distOff = (0.2 + Math.random() * 0.8) * spread;
      const spawnX = req.origin.x + Math.cos(angle) * distOff;
      const spawnY = req.origin.y + 0.35 + Math.random() * 1.1;
      const spawnZ = req.origin.z + Math.sin(angle) * distOff;

      piece.tracked.active = true;
      piece.tracked.sleeping = false;
      piece.tracked.ageSeconds = 0;
      piece.tracked.maxLifeSeconds = 5.0 + Math.random() * 3.5;
      piece.tracked.lowSpeedSeconds = 0;
      piece.tracked.priority = req.priority ?? 1;
      piece.tracked.position.x = spawnX;
      piece.tracked.position.y = spawnY;
      piece.tracked.position.z = spawnZ;

      piece.materialKind = req.materialKind;
      piece.mesh.material = this.materials.getDebrisMaterial(req.materialKind);
      const s = scale * (0.72 + Math.random() * 0.65);
      piece.mesh.scaling.set(
        s * (0.85 + Math.random() * 0.3),
        s * (0.8 + Math.random() * 0.35),
        s * (0.85 + Math.random() * 0.3)
      );
      piece.mesh.position.set(spawnX, spawnY, spawnZ);
      piece.mesh.rotationQuaternion = Quaternion.RotationYawPitchRoll(
        Math.random() * Math.PI * 2,
        Math.random() * Math.PI * 2,
        Math.random() * Math.PI * 2
      );
      piece.mesh.isVisible = true;

      const occluded = req.covers
        ? isBlastOccludedByCover(
            req.blastCenter,
            { x: spawnX, y: spawnY, z: spawnZ },
            req.covers,
            req.ignoreCoverId
          )
        : false;

      const blast = computeRadialBlastImpulse(
        {
          targetPos: { x: spawnX, y: spawnY, z: spawnZ },
          blastCenter: { x: req.blastCenter.x, y: req.blastCenter.y, z: req.blastCenter.z },
          blastRadius: req.blastRadius,
          baseImpulse: req.baseImpulse,
          upwardLift: req.upwardLift ?? 0.9,
          mass: preset.mass,
          occluded,
        },
        {
          rx: (Math.random() - 0.5) * 2,
          ry: (Math.random() - 0.5) * 2,
          rz: (Math.random() - 0.5) * 2,
        }
      );

      // Guaranteed eject velocity even if spawned right on center
      const ejectVx = blast.impulse.x / Math.max(0.5, preset.mass) + Math.cos(angle) * (3 + Math.random() * 5);
      const ejectVy = Math.max(4.5, blast.impulse.y / Math.max(0.5, preset.mass)) + Math.random() * 5.5;
      const ejectVz = blast.impulse.z / Math.max(0.5, preset.mass) + Math.sin(angle) * (3 + Math.random() * 5);

      piece.kinematicVel.set(ejectVx, ejectVy, ejectVz);
      piece.kinematicAngVel.set(
        (Math.random() - 0.5) * 11,
        (Math.random() - 0.5) * 11,
        (Math.random() - 0.5) * 11
      );

      if (piece.physicsHandle && this.havok.isReady()) {
        const body = piece.physicsHandle.body;
        body.setMassProperties({ mass: preset.mass });
        body.setLinearDamping(preset.linearDamping);
        body.setAngularDamping(preset.angularDamping);
        piece.physicsHandle.shape.material = {
          friction: preset.friction,
          restitution: preset.restitution,
        };
        body.setMotionType(PhysicsMotionType.DYNAMIC);
        body.disableSync = false;
        body.disablePreStep = false;
        body.setPrestepType(PhysicsPrestepType.TELEPORT);
        body.setLinearVelocity(piece.kinematicVel);
        body.setAngularVelocity(piece.kinematicAngVel);
        applyVectorImpulseSafe(body, piece.mesh.position, blast);
        piece.warmupFrames = 2;
      }
    }

    this.enforceMaxActive();
  }

  public applyBlastImpulseToActive(
    blastCenter: Vector3,
    blastRadius: number,
    baseImpulse: number,
    covers?: readonly CoverObject[]
  ): void {
    for (const p of this.pool) {
      if (!p.tracked.active) continue;
      const pos = p.mesh.position;
      const dist = Vector3.Distance(pos, blastCenter);
      if (dist > blastRadius) continue;

      const preset = RIGID_BODY_PRESETS[p.materialKind === 'dirt' ? 'rock' : p.materialKind];
      const occluded = covers ? isBlastOccludedByCover(blastCenter, pos, covers) : false;
      const blast = computeRadialBlastImpulse(
        {
          targetPos: pos,
          blastCenter,
          blastRadius,
          baseImpulse,
          upwardLift: 0.8,
          mass: preset.mass,
          occluded,
        },
        {
          rx: (Math.random() - 0.5) * 2,
          ry: (Math.random() - 0.5) * 2,
          rz: (Math.random() - 0.5) * 2,
        }
      );
      if (blast.falloff <= 0.01) continue;

      if (p.tracked.sleeping && p.physicsHandle && this.havok.isReady()) {
        p.tracked.sleeping = false;
        p.tracked.lowSpeedSeconds = 0;
        p.physicsHandle.body.setMotionType(PhysicsMotionType.DYNAMIC);
        p.physicsHandle.body.disableSync = false;
      }

      if (p.physicsHandle && this.havok.isReady()) {
        applyVectorImpulseSafe(p.physicsHandle.body, pos, blast);
      } else {
        p.kinematicVel.x += blast.impulse.x / Math.max(0.5, preset.mass);
        p.kinematicVel.y += blast.impulse.y / Math.max(0.5, preset.mass);
        p.kinematicVel.z += blast.impulse.z / Math.max(0.5, preset.mass);
      }
    }
  }

  private acquireSlot(): PooledDebrisPiece | null {
    const cap = Math.min(this.pool.length, this.maxPoolSize);
    for (let i = 0; i < cap; i++) {
      if (!this.pool[i].tracked.active) return this.pool[i];
    }
    if (cap === 0) return null;
    const slot = this.pool[this.writeCursor % cap];
    this.writeCursor++;
    this.recyclePiece(slot);
    return slot;
  }

  private recyclePiece(p: PooledDebrisPiece): void {
    p.tracked.active = false;
    p.tracked.sleeping = true;
    p.tracked.ageSeconds = 0;
    p.tracked.lowSpeedSeconds = 0;
    p.mesh.isVisible = false;
    p.mesh.position.set(0, -200, 0);
    p.warmupFrames = 0;
    if (p.physicsHandle && this.havok.isReady()) {
      p.physicsHandle.body.setLinearVelocity(Vector3.Zero());
      p.physicsHandle.body.setAngularVelocity(Vector3.Zero());
      p.physicsHandle.body.setMotionType(PhysicsMotionType.STATIC);
      p.physicsHandle.body.disableSync = true;
      p.physicsHandle.body.disablePreStep = true;
    }
  }

  private enforceMaxActive(): void {
    const trackedList = this.pool.map((p) => p.tracked);
    const evictions = this.havok.getLODController().getEvictionIndices(trackedList);
    for (const idx of evictions) {
      this.recyclePiece(this.pool[idx]);
    }
  }

  public clearAll(): void {
    for (const p of this.pool) {
      this.recyclePiece(p);
    }
  }

  public update(
    dt: number,
    cameraPos: Vector3,
    sampleGroundY: (x: number, z: number) => number,
    waterLevel: number
  ): void {
    const lod = this.havok.getLODController();
    const lodProfile = lod.getProfile();
    const havokActive = this.havok.isReady();

    for (const p of this.pool) {
      if (!p.tracked.active) continue;
      p.tracked.ageSeconds += dt;

      if (p.physicsHandle && havokActive) {
        const body = p.physicsHandle.body;
        if (p.warmupFrames > 0) {
          p.warmupFrames--;
          if (p.warmupFrames === 0) {
            body.disablePreStep = true;
          }
        }
        if (!p.tracked.sleeping) {
          body.getLinearVelocityToRef(this.tmpVel);
          body.getAngularVelocityToRef(this.tmpAng);
          p.tracked.linearSpeed = this.tmpVel.length();
          p.tracked.angularSpeed = this.tmpAng.length();
        } else {
          p.tracked.linearSpeed = 0;
          p.tracked.angularSpeed = 0;
        }
      } else {
        // Seamless kinematic physics fallback while Havok WASM initializes or if unavailable
        if (!p.tracked.sleeping) {
          p.kinematicVel.y -= 19.6 * dt;
          p.mesh.position.addInPlaceFromFloats(
            p.kinematicVel.x * dt,
            p.kinematicVel.y * dt,
            p.kinematicVel.z * dt
          );
          if (p.mesh.rotationQuaternion) {
            const deltaQ = Quaternion.RotationYawPitchRoll(
              p.kinematicAngVel.y * dt,
              p.kinematicAngVel.x * dt,
              p.kinematicAngVel.z * dt
            );
            p.mesh.rotationQuaternion.multiplyInPlace(deltaQ);
          }
          const gy = Math.max(waterLevel - 1.5, sampleGroundY(p.mesh.position.x, p.mesh.position.z));
          if (p.mesh.position.y <= gy + 0.18) {
            p.mesh.position.y = gy + 0.18;
            if (Math.abs(p.kinematicVel.y) > 1.4) {
              p.kinematicVel.y = Math.abs(p.kinematicVel.y) * 0.28;
              p.kinematicVel.x *= 0.62;
              p.kinematicVel.z *= 0.62;
              p.kinematicAngVel.scaleInPlace(0.58);
            } else {
              p.kinematicVel.set(0, 0, 0);
              p.kinematicAngVel.set(0, 0, 0);
            }
          }
          p.tracked.linearSpeed = p.kinematicVel.length();
          p.tracked.angularSpeed = p.kinematicAngVel.length();
        }
      }

      p.tracked.position.x = p.mesh.position.x;
      p.tracked.position.y = p.mesh.position.y;
      p.tracked.position.z = p.mesh.position.z;

      if (
        p.tracked.linearSpeed <= lodProfile.sleepLinearSpeed &&
        p.tracked.angularSpeed <= lodProfile.sleepAngularSpeed
      ) {
        p.tracked.lowSpeedSeconds += dt;
      } else {
        p.tracked.lowSpeedSeconds = 0;
      }

      const decision = lod.evaluate(p.tracked, cameraPos);
      if (decision.shouldRecycle || p.mesh.position.y < waterLevel - 10) {
        this.recyclePiece(p);
        continue;
      }

      if (decision.shouldSleep && !p.tracked.sleeping) {
        p.tracked.sleeping = true;
        if (p.physicsHandle && havokActive) {
          p.physicsHandle.body.setLinearVelocity(Vector3.Zero());
          p.physicsHandle.body.setAngularVelocity(Vector3.Zero());
          p.physicsHandle.body.setMotionType(PhysicsMotionType.STATIC);
          p.physicsHandle.body.disableSync = true;
        }
      }

      // Gentle scale-out during final 0.8s of debris life
      const remaining = p.tracked.maxLifeSeconds - p.tracked.ageSeconds;
      if (remaining < 0.8) {
        const shrink = Math.max(0.05, remaining / 0.8);
        p.mesh.scaling.scaleInPlace(Math.max(0.88, shrink));
      }
    }
  }

  public getActiveCount(): number {
    let n = 0;
    for (const p of this.pool) {
      if (p.tracked.active) n++;
    }
    return n;
  }

  public dispose(): void {
    for (const p of this.pool) {
      p.physicsHandle?.dispose();
      p.physicsHandle = null;
      p.mesh.dispose();
    }
    this.pool = [];
  }
}
