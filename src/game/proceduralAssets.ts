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
import type { CoverObject, LevelConfig } from './types';
import type { BiomeKind } from './world/WorldState';

export type TreeKind = 'pine' | 'spruce' | 'fir' | 'broadleaf' | 'bush' | 'dead' | 'log';
export type RockKind = 'small' | 'medium' | 'boulder' | 'outcrop' | 'cliff' | 'sandstone' | 'snowrock';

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
  natureMaterials?: NatureMaterials,
  woodCrateTex?: Texture | null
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
      { diameterTop: 3.6, diameterBottom: 4.9, height: 1.15, tessellation: 8 },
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
        const bag = MeshBuilder.CreateSphere(
          `bag-${cover.id}-${row}-${col}`,
          { diameter: 1.0, segments: 6 },
          scene
        );
        bag.parent = root;
        bag.scaling.set(0.95, 0.48, 1.28);
        bag.position.set(
          (row % 2) * 0.22 - 0.1,
          0.25 + row * 0.42,
          col * 1.15
        );
        bag.material = bagMat;
        register(bag);
      }
    }
  } else if (cover.kind === 'crate') {
    const woodMat = getSharedCoverMaterial(scene, 'crate-wood', () => {
      const m = new PBRMaterial('crate-mat-shared', scene);
      if (woodCrateTex) {
        m.albedoTexture = woodCrateTex;
      }
      m.albedoColor = woodCrateTex ? new Color3(0.75, 0.65, 0.5) : new Color3(0.42, 0.35, 0.24);
      m.metallic = 0.12;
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
