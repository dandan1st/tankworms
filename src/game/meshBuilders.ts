import {
  Color3,
  Mesh,
  MeshBuilder,
  PBRMaterial,
  Scene,
  ShadowGenerator,
  StandardMaterial,
  Texture,
  TransformNode,
  Vector3,
} from '@babylonjs/core';
import { createTankLiveryTexture } from './textures';
import type { CoverObject, LevelConfig, TankLivery, TankState } from './types';

export interface TankRig {
  id: string;
  root: TransformNode;
  chassis: TransformNode;
  turret: TransformNode;
  barrelPivot: TransformNode;
  barrelMesh: Mesh;
  wheels: Mesh[];
  selectionRing: Mesh;
  hullMaterial: PBRMaterial;
  accentMaterial: PBRMaterial;
  recoilOffset: number;
  hitFlashTimer: number;
}

export interface CoverRig {
  id: string;
  root: TransformNode;
  crownNode?: TransformNode | null;
  meshes: Mesh[];
  kind: CoverObject['kind'];
  baseRotY: number;
  swayPhase: number;
}

export function buildTankRig(
  tank: TankState,
  scene: Scene,
  shadowGenerator: ShadowGenerator | null,
  armorTex: Texture
): TankRig {
  const root = new TransformNode(`tank-root-${tank.id}`, scene);
  root.position.set(tank.x, tank.y, tank.z);

  const chassis = new TransformNode(`tank-chassis-${tank.id}`, scene);
  chassis.parent = root;

  const hullMat = new PBRMaterial(`tank-hull-mat-${tank.id}`, scene);
  const liveryTex = createTankLiveryTexture(tank.livery, scene);
  hullMat.albedoTexture = liveryTex;
  hullMat.bumpTexture = armorTex;
  hullMat.bumpTexture.level = 0.45;
  hullMat.metallic = 0.55;
  hullMat.roughness = 0.48;

  const darkSteelMat = new PBRMaterial(`tank-steel-mat-${tank.id}`, scene);
  darkSteelMat.albedoTexture = armorTex;
  darkSteelMat.albedoColor = new Color3(0.24, 0.25, 0.27);
  darkSteelMat.metallic = 0.78;
  darkSteelMat.roughness = 0.42;

  const rubberTrackMat = new PBRMaterial(`tank-track-mat-${tank.id}`, scene);
  rubberTrackMat.albedoColor = new Color3(0.11, 0.11, 0.12);
  rubberTrackMat.metallic = 0.18;
  rubberTrackMat.roughness = 0.85;

  const accentMat = new PBRMaterial(`tank-accent-mat-${tank.id}`, scene);
  accentMat.albedoColor = Color3.FromHexString(tank.livery.accentHex);
  accentMat.metallic = 0.35;
  accentMat.roughness = 0.4;

  const registerShadow = (mesh: Mesh) => {
    mesh.receiveShadows = true;
    shadowGenerator?.addShadowCaster(mesh);
  };

  // 1. Lower hull tub
  const lowerHull = MeshBuilder.CreateBox(
    `lower-hull-${tank.id}`,
    { width: 4.5, height: 0.72, depth: 2.35 },
    scene
  );
  lowerHull.parent = chassis;
  lowerHull.position.set(0, 0.62, 0);
  lowerHull.material = darkSteelMat;
  registerShadow(lowerHull);

  // 2. Upper armored hull + sloped front glacis
  const upperHull = MeshBuilder.CreateBox(
    `upper-hull-${tank.id}`,
    { width: 4.9, height: 0.52, depth: 2.95 },
    scene
  );
  upperHull.parent = chassis;
  upperHull.position.set(0, 1.06, 0);
  upperHull.material = hullMat;
  registerShadow(upperHull);

  const glacis = MeshBuilder.CreateBox(
    `glacis-${tank.id}`,
    { width: 1.15, height: 0.44, depth: 2.75 },
    scene
  );
  glacis.parent = chassis;
  glacis.position.set(2.35, 0.92, 0);
  glacis.rotation.z = -0.45;
  glacis.material = hullMat;
  registerShadow(glacis);

  // 3. Side armor skirts (expanded when armor upgrade >= 1)
  const skirtThickness = 0.16 + tank.upgrades.armorLevel * 0.04;
  for (const side of [-1, 1]) {
    const skirt = MeshBuilder.CreateBox(
      `skirt-${tank.id}-${side}`,
      { width: 4.85, height: 0.56, depth: skirtThickness },
      scene
    );
    skirt.parent = chassis;
    skirt.position.set(0, 0.84, side * 1.56);
    skirt.material = hullMat;
    registerShadow(skirt);

    // Reactive armor ERA blocks when upgraded
    if (tank.upgrades.armorLevel > 0) {
      for (let b = -1.6; b <= 1.6; b += 0.8) {
        const era = MeshBuilder.CreateBox(
          `era-${tank.id}-${side}-${b}`,
          { width: 0.62, height: 0.34, depth: 0.14 },
          scene
        );
        era.parent = chassis;
        era.position.set(b, 0.9, side * (1.66 + tank.upgrades.armorLevel * 0.03));
        era.material = accentMat;
        registerShadow(era);
      }
    }
  }

  // 4. Tracks & spinning roadwheels (5 per side + drive sprockets)
  const wheels: Mesh[] = [];
  for (const side of [-1, 1]) {
    const trackBelt = MeshBuilder.CreateBox(
      `track-${tank.id}-${side}`,
      { width: 4.8, height: 0.72, depth: 0.55 },
      scene
    );
    trackBelt.parent = chassis;
    trackBelt.position.set(0, 0.44, side * 1.24);
    trackBelt.material = rubberTrackMat;
    registerShadow(trackBelt);

    for (let w = 0; w < 5; w++) {
      const wheel = MeshBuilder.CreateCylinder(
        `wheel-${tank.id}-${side}-${w}`,
        { diameter: 0.68, height: 0.6, tessellation: 14 },
        scene
      );
      wheel.parent = chassis;
      wheel.rotation.x = Math.PI / 2;
      wheel.position.set(-1.75 + w * 0.88, 0.38, side * 1.25);
      wheel.material = darkSteelMat;
      wheels.push(wheel);
      registerShadow(wheel);
    }
  }

  // 5. Rear engine deck & exhaust pipes
  const engineDeck = MeshBuilder.CreateBox(
    `deck-${tank.id}`,
    { width: 1.45, height: 0.22, depth: 2.3 },
    scene
  );
  engineDeck.parent = chassis;
  engineDeck.position.set(-1.65, 1.38, 0);
  engineDeck.material = darkSteelMat;
  registerShadow(engineDeck);

  for (const side of [-0.65, 0.65]) {
    const exhaust = MeshBuilder.CreateCylinder(
      `exhaust-${tank.id}-${side}`,
      { diameter: 0.18, height: 0.75, tessellation: 10 },
      scene
    );
    exhaust.parent = chassis;
    exhaust.position.set(-2.35, 1.32, side);
    exhaust.rotation.z = 0.35;
    exhaust.material = darkSteelMat;
  }

  // 6. Headlights (warm emissive lenses on front hull)
  const headlightMat = new StandardMaterial(`headlight-mat-${tank.id}`, scene);
  headlightMat.emissiveColor = new Color3(1.0, 0.9, 0.62);
  headlightMat.disableLighting = true;
  for (const side of [-0.95, 0.95]) {
    const lamp = MeshBuilder.CreateBox(
      `lamp-${tank.id}-${side}`,
      { width: 0.16, height: 0.18, depth: 0.26 },
      scene
    );
    lamp.parent = chassis;
    lamp.position.set(2.48, 1.18, side);
    lamp.material = headlightMat;
  }

  // 7. Articulated Turret Assembly
  const turret = new TransformNode(`turret-${tank.id}`, scene);
  turret.parent = chassis;
  turret.position.set(0.1, 1.34, 0);

  const turretBase = MeshBuilder.CreateCylinder(
    `turret-body-${tank.id}`,
    { diameterTop: 2.05, diameterBottom: 2.65, height: 0.72, tessellation: 8 },
    scene
  );
  turretBase.parent = turret;
  turretBase.position.set(-0.15, 0.36, 0);
  turretBase.scaling.set(1.22, 1, 0.95);
  turretBase.material = hullMat;
  registerShadow(turretBase);

  const turretBustle = MeshBuilder.CreateBox(
    `turret-bustle-${tank.id}`,
    { width: 1.2, height: 0.56, depth: 1.65 },
    scene
  );
  turretBustle.parent = turret;
  turretBustle.position.set(-1.35, 0.38, 0);
  turretBustle.material = hullMat;
  registerShadow(turretBustle);

  const cupola = MeshBuilder.CreateCylinder(
    `cupola-${tank.id}`,
    { diameter: 0.72, height: 0.28, tessellation: 12 },
    scene
  );
  cupola.parent = turret;
  cupola.position.set(-0.35, 0.82, 0.42);
  cupola.material = accentMat;
  registerShadow(cupola);

  const antenna = MeshBuilder.CreateCylinder(
    `antenna-${tank.id}`,
    { diameterTop: 0.02, diameterBottom: 0.05, height: 1.85, tessellation: 6 },
    scene
  );
  antenna.parent = turret;
  antenna.position.set(-1.65, 1.5, -0.58);
  antenna.material = darkSteelMat;

  // 8. Elevating Cannon Barrel + Muzzle Brake
  const barrelPivot = new TransformNode(`barrel-pivot-${tank.id}`, scene);
  barrelPivot.parent = turret;
  barrelPivot.position.set(1.05, 0.36, 0);

  const mantlet = MeshBuilder.CreateBox(
    `mantlet-${tank.id}`,
    { width: 0.55, height: 0.44, depth: 0.68 },
    scene
  );
  mantlet.parent = barrelPivot;
  mantlet.position.set(0.1, 0, 0);
  mantlet.material = darkSteelMat;
  registerShadow(mantlet);

  const barrelLen = 2.85 + tank.upgrades.barrelLevel * 0.22;
  const barrelMesh = MeshBuilder.CreateCylinder(
    `barrel-${tank.id}`,
    { diameterTop: 0.2, diameterBottom: 0.26, height: barrelLen, tessellation: 14 },
    scene
  );
  barrelMesh.parent = barrelPivot;
  barrelMesh.rotation.z = -Math.PI / 2;
  barrelMesh.position.set(barrelLen * 0.5 + 0.18, 0, 0);
  barrelMesh.material = hullMat;
  registerShadow(barrelMesh);

  const boreEvacuator = MeshBuilder.CreateCylinder(
    `evacuator-${tank.id}`,
    { diameter: 0.34, height: 0.56, tessellation: 14 },
    scene
  );
  boreEvacuator.parent = barrelMesh;
  boreEvacuator.position.set(0, -0.15, 0);
  boreEvacuator.material = darkSteelMat;

  const muzzleBrake = MeshBuilder.CreateBox(
    `muzzle-${tank.id}`,
    { width: 0.32, height: 0.38, depth: 0.34 },
    scene
  );
  muzzleBrake.parent = barrelMesh;
  muzzleBrake.position.set(0, barrelLen * 0.5 + 0.06, 0);
  muzzleBrake.material = darkSteelMat;

  // Ground tactical ring indicating active turn
  const selectionRing = MeshBuilder.CreateTorus(
    `ring-${tank.id}`,
    { diameter: 5.8, thickness: 0.14, tessellation: 36 },
    scene
  );
  selectionRing.parent = root;
  selectionRing.position.set(0, 0.22, 0);
  const ringMat = new StandardMaterial(`ring-mat-${tank.id}`, scene);
  ringMat.emissiveColor =
    tank.team === 'player' ? new Color3(0.98, 0.72, 0.14) : new Color3(0.94, 0.28, 0.26);
  ringMat.disableLighting = true;
  ringMat.alpha = 0.88;
  selectionRing.material = ringMat;
  selectionRing.isVisible = false;

  return {
    id: tank.id,
    root,
    chassis,
    turret,
    barrelPivot,
    barrelMesh,
    wheels,
    selectionRing,
    hullMaterial: hullMat,
    accentMaterial: accentMat,
    recoilOffset: 0,
    hitFlashTimer: 0,
  };
}

export function updateTankLivery(rig: TankRig, livery: TankLivery, scene: Scene) {
  const newTex = createTankLiveryTexture(livery, scene);
  rig.hullMaterial.albedoTexture?.dispose();
  rig.hullMaterial.albedoTexture = newTex;
  rig.accentMaterial.albedoColor = Color3.FromHexString(livery.accentHex);
}

export function buildCoverRig(
  cover: CoverObject,
  level: LevelConfig,
  scene: Scene,
  shadowGenerator: ShadowGenerator | null,
  concreteTex: Texture
): CoverRig {
  const root = new TransformNode(`cover-root-${cover.id}`, scene);
  root.position.set(cover.x, cover.y, cover.z);
  root.rotation.y = cover.rotationY;
  root.scaling.setAll(cover.scale);

  const meshes: Mesh[] = [];
  const register = (m: Mesh) => {
    m.receiveShadows = true;
    shadowGenerator?.addShadowCaster(m);
    meshes.push(m);
  };

  if (cover.kind === 'bunker') {
    const mat = new PBRMaterial(`bunker-mat-${cover.id}`, scene);
    mat.albedoTexture = concreteTex;
    mat.albedoColor =
      level.biome === 'sand'
        ? new Color3(0.86, 0.79, 0.68)
        : level.biome === 'snow'
          ? new Color3(0.84, 0.88, 0.92)
          : new Color3(0.74, 0.75, 0.73);
    mat.metallic = 0.08;
    mat.roughness = 0.86;

    const base = MeshBuilder.CreateBox(
      `bunker-base-${cover.id}`,
      { width: 4.4, height: 1.9, depth: 4.6 },
      scene
    );
    base.parent = root;
    base.position.y = 0.95;
    base.material = mat;
    register(base);

    const roof = MeshBuilder.CreateCylinder(
      `bunker-roof-${cover.id}`,
      { diameterTop: 3.6, diameterBottom: 4.9, height: 1.15, tessellation: 6 },
      scene
    );
    roof.parent = root;
    roof.position.y = 2.42;
    roof.material = mat;
    register(roof);
  } else if (cover.kind === 'sandbags') {
    const bagMat = new PBRMaterial(`bag-mat-${cover.id}`, scene);
    bagMat.albedoColor =
      level.biome === 'snow' ? new Color3(0.68, 0.72, 0.74) : new Color3(0.66, 0.58, 0.42);
    bagMat.metallic = 0.02;
    bagMat.roughness = 0.94;

    for (let row = 0; row < 3; row++) {
      for (let col = -1; col <= 1; col++) {
        const bag = MeshBuilder.CreateBox(
          `bag-${cover.id}-${row}-${col}`,
          { width: 0.95, height: 0.48, depth: 1.25 },
          scene
        );
        bag.parent = root;
        bag.position.set(
          (row % 2) * 0.22 - 0.1,
          0.25 + row * 0.44,
          col * 1.18
        );
        bag.material = bagMat;
        register(bag);
      }
    }
  } else if (cover.kind === 'crate') {
    const woodMat = new PBRMaterial(`crate-mat-${cover.id}`, scene);
    woodMat.albedoColor = new Color3(0.42, 0.35, 0.24);
    woodMat.metallic = 0.15;
    woodMat.roughness = 0.78;

    const box = MeshBuilder.CreateBox(
      `crate-${cover.id}`,
      { width: 2.1, height: 1.9, depth: 2.2 },
      scene
    );
    box.parent = root;
    box.position.y = 0.95;
    box.material = woodMat;
    register(box);

    const bandMat = new PBRMaterial(`crate-band-${cover.id}`, scene);
    bandMat.albedoColor = new Color3(0.85, 0.56, 0.14);
    bandMat.metallic = 0.5;
    bandMat.roughness = 0.45;
    const band = MeshBuilder.CreateBox(
      `crate-band-${cover.id}`,
      { width: 2.16, height: 0.24, depth: 2.26 },
      scene
    );
    band.parent = root;
    band.position.y = 1.15;
    band.material = bandMat;
    register(band);
  } else if (cover.kind === 'tree') {
    const trunkMat = new PBRMaterial(`trunk-mat-${cover.id}`, scene);
    trunkMat.albedoColor = new Color3(0.28, 0.2, 0.14);
    trunkMat.roughness = 0.92;
    trunkMat.metallic = 0.02;

    const leafMat = new PBRMaterial(`leaf-mat-${cover.id}`, scene);
    if (level.biome === 'snow') {
      leafMat.albedoColor = new Color3(0.18, 0.32, 0.26);
    } else if (level.biome === 'sand') {
      leafMat.albedoColor = new Color3(0.32, 0.44, 0.2);
    } else {
      leafMat.albedoColor = new Color3(0.15, 0.36, 0.16);
    }
    leafMat.roughness = 0.82;
    leafMat.metallic = 0.04;

    const trunk = MeshBuilder.CreateCylinder(
      `trunk-${cover.id}`,
      { diameterTop: 0.38, diameterBottom: 0.68, height: 3.1, tessellation: 8 },
      scene
    );
    trunk.parent = root;
    trunk.position.y = 1.5;
    trunk.material = trunkMat;
    register(trunk);

    if (level.biome === 'sand') {
      // Desert palm crown
      for (let f = 0; f < 5; f++) {
        const frond = MeshBuilder.CreateBox(
          `frond-${cover.id}-${f}`,
          { width: 2.6, height: 0.18, depth: 0.72 },
          scene
        );
        frond.parent = root;
        frond.position.y = 3.1;
        frond.rotation.y = (f / 5) * Math.PI * 2;
        frond.rotation.z = -0.32;
        frond.material = leafMat;
        register(frond);
      }
    } else {
      // Multi-tier conifer pine (with snow cap in blizzard biome)
      const capMat = new PBRMaterial(`snowcap-${cover.id}`, scene);
      capMat.albedoColor = new Color3(0.88, 0.93, 0.97);
      capMat.roughness = 0.65;

      for (let t = 0; t < 3; t++) {
        const cone = MeshBuilder.CreateCylinder(
          `cone-${cover.id}-${t}`,
          { diameterTop: 0.25, diameterBottom: 3.8 - t * 0.85, height: 2.5 - t * 0.3, tessellation: 8 },
          scene
        );
        cone.parent = root;
        cone.position.y = 2.6 + t * 1.45;
        cone.material = level.biome === 'snow' && t === 2 ? capMat : leafMat;
        register(cone);
      }
    }
  } else {
    // Rock outcrop
    const rockMat = new PBRMaterial(`rock-mat-${cover.id}`, scene);
    rockMat.albedoTexture = concreteTex;
    rockMat.albedoColor =
      level.biome === 'sand'
        ? new Color3(0.76, 0.56, 0.38)
        : level.biome === 'snow'
          ? new Color3(0.58, 0.64, 0.72)
          : new Color3(0.46, 0.47, 0.45);
    rockMat.roughness = 0.9;
    rockMat.metallic = 0.06;

    const boulder = MeshBuilder.CreatePolyhedron(
      `rock-${cover.id}`,
      { type: 1, size: 1.75 },
      scene
    );
    boulder.parent = root;
    boulder.position.y = 1.05;
    boulder.scaling.set(1.25, 0.92, 1.1);
    boulder.material = rockMat;
    register(boulder);
  }

  return {
    id: cover.id,
    root,
    meshes,
    kind: cover.kind,
    baseRotY: cover.rotationY,
    swayPhase: (cover.x * 0.37 + cover.z * 0.21) % (Math.PI * 2),
  };
}

export function buildStrikeJet(scene: Scene): TransformNode {
  const root = new TransformNode('airstrike-jet', scene);

  const jetMat = new PBRMaterial('jet-mat', scene);
  jetMat.albedoColor = new Color3(0.24, 0.28, 0.34);
  jetMat.metallic = 0.84;
  jetMat.roughness = 0.28;

  const fuselage = MeshBuilder.CreateCylinder(
    'jet-body',
    { diameterTop: 0.45, diameterBottom: 1.1, height: 7.4, tessellation: 10 },
    scene
  );
  fuselage.parent = root;
  fuselage.rotation.z = -Math.PI / 2;
  fuselage.material = jetMat;

  const wings = MeshBuilder.CreateBox(
    'jet-wings',
    { width: 2.3, height: 0.14, depth: 7.8 },
    scene
  );
  wings.parent = root;
  wings.position.set(-0.4, 0, 0);
  wings.material = jetMat;

  const tailFin = MeshBuilder.CreateBox(
    'jet-tail',
    { width: 1.4, height: 1.35, depth: 0.14 },
    scene
  );
  tailFin.parent = root;
  tailFin.position.set(-2.7, 0.72, 0);
  tailFin.material = jetMat;

  const burnerMat = new StandardMaterial('jet-burner', scene);
  burnerMat.emissiveColor = new Color3(1.0, 0.55, 0.15);
  burnerMat.disableLighting = true;
  const burner = MeshBuilder.CreateSphere('jet-flame', { diameter: 0.75 }, scene);
  burner.parent = root;
  burner.position.set(-3.9, 0, 0);
  burner.material = burnerMat;

  root.setEnabled(false);
  return root;
}
