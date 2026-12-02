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
 * Applies multi-harmonic deterministic organic deformation to a mesh's vertices
 * so foliage boughs and bark limbs have rich, rounded natural silhouettes.
 */
function deformOrganicMesh(
  mesh: Mesh,
  seed: number,
  amplitude: number,
  verticalAmpScale = 0.55
): void {
  const pos = mesh.getVerticesData(VertexBuffer.PositionKind);
  if (!pos) return;
  for (let i = 0; i < pos.length; i += 3) {
    const vx = pos[i];
    const vy = pos[i + 1];
    const vz = pos[i + 2];
    const n1 =
      Math.sin(vx * 3.1 + vy * 2.7 + seed * 1.3) *
      Math.cos(vz * 3.4 - vy * 2.1 + seed * 0.7);
    const n2 = Math.sin(vx * 6.3 - vz * 5.7 + seed * 2.1) * 0.35;
    const n = n1 + n2;
    const scale = 1 + n * amplitude;
    pos[i] = vx * scale;
    pos[i + 1] = vy * (1 + n * amplitude * verticalAmpScale);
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
      { diameterTop: 0.46, diameterBottom: 0.68, height: 4.3, tessellation: 10 },
      scene
    );
    log.rotation.z = Math.PI / 2 + (r1 - 0.5) * 0.14;
    log.rotation.y = r2 * Math.PI;
    log.position.y = 0.28;
    deformOrganicMesh(log, seed + index, 0.08, 0.75);
    parts.push(log);
    return { parts, trunkHeight: 0.6 };
  }

  const isDead = species === 'dead';
  const isBroadleaf = species === 'broadleaf';
  const trunkHeight = isDead ? 4.5 : isBroadleaf ? 3.9 + r1 * 0.95 : 5.2 + r1 * 1.65;

  // Root flare buttresses anchored into soil
  const rootCount = isBroadleaf ? 4 : 3;
  for (let rt = 0; rt < rootCount; rt++) {
    const rr = seededRandom(seed, index * 29 + rt);
    const az = (rt / rootCount) * Math.PI * 2 + rr * 0.65;
    const buttress = MeshBuilder.CreateCylinder(
      `root-flare-${seed}-${index}-${rt}`,
      {
        diameterTop: 0.16,
        diameterBottom: isBroadleaf ? 0.44 : 0.36,
        height: 1.05 + rr * 0.35,
        tessellation: 7,
      },
      scene
    );
    buttress.position.set(Math.cos(az) * 0.24, 0.34, Math.sin(az) * 0.24);
    Quaternion.RotationYawPitchRoll(-az, 0, -0.48).toEulerAnglesToRef(buttress.rotation);
    parts.push(buttress);
  }

  // Lower tapered trunk segment (rounded 11-sided)
  const lowerH = trunkHeight * 0.42;
  const lower = MeshBuilder.CreateCylinder(
    `trunk-low-${seed}-${index}`,
    {
      diameterTop: isBroadleaf ? 0.52 : 0.42,
      diameterBottom: isBroadleaf ? 0.84 : 0.72,
      height: lowerH,
      tessellation: 11,
    },
    scene
  );
  lower.position.y = lowerH * 0.5;
  lower.rotation.x = (r1 - 0.5) * 0.1;
  lower.rotation.z = (r2 - 0.5) * 0.1;
  parts.push(lower);

  // Mid curved trunk segment (rounded 10-sided)
  const midH = trunkHeight * 0.36;
  const midOffX = Math.sin(lower.rotation.z) * -lowerH * 0.44;
  const midOffZ = Math.sin(lower.rotation.x) * lowerH * 0.44;
  const mid = MeshBuilder.CreateCylinder(
    `trunk-mid-${seed}-${index}`,
    {
      diameterTop: isBroadleaf ? 0.34 : 0.26,
      diameterBottom: isBroadleaf ? 0.52 : 0.42,
      height: midH,
      tessellation: 10,
    },
    scene
  );
  mid.position.set(midOffX, lowerH * 0.9 + midH * 0.46, midOffZ);
  mid.rotation.x = lower.rotation.x * 0.6 + (r2 - 0.5) * 0.14;
  mid.rotation.z = lower.rotation.z * 0.6 - (r1 - 0.5) * 0.14;
  parts.push(mid);

  // Upper tapered leader segment (rounded 9-sided)
  const upperH = trunkHeight * 0.34;
  const upper = MeshBuilder.CreateCylinder(
    `trunk-up-${seed}-${index}`,
    {
      diameterTop: isDead ? 0.08 : isBroadleaf ? 0.18 : 0.1,
      diameterBottom: isBroadleaf ? 0.34 : 0.26,
      height: upperH,
      tessellation: 9,
    },
    scene
  );
  upper.position.set(
    midOffX + Math.sin(mid.rotation.z) * -midH * 0.42,
    lowerH * 0.9 + midH * 0.86 + upperH * 0.42,
    midOffZ + Math.sin(mid.rotation.x) * midH * 0.42
  );
  upper.rotation.x = mid.rotation.x * 0.5 + (r1 - 0.5) * 0.14;
  upper.rotation.z = mid.rotation.z * 0.5 + (r2 - 0.5) * 0.14;
  parts.push(upper);

  // Tapered primary & curved secondary structural branches
  const limbCount = isBroadleaf ? 5 : isDead ? 5 : 4;
  for (let b = 0; b < limbCount; b++) {
    const br = seededRandom(seed, index * 31 + b);
    const limbLen = isBroadleaf ? 1.8 + br * 0.85 : isDead ? 1.65 + br * 0.9 : 1.1 + br * 0.45;
    const angle = (b / limbCount) * Math.PI * 2 + br * 0.78;
    const mountY = trunkHeight * (isBroadleaf ? 0.55 + b * 0.065 : 0.42 + b * 0.11);
    const tilt = isBroadleaf ? 0.68 + br * 0.26 : isDead ? 0.8 + br * 0.42 : 1.02;

    const limb = MeshBuilder.CreateCylinder(
      `limb-${seed}-${index}-${b}`,
      {
        diameterTop: 0.1,
        diameterBottom: isBroadleaf ? 0.24 : 0.16,
        height: limbLen,
        tessellation: 7,
      },
      scene
    );
    const endX = Math.cos(angle) * (limbLen * 0.45);
    const endY = mountY + Math.cos(tilt) * (limbLen * 0.45);
    const endZ = Math.sin(angle) * (limbLen * 0.45);
    limb.position.set(endX * 0.8, mountY + Math.cos(tilt) * (limbLen * 0.35), endZ * 0.8);
    Quaternion.RotationYawPitchRoll(-angle, 0, -tilt).toEulerAnglesToRef(limb.rotation);
    parts.push(limb);

    // Secondary forked twig extending upward/outward on broadleaf & dead snags
    if (isBroadleaf || isDead) {
      const twigLen = limbLen * 0.62;
      const twig = MeshBuilder.CreateCylinder(
        `twig-${seed}-${index}-${b}`,
        {
          diameterTop: 0.04,
          diameterBottom: 0.1,
          height: twigLen,
          tessellation: 6,
        },
        scene
      );
      const twigAz = angle + (br > 0.5 ? 0.42 : -0.42);
      const twigTilt = Math.max(0.32, tilt - 0.28);
      twig.position.set(
        endX * 1.45 + Math.cos(twigAz) * twigLen * 0.28,
        endY + 0.18 + Math.cos(twigTilt) * twigLen * 0.28,
        endZ * 1.45 + Math.sin(twigAz) * twigLen * 0.28
      );
      Quaternion.RotationYawPitchRoll(-twigAz, 0, -twigTilt).toEulerAnglesToRef(twig.rotation);
      parts.push(twig);
    }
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
    // Rich 8-lobe sculpted asymmetrical broadleaf canopy (rounded IcoSphere subdivisions)
    const clusters: Array<{ x: number; y: number; z: number; sx: number; sy: number; sz: number }> = [
      { x: 0, y: trunkHeight * 0.96, z: 0, sx: 2.35, sy: 1.55, sz: 2.25 },
      { x: 1.18, y: trunkHeight * 0.82, z: 0.56, sx: 1.72, sy: 1.24, sz: 1.65 },
      { x: -1.14, y: trunkHeight * 0.85, z: -0.48, sx: 1.82, sy: 1.32, sz: 1.68 },
      { x: 0.26, y: trunkHeight * 0.78, z: -1.06, sx: 1.62, sy: 1.18, sz: 1.58 },
      { x: -0.36, y: trunkHeight * 0.88, z: 1.06, sx: 1.58, sy: 1.2, sz: 1.55 },
      { x: 0.45, y: trunkHeight * 1.12, z: -0.18, sx: 1.45, sy: 1.15, sz: 1.42 },
      { x: -0.58, y: trunkHeight * 1.06, z: 0.35, sx: 1.32, sy: 1.08, sz: 1.3 },
      { x: 0.86, y: trunkHeight * 0.95, z: -0.78, sx: 1.25, sy: 1.02, sz: 1.25 },
    ];

    for (let c = 0; c < clusters.length; c++) {
      const cl = clusters[c];
      const cr = seededRandom(seed, index * 47 + c);
      const bough = MeshBuilder.CreateIcoSphere(
        `broadleaf-cluster-${seed}-${index}-${c}`,
        { radius: 0.82, subdivisions: 2 },
        scene
      );
      bough.position.set(cl.x + (cr - 0.5) * 0.28, cl.y + (cr - 0.5) * 0.24, cl.z);
      bough.scaling.set(cl.sx, cl.sy, cl.sz);
      bough.rotation.y = cr * Math.PI * 2;
      deformOrganicMesh(bough, seed + c * 11, 0.14);
      foliageParts.push(bough);

      if (c === 0 || c === 5 || c === 6) {
        const cap = MeshBuilder.CreateIcoSphere(
          `broadleaf-snow-${seed}-${index}-${c}`,
          { radius: 0.72, subdivisions: 2 },
          scene
        );
        cap.position.set(bough.position.x, bough.position.y + cl.sy * 0.42, bough.position.z);
        cap.scaling.set(cl.sx * 0.88, cl.sy * 0.34, cl.sz * 0.88);
        deformOrganicMesh(cap, seed + c * 17, 0.11);
        snowParts.push(cap);
      }
    }
    return { foliageParts, snowParts };
  }

  // Coniferous trees (pine, spruce, fir):
  // Sculpted, rounded IcoSphere bough tiers in staggered radial whorls
  const tierCount = species === 'spruce' ? 6 : 5;
  for (let t = 0; t < tierCount; t++) {
    const tierFrac = t / Math.max(1, tierCount - 1);
    const tierY = trunkHeight * (0.34 + tierFrac * 0.58);
    const tierRadius = (species === 'pine' ? 2.15 : 1.9) * (1 - tierFrac * 0.68);
    const boughsInTier = t === tierCount - 1 ? 3 : 4;

    for (let b = 0; b < boughsInTier; b++) {
      const br = seededRandom(seed, index * 61 + t * 13 + b);
      const az = (b / boughsInTier) * Math.PI * 2 + t * 0.82 + (br - 0.5) * 0.45;
      const reach = tierRadius * (0.52 + br * 0.32);

      const bough = MeshBuilder.CreateIcoSphere(
        `conifer-bough-${seed}-${index}-${t}-${b}`,
        { radius: 0.76, subdivisions: 2 },
        scene
      );
      bough.position.set(
        Math.cos(az) * reach,
        tierY - reach * 0.18 + (br - 0.5) * 0.2,
        Math.sin(az) * reach
      );
      bough.scaling.set(
        0.92 + tierRadius * 0.46,
        0.46 + (1 - tierFrac) * 0.22,
        0.82 + tierRadius * 0.36
      );
      Quaternion.RotationYawPitchRoll(
        -az,
        0,
        species === 'spruce' ? -0.34 : -0.18
      ).toEulerAnglesToRef(bough.rotation);
      deformOrganicMesh(bough, seed + t * 19 + b, 0.15);
      foliageParts.push(bough);

      if (t >= 1 && b % 2 === 0) {
        const cap = MeshBuilder.CreateIcoSphere(
          `conifer-snow-${seed}-${index}-${t}-${b}`,
          { radius: 0.64, subdivisions: 2 },
          scene
        );
        cap.position.set(bough.position.x, bough.position.y + 0.22, bough.position.z);
        cap.scaling.set(
          bough.scaling.x * 0.85,
          bough.scaling.y * 0.36,
          bough.scaling.z * 0.85
        );
        cap.rotation.copyFrom(bough.rotation);
        deformOrganicMesh(cap, seed + t * 29 + b, 0.1);
        snowParts.push(cap);
      }
    }
  }

  // Rounded conifer spire crown tip
  const tip = MeshBuilder.CreateIcoSphere(
    `conifer-tip-${seed}-${index}`,
    { radius: 0.68, subdivisions: 2 },
    scene
  );
  tip.position.set(0.04, trunkHeight + 0.36, -0.03);
  tip.scaling.set(0.74, 1.38, 0.74);
  deformOrganicMesh(tip, seed + index * 3, 0.12);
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
 * with rounded branching trunks, root flare buttresses, and lush layered bough crowns.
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
