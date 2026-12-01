import {
  Mesh,
  MeshBuilder,
  Quaternion,
  Scene,
  ShadowGenerator,
  TransformNode,
  VertexBuffer,
} from '@babylonjs/core';
import type { BiomeKind } from '../world/WorldState';
import type { NatureMaterials } from './NatureMaterials';

export type ProceduralTreeSpecies =
  | 'pine'
  | 'spruce'
  | 'fir'
  | 'broadleaf'
  | 'dead'
  | 'log';

export interface TreeTemplateSet {
  species: ProceduralTreeSpecies;
  trunkMesh: Mesh;
  crownMesh: Mesh | null;
  snowMesh: Mesh | null;
}

function seededRandom(seed: number, index: number): number {
  const x = Math.sin(seed * 12.9898 + index * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Applies subtle deterministic organic deformation to a mesh's vertices in-place
 * so foliage boughs and bark limbs have natural silhouettes instead of rigid primitives.
 */
function deformOrganicMesh(mesh: Mesh, seed: number, amplitude: number): void {
  const pos = mesh.getVerticesData(VertexBuffer.PositionKind);
  if (!pos) return;
  for (let i = 0; i < pos.length; i += 3) {
    const vx = pos[i];
    const vy = pos[i + 1];
    const vz = pos[i + 2];
    const n =
      Math.sin(vx * 3.1 + vy * 2.7 + seed * 1.3) *
      Math.cos(vz * 3.4 - vy * 2.1 + seed * 0.7);
    const scale = 1 + n * amplitude;
    pos[i] = vx * scale;
    pos[i + 1] = vy * (1 + n * amplitude * 0.55);
    pos[i + 2] = vz * scale;
  }
  mesh.updateVerticesData(VertexBuffer.PositionKind, pos);
  mesh.createNormals(false);
}

function buildTrunkParts(
  species: ProceduralTreeSpecies,
  seed: number,
  index: number,
  scene: Scene
): { parts: Mesh[]; trunkHeight: number } {
  const r1 = seededRandom(seed, index * 17 + 1);
  const r2 = seededRandom(seed, index * 17 + 2);
  const parts: Mesh[] = [];

  if (species === 'log') {
    const log = MeshBuilder.CreateCylinder(
      `tree-log-${seed}-${index}`,
      { diameterTop: 0.48, diameterBottom: 0.66, height: 4.1, tessellation: 7 },
      scene
    );
    log.rotation.z = Math.PI / 2 + (r1 - 0.5) * 0.14;
    log.rotation.y = r2 * Math.PI;
    log.position.y = 0.28;
    deformOrganicMesh(log, seed + index, 0.08);
    parts.push(log);
    return { parts, trunkHeight: 0.6 };
  }

  const isDead = species === 'dead';
  const isBroadleaf = species === 'broadleaf';
  const trunkHeight = isDead ? 4.4 : isBroadleaf ? 3.8 + r1 * 0.9 : 5.0 + r1 * 1.6;

  // Lower root-flared trunk segment
  const lowerH = trunkHeight * 0.54;
  const lower = MeshBuilder.CreateCylinder(
    `trunk-low-${seed}-${index}`,
    {
      diameterTop: isBroadleaf ? 0.44 : 0.34,
      diameterBottom: isBroadleaf ? 0.78 : 0.66,
      height: lowerH,
      tessellation: 7,
    },
    scene
  );
  lower.position.y = lowerH * 0.5;
  lower.rotation.x = (r1 - 0.5) * 0.12;
  lower.rotation.z = (r2 - 0.5) * 0.12;
  parts.push(lower);

  // Upper crooked/tapered trunk segment
  const upperH = trunkHeight * 0.52;
  const upper = MeshBuilder.CreateCylinder(
    `trunk-up-${seed}-${index}`,
    {
      diameterTop: isDead ? 0.1 : isBroadleaf ? 0.24 : 0.12,
      diameterBottom: isBroadleaf ? 0.44 : 0.34,
      height: upperH,
      tessellation: 7,
    },
    scene
  );
  upper.position.set(
    Math.sin(lower.rotation.z) * -lowerH * 0.45,
    lowerH * 0.92 + upperH * 0.46,
    Math.sin(lower.rotation.x) * lowerH * 0.45
  );
  upper.rotation.x = lower.rotation.x * 0.5 + (r2 - 0.5) * 0.16;
  upper.rotation.z = lower.rotation.z * 0.5 - (r1 - 0.5) * 0.18;
  parts.push(upper);

  // Primary angled structural limbs
  const limbCount = isBroadleaf ? 4 : isDead ? 5 : 4;
  for (let b = 0; b < limbCount; b++) {
    const br = seededRandom(seed, index * 31 + b);
    const limbLen = isBroadleaf ? 1.85 + br * 0.8 : isDead ? 1.7 + br * 0.9 : 1.15 + br * 0.5;
    const limb = MeshBuilder.CreateCylinder(
      `limb-${seed}-${index}-${b}`,
      {
        diameterTop: 0.08,
        diameterBottom: isBroadleaf ? 0.24 : 0.16,
        height: limbLen,
        tessellation: 5,
      },
      scene
    );
    const angle = (b / limbCount) * Math.PI * 2 + br * 0.85;
    const mountY = trunkHeight * (isBroadleaf ? 0.58 + b * 0.06 : 0.42 + b * 0.11);
    const tilt = isBroadleaf ? 0.72 + br * 0.28 : isDead ? 0.82 + br * 0.45 : 1.05;
    limb.position.set(
      Math.cos(angle) * (limbLen * 0.35),
      mountY + Math.cos(tilt) * (limbLen * 0.35),
      Math.sin(angle) * (limbLen * 0.35)
    );
    Quaternion.RotationYawPitchRoll(
      -angle,
      0,
      -tilt
    ).toEulerAnglesToRef(limb.rotation);
    parts.push(limb);
  }

  return { parts, trunkHeight };
}

function buildCrownParts(
  species: ProceduralTreeSpecies,
  trunkHeight: number,
  seed: number,
  index: number,
  scene: Scene
): { foliageParts: Mesh[]; snowParts: Mesh[] } {
  const foliageParts: Mesh[] = [];
  const snowParts: Mesh[] = [];

  if (species === 'dead' || species === 'log') {
    return { foliageParts, snowParts };
  }

  if (species === 'broadleaf') {
    // Multi-lobe asymmetric layered broadleaf crown (never a single sphere)
    const clusters: Array<{ x: number; y: number; z: number; sx: number; sy: number; sz: number }> = [
      { x: 0, y: trunkHeight * 0.96, z: 0, sx: 2.35, sy: 1.55, sz: 2.25 },
      { x: 1.15, y: trunkHeight * 0.82, z: 0.55, sx: 1.75, sy: 1.25, sz: 1.65 },
      { x: -1.1, y: trunkHeight * 0.85, z: -0.48, sx: 1.85, sy: 1.3, sz: 1.7 },
      { x: 0.25, y: trunkHeight * 0.78, z: -1.05, sx: 1.65, sy: 1.18, sz: 1.6 },
      { x: -0.35, y: trunkHeight * 0.88, z: 1.05, sx: 1.6, sy: 1.2, sz: 1.55 },
      { x: 0.45, y: trunkHeight * 1.12, z: -0.2, sx: 1.45, sy: 1.15, sz: 1.4 },
    ];

    for (let c = 0; c < clusters.length; c++) {
      const cl = clusters[c];
      const cr = seededRandom(seed, index * 47 + c);
      const bough = MeshBuilder.CreatePolyhedron(
        `broadleaf-cluster-${seed}-${index}-${c}`,
        { type: 1, size: 0.9 },
        scene
      );
      bough.position.set(cl.x + (cr - 0.5) * 0.3, cl.y + (cr - 0.5) * 0.25, cl.z);
      bough.scaling.set(cl.sx, cl.sy, cl.sz);
      bough.rotation.y = cr * Math.PI * 2;
      deformOrganicMesh(bough, seed + c * 11, 0.16);
      foliageParts.push(bough);

      if (c === 0 || c === 5) {
        const cap = MeshBuilder.CreatePolyhedron(
          `broadleaf-snow-${seed}-${index}-${c}`,
          { type: 1, size: 0.72 },
          scene
        );
        cap.position.set(bough.position.x, bough.position.y + cl.sy * 0.42, bough.position.z);
        cap.scaling.set(cl.sx * 0.88, cl.sy * 0.34, cl.sz * 0.88);
        deformOrganicMesh(cap, seed + c * 17, 0.14);
        snowParts.push(cap);
      }
    }
    return { foliageParts, snowParts };
  }

  // Coniferous trees (pine, spruce, fir):
  // Asymmetric radial branch bough clusters arranged in staggered tiers — NOT 3 stacked cones!
  const tierCount = species === 'spruce' ? 5 : species === 'fir' ? 4 : 4;
  for (let t = 0; t < tierCount; t++) {
    const tierFrac = t / Math.max(1, tierCount - 1);
    const tierY = trunkHeight * (0.36 + tierFrac * 0.56);
    const tierRadius = (species === 'pine' ? 2.1 : 1.85) * (1 - tierFrac * 0.68);
    const boughsInTier = t === tierCount - 1 ? 3 : 4;

    for (let b = 0; b < boughsInTier; b++) {
      const br = seededRandom(seed, index * 61 + t * 13 + b);
      const az = (b / boughsInTier) * Math.PI * 2 + t * 0.82 + (br - 0.5) * 0.45;
      const reach = tierRadius * (0.55 + br * 0.32);

      const bough = MeshBuilder.CreatePolyhedron(
        `conifer-bough-${seed}-${index}-${t}-${b}`,
        { type: 1, size: 0.85 },
        scene
      );
      bough.position.set(
        Math.cos(az) * reach,
        tierY - reach * 0.18 + (br - 0.5) * 0.22,
        Math.sin(az) * reach
      );
      bough.scaling.set(
        0.95 + tierRadius * 0.48,
        0.48 + (1 - tierFrac) * 0.25,
        0.85 + tierRadius * 0.38
      );
      Quaternion.RotationYawPitchRoll(
        -az,
        0,
        species === 'spruce' ? -0.34 : -0.18
      ).toEulerAnglesToRef(bough.rotation);
      deformOrganicMesh(bough, seed + t * 19 + b, 0.18);
      foliageParts.push(bough);

      // Snow accumulation cap on upper/outer tiers
      if (t >= 1 && b % 2 === 0) {
        const cap = MeshBuilder.CreatePolyhedron(
          `conifer-snow-${seed}-${index}-${t}-${b}`,
          { type: 1, size: 0.66 },
          scene
        );
        cap.position.set(
          bough.position.x,
          bough.position.y + 0.22,
          bough.position.z
        );
        cap.scaling.set(
          bough.scaling.x * 0.85,
          bough.scaling.y * 0.38,
          bough.scaling.z * 0.85
        );
        cap.rotation.copyFrom(bough.rotation);
        deformOrganicMesh(cap, seed + t * 29 + b, 0.12);
        snowParts.push(cap);
      }
    }
  }

  // Irregular spire crown tip
  const tip = MeshBuilder.CreatePolyhedron(
    `conifer-tip-${seed}-${index}`,
    { type: 1, size: 0.72 },
    scene
  );
  tip.position.set(0.05, trunkHeight + 0.35, -0.04);
  tip.scaling.set(0.75, 1.35, 0.75);
  deformOrganicMesh(tip, seed + index * 3, 0.15);
  foliageParts.push(tip);

  return { foliageParts, snowParts };
}

/**
 * Creates reusable merged template meshes for ThinInstance forest groves.
 */
export function createTreeTemplateSet(
  species: ProceduralTreeSpecies,
  seed: number,
  scene: Scene,
  materials: NatureMaterials
): TreeTemplateSet {
  const { parts: trunkParts, trunkHeight } = buildTrunkParts(species, seed, 1, scene);
  const { foliageParts, snowParts } = buildCrownParts(species, trunkHeight, seed, 1, scene);

  const trunkMesh =
    trunkParts.length === 1
      ? trunkParts[0]
      : Mesh.MergeMeshes(trunkParts, true, true, undefined, false, false)!;
  trunkMesh.name = `tree-tpl-trunk-${species}-${seed}`;
  trunkMesh.material = materials.barkMat;
  trunkMesh.isPickable = false;
  trunkMesh.receiveShadows = true;

  let crownMesh: Mesh | null = null;
  if (foliageParts.length > 0) {
    crownMesh =
      foliageParts.length === 1
        ? foliageParts[0]
        : Mesh.MergeMeshes(foliageParts, true, true, undefined, false, false)!;
    crownMesh.name = `tree-tpl-crown-${species}-${seed}`;
    crownMesh.material =
      species === 'broadleaf' ? materials.deciduousMat : materials.coniferMat;
    crownMesh.isPickable = false;
    crownMesh.receiveShadows = true;
  }

  let snowMesh: Mesh | null = null;
  if (snowParts.length > 0) {
    snowMesh =
      snowParts.length === 1
        ? snowParts[0]
        : Mesh.MergeMeshes(snowParts, true, true, undefined, false, false)!;
    snowMesh.name = `tree-tpl-snow-${species}-${seed}`;
    snowMesh.material = materials.snowMat;
    snowMesh.isPickable = false;
    snowMesh.receiveShadows = true;
  }

  return {
    species,
    trunkMesh,
    crownMesh,
    snowMesh,
  };
}

/**
 * Builds an articulated destructible tree rig (used by CoverObject trees in gameplay)
 * with realistic branching trunks and layered bough crowns.
 */
export function buildProceduralTreeRig(
  species: ProceduralTreeSpecies,
  biome: BiomeKind,
  seed: number,
  index: number,
  scene: Scene,
  shadowGenerator: ShadowGenerator | null,
  materials: NatureMaterials
): { root: TransformNode; crownNode: TransformNode | null; meshes: Mesh[] } {
  const root = new TransformNode(`proc-tree-rig-${seed}-${index}`, scene);
  const { parts: trunkParts, trunkHeight } = buildTrunkParts(species, seed, index, scene);
  const { foliageParts, snowParts } = buildCrownParts(species, trunkHeight, seed, index, scene);

  const meshes: Mesh[] = [];
  const register = (m: Mesh) => {
    m.receiveShadows = true;
    shadowGenerator?.addShadowCaster(m);
    meshes.push(m);
  };

  const trunkMesh =
    trunkParts.length === 1
      ? trunkParts[0]
      : Mesh.MergeMeshes(trunkParts, true, true, undefined, false, false)!;
  trunkMesh.parent = root;
  trunkMesh.material = materials.barkMat;
  register(trunkMesh);

  let crownNode: TransformNode | null = null;
  if (foliageParts.length > 0) {
    crownNode = new TransformNode(`proc-tree-crown-${seed}-${index}`, scene);
    crownNode.parent = root;

    const crownMesh =
      foliageParts.length === 1
        ? foliageParts[0]
        : Mesh.MergeMeshes(foliageParts, true, true, undefined, false, false)!;
    crownMesh.parent = crownNode;
    crownMesh.material =
      species === 'broadleaf' ? materials.deciduousMat : materials.coniferMat;
    register(crownMesh);

    if (biome === 'snow' && snowParts.length > 0) {
      const snowMesh =
        snowParts.length === 1
          ? snowParts[0]
          : Mesh.MergeMeshes(snowParts, true, true, undefined, false, false)!;
      snowMesh.parent = crownNode;
      snowMesh.material = materials.snowMat;
      register(snowMesh);
    } else {
      for (const sp of snowParts) sp.dispose();
    }
  } else {
    for (const sp of snowParts) sp.dispose();
  }

  return { root, crownNode, meshes };
}
