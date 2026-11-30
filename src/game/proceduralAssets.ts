import {
  Color3,
  Mesh,
  MeshBuilder,
  PBRMaterial,
  Scene,
  ShadowGenerator,
  Texture,
  TransformNode,
  Vector3,
} from '@babylonjs/core';
import type { BiomeType } from './proceduralSky';
import type { CoverObject, LevelConfig } from './types';

export type TreeKind = 'pine' | 'spruce' | 'fir' | 'broadleaf' | 'bush' | 'dead' | 'log';
export type RockKind = 'small' | 'medium' | 'boulder' | 'outcrop' | 'cliff' | 'sandstone' | 'snowrock';

function seededRandom(seed: number, index: number): number {
  const x = Math.sin(seed * 12.9898 + index * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

export function buildProceduralTree(
  kind: TreeKind,
  biome: BiomeType,
  seed: number,
  index: number,
  scene: Scene,
  shadowGenerator: ShadowGenerator | null
): TransformNode {
  const root = new TransformNode(`proc-tree-${seed}-${index}`, scene);
  const r1 = seededRandom(seed, index * 7 + 1);
  const r2 = seededRandom(seed, index * 7 + 2);
  const r3 = seededRandom(seed, index * 7 + 3);

  const registerShadow = (m: Mesh) => {
    m.receiveShadows = true;
    shadowGenerator?.addShadowCaster(m);
  };

  if (kind === 'log') {
    const logMat = new PBRMaterial(`log-mat-${seed}-${index}`, scene);
    logMat.albedoColor = new Color3(0.28, 0.22, 0.16);
    logMat.roughness = 0.92;
    logMat.metallic = 0.04;

    const log = MeshBuilder.CreateCylinder(
      `log-${seed}-${index}`,
      { diameterTop: 0.55, diameterBottom: 0.68, height: 3.8, tessellation: 8 },
      scene
    );
    log.parent = root;
    log.rotation.z = Math.PI / 2 + (r1 - 0.5) * 0.4;
    log.rotation.y = r2 * Math.PI * 2;
    log.position.y = 0.35;
    log.material = logMat;
    registerShadow(log);

    if (biome === 'snow') {
      const snowMat = new PBRMaterial(`log-snow-${seed}-${index}`, scene);
      snowMat.albedoColor = new Color3(0.9, 0.94, 0.98);
      snowMat.roughness = 0.6;
      const snowCap = MeshBuilder.CreateBox(
        `log-snow-${seed}-${index}`,
        { width: 3.6, height: 0.22, depth: 0.7 },
        scene
      );
      snowCap.parent = log;
      snowCap.position.y = 0.34;
      snowCap.material = snowMat;
    }
    return root;
  }

  const trunkMat = new PBRMaterial(`trunk-mat-${seed}-${index}`, scene);
  trunkMat.albedoColor =
    biome === 'snow'
      ? new Color3(0.24, 0.22, 0.2)
      : biome === 'sand'
        ? new Color3(0.42, 0.35, 0.26)
        : new Color3(0.32, 0.24, 0.18);
  trunkMat.roughness = 0.88;
  trunkMat.metallic = 0.02;

  const trunkHeight = kind === 'bush' ? 0.6 : kind === 'dead' ? 4.5 : 4.2 + r1 * 2.2;
  const trunk = MeshBuilder.CreateCylinder(
    `trunk-${seed}-${index}`,
    {
      diameterTop: kind === 'dead' ? 0.2 : 0.32,
      diameterBottom: kind === 'dead' ? 0.55 : 0.65 + r2 * 0.25,
      height: trunkHeight,
      tessellation: 8,
    },
    scene
  );
  trunk.parent = root;
  trunk.position.y = trunkHeight * 0.5;
  trunk.rotation.x = (r3 - 0.5) * 0.18;
  trunk.rotation.z = (r1 - 0.5) * 0.18;
  trunk.material = trunkMat;
  registerShadow(trunk);

  if (kind === 'dead') {
    for (let b = 0; b < 4; b++) {
      const brR = seededRandom(seed, index * 19 + b);
      const branch = MeshBuilder.CreateCylinder(
        `dead-branch-${seed}-${index}-${b}`,
        { diameterTop: 0.08, diameterBottom: 0.22, height: 2.2, tessellation: 6 },
        scene
      );
      branch.parent = root;
      branch.position.set(0, trunkHeight * (0.5 + b * 0.12), 0);
      branch.rotation.z = (brR - 0.5) * 1.5;
      branch.rotation.y = (b / 4) * Math.PI * 2 + brR;
      branch.material = trunkMat;
      registerShadow(branch);
    }
    return root;
  }

  const foliageMat = new PBRMaterial(`foliage-mat-${seed}-${index}`, scene);
  if (biome === 'snow') {
    foliageMat.albedoColor = new Color3(0.16, 0.3, 0.24);
  } else if (biome === 'sand') {
    foliageMat.albedoColor = new Color3(0.34, 0.46, 0.22);
  } else {
    foliageMat.albedoColor =
      kind === 'broadleaf'
        ? new Color3(0.18, 0.42, 0.2)
        : new Color3(0.12, 0.32, 0.18);
  }
  foliageMat.roughness = 0.82;
  foliageMat.metallic = 0.04;

  const snowMat = new PBRMaterial(`foliage-snow-${seed}-${index}`, scene);
  snowMat.albedoColor = new Color3(0.88, 0.93, 0.98);
  snowMat.roughness = 0.62;

  if (kind === 'broadleaf' || kind === 'bush') {
    const clusterCount = kind === 'bush' ? 4 : 7;
    for (let c = 0; c < clusterCount; c++) {
      const cr = seededRandom(seed, index * 31 + c);
      const size = (kind === 'bush' ? 1.2 : 1.8) + cr * 0.9;
      const sphere = MeshBuilder.CreateSphere(
        `leaf-cluster-${seed}-${index}-${c}`,
        { diameter: size, segments: 8 },
        scene
      );
      sphere.parent = root;
      const angle = (c / clusterCount) * Math.PI * 2 + cr;
      const dist = kind === 'bush' ? 0.4 + cr * 0.5 : 0.8 + cr * 0.8;
      sphere.position.set(
        Math.cos(angle) * dist,
        trunkHeight * (kind === 'bush' ? 0.7 : 0.75) + (cr - 0.5) * 0.8,
        Math.sin(angle) * dist
      );
      sphere.scaling.set(1.0 + cr * 0.3, 0.75 + cr * 0.2, 1.0 + cr * 0.3);
      sphere.material = biome === 'snow' && c % 2 === 0 ? snowMat : foliageMat;
      registerShadow(sphere);
    }
  } else {
    const tierCount = kind === 'pine' ? 6 : kind === 'spruce' ? 8 : 5;
    for (let t = 0; t < tierCount; t++) {
      const tr = seededRandom(seed, index * 41 + t);
      const tierProgress = t / tierCount;
      const diameter = (4.8 * (1 - tierProgress * 0.78)) * (0.8 + tr * 0.4);
      const height = 1.1 + tr * 0.4;

      const cone = MeshBuilder.CreateCylinder(
        `conifer-tier-${seed}-${index}-${t}`,
        { diameterTop: 0.15, diameterBottom: diameter, height, tessellation: 8 },
        scene
      );
      cone.parent = root;
      const yPos = trunkHeight * 0.35 + tierProgress * (trunkHeight * 0.68);
      cone.position.set((tr - 0.5) * 0.3, yPos, (seededRandom(seed, index * 17 + t) - 0.5) * 0.3);
      cone.rotation.z = (tr - 0.5) * 0.25;
      cone.rotation.x = (seededRandom(seed, index * 23 + t) - 0.5) * 0.25;
      cone.material = biome === 'snow' && t >= tierCount - 2 ? snowMat : foliageMat;
      registerShadow(cone);
    }
  }

  return root;
}

export function buildProceduralRock(
  kind: RockKind,
  biome: BiomeType,
  seed: number,
  index: number,
  scene: Scene,
  shadowGenerator: ShadowGenerator | null,
  concreteTex?: Texture
): Mesh {
  const r1 = seededRandom(seed, index * 13 + 1);
  const r2 = seededRandom(seed, index * 13 + 2);
  const r3 = seededRandom(seed, index * 13 + 3);

  const rockMat = new PBRMaterial(`rock-mat-${seed}-${index}`, scene);
  if (concreteTex) {
    rockMat.albedoTexture = concreteTex;
  }
  rockMat.albedoColor =
    biome === 'sand'
      ? new Color3(0.78, 0.58, 0.4)
      : biome === 'snow'
        ? new Color3(0.62, 0.68, 0.76)
        : new Color3(0.48, 0.5, 0.48);
  rockMat.roughness = 0.88;
  rockMat.metallic = 0.06;

  const size =
    kind === 'small'
      ? 0.7
      : kind === 'medium'
        ? 1.5
        : kind === 'boulder'
          ? 2.6
          : kind === 'outcrop'
            ? 3.8
            : 5.2;

  const rock = MeshBuilder.CreatePolyhedron(
    `proc-rock-${seed}-${index}`,
    { type: kind === 'cliff' ? 2 : 1, size },
    scene
  );
  rock.scaling.set(
    1.0 + r1 * 0.5,
    (kind === 'outcrop' || kind === 'cliff' ? 1.4 : 0.7) + r2 * 0.4,
    1.0 + r3 * 0.5
  );
  rock.rotation.set(r1 * Math.PI, r2 * Math.PI * 2, r3 * Math.PI * 0.5);
  rock.material = rockMat;
  rock.receiveShadows = true;
  shadowGenerator?.addShadowCaster(rock);

  return rock;
}

export function buildCoverRigCustom(
  cover: CoverObject,
  level: LevelConfig,
  scene: Scene,
  shadowGenerator: ShadowGenerator | null,
  concreteTex: Texture
) {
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
    const treeKind: TreeKind =
      level.biome === 'sand' ? 'broadleaf' : level.biome === 'snow' ? 'spruce' : 'pine';
    const treeRoot = buildProceduralTree(treeKind, level.biome, level.seed, parseInt(cover.id.replace(/\D/g, '') || '1'), scene, shadowGenerator);
    treeRoot.parent = root;
    treeRoot.position.set(0, 0, 0);
  } else {
    const rockKind: RockKind = level.biome === 'sand' ? 'sandstone' : level.biome === 'snow' ? 'snowrock' : 'boulder';
    const rockMesh = buildProceduralRock(rockKind, level.biome, level.seed, parseInt(cover.id.replace(/\D/g, '') || '1'), scene, shadowGenerator, concreteTex);
    rockMesh.parent = root;
    rockMesh.position.y = 1.05;
    meshes.push(rockMesh);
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

  const count = 120;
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
