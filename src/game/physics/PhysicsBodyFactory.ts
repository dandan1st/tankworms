import {
  Mesh,
  PhysicsBody,
  PhysicsMotionType,
  PhysicsShape,
  PhysicsShapeBox,
  PhysicsShapeConvexHull,
  PhysicsShapeCylinder,
  PhysicsShapeMesh,
  PhysicsShapeSphere,
  Quaternion,
  Scene,
  TransformNode,
  Vector3,
  VertexData,
} from '@babylonjs/core';

export const PHYSICS_GROUP_TERRAIN = 1 << 0;
export const PHYSICS_GROUP_COVER = 1 << 1;
export const PHYSICS_GROUP_DEBRIS = 1 << 2;
export const PHYSICS_GROUP_TANK_SHIELD = 1 << 3;

export type DebrisCollisionShapeKind = 'box' | 'sphere' | 'cylinder' | 'convexHull';

export interface RigidBodyPreset {
  mass: number;
  friction: number;
  restitution: number;
  linearDamping: number;
  angularDamping: number;
}

export const RIGID_BODY_PRESETS: Record<'rock' | 'metal' | 'wood' | 'concrete' | 'foliage' | 'sandbag', RigidBodyPreset> = {
  rock: {
    mass: 3.2,
    friction: 0.78,
    restitution: 0.24,
    linearDamping: 0.08,
    angularDamping: 0.14,
  },
  concrete: {
    mass: 4.0,
    friction: 0.84,
    restitution: 0.16,
    linearDamping: 0.1,
    angularDamping: 0.18,
  },
  metal: {
    mass: 5.5,
    friction: 0.52,
    restitution: 0.34,
    linearDamping: 0.06,
    angularDamping: 0.1,
  },
  wood: {
    mass: 1.6,
    friction: 0.68,
    restitution: 0.28,
    linearDamping: 0.14,
    angularDamping: 0.2,
  },
  sandbag: {
    mass: 2.8,
    friction: 0.92,
    restitution: 0.06,
    linearDamping: 0.22,
    angularDamping: 0.35,
  },
  foliage: {
    mass: 0.75,
    friction: 0.76,
    restitution: 0.12,
    linearDamping: 0.42,
    angularDamping: 0.38,
  },
};

export interface PhysicsBodyHandle {
  body: PhysicsBody;
  shape: PhysicsShape;
  dispose: () => void;
}

export class PhysicsBodyFactory {
  private scene: Scene;

  constructor(scene: Scene) {
    this.scene = scene;
  }

  public createTerrainStaticBody(terrainMesh: Mesh): PhysicsBodyHandle | null {
    if (!this.scene.getPhysicsEngine()) return null;
    const shape = new PhysicsShapeMesh(terrainMesh, this.scene);
    shape.material = { friction: 0.82, restitution: 0.2 };
    shape.filterMembershipMask = PHYSICS_GROUP_TERRAIN;
    shape.filterCollideMask = PHYSICS_GROUP_DEBRIS;

    const body = new PhysicsBody(terrainMesh, PhysicsMotionType.STATIC, false, this.scene);
    body.shape = shape;
    body.disablePreStep = true;
    body.disableSync = true;
    body.setMassProperties({ mass: 0 });

    return {
      body,
      shape,
      dispose: () => {
        body.dispose();
        shape.dispose();
      },
    };
  }

  /**
   * Builds a lightweight static Havok mesh collider for one coarse terrain sector
   * so crater updates only rebuild small localized patches (~400 tris) instead of 25k+ tris.
   */
  public createTerrainSectorStaticBody(
    name: string,
    positions: Float32Array,
    indices: Uint16Array | Int32Array
  ): PhysicsBodyHandle | null {
    if (!this.scene.getPhysicsEngine()) return null;
    const sectorMesh = new Mesh(name, this.scene);
    sectorMesh.isVisible = false;
    sectorMesh.isPickable = false;
    sectorMesh.doNotSerialize = true;

    const vd = new VertexData();
    vd.positions = positions;
    vd.indices = indices;
    vd.applyToMesh(sectorMesh, false);

    const shape = new PhysicsShapeMesh(sectorMesh, this.scene);
    shape.material = { friction: 0.82, restitution: 0.2 };
    shape.filterMembershipMask = PHYSICS_GROUP_TERRAIN;
    shape.filterCollideMask = PHYSICS_GROUP_DEBRIS;

    const body = new PhysicsBody(sectorMesh, PhysicsMotionType.STATIC, false, this.scene);
    body.shape = shape;
    body.disablePreStep = true;
    body.disableSync = true;
    body.setMassProperties({ mass: 0 });

    return {
      body,
      shape,
      dispose: () => {
        body.dispose();
        shape.dispose();
        sectorMesh.dispose();
      },
    };
  }

  public createStaticBoxCollider(params: {
    node: TransformNode;
    centerOffset: Vector3;
    extents: Vector3;
    membershipMask: number;
    collideMask: number;
    friction?: number;
    restitution?: number;
  }): PhysicsBodyHandle | null {
    if (!this.scene.getPhysicsEngine()) return null;
    const {
      node,
      centerOffset,
      extents,
      membershipMask,
      collideMask,
      friction = 0.75,
      restitution = 0.2,
    } = params;

    const shape = new PhysicsShapeBox(centerOffset, Quaternion.Identity(), extents, this.scene);
    shape.material = { friction, restitution };
    shape.filterMembershipMask = membershipMask;
    shape.filterCollideMask = collideMask;

    const body = new PhysicsBody(node, PhysicsMotionType.STATIC, false, this.scene);
    body.shape = shape;
    body.disablePreStep = false;
    body.disableSync = true;
    body.setMassProperties({ mass: 0 });

    return {
      body,
      shape,
      dispose: () => {
        body.dispose();
        shape.dispose();
      },
    };
  }

  public createKinematicTankShield(node: TransformNode, extents: Vector3): PhysicsBodyHandle | null {
    if (!this.scene.getPhysicsEngine()) return null;
    const shape = new PhysicsShapeBox(
      new Vector3(0, extents.y * 0.5, 0),
      Quaternion.Identity(),
      extents,
      this.scene
    );
    shape.material = { friction: 0.5, restitution: 0.35 };
    shape.filterMembershipMask = PHYSICS_GROUP_TANK_SHIELD;
    shape.filterCollideMask = PHYSICS_GROUP_DEBRIS;

    const body = new PhysicsBody(node, PhysicsMotionType.ANIMATED, false, this.scene);
    body.shape = shape;
    body.disablePreStep = false;
    body.disableSync = true;
    body.setMassProperties({ mass: 0 });

    return {
      body,
      shape,
      dispose: () => {
        body.dispose();
        shape.dispose();
      },
    };
  }

  public createDynamicDebrisBody(params: {
    mesh: Mesh;
    shapeKind: DebrisCollisionShapeKind;
    halfExtents: Vector3;
    preset: RigidBodyPreset;
    debrisVsDebris: boolean;
    startsAsleep?: boolean;
  }): PhysicsBodyHandle | null {
    if (!this.scene.getPhysicsEngine()) return null;
    const {
      mesh,
      shapeKind,
      halfExtents,
      preset,
      debrisVsDebris,
      startsAsleep = true,
    } = params;

    let shape: PhysicsShape;
    if (shapeKind === 'sphere') {
      const r = Math.max(0.14, (halfExtents.x + halfExtents.y + halfExtents.z) / 3);
      shape = new PhysicsShapeSphere(Vector3.Zero(), r, this.scene);
    } else if (shapeKind === 'cylinder') {
      const r = Math.max(0.12, Math.max(halfExtents.x, halfExtents.z));
      const h = Math.max(0.24, halfExtents.y * 2);
      shape = new PhysicsShapeCylinder(
        new Vector3(0, -h * 0.5, 0),
        new Vector3(0, h * 0.5, 0),
        r,
        this.scene
      );
    } else if (shapeKind === 'convexHull') {
      shape = new PhysicsShapeConvexHull(mesh, this.scene);
    } else {
      shape = new PhysicsShapeBox(
        Vector3.Zero(),
        Quaternion.Identity(),
        new Vector3(
          Math.max(0.18, halfExtents.x * 2),
          Math.max(0.18, halfExtents.y * 2),
          Math.max(0.18, halfExtents.z * 2)
        ),
        this.scene
      );
    }

    shape.material = {
      friction: preset.friction,
      restitution: preset.restitution,
    };
    shape.filterMembershipMask = PHYSICS_GROUP_DEBRIS;
    shape.filterCollideMask =
      PHYSICS_GROUP_TERRAIN |
      PHYSICS_GROUP_COVER |
      PHYSICS_GROUP_TANK_SHIELD |
      (debrisVsDebris ? PHYSICS_GROUP_DEBRIS : 0);

    const body = new PhysicsBody(mesh, PhysicsMotionType.DYNAMIC, startsAsleep, this.scene);
    body.shape = shape;
    body.disablePreStep = false;
    body.disableSync = false;
    body.setMassProperties({ mass: preset.mass });
    body.setLinearDamping(preset.linearDamping);
    body.setAngularDamping(preset.angularDamping);

    return {
      body,
      shape,
      dispose: () => {
        body.dispose();
        shape.dispose();
      },
    };
  }
}
