import {
  Color3,
  Mesh,
  MeshBuilder,
  PBRMaterial,
  Scene,
  ShadowGenerator,
  Texture,
  TransformNode,
} from '@babylonjs/core';
import type { NatureMaterials } from './nature/NatureMaterials';
import { buildDetailedRockMesh } from './nature/ShrubGenerator';
import { buildProceduralTreeRig, type ProceduralTreeSpecies } from './nature/TreeGenerator';
import type { BiomeType } from './proceduralSky';
import type { CoverObject, LevelConfig } from './types';

export type TreeKind = 'pine' | 'spruce' | 'fir' | 'broadleaf' | 'bush' | 'dead' | 'log';
export type RockKind = 'small' | 'medium' | 'boulder' | 'outcrop' | 'cliff' | 'sandstone' | 'snowrock';

function seededRandom(seed: number, index: number): number {
  const x = Math.sin(seed * 12.9898 + index * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

const coverMaterialCache = new WeakMap<Scene, Map<string, PBRMaterial>>();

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

export function buildCoverRigCustom(
  cover: CoverObject,
  level: LevelConfig,
  scene: Scene,
  shadowGenerator: ShadowGenerator | null,
  concreteTex: Texture,
  natureMaterials?: NatureMaterials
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

  if (cover.kind === 'bunker') {
    const mat = getSharedCoverMaterial(scene, `bunker-${level.biome}`, () => {
      const m = new PBRMaterial(`bunker-mat-${level.biome}`, scene);
      m.albedoTexture = concreteTex;
      m.albedoColor =
        level.biome === 'sand'
          ? new Color3(0.86, 0.79, 0.68)
          : level.biome === 'snow'
            ? new Color3(0.84, 0.88, 0.92)
            : new Color3(0.74, 0.75, 0.73);
      m.metallic = 0.08;
      m.roughness = 0.86;
      return m;
    });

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
    const bagMat = getSharedCoverMaterial(scene, `sandbags-${level.biome}`, () => {
      const m = new PBRMaterial(`bag-mat-${level.biome}`, scene);
      m.albedoColor =
        level.biome === 'snow' ? new Color3(0.68, 0.72, 0.74) : new Color3(0.66, 0.58, 0.42);
      m.metallic = 0.02;
      m.roughness = 0.94;
      return m;
    });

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
    const woodMat = getSharedCoverMaterial(scene, 'crate-wood', () => {
      const m = new PBRMaterial('crate-mat-shared', scene);
      m.albedoColor = new Color3(0.42, 0.35, 0.24);
      m.metallic = 0.15;
      m.roughness = 0.78;
      return m;
    });

    const box = MeshBuilder.CreateBox(
      `crate-${cover.id}`,
      { width: 2.1, height: 1.9, depth: 2.2 },
      scene
    );
    box.parent = root;
    box.position.y = 0.95;
    box.material = woodMat;
    register(box);

    const bandMat = getSharedCoverMaterial(scene, 'crate-band', () => {
      const m = new PBRMaterial('crate-band-shared', scene);
      m.albedoColor = new Color3(0.85, 0.56, 0.14);
      m.metallic = 0.5;
      m.roughness = 0.45;
      return m;
    });
    const band = MeshBuilder.CreateBox(
      `crate-band-${cover.id}`,
      { width: 2.16, height: 0.24, depth: 2.26 },
      scene
    );
    band.parent = root;
    band.position.y = 1.15;
    band.material = bandMat;
    register(band);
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
    // Lightweight fallback if called without NatureMaterials
    const fallbackMat = getSharedCoverMaterial(scene, `fallback-${level.biome}`, () => {
      const m = new PBRMaterial(`fallback-cover-mat-${level.biome}`, scene);
      m.albedoTexture = concreteTex;
      m.albedoColor =
        level.biome === 'sand'
          ? new Color3(0.76, 0.58, 0.4)
          : level.biome === 'snow'
            ? new Color3(0.62, 0.68, 0.76)
            : new Color3(0.45, 0.48, 0.44);
      m.roughness = 0.88;
      return m;
    });
    const rock = MeshBuilder.CreatePolyhedron(`fallback-rock-${cover.id}`, { type: 1, size: 2.2 }, scene);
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

export function buildGroundVegetationScatter(
  level: LevelConfig,
  sampleHeight: (x: number, z: number) => number,
  scene: Scene
): TransformNode {
  const root = new TransformNode(`vegetation-scatter-${level.id}`, scene);
  const grassMat = new PBRMaterial(`scatter-grass-${level.id}`, scene);
  grassMat.albedoColor =
    level.biome === 'snow'
      ? new Color3(0.58, 0.68, 0.76)
      : level.biome === 'sand'
        ? new Color3(0.62, 0.54, 0.35)
        : new Color3(0.22, 0.45, 0.22);
  grassMat.roughness = 0.95;

  const count = 60;
  for (let i = 0; i < count; i++) {
    const rx = (seededRandom(level.seed, i * 11 + 1) - 0.5) * (level.width - 15);
    const rz = (seededRandom(level.seed, i * 11 + 2) - 0.5) * (level.depth - 15);
    if (Math.abs(rz) < 5 || Math.abs(Math.abs(rx) - 46) < 8 || Math.abs(Math.abs(rx) - 68) < 8) {
      continue;
    }
    const ry = sampleHeight(rx, rz);
    if (ry < level.waterLevel + 0.4) continue;

    const tuft = MeshBuilder.CreateCylinder(
      `tuft-${i}`,
      { diameterTop: 0.01, diameterBottom: 0.55, height: 0.65, tessellation: 5 },
      scene
    );
    tuft.parent = root;
    tuft.position.set(rx, ry + 0.3, rz);
    tuft.scaling.setAll(0.6 + seededRandom(level.seed, i) * 0.7);
    tuft.isPickable = false;
    tuft.material = grassMat;
  }
  return root;
}

export type { BiomeType };
