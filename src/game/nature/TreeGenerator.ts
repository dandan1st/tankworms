import {
  Mesh,
  MeshBuilder,
  Quaternion,
  Scene,
  ShadowGenerator,
  TransformNode,
  Vector3,
  VertexBuffer,
  VertexData,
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
 * Applies multi-harmonic organic vertex displacement AND vertex-color ambient occlusion
 * (darker core crevices, sunlit outer canopy tips).
 */
function deformAndShadeCanopyMesh(
  mesh: Mesh,
  seed: number,
  amplitude: number,
  verticalAmpScale = 0.55,
  coreBrightness = 0.58
): void {
  const pos = mesh.getVerticesData(VertexBuffer.PositionKind);
  if (!pos) return;

  let maxR = 0.001;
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

    const r = Math.hypot(pos[i], pos[i + 1], pos[i + 2]);
    if (r > maxR) maxR = r;
  }

  const colors = new Float32Array((pos.length / 3) * 4);
  for (let i = 0, v = 0; i < pos.length; i += 3, v++) {
    const vy = pos[i + 1];
    const r = Math.hypot(pos[i], vy, pos[i + 2]) / maxR;
    const upCatch = Math.max(0, Math.min(1, vy / maxR * 0.5 + 0.55));
    const shade = Math.min(1, coreBrightness + (1 - coreBrightness) * (r * 0.65 + upCatch * 0.35));
    const c4 = v * 4;
    colors[c4] = shade;
    colors[c4 + 1] = Math.min(1, shade * 1.02);
    colors[c4 + 2] = shade * 0.96;
    colors[c4 + 3] = 1;
  }

  mesh.updateVerticesData(VertexBuffer.PositionKind, pos);
  mesh.setVerticesData(VertexBuffer.ColorKind, colors, false);
  mesh.createNormals(false);
}

/**
 * Ensures any mesh carries VertexBuffer.ColorKind (white default) so multi-material merges
 * preserve identical vertex attribute layout for ThinInstance color buffers.
 */
function ensureVertexColors(mesh: Mesh, brightness = 1.0): void {
  if (mesh.isVerticesDataPresent(VertexBuffer.ColorKind)) return;
  const count = mesh.getTotalVertices();
  const colors = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const o = i * 4;
    colors[o] = brightness;
    colors[o + 1] = brightness;
    colors[o + 2] = brightness;
    colors[o + 3] = 1;
  }
  mesh.setVerticesData(VertexBuffer.ColorKind, colors, false);
}

/**
 * Builds a single continuous curved, smoothly tapered tube along a multi-point spline
 * so tree trunks and branches have zero cylinder seam joints.
 */
function createTaperedSplineTube(
  name: string,
  points: Vector3[],
  startRadius: number,
  endRadius: number,
  tessellation: number,
  scene: Scene,
  rootFlare = false
): Mesh {
  const tube = MeshBuilder.CreateTube(
    name,
    {
      path: points,
      radiusFunction: (i) => {
        const t = i / Math.max(1, points.length - 1);
        const flare = rootFlare ? Math.pow(Math.max(0, 1 - t * 3.6), 2) * startRadius * 0.45 : 0;
        return startRadius + (endRadius - startRadius) * Math.pow(t, 0.85) + flare;
      },
      tessellation,
      cap: Mesh.CAP_END,
      sideOrientation: Mesh.DOUBLESIDE,
    },
    scene
  );
  tube.createNormals(false);
  return tube;
}

/**
 * Builds crossed cupped 3D botanical sprig cards around outer crown anchor positions
 * so foliage canopies show crisp serrated leaf silhouettes from every camera angle.
 */
function buildLeafSprigClusterMesh(
  name: string,
  anchors: Array<{ x: number; y: number; z: number; size: number; seed: number }>,
  scene: Scene
): Mesh | null {
  if (anchors.length === 0) return null;

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  let vertOffset = 0;

  for (let a = 0; a < anchors.length; a++) {
    const anc = anchors[a];
    const r1 = seededRandom(anc.seed, a * 11 + 1);
    const r2 = seededRandom(anc.seed, a * 11 + 2);
    const baseYaw = r1 * Math.PI * 2;
    const half = anc.size * 0.5;

    // 2 crossed, slightly tilted botanical planes per anchor
    for (let plane = 0; plane < 2; plane++) {
      const yaw = baseYaw + plane * (Math.PI * 0.52) + (r2 - 0.5) * 0.25;
      const tilt = (plane === 0 ? 0.24 : -0.22) + (r1 - 0.5) * 0.2;
      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);

      const localCorners: Array<[number, number, number, number, number]> = [
        [-half, -half * 0.72, 0.06, 0, 1],
        [half, -half * 0.72, -0.06, 1, 1],
        [half, half * 0.92, 0.06, 1, 0],
        [-half, half * 0.92, -0.06, 0, 0],
      ];

      const shade = 0.82 + r2 * 0.18;
      for (let k = 0; k < 4; k++) {
        const [lx, ly, lz, u, v] = localCorners[k];
        // Apply slight X tilt then Y yaw
        const ty = ly * Math.cos(tilt) - lz * Math.sin(tilt);
        const tz = ly * Math.sin(tilt) + lz * Math.cos(tilt);
        const wx = lx * cosY - tz * sinY + anc.x;
        const wy = ty + anc.y;
        const wz = lx * sinY + tz * cosY + anc.z;

        positions.push(wx, wy, wz);
        // Outward-biased soft normal so leaf sprigs catch skylight smoothly from all angles
        const nx = wx - anc.x * 0.35;
        const ny = Math.max(0.25, ty + 0.5);
        const nz = wz - anc.z * 0.35;
        const nLen = Math.hypot(nx, ny, nz) || 1;
        normals.push(nx / nLen, ny / nLen, nz / nLen);
        uvs.push(u, v);
        colors.push(shade, Math.min(1, shade * 1.02), shade * 0.96, 1);
      }

      indices.push(
        vertOffset + 0,
        vertOffset + 1,
        vertOffset + 2,
        vertOffset + 0,
        vertOffset + 2,
        vertOffset + 3
      );
      vertOffset += 4;
    }
  }

  const vd = new VertexData();
  vd.positions = positions;
  vd.normals = normals;
  vd.uvs = uvs;
  vd.colors = colors;
  vd.indices = indices;

  const mesh = new Mesh(name, scene);
  vd.applyToMesh(mesh, false);
  return mesh;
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
    const pts: Vector3[] = [];
    for (let s = 0; s <= 5; s++) {
      const t = s / 5;
      pts.push(
        new Vector3(
          (t - 0.5) * 5.6,
          0.28 + Math.sin(t * Math.PI) * 0.06,
          Math.sin(t * 2.4 + r1 * 3) * 0.16
        )
      );
    }
    const log = createTaperedSplineTube(
      `tree-log-${seed}-${index}`,
      pts,
      0.36,
      0.22,
      10,
      scene,
      false
    );
    log.rotation.y = r2 * Math.PI;
    parts.push(log);
    return { parts, trunkHeight: 0.65 };
  }

  const isDead = species === 'dead';
  const isBroadleaf = species === 'broadleaf';
  const trunkHeight = isDead ? 8.2 + r1 * 2.2 : isBroadleaf ? 6.8 + r1 * 2.0 : 9.8 + r1 * 3.2;

  // 1. Continuous curved & tapered main trunk with natural buttress root flare
  const trunkPts: Vector3[] = [];
  const leanX = (r1 - 0.5) * (isBroadleaf ? 0.92 : 0.48);
  const leanZ = (r2 - 0.5) * (isBroadleaf ? 0.88 : 0.44);
  const stations = 7;
  for (let s = 0; s < stations; s++) {
    const t = s / (stations - 1);
    const curve = Math.sin(t * Math.PI * 1.15);
    trunkPts.push(
      new Vector3(
        leanX * t + curve * (r2 - 0.5) * 0.32,
        -0.15 + t * (trunkHeight + 0.15),
        leanZ * t + curve * (r1 - 0.5) * 0.32
      )
    );
  }
  const baseRadius = isBroadleaf ? 0.54 : 0.44;
  const topRadius = isDead ? 0.08 : isBroadleaf ? 0.16 : 0.08;
  const trunk = createTaperedSplineTube(
    `trunk-spline-${seed}-${index}`,
    trunkPts,
    baseRadius,
    topRadius,
    isBroadleaf ? 12 : 10,
    scene,
    true
  );
  parts.push(trunk);

  // 2. Curved buttress root flares anchoring trunk organically into soil
  const rootCount = isBroadleaf ? 4 : 3;
  for (let rt = 0; rt < rootCount; rt++) {
    const rr = seededRandom(seed, index * 29 + rt);
    const az = (rt / rootCount) * Math.PI * 2 + rr * 0.68;
    const dx = Math.cos(az);
    const dz = Math.sin(az);
    const rootLen = (isBroadleaf ? 1.65 : 1.45) + rr * 0.45;
    const rootPts = [
      new Vector3(dx * 0.18, 0.92 + rr * 0.32, dz * 0.18),
      new Vector3(dx * (rootLen * 0.52), 0.3, dz * (rootLen * 0.52)),
      new Vector3(dx * rootLen, -0.18, dz * rootLen),
    ];
    const rootMesh = createTaperedSplineTube(
      `root-spline-${seed}-${index}-${rt}`,
      rootPts,
      isBroadleaf ? 0.27 : 0.22,
      0.065,
      7,
      scene,
      false
    );
    parts.push(rootMesh);
  }

  // 3. Curved tapering primary limbs & secondary forked twigs
  const limbCount = isBroadleaf ? 5 : isDead ? 5 : 4;
  for (let b = 0; b < limbCount; b++) {
    const br = seededRandom(seed, index * 31 + b);
    const br2 = seededRandom(seed, index * 37 + b);
    const angle = (b / limbCount) * Math.PI * 2 + br * 0.85;
    const frac = isBroadleaf ? 0.52 + b * 0.07 : 0.4 + b * 0.12;
    const startY = trunkHeight * frac;
    const trunkOffX = leanX * frac;
    const trunkOffZ = leanZ * frac;

    const limbLen = isBroadleaf ? 2.8 + br * 1.1 : isDead ? 2.4 + br * 1.0 : 1.85 + br * 0.72;
    const dx = Math.cos(angle);
    const dz = Math.sin(angle);
    const rise = isBroadleaf ? 1.55 + br2 * 0.68 : isDead ? 1.15 + br2 * 0.65 : -0.26 + br * 0.32;

    const p0 = new Vector3(trunkOffX, startY, trunkOffZ);
    const p1 = new Vector3(
      trunkOffX + dx * (limbLen * 0.48),
      startY + rise * 0.42,
      trunkOffZ + dz * (limbLen * 0.48)
    );
    const p2 = new Vector3(
      trunkOffX + dx * limbLen,
      startY + rise,
      trunkOffZ + dz * limbLen
    );

    const limbTube = createTaperedSplineTube(
      `limb-spline-${seed}-${index}-${b}`,
      [p0, p1, p2],
      isBroadleaf ? 0.2 : 0.14,
      0.055,
      7,
      scene,
      false
    );
    parts.push(limbTube);

    if (isBroadleaf || isDead) {
      const forkAz = angle + (br > 0.5 ? 0.52 : -0.52);
      const twigLen = limbLen * 0.62;
      const t0 = p1.clone();
      const t1 = new Vector3(
        t0.x + Math.cos(forkAz) * twigLen * 0.55,
        t0.y + 0.52,
        t0.z + Math.sin(forkAz) * twigLen * 0.55
      );
      const t2 = new Vector3(
        t0.x + Math.cos(forkAz) * twigLen,
        t0.y + 0.95 + br2 * 0.38,
        t0.z + Math.sin(forkAz) * twigLen
      );
      const twigTube = createTaperedSplineTube(
        `twig-spline-${seed}-${index}-${b}`,
        [t0, t1, t2],
        0.095,
        0.028,
        6,
        scene,
        false
      );
      parts.push(twigTube);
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
): {
  foliageVolumes: Mesh[];
  sprigAnchors: Array<{ x: number; y: number; z: number; size: number; seed: number }>;
  snowParts: Mesh[];
} {
  const foliageVolumes: Mesh[] = [];
  const sprigAnchors: Array<{ x: number; y: number; z: number; size: number; seed: number }> = [];
  const snowParts: Mesh[] = [];

  if (species === 'dead' || species === 'log') {
    return { foliageVolumes, sprigAnchors, snowParts };
  }

  if (species === 'broadleaf') {
    const clusters: Array<{ x: number; y: number; z: number; sx: number; sy: number; sz: number }> = [
      { x: 0, y: trunkHeight * 0.96, z: 0, sx: 3.6, sy: 2.35, sz: 3.45 },
      { x: 1.9, y: trunkHeight * 0.82, z: 0.9, sx: 2.7, sy: 1.92, sz: 2.6 },
      { x: -1.85, y: trunkHeight * 0.85, z: -0.78, sx: 2.82, sy: 2.05, sz: 2.62 },
      { x: 0.42, y: trunkHeight * 0.78, z: -1.72, sx: 2.5, sy: 1.85, sz: 2.46 },
      { x: -0.58, y: trunkHeight * 0.88, z: 1.72, sx: 2.45, sy: 1.86, sz: 2.4 },
      { x: 0.72, y: trunkHeight * 1.1, z: -0.3, sx: 2.24, sy: 1.8, sz: 2.2 },
      { x: -0.94, y: trunkHeight * 1.05, z: 0.56, sx: 2.05, sy: 1.66, sz: 2.02 },
      { x: 1.4, y: trunkHeight * 0.95, z: -1.26, sx: 1.95, sy: 1.56, sz: 1.95 },
    ];

    for (let c = 0; c < clusters.length; c++) {
      const cl = clusters[c];
      const cr = seededRandom(seed, index * 47 + c);
      const bx = cl.x + (cr - 0.5) * 0.4;
      const by = cl.y + (cr - 0.5) * 0.34;
      const bz = cl.z;

      const bough = MeshBuilder.CreateIcoSphere(
        `broadleaf-cluster-${seed}-${index}-${c}`,
        { radius: 0.78, subdivisions: 2 },
        scene
      );
      bough.position.set(bx, by, bz);
      bough.scaling.set(cl.sx, cl.sy, cl.sz);
      bough.rotation.y = cr * Math.PI * 2;
      deformAndShadeCanopyMesh(bough, seed + c * 11, 0.16, 0.55, 0.5);
      foliageVolumes.push(bough);

      // Add exterior botanical leaf sprig cards around perimeter of bough
      for (let s = 0; s < 2; s++) {
        const sr = seededRandom(seed, index * 83 + c * 7 + s);
        const az = sr * Math.PI * 2 + s * Math.PI;
        sprigAnchors.push({
          x: bx + Math.cos(az) * cl.sx * 0.62,
          y: by + (sr - 0.35) * cl.sy * 0.55,
          z: bz + Math.sin(az) * cl.sz * 0.62,
          size: 2.1 + sr * 0.75,
          seed: seed + c * 13 + s,
        });
      }

      if (c === 0 || c === 5 || c === 6) {
        const cap = MeshBuilder.CreateIcoSphere(
          `broadleaf-snow-${seed}-${index}-${c}`,
          { radius: 0.7, subdivisions: 2 },
          scene
        );
        cap.position.set(bx, by + cl.sy * 0.42, bz);
        cap.scaling.set(cl.sx * 0.86, cl.sy * 0.32, cl.sz * 0.86);
        deformAndShadeCanopyMesh(cap, seed + c * 17, 0.11, 0.55, 0.85);
        snowParts.push(cap);
      }
    }
    return { foliageVolumes, sprigAnchors, snowParts };
  }

  // Coniferous trees (pine, spruce, fir) — ~11.5-15m tall real-world forest proportions
  const tierCount = species === 'spruce' ? 6 : 5;
  for (let t = 0; t < tierCount; t++) {
    const tierFrac = t / Math.max(1, tierCount - 1);
    const tierY = trunkHeight * (0.32 + tierFrac * 0.58);
    const tierRadius = (species === 'pine' ? 3.4 : 3.0) * (1 - tierFrac * 0.68);
    const boughsInTier = t === tierCount - 1 ? 3 : 4;

    for (let b = 0; b < boughsInTier; b++) {
      const br = seededRandom(seed, index * 61 + t * 13 + b);
      const az = (b / boughsInTier) * Math.PI * 2 + t * 0.82 + (br - 0.5) * 0.45;
      const reach = tierRadius * (0.52 + br * 0.3);
      const bx = Math.cos(az) * reach;
      const by = tierY - reach * 0.18 + (br - 0.5) * 0.28;
      const bz = Math.sin(az) * reach;

      const bough = MeshBuilder.CreateIcoSphere(
        `conifer-bough-${seed}-${index}-${t}-${b}`,
        { radius: 1.05, subdivisions: 2 },
        scene
      );
      bough.position.set(bx, by, bz);
      bough.scaling.set(
        0.95 + tierRadius * 0.34,
        0.5 + (1 - tierFrac) * 0.24,
        0.85 + tierRadius * 0.28
      );
      Quaternion.RotationYawPitchRoll(
        -az,
        0,
        species === 'spruce' ? -0.34 : -0.18
      ).toEulerAnglesToRef(bough.rotation);
      deformAndShadeCanopyMesh(bough, seed + t * 19 + b, 0.17, 0.55, 0.48);
      foliageVolumes.push(bough);

      if (t % 2 === 0 || b % 2 === 0) {
        sprigAnchors.push({
          x: bx * 1.24,
          y: by - 0.08,
          z: bz * 1.24,
          size: 1.55 + (1 - tierFrac) * 0.75,
          seed: seed + t * 23 + b,
        });
      }

      if (t >= 1 && b % 2 === 0) {
        const cap = MeshBuilder.CreateIcoSphere(
          `conifer-snow-${seed}-${index}-${t}-${b}`,
          { radius: 0.9, subdivisions: 2 },
          scene
        );
        cap.position.set(bx, by + 0.34, bz);
        cap.scaling.set(
          bough.scaling.x * 0.85,
          bough.scaling.y * 0.35,
          bough.scaling.z * 0.85
        );
        cap.rotation.copyFrom(bough.rotation);
        deformAndShadeCanopyMesh(cap, seed + t * 29 + b, 0.1, 0.55, 0.85);
        snowParts.push(cap);
      }
    }
  }

  const tip = MeshBuilder.CreateIcoSphere(
    `conifer-tip-${seed}-${index}`,
    { radius: 0.96, subdivisions: 2 },
    scene
  );
  tip.position.set(0.04, trunkHeight + 0.62, -0.03);
  tip.scaling.set(0.76, 1.55, 0.76);
  deformAndShadeCanopyMesh(tip, seed + index * 3, 0.12, 0.55, 0.62);
  foliageVolumes.push(tip);

  return { foliageVolumes, sprigAnchors, snowParts };
}

function buildMergedCrownMesh(
  name: string,
  species: ProceduralTreeSpecies,
  foliageVolumes: Mesh[],
  sprigAnchors: Array<{ x: number; y: number; z: number; size: number; seed: number }>,
  scene: Scene,
  materials: NatureMaterials
): Mesh | null {
  if (foliageVolumes.length === 0) return null;

  const volMat = species === 'broadleaf' ? materials.deciduousMat : materials.coniferMat;
  const cardMat = species === 'broadleaf' ? materials.deciduousCardMat : materials.coniferCardMat;

  const volMesh =
    foliageVolumes.length === 1
      ? foliageVolumes[0]
      : Mesh.MergeMeshes(foliageVolumes, true, true, undefined, false, false)!;
  volMesh.material = volMat;
  ensureVertexColors(volMesh);

  const cardMesh = buildLeafSprigClusterMesh(`${name}-sprigs`, sprigAnchors, scene);
  if (cardMesh) {
    cardMesh.material = cardMat;
    ensureVertexColors(cardMesh);
    const combined = Mesh.MergeMeshes(
      [volMesh, cardMesh],
      true,
      true,
      undefined,
      false,
      true
    )!;
    combined.name = name;
    return combined;
  }

  volMesh.name = name;
  return volMesh;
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
  const { foliageVolumes, sprigAnchors, snowParts } = buildCrownParts(
    species,
    trunkHeight,
    seed,
    1,
    scene
  );

  const trunkMesh =
    trunkParts.length === 1
      ? trunkParts[0]
      : Mesh.MergeMeshes(trunkParts, true, true, undefined, false, false)!;
  trunkMesh.name = `tree-tpl-trunk-${species}-${seed}`;
  trunkMesh.material = materials.barkMat;
  trunkMesh.isPickable = false;
  trunkMesh.receiveShadows = true;

  const crownMesh = buildMergedCrownMesh(
    `tree-tpl-crown-${species}-${seed}`,
    species,
    foliageVolumes,
    sprigAnchors,
    scene,
    materials
  );
  if (crownMesh) {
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
 * with continuous tapered spline trunks, root flares, curved limbs, and layered botanical crowns.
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
  const { foliageVolumes, sprigAnchors, snowParts } = buildCrownParts(
    species,
    trunkHeight,
    seed,
    index,
    scene
  );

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
  if (foliageVolumes.length > 0) {
    crownNode = new TransformNode(`proc-tree-crown-${seed}-${index}`, scene);
    crownNode.parent = root;

    const crownMesh = buildMergedCrownMesh(
      `proc-tree-crown-mesh-${seed}-${index}`,
      species,
      foliageVolumes,
      sprigAnchors,
      scene,
      materials
    );
    if (crownMesh) {
      crownMesh.parent = crownNode;
      register(crownMesh);
    }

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
