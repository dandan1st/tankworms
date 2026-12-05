import {
  Color3,
  Mesh,
  MeshBuilder,
  PBRMaterial,
  Scene,
  ShadowGenerator,
  Texture,
  TransformNode,
  VertexBuffer,
} from '@babylonjs/core';
import {
  createArmorSteelPBRMaps,
  createBurlapPBRMaps,
  createConcretePBRMaps,
  createWoodCratePBRMaps,
  type PBRMapBundle,
} from './graphics/procedural/ProceduralPBRTextures';
import type { ProceduralTextureFactory } from './graphics/procedural/ProceduralTextureFactory';
import type { NatureMaterials } from './nature/NatureMaterials';
import { buildDetailedRockMesh } from './nature/ShrubGenerator';
import { buildProceduralTreeRig, type ProceduralTreeSpecies } from './nature/TreeGenerator';
import type { CoverObject, LevelConfig } from './types';
import type { BiomeKind } from './world/WorldState';

export type TreeKind = 'pine' | 'spruce' | 'fir' | 'broadleaf' | 'bush' | 'dead' | 'log';
export type RockKind = 'small' | 'medium' | 'boulder' | 'outcrop' | 'cliff' | 'sandstone' | 'snowrock';

const coverMaterialCache = new WeakMap<Scene, Map<string, PBRMaterial>>();
const coverBundleCache = new WeakMap<
  Scene,
  { concrete: PBRMapBundle; burlap: PBRMapBundle; wood: PBRMapBundle; steel: PBRMapBundle }
>();

function getSharedCoverMaterial(
  scene: Scene,
  key: string,
  create: () => PBRMaterial
): PBRMaterial {
  let map = coverMaterialCache.get(scene);
  if (!map) {
    map = new Map<string, PBRMaterial>();
    coverMaterialCache.set(scene, map);
  }
  const existing = map.get(key);
  if (existing && scene.materials.includes(existing)) {
    return existing;
  }
  const created = create();
  map.set(key, created);
  return created;
}

function getCoverBundles(
  scene: Scene,
  textureFactory?: ProceduralTextureFactory | null
) {
  if (textureFactory) {
    return {
      concrete: textureFactory.getConcretePBRMaps(),
      burlap: textureFactory.getBurlapPBRMaps(),
      wood: textureFactory.getWoodCratePBRMaps(),
      steel: textureFactory.getArmorSteelPBRMaps(),
    };
  }
  let cached = coverBundleCache.get(scene);
  if (!cached) {
    cached = {
      concrete: createConcretePBRMaps(scene, 256, 4),
      burlap: createBurlapPBRMaps(scene, 256, 4),
      wood: createWoodCratePBRMaps(scene, 256, 4),
      steel: createArmorSteelPBRMaps(scene, 256, 4),
    };
    coverBundleCache.set(scene, cached);
  }
  return cached;
}

function applyPBRBundle(
  mat: PBRMaterial,
  bundle: PBRMapBundle,
  normalLevel: number,
  metallic: number,
  roughness: number
) {
  mat.albedoTexture = bundle.albedoTex;
  mat.bumpTexture = bundle.normalTex;
  if (mat.bumpTexture) mat.bumpTexture.level = normalLevel;
  mat.metallicTexture = bundle.ormTex;
  mat.useRoughnessFromMetallicTextureGreen = true;
  mat.useMetallnessFromMetallicTextureBlue = true;
  mat.useAmbientOcclusionFromMetallicTextureRed = true;
  mat.useRoughnessFromMetallicTextureAlpha = false;
  mat.metallic = metallic;
  mat.roughness = roughness;
}

function seededRand(seed: number, idx: number): number {
  const x = Math.sin(seed * 19.31 + idx * 91.73) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Sculpts an organic, gravity-slumped burlap sandbag with pinched tied ends
 * and central seam ridge rather than an unconvincing squashed sphere.
 */
function buildSculptedSandbag(name: string, seed: number, scene: Scene): Mesh {
  const bag = MeshBuilder.CreateSphere(
    name,
    { diameter: 1.0, segments: 10 },
    scene
  );
  // Sculpt sphere into a heavy, gravity-slumped pillowed burlap sack with pinched tied ends
  const pos = bag.getVerticesData(VertexBuffer.PositionKind);
  if (pos) {
    for (let i = 0; i < pos.length; i += 3) {
      let x = pos[i] * 0.94;
      let y = pos[i + 1] * 0.44;
      let z = pos[i + 2] * 1.32;

      const nz = Math.max(-1, Math.min(1, z / 0.66));
      const ny = Math.max(-1, Math.min(1, y / 0.22));
      const nx = Math.max(-1, Math.min(1, x / 0.47));

      // Broad rectangular pillow shoulders + pinched tied sack ends
      const shoulder = 1.0 + (1 - Math.abs(ny)) * 0.16 * (1 - Math.pow(Math.abs(nz), 2.5));
      const endPinch = 1.0 - Math.pow(Math.abs(nz), 2.2) * 0.48;
      // Flatten underside cleanly onto course below + add gentle center sag
      const bottomFlat = ny < 0 ? 0.68 : 1.0;
      const seamRidge = Math.abs(nz) > 0.7 ? Math.exp(-ny * ny * 18) * 0.04 : 0;
      const sag = Math.cos(nz * 1.35) * 0.035;
      const wrinkle =
        Math.sin(z * 11 + seed) * 0.016 + Math.cos(x * 9 - seed * 0.7) * 0.014;

      x = x * shoulder * endPinch + wrinkle * (1 - Math.abs(nx) * 0.2);
      y = y * bottomFlat * (1 - Math.pow(Math.abs(nz), 2.8) * 0.3) + sag + seamRidge;
      z = z * (0.98 + (1 - Math.abs(ny)) * 0.06);

      pos[i] = x;
      pos[i + 1] = y;
      pos[i + 2] = z;
    }
    bag.updateVerticesData(VertexBuffer.PositionKind, pos);
    bag.createNormals(false);
  }
  return bag;
}

export function buildCoverRigCustom(
  cover: CoverObject,
  level: LevelConfig,
  scene: Scene,
  shadowGenerator: ShadowGenerator | null,
  concreteTex: Texture,
  natureMaterials?: NatureMaterials,
  woodCrateTex?: Texture | null,
  textureFactory?: ProceduralTextureFactory | null
) {
  const root = new TransformNode(`cover-root-${cover.id}`, scene);
  root.position.set(cover.x, cover.y, cover.z);
  root.rotation.y = cover.rotationY;
  root.scaling.setAll(cover.scale);

  const meshes: Mesh[] = [];
  let crownNode: TransformNode | null = null;
  const isStaticCover = cover.kind !== 'tree';
  const register = (m: Mesh) => {
    m.receiveShadows = true;
    shadowGenerator?.addShadowCaster(m);
    if (isStaticCover) {
      m.computeWorldMatrix(true);
      m.freezeWorldMatrix();
    }
    meshes.push(m);
  };

  const bundles = getCoverBundles(scene, textureFactory);

  if (cover.kind === 'bunker') {
    const concreteMat = getSharedCoverMaterial(scene, `bunker-pbr-${level.biome}`, () => {
      const m = new PBRMaterial(`bunker-mat-${level.biome}`, scene);
      applyPBRBundle(m, bundles.concrete, 0.85, 0.04, 0.94);
      if (!bundles.concrete.albedoTex && concreteTex) m.albedoTexture = concreteTex;
      m.albedoColor =
        level.biome === 'sand'
          ? new Color3(0.92, 0.84, 0.72)
          : level.biome === 'snow'
            ? new Color3(0.88, 0.92, 0.96)
            : new Color3(0.78, 0.79, 0.77);
      return m;
    });

    const steelMat = getSharedCoverMaterial(scene, 'bunker-steel-pbr', () => {
      const m = new PBRMaterial('bunker-steel-mat', scene);
      applyPBRBundle(m, bundles.steel, 0.78, 0.88, 0.84);
      m.albedoColor = new Color3(0.32, 0.28, 0.26); // weathered oxidized steel
      return m;
    });

    const interiorMat = getSharedCoverMaterial(scene, 'bunker-interior-dark', () => {
      const m = new PBRMaterial('bunker-interior-mat', scene);
      m.albedoColor = new Color3(0.03, 0.03, 0.035);
      m.metallic = 0.05;
      m.roughness = 0.96;
      return m;
    });

    const concreteParts: Mesh[] = [];
    const steelParts: Mesh[] = [];

    // Stepped octagonal concrete apron foundation
    const plinth = MeshBuilder.CreateCylinder(
      `bunker-plinth-${cover.id}`,
      { diameterTop: 5.05, diameterBottom: 5.55, height: 0.34, tessellation: 8 },
      scene
    );
    plinth.position.y = 0.17;
    plinth.rotation.y = Math.PI / 8;
    concreteParts.push(plinth);

    // Lower casemate bunker skirt walls (up to firing slit sill)
    const lowerWall = MeshBuilder.CreateCylinder(
      `bunker-lower-${cover.id}`,
      { diameterTop: 4.55, diameterBottom: 4.95, height: 1.05, tessellation: 8 },
      scene
    );
    lowerWall.position.y = 0.84;
    lowerWall.rotation.y = Math.PI / 8;
    concreteParts.push(lowerWall);

    // 4 Corner reinforced structural concrete pillars flanking the embrasure slits
    for (const ang of [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75]) {
      const pillar = MeshBuilder.CreateBox(
        `bunker-pillar-${cover.id}-${ang}`,
        { width: 0.95, height: 0.95, depth: 0.95 },
        scene
      );
      pillar.position.set(Math.cos(ang) * 1.85, 1.72, Math.sin(ang) * 1.85);
      pillar.rotation.y = ang;
      concreteParts.push(pillar);
    }

    // Thick overhanging reinforced blast roof slab + chamfered upper turret cap
    const roofOverhang = MeshBuilder.CreateCylinder(
      `bunker-roof-lip-${cover.id}`,
      { diameterTop: 4.65, diameterBottom: 5.2, height: 0.4, tessellation: 8 },
      scene
    );
    roofOverhang.position.y = 2.28;
    roofOverhang.rotation.y = Math.PI / 8;
    concreteParts.push(roofOverhang);

    const roofCrown = MeshBuilder.CreateCylinder(
      `bunker-roof-cap-${cover.id}`,
      { diameterTop: 3.35, diameterBottom: 4.65, height: 0.68, tessellation: 8 },
      scene
    );
    roofCrown.position.y = 2.78;
    roofCrown.rotation.y = Math.PI / 8;
    concreteParts.push(roofCrown);

    // Recessed dark shadow core visible through embrasure firing slits
    const core = MeshBuilder.CreateCylinder(
      `bunker-core-${cover.id}`,
      { diameter: 3.1, height: 0.88, tessellation: 8 },
      scene
    );
    core.parent = root;
    core.position.y = 1.7;
    core.material = interiorMat;
    register(core);

    // Steel I-beam embrasure lintels, vent stack with rain cap, and blast door frame
    for (const side of [-1, 1]) {
      const lintel = MeshBuilder.CreateBox(
        `bunker-lintel-${cover.id}-${side}`,
        { width: 0.24, height: 0.14, depth: 2.35 },
        scene
      );
      lintel.position.set(side * 2.18, 2.02, 0);
      steelParts.push(lintel);

      const sillBar = MeshBuilder.CreateBox(
        `bunker-sill-${cover.id}-${side}`,
        { width: 0.18, height: 0.1, depth: 2.25 },
        scene
      );
      sillBar.position.set(side * 2.18, 1.38, 0);
      steelParts.push(sillBar);
    }

    const ventPipe = MeshBuilder.CreateCylinder(
      `bunker-vent-${cover.id}`,
      { diameter: 0.26, height: 0.65, tessellation: 10 },
      scene
    );
    ventPipe.position.set(-0.85, 3.32, 0.65);
    steelParts.push(ventPipe);

    const ventCap = MeshBuilder.CreateCylinder(
      `bunker-ventcap-${cover.id}`,
      { diameterTop: 0.12, diameterBottom: 0.44, height: 0.14, tessellation: 10 },
      scene
    );
    ventCap.position.set(-0.85, 3.7, 0.65);
    steelParts.push(ventCap);

    // Rear heavy steel armored blast door (human-scale ~1.78m H x 0.96m W resting on plinth)
    const door = MeshBuilder.CreateBox(
      `bunker-door-${cover.id}`,
      { width: 0.96, height: 1.78, depth: 0.18 },
      scene
    );
    door.position.set(0, 1.22, -2.18);
    steelParts.push(door);

    const mergedConcrete = Mesh.MergeMeshes(concreteParts, true, true, undefined, false, false)!;
    mergedConcrete.name = `bunker-concrete-${cover.id}`;
    mergedConcrete.parent = root;
    mergedConcrete.material = concreteMat;
    register(mergedConcrete);

    const mergedSteel = Mesh.MergeMeshes(steelParts, true, true, undefined, false, false)!;
    mergedSteel.name = `bunker-steel-${cover.id}`;
    mergedSteel.parent = root;
    mergedSteel.material = steelMat;
    register(mergedSteel);
  } else if (cover.kind === 'sandbags') {
    const bagMat = getSharedCoverMaterial(scene, `sandbags-pbr-${level.biome}`, () => {
      const m = new PBRMaterial(`bag-mat-${level.biome}`, scene);
      applyPBRBundle(m, bundles.burlap, 0.9, 0.02, 0.96);
      m.albedoColor =
        level.biome === 'snow'
          ? new Color3(0.84, 0.87, 0.88)
          : level.biome === 'sand'
            ? new Color3(0.95, 0.88, 0.72)
            : new Color3(0.86, 0.79, 0.66);
      return m;
    });

    const numId = parseInt(cover.id.replace(/\D/g, '') || '1', 10);
    const bagParts: Mesh[] = [];

    // 4-course staggered brick-bond overlapping sandbag barricade (~0.68x0.24x0.95m real sandbags, ~1.0m tall parapet)
    const courses = [
      { y: 0.13, zs: [-1.56, -0.78, 0.0, 0.78, 1.56], xOff: 0.0 },
      { y: 0.36, zs: [-1.17, -0.39, 0.39, 1.17], xOff: 0.05 },
      { y: 0.59, zs: [-0.78, 0.0, 0.78], xOff: -0.02 },
      { y: 0.82, zs: [-0.39, 0.39], xOff: 0.03 },
    ];

    let idx = 0;
    for (const course of courses) {
      for (const zPos of course.zs) {
        const r1 = seededRand(level.seed + numId, idx * 7 + 1);
        const r2 = seededRand(level.seed + numId, idx * 7 + 2);
        const r3 = seededRand(level.seed + numId, idx * 7 + 3);
        const bag = buildSculptedSandbag(
          `bag-${cover.id}-${idx}`,
          level.seed + numId + idx,
          scene
        );
        bag.position.set(
          course.xOff + (r1 - 0.5) * 0.09,
          course.y + (r2 - 0.5) * 0.025,
          zPos + (r3 - 0.5) * 0.06
        );
        bag.rotation.set((r1 - 0.5) * 0.08, (r2 - 0.5) * 0.16, (r3 - 0.5) * 0.06);
        bag.scaling.set(0.74 + r1 * 0.1, 0.72 + r2 * 0.1, 0.72 + r3 * 0.1);
        bagParts.push(bag);
        idx++;
      }
    }

    // Cross-stacked end buttress sandbags for authentic curved defensive parapet feel
    for (const endSide of [-1, 1]) {
      for (let tier = 0; tier < 2; tier++) {
        const buttress = buildSculptedSandbag(
          `bag-end-${cover.id}-${endSide}-${tier}`,
          level.seed + numId + endSide * 19 + tier * 7,
          scene
        );
        buttress.position.set(-0.3 - tier * 0.04, 0.13 + tier * 0.23, endSide * (1.88 - tier * 0.12));
        buttress.rotation.y = endSide * 0.82;
        buttress.scaling.set(0.74, 0.74, 0.74);
        bagParts.push(buttress);
      }
    }

    const mergedWall = Mesh.MergeMeshes(bagParts, true, true, undefined, false, false)!;
    mergedWall.name = `sandbag-wall-${cover.id}`;
    mergedWall.parent = root;
    mergedWall.material = bagMat;
    register(mergedWall);
  } else if (cover.kind === 'crate') {
    // Real-world military ordnance crate (~1.23m W x 1.08m H x 1.29m D)
    root.scaling.setAll(cover.scale * 0.58);
    const woodMat = getSharedCoverMaterial(scene, 'crate-wood-pbr', () => {
      const m = new PBRMaterial('crate-mat-shared', scene);
      applyPBRBundle(m, bundles.wood, 0.78, 0.04, 0.88);
      if (!bundles.wood.albedoTex && woodCrateTex) m.albedoTexture = woodCrateTex;
      m.albedoColor = new Color3(0.92, 0.84, 0.72);
      return m;
    });

    const cornerSteelMat = getSharedCoverMaterial(scene, 'crate-steel-pbr', () => {
      const m = new PBRMaterial('crate-steel-shared', scene);
      applyPBRBundle(m, bundles.steel, 0.65, 0.88, 0.75);
      m.albedoColor = new Color3(0.28, 0.3, 0.32);
      return m;
    });

    const bandMat = getSharedCoverMaterial(scene, 'crate-band-pbr', () => {
      const m = new PBRMaterial('crate-band-shared', scene);
      applyPBRBundle(m, bundles.steel, 0.55, 0.78, 0.62);
      m.albedoColor = new Color3(0.86, 0.58, 0.16);
      return m;
    });

    const woodParts: Mesh[] = [];
    const steelParts: Mesh[] = [];
    const bandParts: Mesh[] = [];

    // Inner recessed wood core
    const innerBox = MeshBuilder.CreateBox(
      `crate-core-${cover.id}`,
      { width: 1.94, height: 1.76, depth: 2.04 },
      scene
    );
    innerBox.position.y = 0.94;
    woodParts.push(innerBox);

    // Raised perimeter timber frame rails (top, bottom, and 4 vertical corner posts)
    for (const py of [0.13, 1.78]) {
      const rim = MeshBuilder.CreateBox(
        `crate-rim-${cover.id}-${py}`,
        { width: 2.12, height: 0.18, depth: 2.22 },
        scene
      );
      rim.position.y = py;
      woodParts.push(rim);
    }
    for (const sx of [-0.95, 0.95]) {
      for (const sz of [-1.0, 1.0]) {
        const post = MeshBuilder.CreateBox(
          `crate-post-${cover.id}-${sx}-${sz}`,
          { width: 0.22, height: 1.84, depth: 0.22 },
          scene
        );
        post.position.set(sx, 0.95, sz);
        woodParts.push(post);

        // Heavy steel L-brackets at top and bottom corners
        for (const cy of [0.14, 1.76]) {
          const bracket = MeshBuilder.CreateBox(
            `crate-bracket-${cover.id}-${sx}-${sz}-${cy}`,
            { width: 0.26, height: 0.24, depth: 0.26 },
            scene
          );
          bracket.position.set(sx, cy, sz);
          steelParts.push(bracket);
        }
      }
    }

    // Diagonal structural wood bracing planks on front/back/sides
    for (const side of [-1, 1]) {
      const diagZ = MeshBuilder.CreateBox(
        `crate-diagz-${cover.id}-${side}`,
        { width: 1.9, height: 0.16, depth: 0.08 },
        scene
      );
      diagZ.position.set(0, 0.95, side * 1.04);
      diagZ.rotation.z = side * 0.68;
      woodParts.push(diagZ);

      const diagX = MeshBuilder.CreateBox(
        `crate-diagx-${cover.id}-${side}`,
        { width: 0.08, height: 0.16, depth: 2.0 },
        scene
      );
      diagX.position.set(side * 0.99, 0.95, 0);
      diagX.rotation.x = side * 0.68;
      woodParts.push(diagX);

      // Carry handles & latch hasp
      const handle = MeshBuilder.CreateBox(
        `crate-handle-${cover.id}-${side}`,
        { width: 0.44, height: 0.08, depth: 0.1 },
        scene
      );
      handle.position.set(0, 1.12, side * 1.09);
      steelParts.push(handle);
    }

    // Twin metallic ordnance strapping bands around crate girth
    for (const bx of [-0.54, 0.54]) {
      const strap = MeshBuilder.CreateBox(
        `crate-strap-${cover.id}-${bx}`,
        { width: 0.1, height: 1.92, depth: 2.26 },
        scene
      );
      strap.position.set(bx, 0.95, 0);
      bandParts.push(strap);
    }

    const mergedWood = Mesh.MergeMeshes(woodParts, true, true, undefined, false, false)!;
    mergedWood.name = `crate-wood-${cover.id}`;
    mergedWood.parent = root;
    mergedWood.material = woodMat;
    register(mergedWood);

    const mergedSteel = Mesh.MergeMeshes(steelParts, true, true, undefined, false, false)!;
    mergedSteel.name = `crate-steel-${cover.id}`;
    mergedSteel.parent = root;
    mergedSteel.material = cornerSteelMat;
    register(mergedSteel);

    const mergedBands = Mesh.MergeMeshes(bandParts, true, true, undefined, false, false)!;
    mergedBands.name = `crate-bands-${cover.id}`;
    mergedBands.parent = root;
    mergedBands.material = bandMat;
    register(mergedBands);
  } else if (cover.kind === 'tree' && natureMaterials) {
    const numId = parseInt(cover.id.replace(/\D/g, '') || '1', 10);
    const species: ProceduralTreeSpecies =
      level.biome === 'sand'
        ? 'broadleaf'
        : level.biome === 'snow'
          ? numId % 3 === 0
            ? 'fir'
            : 'spruce'
          : numId % 4 === 0
            ? 'broadleaf'
            : numId % 2 === 0
              ? 'pine'
              : 'fir';
    const treeRig = buildProceduralTreeRig(
      species,
      level.biome,
      level.seed,
      numId,
      scene,
      shadowGenerator,
      natureMaterials
    );
    treeRig.root.parent = root;
    treeRig.root.position.set(0, -0.08, 0);
    crownNode = treeRig.crownNode;
    meshes.push(...treeRig.meshes);
  } else if (cover.kind === 'rock' && natureMaterials) {
    const numId = parseInt(cover.id.replace(/\D/g, '') || '1', 10);
    const rockMesh = buildDetailedRockMesh(
      level.biome === 'sand' ? 'sandstoneSlab' : 'cliffOutcrop',
      level.biome,
      level.seed,
      numId,
      scene,
      natureMaterials,
      shadowGenerator
    );
    rockMesh.parent = root;
    rockMesh.position.y = level.biome === 'sand' ? 0.2 : 1.05;
    rockMesh.computeWorldMatrix(true);
    rockMesh.freezeWorldMatrix();
    meshes.push(rockMesh);
  } else {
    const fallbackMat = getSharedCoverMaterial(scene, `fallback-${level.biome}`, () => {
      const m = new PBRMaterial(`fallback-cover-mat-${level.biome}`, scene);
      applyPBRBundle(m, bundles.concrete, 0.75, 0.04, 0.9);
      m.albedoColor =
        level.biome === 'sand'
          ? new Color3(0.76, 0.58, 0.4)
          : level.biome === 'snow'
            ? new Color3(0.62, 0.68, 0.76)
            : new Color3(0.45, 0.48, 0.44);
      return m;
    });
    const rock = MeshBuilder.CreateIcoSphere(
      `fallback-rock-${cover.id}`,
      { radius: 1.85, subdivisions: 2 },
      scene
    );
    rock.parent = root;
    rock.position.y = 1.05;
    rock.material = fallbackMat;
    register(rock);
  }

  return {
    id: cover.id,
    root,
    crownNode,
    meshes,
    kind: cover.kind,
    baseRotY: cover.rotationY,
    swayPhase: (cover.x * 0.37 + cover.z * 0.21) % (Math.PI * 2),
  };
}

export type BiomeType = BiomeKind;
