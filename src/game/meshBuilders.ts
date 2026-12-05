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
import {
  createArmorSteelPBRMaps,
  createTankTrackPBRMaps,
  type PBRMapBundle,
} from './graphics/procedural/ProceduralPBRTextures';
import type { ProceduralTextureFactory } from './graphics/procedural/ProceduralTextureFactory';
import { createTankLiveryPBRMaps } from './textures';
import type { CoverObject, TankLivery, TankState } from './types';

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

const tankSharedBundleCache = new WeakMap<
  Scene,
  { armor: PBRMapBundle; track: PBRMapBundle }
>();

function getSharedTankBundles(
  scene: Scene,
  textureFactory?: ProceduralTextureFactory | null
): { armor: PBRMapBundle; track: PBRMapBundle } {
  if (textureFactory) {
    return {
      armor: textureFactory.getArmorSteelPBRMaps(),
      track: textureFactory.getTankTrackPBRMaps(),
    };
  }
  let cached = tankSharedBundleCache.get(scene);
  if (!cached) {
    cached = {
      armor: createArmorSteelPBRMaps(scene, 256, 8),
      track: createTankTrackPBRMaps(scene, 256, 8),
    };
    tankSharedBundleCache.set(scene, cached);
  }
  return cached;
}

function configureORM(mat: PBRMaterial, bundle: PBRMapBundle, normalLevel = 0.72) {
  mat.bumpTexture = bundle.normalTex;
  if (mat.bumpTexture) {
    mat.bumpTexture.level = normalLevel;
  }
  mat.metallicTexture = bundle.ormTex;
  mat.useRoughnessFromMetallicTextureGreen = true;
  mat.useMetallnessFromMetallicTextureBlue = true;
  mat.useAmbientOcclusionFromMetallicTextureRed = true;
  mat.useRoughnessFromMetallicTextureAlpha = false;
}

function mergeGroup(
  meshes: Mesh[],
  name: string,
  material: PBRMaterial,
  parent: TransformNode,
  registerShadow: (m: Mesh) => void
): Mesh {
  const merged =
    meshes.length === 1
      ? meshes[0]
      : Mesh.MergeMeshes(meshes, true, true, undefined, false, false)!;
  merged.name = name;
  merged.parent = parent;
  merged.material = material;
  registerShadow(merged);
  return merged;
}

/**
 * Extrudes a 2D closed silhouette defined in (x, y) centered on Z across `depth` along the Z axis.
 */
function extrudeSideProfile(
  name: string,
  profileXY: Array<[number, number]>,
  depth: number,
  scene: Scene
): Mesh {
  const shape = profileXY.map(([x, y]) => new Vector3(x, y, 0));
  shape.push(shape[0].clone());
  const mesh = MeshBuilder.ExtrudeShape(
    name,
    {
      shape,
      path: [new Vector3(0, 0, -depth * 0.5), new Vector3(0, 0, depth * 0.5)],
      cap: Mesh.CAP_ALL,
      sideOrientation: Mesh.DOUBLESIDE,
    },
    scene
  );
  mesh.createNormals(false);
  return mesh;
}

export function buildTankRig(
  tank: TankState,
  scene: Scene,
  shadowGenerator: ShadowGenerator | null,
  _armorTex: Texture,
  textureFactory?: ProceduralTextureFactory | null
): TankRig {
  const root = new TransformNode(`tank-root-${tank.id}`, scene);
  root.position.set(tank.x, tank.y, tank.z);

  const chassis = new TransformNode(`tank-chassis-${tank.id}`, scene);
  chassis.parent = root;

  const shared = getSharedTankBundles(scene, textureFactory);
  const liveryMaps = createTankLiveryPBRMaps(tank.livery, scene, 8);

  const hullMat = new PBRMaterial(`tank-hull-mat-${tank.id}`, scene);
  hullMat.albedoColor = Color3.White();
  hullMat.albedoTexture = liveryMaps.albedoTex;
  hullMat.bumpTexture = liveryMaps.normalTex;
  hullMat.bumpTexture.level = 0.68;
  hullMat.metallicTexture = liveryMaps.ormTex;
  hullMat.useRoughnessFromMetallicTextureGreen = true;
  hullMat.useMetallnessFromMetallicTextureBlue = true;
  hullMat.useAmbientOcclusionFromMetallicTextureRed = true;
  hullMat.useRoughnessFromMetallicTextureAlpha = false;
  hullMat.metallic = 1.0;
  hullMat.roughness = 0.94;

  const darkSteelMat = new PBRMaterial(`tank-steel-mat-${tank.id}`, scene);
  darkSteelMat.albedoTexture = shared.armor.albedoTex;
  darkSteelMat.albedoColor = new Color3(0.46, 0.48, 0.52);
  configureORM(darkSteelMat, shared.armor, 0.78);
  darkSteelMat.metallic = 0.96;
  darkSteelMat.roughness = 0.9;

  const trackMat = new PBRMaterial(`tank-track-mat-${tank.id}`, scene);
  trackMat.albedoTexture = shared.track.albedoTex;
  trackMat.albedoColor = Color3.White();
  configureORM(trackMat, shared.track, 0.92);
  trackMat.metallic = 0.95;
  trackMat.roughness = 1.0;

  const rubberRimMat = new PBRMaterial(`tank-rubber-mat-${tank.id}`, scene);
  rubberRimMat.albedoColor = new Color3(0.11, 0.11, 0.12);
  rubberRimMat.metallic = 0.06;
  rubberRimMat.roughness = 0.86;

  const accentMat = new PBRMaterial(`tank-accent-mat-${tank.id}`, scene);
  accentMat.albedoColor = Color3.FromHexString(tank.livery.accentHex);
  configureORM(accentMat, shared.armor, 0.6);
  accentMat.metallic = 0.85;
  accentMat.roughness = 0.82;

  const opticsGlassMat = new PBRMaterial(`tank-optics-mat-${tank.id}`, scene);
  opticsGlassMat.albedoColor = new Color3(0.03, 0.12, 0.1);
  opticsGlassMat.metallic = 0.25;
  opticsGlassMat.roughness = 0.08;
  opticsGlassMat.clearCoat.isEnabled = true;
  opticsGlassMat.clearCoat.intensity = 1.0;
  opticsGlassMat.clearCoat.roughness = 0.05;
  opticsGlassMat.clearCoat.tintColor = new Color3(0.12, 0.72, 0.48);

  const headlightMat = new StandardMaterial(`headlight-mat-${tank.id}`, scene);
  headlightMat.emissiveColor = new Color3(1.0, 0.9, 0.62);
  headlightMat.disableLighting = true;

  const registerShadow = (mesh: Mesh) => {
    mesh.receiveShadows = true;
    shadowGenerator?.addShadowCaster(mesh);
  };

  const hullParts: Mesh[] = [];
  const steelParts: Mesh[] = [];
  const accentParts: Mesh[] = [];
  const trackParts: Mesh[] = [];
  const opticsParts: Mesh[] = [];

  // ── 1. Sculpted Armored Hull Tub & Sloped Front Glacis ──
  const lowerTub = extrudeSideProfile(
    `lower-tub-${tank.id}`,
    [
      [-2.38, 0.36],
      [-1.92, 0.22],
      [1.92, 0.22],
      [2.48, 0.58],
      [2.32, 0.88],
      [-2.42, 0.88],
    ],
    2.12,
    scene
  );
  steelParts.push(lowerTub);

  // Main upper hull with steeply sloped MBT front glacis & sloped rear engine deck
  const upperBody = extrudeSideProfile(
    `upper-body-${tank.id}`,
    [
      [-2.52, 0.84],
      [2.15, 0.84],
      [2.64, 0.94], // sharp nose tip
      [1.36, 1.3],  // upper front glacis slope
      [-0.85, 1.32], // turret deck
      [-1.12, 1.4],  // raised rear engine deck
      [-2.38, 1.36],
      [-2.58, 1.04],
    ],
    2.64,
    scene
  );
  hullParts.push(upperBody);

  // Sponson cheek overhangs extending over tracks
  const sponsonDeck = extrudeSideProfile(
    `sponson-${tank.id}`,
    [
      [-2.48, 0.96],
      [2.45, 0.96],
      [2.56, 1.1],
      [-2.44, 1.18],
    ],
    3.08,
    scene
  );
  hullParts.push(sponsonDeck);

  // Driver periscope hood + hatch plate on center-front glacis
  const driverHood = MeshBuilder.CreateCylinder(
    `driver-hood-${tank.id}`,
    { diameterTop: 0.56, diameterBottom: 0.66, height: 0.14, tessellation: 12 },
    scene
  );
  driverHood.position.set(1.56, 1.24, 0);
  driverHood.rotation.z = -0.18;
  hullParts.push(driverHood);

  const driverOptic = MeshBuilder.CreateBox(
    `driver-optic-${tank.id}`,
    { width: 0.12, height: 0.08, depth: 0.26 },
    scene
  );
  driverOptic.position.set(1.82, 1.24, 0);
  driverOptic.rotation.z = -0.15;
  opticsParts.push(driverOptic);

  // Tow hooks & spare track links mounted on lower front glacis
  for (const side of [-0.72, 0.72]) {
    const shackle = MeshBuilder.CreateTorus(
      `tow-shackle-${tank.id}-${side}`,
      { diameter: 0.22, thickness: 0.055, tessellation: 12 },
      scene
    );
    shackle.position.set(2.44, 0.64, side);
    shackle.rotation.y = Math.PI / 2;
    steelParts.push(shackle);

    // Armored headlight pod + protective brush bar + recessed lens
    const lampGuard = MeshBuilder.CreateBox(
      `lamp-guard-${tank.id}-${side}`,
      { width: 0.22, height: 0.22, depth: 0.28 },
      scene
    );
    lampGuard.position.set(2.48, 1.16, side * 1.38);
    steelParts.push(lampGuard);

    const lamp = MeshBuilder.CreateCylinder(
      `lamp-${tank.id}-${side}`,
      { diameter: 0.15, height: 0.06, tessellation: 12 },
      scene
    );
    lamp.parent = chassis;
    lamp.rotation.z = -Math.PI / 2;
    lamp.position.set(2.58, 1.16, side * 1.38);
    lamp.material = headlightMat;
  }

  for (let sp = -1; sp <= 1; sp++) {
    const spareShoe = MeshBuilder.CreateBox(
      `spare-shoe-${tank.id}-${sp}`,
      { width: 0.14, height: 0.26, depth: 0.34 },
      scene
    );
    spareShoe.position.set(2.22, 0.98, sp * 0.44);
    spareShoe.rotation.z = -0.35;
    trackParts.push(spareShoe);
  }

  // Rear engine radiator grilles, twin auxiliary fuel drums & armored exhaust shrouds
  for (const gx of [-1.45, -2.02]) {
    const grille = MeshBuilder.CreateBox(
      `grille-${tank.id}-${gx}`,
      { width: 0.44, height: 0.07, depth: 1.72 },
      scene
    );
    grille.position.set(gx, 1.4, 0);
    steelParts.push(grille);
  }
  for (const side of [-0.62, 0.62]) {
    const drum = MeshBuilder.CreateCylinder(
      `fuel-drum-${tank.id}-${side}`,
      { diameter: 0.36, height: 0.88, tessellation: 12 },
      scene
    );
    drum.position.set(-2.62, 1.14, side);
    drum.rotation.x = Math.PI / 2;
    hullParts.push(drum);

    const exhaust = MeshBuilder.CreateCylinder(
      `exhaust-${tank.id}-${side}`,
      { diameter: 0.15, height: 0.56, tessellation: 10 },
      scene
    );
    exhaust.position.set(-2.52, 1.24, side * 1.75);
    exhaust.rotation.z = 0.48;
    steelParts.push(exhaust);
  }

  // ── 2. Continuous Track Runs, Toothed Drive Sprockets, Roadwheels & Ballistic Skirts ──
  const wheels: Mesh[] = [];
  const trackProfile: Array<[number, number]> = [
    [-2.05, 0.12],
    [2.05, 0.12],
    [2.52, 0.64],
    [2.44, 0.86],
    [-2.42, 0.92],
    [-2.5, 0.68],
  ];

  const skirtThickness = 0.14 + tank.upgrades.armorLevel * 0.04;
  for (const side of [-1, 1]) {
    const zCenter = side * 1.26;

    // Outer continuous track belt
    const outerLoop = extrudeSideProfile(`track-outer-${tank.id}-${side}`, trackProfile, 0.54, scene);
    outerLoop.position.set(0, 0, zCenter);
    trackParts.push(outerLoop);

    // Inner track cavity cutout illusion (recessed dark steel suspension backing wall)
    const trackBack = extrudeSideProfile(
      `track-backing-${tank.id}-${side}`,
      [
        [-1.98, 0.24],
        [1.98, 0.24],
        [2.32, 0.64],
        [-2.3, 0.68],
      ],
      0.34,
      scene
    );
    trackBack.position.set(0, 0, side * 1.12);
    steelParts.push(trackBack);

    // Rear toothed drive sprocket & front idler tension wheel
    for (const [sx, sy, sDiam] of [
      [-2.24, 0.66, 0.58],
      [2.24, 0.64, 0.54],
    ]) {
      const sprocket = MeshBuilder.CreateCylinder(
        `sprocket-${tank.id}-${side}-${sx}`,
        { diameter: sDiam, height: 0.58, tessellation: 14 },
        scene
      );
      sprocket.rotation.x = Math.PI / 2;
      sprocket.position.set(sx, sy, zCenter);
      steelParts.push(sprocket);
    }

    // 5 Dual-tire roadwheels with bolted steel hubcaps (kept animated cleanly via `wheels[]`)
    for (let w = 0; w < 5; w++) {
      const wx = -1.72 + w * 0.86;
      const wheelParts: Mesh[] = [];

      const rim = MeshBuilder.CreateCylinder(
        `wheel-rim-${tank.id}-${side}-${w}`,
        { diameter: 0.62, height: 0.56, tessellation: 16 },
        scene
      );
      rim.rotation.x = Math.PI / 2;
      wheelParts.push(rim);

      const hub = MeshBuilder.CreateCylinder(
        `wheel-hub-${tank.id}-${side}-${w}`,
        { diameter: 0.36, height: 0.62, tessellation: 12 },
        scene
      );
      hub.rotation.x = Math.PI / 2;
      wheelParts.push(hub);

      const cap = MeshBuilder.CreateCylinder(
        `wheel-cap-${tank.id}-${side}-${w}`,
        { diameter: 0.16, height: 0.68, tessellation: 8 },
        scene
      );
      cap.rotation.x = Math.PI / 2;
      wheelParts.push(cap);

      const wheel = Mesh.MergeMeshes(wheelParts, true, true, undefined, false, false)!;
      wheel.name = `wheel-${tank.id}-${side}-${w}`;
      wheel.parent = chassis;
      wheel.position.set(wx, 0.38, zCenter);
      wheel.material = darkSteelMat;
      wheels.push(wheel);
      registerShadow(wheel);
    }

    // Stepped ballistic side skirts with vertical panel ribs
    const skirtProfile: Array<[number, number]> = [
      [-2.48, 0.64],
      [-2.18, 0.56],
      [2.22, 0.56],
      [2.46, 0.72],
      [2.42, 1.12],
      [-2.44, 1.14],
    ];
    const skirt = extrudeSideProfile(`skirt-${tank.id}-${side}`, skirtProfile, skirtThickness, scene);
    skirt.position.set(0, 0, side * 1.56);
    hullParts.push(skirt);

    // Vertical skirt hinge/panel seam ribs
    for (let rx = -1.8; rx <= 1.8; rx += 0.9) {
      const rib = MeshBuilder.CreateBox(
        `skirt-rib-${tank.id}-${side}-${rx}`,
        { width: 0.06, height: 0.5, depth: skirtThickness + 0.03 },
        scene
      );
      rib.position.set(rx, 0.85, side * 1.56);
      steelParts.push(rib);
    }

    // Heavy Reactive ERA Armor Blocks (angled composite tiles when upgraded)
    if (tank.upgrades.armorLevel > 0) {
      for (let b = -1.55; b <= 1.55; b += 0.78) {
        const era = MeshBuilder.CreateBox(
          `era-${tank.id}-${side}-${b}`,
          { width: 0.66, height: 0.36, depth: 0.14 + tank.upgrades.armorLevel * 0.025 },
          scene
        );
        era.position.set(b, 0.88, side * (1.66 + tank.upgrades.armorLevel * 0.03));
        era.rotation.x = side * 0.08;
        accentParts.push(era);
      }
    }
  }

  mergeGroup(hullParts, `hull-merged-${tank.id}`, hullMat, chassis, registerShadow);
  mergeGroup(steelParts, `steel-merged-${tank.id}`, darkSteelMat, chassis, registerShadow);
  mergeGroup(trackParts, `track-merged-${tank.id}`, trackMat, chassis, registerShadow);
  if (accentParts.length > 0) {
    mergeGroup(accentParts, `chassis-accent-${tank.id}`, accentMat, chassis, registerShadow);
  }

  // ── 3. Sculpted Composite Turret Assembly ──
  const turret = new TransformNode(`turret-${tank.id}`, scene);
  turret.parent = chassis;
  turret.position.set(0.1, 1.34, 0);

  const tHullParts: Mesh[] = [];
  const tSteelParts: Mesh[] = [];
  const tAccentParts: Mesh[] = [];

  // Turret ring race collar
  const turretRing = MeshBuilder.CreateCylinder(
    `turret-ring-${tank.id}`,
    { diameter: 2.28, height: 0.14, tessellation: 20 },
    scene
  );
  turretRing.position.set(-0.08, 0.06, 0);
  tSteelParts.push(turretRing);

  // Core sculpted turret body (sloped front-to-back roof + overhanging rear bustle)
  const turretCore = extrudeSideProfile(
    `turret-core-${tank.id}`,
    [
      [-1.78, 0.18],
      [-1.88, 0.35],
      [-1.72, 0.74],
      [-0.4, 0.8],
      [0.62, 0.74],
      [1.08, 0.44],
      [0.92, 0.1],
      [-1.12, 0.1],
    ],
    1.78,
    scene
  );
  tHullParts.push(turretCore);

  // Angled composite wedge cheeks flanking the gun mantlet
  for (const side of [-1, 1]) {
    const cheek = extrudeSideProfile(
      `turret-cheek-${tank.id}-${side}`,
      [
        [-0.45, 0.12],
        [0.95, 0.12],
        [1.34, 0.38],
        [0.75, 0.72],
        [-0.45, 0.74],
      ],
      0.72,
      scene
    );
    cheek.position.set(0, 0, side * 0.72);
    cheek.rotation.y = side * -0.32;
    tHullParts.push(cheek);

    // 4-tube angled Smoke Grenade Discharger Rack
    const launcherBase = MeshBuilder.CreateBox(
      `smoke-rack-${tank.id}-${side}`,
      { width: 0.24, height: 0.14, depth: 0.18 },
      scene
    );
    launcherBase.position.set(0.32, 0.42, side * 1.08);
    tSteelParts.push(launcherBase);

    for (let t = 0; t < 4; t++) {
      const tube = MeshBuilder.CreateCylinder(
        `smoke-tube-${tank.id}-${side}-${t}`,
        { diameter: 0.085, height: 0.28, tessellation: 8 },
        scene
      );
      tube.position.set(0.36 + (t % 2) * 0.06, 0.48 + Math.floor(t / 2) * 0.08, side * 1.14);
      tube.rotation.z = -0.68;
      tube.rotation.x = side * 0.28;
      tSteelParts.push(tube);
    }

    // Turret side stowage basket rail
    const rail = MeshBuilder.CreateBox(
      `turret-rail-${tank.id}-${side}`,
      { width: 1.55, height: 0.05, depth: 0.05 },
      scene
    );
    rail.position.set(-0.98, 0.56, side * 0.96);
    tSteelParts.push(rail);
  }

  // Rear stowage bustle rack + rolled tarp bedroll
  const bustleRack = MeshBuilder.CreateBox(
    `bustle-rack-${tank.id}`,
    { width: 0.42, height: 0.34, depth: 1.56 },
    scene
  );
  bustleRack.position.set(-1.96, 0.46, 0);
  tSteelParts.push(bustleRack);

  const bedroll = MeshBuilder.CreateCylinder(
    `bedroll-${tank.id}`,
    { diameter: 0.28, height: 1.18, tessellation: 10 },
    scene
  );
  bedroll.position.set(-1.98, 0.68, 0);
  bedroll.rotation.x = Math.PI / 2;
  tAccentParts.push(bedroll);

  // Gunner Primary Sight (GPS) armored housing with coated optical glass window
  const gpsBox = MeshBuilder.CreateBox(
    `gps-box-${tank.id}`,
    { width: 0.44, height: 0.28, depth: 0.4 },
    scene
  );
  gpsBox.position.set(0.44, 0.86, -0.44);
  tHullParts.push(gpsBox);

  const gpsGlass = MeshBuilder.CreateBox(
    `gps-glass-${tank.id}`,
    { width: 0.06, height: 0.18, depth: 0.28 },
    scene
  );
  gpsGlass.position.set(0.65, 0.86, -0.44);
  opticsParts.push(gpsGlass);

  // Commander's Cupola + 6 vision blocks + pintle-mounted heavy MG
  const cupolaRing = MeshBuilder.CreateCylinder(
    `cupola-ring-${tank.id}`,
    { diameterTop: 0.66, diameterBottom: 0.74, height: 0.22, tessellation: 14 },
    scene
  );
  cupolaRing.position.set(-0.36, 0.86, 0.42);
  tAccentParts.push(cupolaRing);

  const hatchLid = MeshBuilder.CreateCylinder(
    `cupola-lid-${tank.id}`,
    { diameter: 0.54, height: 0.08, tessellation: 14 },
    scene
  );
  hatchLid.position.set(-0.36, 0.99, 0.42);
  tHullParts.push(hatchLid);

  const periscopeRing = MeshBuilder.CreateCylinder(
    `cupola-glass-${tank.id}`,
    { diameter: 0.67, height: 0.08, tessellation: 12 },
    scene
  );
  periscopeRing.position.set(-0.36, 0.9, 0.42);
  opticsParts.push(periscopeRing);

  // Pintle-mounted 12.7mm Commander MG
  const mgMount = MeshBuilder.CreateBox(
    `mg-receiver-${tank.id}`,
    { width: 0.44, height: 0.12, depth: 0.12 },
    scene
  );
  mgMount.position.set(-0.18, 1.12, 0.52);
  tSteelParts.push(mgMount);

  const mgBarrel = MeshBuilder.CreateCylinder(
    `mg-barrel-${tank.id}`,
    { diameter: 0.045, height: 0.68, tessellation: 8 },
    scene
  );
  mgBarrel.rotation.z = -Math.PI / 2;
  mgBarrel.position.set(0.32, 1.13, 0.52);
  tSteelParts.push(mgBarrel);

  const mgAmmo = MeshBuilder.CreateBox(
    `mg-ammo-${tank.id}`,
    { width: 0.2, height: 0.16, depth: 0.12 },
    scene
  );
  mgAmmo.position.set(-0.2, 1.1, 0.64);
  tAccentParts.push(mgAmmo);

  // Whip communications antenna with armored spring base
  const antBase = MeshBuilder.CreateCylinder(
    `ant-base-${tank.id}`,
    { diameter: 0.12, height: 0.24, tessellation: 8 },
    scene
  );
  antBase.position.set(-1.58, 0.84, -0.58);
  tSteelParts.push(antBase);

  const antenna = MeshBuilder.CreateCylinder(
    `antenna-${tank.id}`,
    { diameterTop: 0.018, diameterBottom: 0.045, height: 1.85, tessellation: 6 },
    scene
  );
  antenna.position.set(-1.62, 1.78, -0.58);
  antenna.rotation.z = 0.04;
  tSteelParts.push(antenna);

  mergeGroup(tHullParts, `turret-hull-${tank.id}`, hullMat, turret, registerShadow);
  mergeGroup(tSteelParts, `turret-steel-${tank.id}`, darkSteelMat, turret, registerShadow);
  mergeGroup(tAccentParts, `turret-accent-${tank.id}`, accentMat, turret, registerShadow);
  mergeGroup(opticsParts, `optics-merged-${tank.id}`, opticsGlassMat, turret, () => {});
  // Move driver optic back to chassis while keeping shared glass merge clean
  // (re-create small driver optic on chassis directly so turret rotation doesn't carry it)
  const chassisDriverOptic = MeshBuilder.CreateBox(
    `driver-optic-chassis-${tank.id}`,
    { width: 0.12, height: 0.08, depth: 0.26 },
    scene
  );
  chassisDriverOptic.parent = chassis;
  chassisDriverOptic.position.set(1.82, 1.24, 0);
  chassisDriverOptic.rotation.z = -0.15;
  chassisDriverOptic.material = opticsGlassMat;

  // ── 4. Articulated Cannon Mantlet, Rifled Barrel, Thermal Sleeve, Bore Evacuator & Slotted Muzzle Brake ──
  const barrelPivot = new TransformNode(`barrel-pivot-${tank.id}`, scene);
  barrelPivot.parent = turret;
  barrelPivot.position.set(1.05, 0.36, 0);

  const mantletParts: Mesh[] = [];
  const mantletShield = MeshBuilder.CreateBox(
    `mantlet-${tank.id}`,
    { width: 0.56, height: 0.44, depth: 0.64 },
    scene
  );
  mantletShield.position.set(0.08, 0, 0);
  mantletParts.push(mantletShield);

  const trunnion = MeshBuilder.CreateCylinder(
    `mantlet-drum-${tank.id}`,
    { diameter: 0.42, height: 0.72, tessellation: 14 },
    scene
  );
  trunnion.rotation.x = Math.PI / 2;
  trunnion.position.set(0.08, 0, 0);
  mantletParts.push(trunnion);
  mergeGroup(mantletParts, `mantlet-merged-${tank.id}`, darkSteelMat, barrelPivot, registerShadow);

  // Keep barrelMesh.position.x = 1.6 initially so `babylonScene.ts` recoil (`1.6 - rig.recoilOffset`) works identically
  const barrelLen = 2.95 + tank.upgrades.barrelLevel * 0.24;
  const barrelMesh = MeshBuilder.CreateCylinder(
    `barrel-${tank.id}`,
    { diameterTop: 0.19, diameterBottom: 0.26, height: barrelLen, tessellation: 16 },
    scene
  );
  barrelMesh.parent = barrelPivot;
  barrelMesh.rotation.z = -Math.PI / 2;
  barrelMesh.position.set(1.6, 0, 0);
  barrelMesh.material = hullMat;
  registerShadow(barrelMesh);

  // Barrel details attached as children of `barrelMesh` (where +Y = muzzle direction)
  const sleeveDetails: Mesh[] = [];

  // Breech collar inside mantlet (prevents visual gap on deep recoil)
  const breechCollar = MeshBuilder.CreateCylinder(
    `breech-collar-${tank.id}`,
    { diameter: 0.31, height: 0.72, tessellation: 14 },
    scene
  );
  breechCollar.position.set(0, -barrelLen * 0.42, 0);
  sleeveDetails.push(breechCollar);

  // Stepped thermal shroud clamping rings
  for (const ry of [-0.55, 0.28, 0.75]) {
    const collar = MeshBuilder.CreateCylinder(
      `thermal-collar-${tank.id}-${ry}`,
      { diameter: 0.27, height: 0.09, tessellation: 14 },
      scene
    );
    collar.position.set(0, ry, 0);
    sleeveDetails.push(collar);
  }

  // Bore evacuator / fume extractor drum with retaining bands
  const boreEvacuator = MeshBuilder.CreateCylinder(
    `evacuator-${tank.id}`,
    { diameter: 0.35, height: 0.56, tessellation: 16 },
    scene
  );
  boreEvacuator.position.set(0, -0.14, 0);
  sleeveDetails.push(boreEvacuator);

  // Slotted Dual-Baffle Muzzle Brake
  const muzzleCore = MeshBuilder.CreateCylinder(
    `muzzle-core-${tank.id}`,
    { diameter: 0.24, height: 0.44, tessellation: 12 },
    scene
  );
  muzzleCore.position.set(0, barrelLen * 0.5 + 0.08, 0);
  sleeveDetails.push(muzzleCore);

  for (const by of [0.02, 0.16, 0.28]) {
    const baffle = MeshBuilder.CreateBox(
      `muzzle-baffle-${tank.id}-${by}`,
      { width: 0.3, height: 0.075, depth: 0.38 },
      scene
    );
    baffle.position.set(0, barrelLen * 0.5 + by, 0);
    sleeveDetails.push(baffle);
  }

  mergeGroup(sleeveDetails, `barrel-steel-details-${tank.id}`, darkSteelMat, barrelMesh, registerShadow);

  // Subtle recessed dark bore interior disc at barrel tip
  const boreHoleMat = new StandardMaterial(`bore-hole-${tank.id}`, scene);
  boreHoleMat.diffuseColor = new Color3(0.03, 0.03, 0.03);
  boreHoleMat.specularColor = Color3.Black();
  const boreTip = MeshBuilder.CreateCylinder(
    `bore-tip-${tank.id}`,
    { diameter: 0.14, height: 0.04, tessellation: 12 },
    scene
  );
  boreTip.parent = barrelMesh;
  boreTip.position.set(0, barrelLen * 0.5 + 0.31, 0);
  boreTip.material = boreHoleMat;

  // Ground tactical ring indicating active turn
  const selectionRing = MeshBuilder.CreateTorus(
    `ring-${tank.id}`,
    { diameter: 6.0, thickness: 0.13, tessellation: 40 },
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

  // Preserve unused rubberRimMat clean disposal or attach to spare tires? Dispose unused so no orphan mats
  rubberRimMat.dispose();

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
  const newMaps = createTankLiveryPBRMaps(livery, scene, 8);
  rig.hullMaterial.albedoTexture?.dispose();
  rig.hullMaterial.bumpTexture?.dispose();
  rig.hullMaterial.metallicTexture?.dispose();
  rig.hullMaterial.albedoTexture = newMaps.albedoTex;
  rig.hullMaterial.bumpTexture = newMaps.normalTex;
  if (rig.hullMaterial.bumpTexture) rig.hullMaterial.bumpTexture.level = 0.68;
  rig.hullMaterial.metallicTexture = newMaps.ormTex;
  rig.accentMaterial.albedoColor = Color3.FromHexString(livery.accentHex);
}

/**
 * Builds a supersonic swept-wing tactical fighter-bomber aircraft for orbital air strikes
 * with bifurcated intakes, tinted bubble canopy, under-wing ordnance pylons, and twin canted tail fins.
 */
export function buildStrikeJet(scene: Scene): TransformNode {
  const root = new TransformNode('airstrike-jet', scene);
  const armorMaps = createArmorSteelPBRMaps(scene, 128, 4);

  const airframeMat = new PBRMaterial('jet-mat', scene);
  airframeMat.albedoTexture = armorMaps.albedoTex;
  airframeMat.albedoColor = new Color3(0.32, 0.36, 0.42);
  configureORM(airframeMat, armorMaps, 0.55);
  airframeMat.metallic = 0.88;
  airframeMat.roughness = 0.52;

  const darkTrimMat = new PBRMaterial('jet-trim-mat', scene);
  darkTrimMat.albedoColor = new Color3(0.14, 0.16, 0.19);
  darkTrimMat.metallic = 0.82;
  darkTrimMat.roughness = 0.34;

  const canopyMat = new PBRMaterial('jet-canopy-mat', scene);
  canopyMat.albedoColor = new Color3(0.24, 0.18, 0.06);
  canopyMat.metallic = 0.35;
  canopyMat.roughness = 0.06;
  canopyMat.clearCoat.isEnabled = true;
  canopyMat.clearCoat.intensity = 1.0;
  canopyMat.clearCoat.tintColor = new Color3(0.92, 0.72, 0.26);

  const airParts: Mesh[] = [];
  const trimParts: Mesh[] = [];

  // Tapered fuselage + nose radome
  const fuselage = MeshBuilder.CreateCylinder(
    'jet-body',
    { diameterTop: 0.28, diameterBottom: 1.05, height: 6.8, tessellation: 14 },
    scene
  );
  fuselage.rotation.z = -Math.PI / 2;
  fuselage.position.set(0.3, 0, 0);
  fuselage.scaling.set(1.25, 1, 0.76);
  airParts.push(fuselage);

  const radome = MeshBuilder.CreateCylinder(
    'jet-radome',
    { diameterTop: 0.04, diameterBottom: 0.36, height: 1.5, tessellation: 14 },
    scene
  );
  radome.rotation.z = -Math.PI / 2;
  radome.position.set(4.1, -0.02, 0);
  trimParts.push(radome);

  // Swept delta wings (extruded wing cross-section)
  for (const side of [-1, 1]) {
    const wing = extrudeSideProfile(
      `jet-wing-${side}`,
      [
        [-2.0, 0.0],
        [0.45, 0.0],
        [1.15, 0.08],
        [-1.85, 0.12],
      ],
      3.8,
      scene
    );
    wing.position.set(-0.2 + side * 0, -0.05, side * 2.25);
    wing.rotation.y = side * -0.46;
    airParts.push(wing);

    // Side jet intake duct
    const intake = MeshBuilder.CreateBox(
      `jet-intake-${side}`,
      { width: 2.8, height: 0.44, depth: 0.42 },
      scene
    );
    intake.position.set(0.65, -0.08, side * 0.68);
    airParts.push(intake);

    // Canted vertical tail stabilizer
    const fin = MeshBuilder.CreateBox(
      `jet-fin-${side}`,
      { width: 1.5, height: 1.32, depth: 0.1 },
      scene
    );
    fin.position.set(-2.5, 0.64, side * 0.62);
    fin.rotation.x = side * -0.28;
    fin.rotation.z = 0.28;
    airParts.push(fin);

    // Under-wing pylon + smart bomb
    const pylon = MeshBuilder.CreateBox(
      `jet-pylon-${side}`,
      { width: 0.85, height: 0.24, depth: 0.08 },
      scene
    );
    pylon.position.set(-0.2, -0.22, side * 1.95);
    trimParts.push(pylon);

    const bomb = MeshBuilder.CreateCylinder(
      `jet-ordnance-${side}`,
      { diameter: 0.22, height: 1.35, tessellation: 10 },
      scene
    );
    bomb.rotation.z = -Math.PI / 2;
    bomb.position.set(-0.15, -0.38, side * 1.95);
    trimParts.push(bomb);
  }

  // Afterburner nozzle ring
  const nozzle = MeshBuilder.CreateCylinder(
    'jet-nozzle',
    { diameterTop: 0.72, diameterBottom: 0.86, height: 0.75, tessellation: 14 },
    scene
  );
  nozzle.rotation.z = -Math.PI / 2;
  nozzle.position.set(-3.35, 0, 0);
  trimParts.push(nozzle);

  const mergedBody = Mesh.MergeMeshes(airParts, true, true, undefined, false, false)!;
  mergedBody.parent = root;
  mergedBody.material = airframeMat;

  const mergedTrim = Mesh.MergeMeshes(trimParts, true, true, undefined, false, false)!;
  mergedTrim.parent = root;
  mergedTrim.material = darkTrimMat;

  // Tinted bubble canopy
  const canopy = MeshBuilder.CreateSphere(
    'jet-canopy',
    { diameter: 0.72, segments: 12 },
    scene
  );
  canopy.parent = root;
  canopy.position.set(1.75, 0.36, 0);
  canopy.scaling.set(2.4, 0.68, 0.68);
  canopy.material = canopyMat;

  // Glowing afterburner plume cone
  const burnerMat = new StandardMaterial('jet-burner', scene);
  burnerMat.emissiveColor = new Color3(1.0, 0.62, 0.18);
  burnerMat.disableLighting = true;
  const burner = MeshBuilder.CreateCylinder(
    'jet-flame',
    { diameterTop: 0.06, diameterBottom: 0.56, height: 1.85, tessellation: 12 },
    scene
  );
  burner.parent = root;
  burner.rotation.z = Math.PI / 2;
  burner.position.set(-4.55, 0, 0);
  burner.material = burnerMat;

  root.scaling.setAll(1.48);
  root.setEnabled(false);
  return root;
}
