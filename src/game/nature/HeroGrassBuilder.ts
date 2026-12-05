import {
  Mesh,
  Scene,
  Vector3,
  VertexData,
} from '@babylonjs/core';
import type { NatureMaterials } from './NatureMaterials';

export interface HeroGrassPartSpec {
  id: string;
  name: string;
  materialName: string;
  dimensionsMeters: string;
}

export const HERO_GRASS_DIMENSIONS_METERS = {
  crownDiameter: 0.26,
  clumpSpreadDiameter: 0.46,
  maxCulmHeight: 0.36,
  leafBladeLengthRange: [0.14, 0.30] as const,
  bladeWidthRange: [0.007, 0.012] as const,
};

export const HERO_GRASS_PARTS_SPEC: readonly HeroGrassPartSpec[] = [
  { id: 'humus-crown', name: 'Humus Root Crown Mound', materialName: 'Damp Organic Topsoil Loam (PBR)', dimensionsMeters: '0.26m Ø × 0.03m H' },
  { id: 'rhizome-collar', name: 'Rhizome & Tiller Base Collar', materialName: 'Lignified Fibrous Crown Tissue (PBR)', dimensionsMeters: '0.12m Ø × 0.018m H' },
  { id: 'primary-blades', name: 'Primary Arching V-Keeled Blades', materialName: 'Waxy Festuca Leaf Cuticle w/ SSS & Sheen (PBR)', dimensionsMeters: '0.22–0.32m L × 0.011m W' },
  { id: 'mid-blades', name: 'Mid-Canopy Spreading Blades', materialName: 'Mature Chlorophyll Lamina (PBR)', dimensionsMeters: '0.16–0.24m L × 0.010m W' },
  { id: 'young-shoots', name: 'Emerging Central Cupped Shoots', materialName: 'Tender Young Shoot Epidermis (PBR)', dimensionsMeters: '0.12–0.18m L × 0.008m W' },
  { id: 'leaf-sheaths', name: 'Split Basal Leaf Sheath Wrappers', materialName: 'Pale Fibrous Sheath Membrane (PBR)', dimensionsMeters: '0.05–0.08m H × 0.012m Ø' },
  { id: 'ligules', name: 'Membranous Ligule & Auricle Flanges', materialName: 'Translucent Epidermal Collar (PBR)', dimensionsMeters: '0.014m W × 0.009m H' },
  { id: 'stolons', name: 'Creeping Surface Stolon Runners', materialName: 'Woody Pale-Tan Stolon Stem (PBR)', dimensionsMeters: '0.18–0.28m L × 0.005m Ø' },
  { id: 'culms', name: 'Jointed Flowering Culm Stalks', materialName: 'Hollow Siliceous Grass Culm (PBR)', dimensionsMeters: '0.28–0.36m H × 0.004m Ø' },
  { id: 'culm-nodes', name: 'Swollen Internode Rings', materialName: 'Dense Nodal Vascular Tissue (PBR)', dimensionsMeters: '0.008m Ø × 0.010m H' },
  { id: 'panicle-rachis', name: 'Flowering Panicle Rachis Axis', materialName: 'Silica-Ribbed Upper Rachis (PBR)', dimensionsMeters: '0.07m L × 0.003m Ø' },
  { id: 'spikelets', name: 'Overlapping Seed Spikelets & Glumes', materialName: 'Dry Papery Seed Chaff (PBR)', dimensionsMeters: '0.014m L × 0.005m W' },
  { id: 'awns', name: 'Silica-Tipped Seed Awns', materialName: 'Fine Dried Seed Bristle (PBR)', dimensionsMeters: '0.018m L × 0.0015m W' },
  { id: 'senescent-blades', name: 'Senescent Yellowing Outer Blades', materialName: 'Chlorotic Aging Grass Lamina (PBR)', dimensionsMeters: '0.18–0.24m L × 0.009m W' },
  { id: 'thatch-litter', name: 'Curled Dead Thatch Litter Strands', materialName: 'Desiccated Cellulose Mulch (PBR)', dimensionsMeters: '0.12–0.18m L × 0.008m W' },
  { id: 'creased-blades', name: 'Wind-Snapped / Trampled Creased Blades', materialName: 'Mechanically Frayed Leaf Tissue (PBR)', dimensionsMeters: '0.22m L (hinged at 0.12m)' },
  { id: 'clover-rosette', name: 'Broadleaf Clover Rosette & Petioles', materialName: 'Herbaceous Trifolium Cuticle (PBR)', dimensionsMeters: '0.055m H × 0.022m leaflet span' },
  { id: 'soil-clods', name: 'Exposed Rootlet Tendrils & Soil Clods', materialName: 'Crumbly Aggregate Loam & Root Fiber (PBR)', dimensionsMeters: '0.018–0.032m irregular crumbs' },
  { id: 'dew-beads', name: 'Cuticle Micro-Dew Condensation Beads', materialName: 'Clearcoat Specular Water Film (PBR)', dimensionsMeters: '0.003–0.0045m droplets' },
];

export const HERO_GRASS_IMPERFECTIONS: readonly string[] = [
  'Sun-bleached necrotic leaf tips and sporadic orange-brown fungal rust flecks along older outer blade margins.',
  'Mechanically bent/creased wind-snapped blades with frayed hinge kinks interrupting upright silhouettes.',
  'Asymmetrically matted, curled brown thatch litter trapped beneath shaded basal tillers.',
  'Dried topsoil clods and mud-splash staining up the lower 6-10cm of basal leaf sheaths.',
  'Irregularly shed seed spikelets leaving asymmetrical gaps along the upper flowering panicle rachis.',
];

interface GeometryAccumulator {
  positions: number[];
  normals: number[];
  uvs: number[];
  colors: number[];
  indices: number[];
  partNames: Set<string>;
}

function createAcc(): GeometryAccumulator {
  return {
    positions: [],
    normals: [],
    uvs: [],
    colors: [],
    indices: [],
    partNames: new Set<string>(),
  };
}

function seededRand(seed: number, idx: number): number {
  let h = (Math.imul(seed | 0, 374761393) + Math.imul(idx | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

/**
 * Appends a sculpted V-keeled curved botanical ribbon (3 vertices per station: left margin,
 * raised dorsal keel spine, right margin) with optional mechanical crease hinge, curl, and smooth normals.
 */
function appendKeeledBlade(
  acc: GeometryAccumulator,
  partId: string,
  opts: {
    ox: number;
    oy: number;
    oz: number;
    azimuth: number;
    length: number;
    baseWidth: number;
    lean: number;
    droop: number;
    twistRad: number;
    keelDepth: number;
    segments: number;
    uvBand: 'living' | 'thatch';
    creaseAtT?: number;
    creaseBendRad?: number;
    rootAO?: number;
    colorTint: [number, number, number];
  }
): void {
  acc.partNames.add(partId);
  const {
    ox,
    oy,
    oz,
    azimuth,
    length,
    baseWidth,
    lean,
    droop,
    twistRad,
    keelDepth,
    segments,
    uvBand,
    creaseAtT,
    creaseBendRad = 1.15,
    rootAO = 0.44,
    colorTint,
  } = opts;

  const uMin = uvBand === 'living' ? 0.02 : 0.52;
  const uMax = uvBand === 'living' ? 0.48 : 0.73;
  const uMid = (uMin + uMax) * 0.5;

  const dirX = Math.cos(azimuth);
  const dirZ = Math.sin(azimuth);
  const sideX = -dirZ;
  const sideZ = dirX;

  const baseVert = acc.positions.length / 3;
  const spinePts: Vector3[] = [];
  const widthPts: number[] = [];
  const tangents: Vector3[] = [];

  let curX = ox;
  let curY = oy;
  let curZ = oz;
  let prevX = ox;
  let prevY = oy;
  let prevZ = oz;

  for (let s = 0; s <= segments; s++) {
    const t = s / segments;
    if (s === 0) {
      spinePts.push(new Vector3(ox, oy, oz));
    } else {
      const dt = 1 / segments;
      // Parabolic growth + natural gravity arch + optional sharp mechanical wind-snap crease
      let radialStep = lean * (0.45 + 1.15 * t) * dt;
      let vertStep = (length * (1.08 - 0.35 * t) - droop * t * t * 1.4) * dt;
      if (creaseAtT !== undefined && t > creaseAtT) {
        const over = (t - creaseAtT) / Math.max(0.1, 1 - creaseAtT);
        const foldCos = Math.cos(creaseBendRad * Math.min(1, over * 2.2));
        const foldSin = Math.sin(creaseBendRad * Math.min(1, over * 2.2));
        const tmpV = vertStep * foldCos - radialStep * foldSin;
        radialStep = radialStep * foldCos + vertStep * foldSin * 1.35;
        vertStep = tmpV;
      }
      curX += dirX * radialStep;
      curY += vertStep;
      curZ += dirZ * radialStep;
      spinePts.push(new Vector3(curX, curY, curZ));
    }

    // Taper width smoothly (swollen collar above sheath, lanceolate point at tip, never zero until very tip)
    const widthProfile =
      t < 0.14
        ? 0.85 + 0.15 * (t / 0.14)
        : Math.max(0.06, Math.pow(1 - (t - 0.14) / 0.86, 0.72));
    widthPts.push(baseWidth * widthProfile);
  }

  for (let s = 0; s <= segments; s++) {
    const pPrev = spinePts[Math.max(0, s - 1)];
    const pNext = spinePts[Math.min(segments, s + 1)];
    const tan = pNext.subtract(pPrev);
    if (tan.lengthSquared() < 1e-8) tan.set(dirX * 0.2, 1, dirZ * 0.2);
    tan.normalize();
    tangents.push(tan);
    prevX = pNext.x;
    prevY = pNext.y;
    prevZ = pNext.z;
  }
  void prevX;
  void prevY;
  void prevZ;

  // Build 3 vertices per station (left beveled edge, central keel spine, right beveled edge)
  // plus final pinched tip vertex
  for (let s = 0; s < segments; s++) {
    const t = s / segments;
    const p = spinePts[s];
    const tan = tangents[s];
    const w = widthPts[s];

    const twist = twistRad * t;
    const latX = sideX * Math.cos(twist) + dirX * Math.sin(twist) * 0.35;
    const latZ = sideZ * Math.cos(twist) + dirZ * Math.sin(twist) * 0.35;
    const lateral = new Vector3(latX, Math.sin(twist) * 0.18, latZ).normalize();
    const faceNormal = Vector3.Cross(lateral, tan).normalize();
    if (faceNormal.y < -0.25 && creaseAtT === undefined) {
      faceNormal.scaleInPlace(-1);
    }

    // V-profile depth gives sculptural 3D cross-section and smooth lateral bevels
    const kDepth = keelDepth * (1 - t * 0.72);
    const pLeft = p.subtract(lateral.scale(w)).add(faceNormal.scale(kDepth * 0.45));
    const pKeel = p.subtract(faceNormal.scale(kDepth * 0.55));
    const pRight = p.add(lateral.scale(w)).add(faceNormal.scale(kDepth * 0.45));

    const nLeft = faceNormal.subtract(lateral.scale(0.32)).normalize();
    const nKeel = faceNormal.clone().normalize();
    const nRight = faceNormal.add(lateral.scale(0.32)).normalize();

    const ao = rootAO + (1 - rootAO) * Math.min(1, t * 1.45);
    const r = colorTint[0] * ao;
    const g = colorTint[1] * ao;
    const b = colorTint[2] * ao;

    acc.positions.push(pLeft.x, pLeft.y, pLeft.z, pKeel.x, pKeel.y, pKeel.z, pRight.x, pRight.y, pRight.z);
    acc.normals.push(nLeft.x, nLeft.y, nLeft.z, nKeel.x, nKeel.y, nKeel.z, nRight.x, nRight.y, nRight.z);
    acc.uvs.push(uMin, t, uMid, t, uMax, t);
    acc.colors.push(r, g, b, 1, r * 1.04, g * 1.04, b * 1.04, 1, r, g, b, 1);
  }

  // Final tip vertex
  const tip = spinePts[segments];
  const tipN = tangents[segments].scale(0.35).add(new Vector3(0, 0.94, 0)).normalize();
  acc.positions.push(tip.x, tip.y, tip.z);
  acc.normals.push(tipN.x, tipN.y, tipN.z);
  acc.uvs.push(uMid, 0.99);
  acc.colors.push(colorTint[0], colorTint[1], colorTint[2], 1);

  for (let s = 0; s < segments - 1; s++) {
    const r0 = baseVert + s * 3;
    const r1 = baseVert + (s + 1) * 3;
    // Left half quad
    acc.indices.push(r0, r0 + 1, r1, r0 + 1, r1 + 1, r1);
    // Right half quad
    acc.indices.push(r0 + 1, r0 + 2, r1 + 1, r0 + 2, r1 + 2, r1 + 1);
  }
  const lastRow = baseVert + (segments - 1) * 3;
  const tipIdx = baseVert + segments * 3;
  acc.indices.push(lastRow, lastRow + 1, tipIdx);
  acc.indices.push(lastRow + 1, lastRow + 2, tipIdx);
}

/**
 * Appends a smooth closed-ring tube / culm / stolon / petiole along an arbitrary 3D spline.
 */
function appendCurvedTube(
  acc: GeometryAccumulator,
  partId: string,
  points: readonly Vector3[],
  radii: readonly number[],
  radialSegs: number,
  uvBox: { u0: number; u1: number; v0: number; v1: number },
  colorTint: [number, number, number],
  capTip = true
): void {
  acc.partNames.add(partId);
  const count = points.length;
  const baseVert = acc.positions.length / 3;

  for (let i = 0; i < count; i++) {
    const t = i / Math.max(1, count - 1);
    const p = points[i];
    const pPrev = points[Math.max(0, i - 1)];
    const pNext = points[Math.min(count - 1, i + 1)];
    const tan = pNext.subtract(pPrev).normalize();
    const ref = Math.abs(tan.y) > 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0);
    const binorm = Vector3.Cross(tan, ref).normalize();
    const norm = Vector3.Cross(binorm, tan).normalize();
    const r = radii[i] ?? radii[radii.length - 1];

    for (let j = 0; j <= radialSegs; j++) {
      const a = (j / radialSegs) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const nx = binorm.x * ca + norm.x * sa;
      const ny = binorm.y * ca + norm.y * sa;
      const nz = binorm.z * ca + norm.z * sa;

      acc.positions.push(p.x + nx * r, p.y + ny * r, p.z + nz * r);
      acc.normals.push(nx, ny, nz);
      acc.uvs.push(
        uvBox.u0 + (j / radialSegs) * (uvBox.u1 - uvBox.u0),
        uvBox.v0 + t * (uvBox.v1 - uvBox.v0)
      );
      const shade = 0.65 + 0.35 * t;
      acc.colors.push(colorTint[0] * shade, colorTint[1] * shade, colorTint[2] * shade, 1);
    }
  }

  const stride = radialSegs + 1;
  for (let i = 0; i < count - 1; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = baseVert + i * stride + j;
      const b = a + stride;
      acc.indices.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }

  if (capTip) {
    const tipCenterIdx = acc.positions.length / 3;
    const lastPt = points[count - 1];
    const lastTan = points[count - 1].subtract(points[Math.max(0, count - 2)]).normalize();
    acc.positions.push(lastPt.x + lastTan.x * 0.004, lastPt.y + lastTan.y * 0.004, lastPt.z + lastTan.z * 0.004);
    acc.normals.push(lastTan.x, lastTan.y, lastTan.z);
    acc.uvs.push((uvBox.u0 + uvBox.u1) * 0.5, uvBox.v1);
    acc.colors.push(colorTint[0], colorTint[1], colorTint[2], 1);
    const lastRing = baseVert + (count - 1) * stride;
    for (let j = 0; j < radialSegs; j++) {
      acc.indices.push(lastRing + j, lastRing + j + 1, tipCenterIdx);
    }
  }
}

/**
 * Appends a curved sculpted Lathe cushion / collar / swollen node / dewdrop with 64-segment capability
 * and organic azimuthal asymmetry so nothing looks like a sterile geometric primitive.
 */
function appendOrganicLathe(
  acc: GeometryAccumulator,
  partId: string,
  opts: {
    cx: number;
    cy: number;
    cz: number;
    profile: ReadonlyArray<{ r: number; y: number }>;
    radialSegs: number;
    asymmetryAmp: number;
    seed: number;
    uvBox: { u0: number; u1: number; v0: number; v1: number };
    colorTint: [number, number, number];
  }
): void {
  acc.partNames.add(partId);
  const { cx, cy, cz, profile, radialSegs, asymmetryAmp, seed, uvBox, colorTint } = opts;
  const rows = profile.length;
  const baseVert = acc.positions.length / 3;

  for (let row = 0; row < rows; row++) {
    const pt = profile[row];
    const pPrev = profile[Math.max(0, row - 1)];
    const pNext = profile[Math.min(rows - 1, row + 1)];
    const dr = pNext.r - pPrev.r;
    const dy = pNext.y - pPrev.y;
    const slopeLen = Math.hypot(dr, dy) || 1;
    const nr = dy / slopeLen;
    const ny = -dr / slopeLen;
    const vCoord = uvBox.v0 + (row / Math.max(1, rows - 1)) * (uvBox.v1 - uvBox.v0);

    for (let col = 0; col <= radialSegs; col++) {
      const a = (col / radialSegs) * Math.PI * 2;
      const mod =
        1 +
        asymmetryAmp *
          (Math.sin(a * 3 + seed) * 0.55 + Math.cos(a * 5 - seed * 1.7) * 0.45);
      const rad = pt.r * mod;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const vx = cx + ca * rad;
      const vy = cy + pt.y;
      const vz = cz + sa * rad;
      const nx = ca * nr;
      const nz = sa * nr;
      const nLen = Math.hypot(nx, ny, nz) || 1;

      acc.positions.push(vx, vy, vz);
      acc.normals.push(nx / nLen, ny / nLen, nz / nLen);
      acc.uvs.push(uvBox.u0 + (col / radialSegs) * (uvBox.u1 - uvBox.u0), vCoord);
      const ao = 0.55 + 0.45 * (row / Math.max(1, rows - 1));
      acc.colors.push(colorTint[0] * ao, colorTint[1] * ao, colorTint[2] * ao, 1);
    }
  }

  const stride = radialSegs + 1;
  for (let row = 0; row < rows - 1; row++) {
    for (let col = 0; col < radialSegs; col++) {
      const a = baseVert + row * stride + col;
      const b = a + stride;
      acc.indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
}

/**
 * Appends a cupped botanical clover leaflet or overlapping chaff bract / spikelet husk shell.
 */
function appendSculptedBractOrLeaflet(
  acc: GeometryAccumulator,
  partId: string,
  opts: {
    origin: Vector3;
    forward: Vector3;
    side: Vector3;
    length: number;
    width: number;
    cupDepth: number;
    uvBox: { u0: number; u1: number; v0: number; v1: number };
    colorTint: [number, number, number];
  }
): void {
  acc.partNames.add(partId);
  const { origin, forward, side, length, width, cupDepth, uvBox, colorTint } = opts;
  const up = Vector3.Cross(side, forward).normalize();
  const baseVert = acc.positions.length / 3;

  // 4-station cupped boat shell (base -> lower belly -> wide shoulder -> pinched point)
  const stations = [
    { t: 0.0, w: 0.24, c: 0.0 },
    { t: 0.35, w: 0.92, c: cupDepth * 0.7 },
    { t: 0.72, w: 1.0, c: cupDepth },
  ];
  for (let i = 0; i < stations.length; i++) {
    const st = stations[i];
    const center = origin.add(forward.scale(length * st.t));
    const pL = center.subtract(side.scale(width * st.w)).add(up.scale(st.c));
    const pM = center;
    const pR = center.add(side.scale(width * st.w)).add(up.scale(st.c));
    const vCoord = uvBox.v0 + st.t * (uvBox.v1 - uvBox.v0);

    const nL = up.subtract(side.scale(0.35)).normalize();
    const nM = up;
    const nR = up.add(side.scale(0.35)).normalize();

    acc.positions.push(pL.x, pL.y, pL.z, pM.x, pM.y, pM.z, pR.x, pR.y, pR.z);
    acc.normals.push(nL.x, nL.y, nL.z, nM.x, nM.y, nM.z, nR.x, nR.y, nR.z);
    acc.uvs.push(uvBox.u0, vCoord, (uvBox.u0 + uvBox.u1) * 0.5, vCoord, uvBox.u1, vCoord);
    const shade = 0.75 + 0.25 * st.t;
    for (let k = 0; k < 3; k++) {
      acc.colors.push(colorTint[0] * shade, colorTint[1] * shade, colorTint[2] * shade, 1);
    }
  }

  const tip = origin.add(forward.scale(length)).add(up.scale(cupDepth * 0.35));
  acc.positions.push(tip.x, tip.y, tip.z);
  acc.normals.push(up.x, up.y, up.z);
  acc.uvs.push((uvBox.u0 + uvBox.u1) * 0.5, uvBox.v1);
  acc.colors.push(colorTint[0], colorTint[1], colorTint[2], 1);

  for (let i = 0; i < 2; i++) {
    const r0 = baseVert + i * 3;
    const r1 = baseVert + (i + 1) * 3;
    acc.indices.push(r0, r0 + 1, r1, r0 + 1, r1 + 1, r1);
    acc.indices.push(r0 + 1, r0 + 2, r1 + 1, r0 + 2, r1 + 2, r1 + 1);
  }
  const last = baseVert + 6;
  const tipIdx = baseVert + 9;
  acc.indices.push(last, last + 1, tipIdx, last + 1, last + 2, tipIdx);
}

/**
 * Builds a single high-detail photorealistic multi-part hero grass clump variant (19 anatomical parts,
 * 64+ curve segments on the humus crown lathe & curved botanical splines, beveled V-profiles, smooth normals/UVs).
 */
export function buildHeroGrassClumpMesh(
  scene: Scene,
  materials: NatureMaterials,
  variantIndex: number,
  seed = 77
): { mesh: Mesh; partCount: number } {
  const acc = createAcc();
  const vSeed = seed + variantIndex * 197;

  // 1. Humus Root Crown Mound (64 radial segments — tucked cleanly under basal foliage)
  appendOrganicLathe(acc, 'humus-crown', {
    cx: 0,
    cy: -0.02,
    cz: 0,
    profile: [
      { r: 0.14, y: -0.02 },
      { r: 0.11, y: 0.004 },
      { r: 0.075, y: 0.018 },
      { r: 0.035, y: 0.028 },
      { r: 0.005, y: 0.032 },
    ],
    radialSegs: 64,
    asymmetryAmp: 0.12,
    seed: vSeed * 0.17,
    uvBox: { u0: 0.76, u1: 0.87, v0: 0.02, v1: 0.48 },
    colorTint: [0.68, 0.62, 0.52],
  });

  // 2. Rhizome & Tiller Base Collar (beveled fibrous ring around center)
  appendOrganicLathe(acc, 'rhizome-collar', {
    cx: (seededRand(vSeed, 1) - 0.5) * 0.025,
    cy: 0.008,
    cz: (seededRand(vSeed, 2) - 0.5) * 0.025,
    profile: [
      { r: 0.085, y: 0.0 },
      { r: 0.078, y: 0.016 },
      { r: 0.06, y: 0.024 },
      { r: 0.042, y: 0.01 },
    ],
    radialSegs: 20,
    asymmetryAmp: 0.16,
    seed: vSeed * 0.31,
    uvBox: { u0: 0.52, u1: 0.72, v0: 0.05, v1: 0.45 },
    colorTint: [0.82, 0.76, 0.62],
  });

  // 3. Primary Tall Arching V-Keeled Blades (8–9 asymmetrical real-scale blades: 0.23-0.31m)
  const primaryCount = 8 + (variantIndex % 2);
  for (let i = 0; i < primaryCount; i++) {
    const r0 = seededRand(vSeed, 10 + i * 7);
    const r1 = seededRand(vSeed, 11 + i * 7);
    const r2 = seededRand(vSeed, 12 + i * 7);
    const az = (i / primaryCount) * Math.PI * 2 + (r0 - 0.5) * 0.6;
    const rad = 0.03 + r1 * 0.11;
    const length = 0.23 + r2 * 0.09;
    appendKeeledBlade(acc, 'primary-blades', {
      ox: Math.cos(az) * rad,
      oy: 0.008,
      oz: Math.sin(az) * rad,
      azimuth: az,
      length,
      baseWidth: 0.009 + r0 * 0.004,
      lean: 0.08 + r1 * 0.1,
      droop: 0.025 + r2 * 0.045,
      twistRad: (r0 - 0.5) * 0.85,
      keelDepth: 0.003,
      segments: 6,
      uvBand: 'living',
      rootAO: 0.68,
      colorTint: [0.94 + r0 * 0.1, 1.0, 0.88 + r1 * 0.1],
    });
  }

  // 4. Mid-Canopy Spreading Leaf Blades (8 blades: 0.16-0.24m)
  for (let i = 0; i < 8; i++) {
    const r0 = seededRand(vSeed, 70 + i * 5);
    const r1 = seededRand(vSeed, 71 + i * 5);
    const az = (i / 8) * Math.PI * 2 + 0.38 + (r0 - 0.5) * 0.55;
    const rad = 0.09 + r1 * 0.16;
    appendKeeledBlade(acc, 'mid-blades', {
      ox: Math.cos(az) * rad,
      oy: 0.004,
      oz: Math.sin(az) * rad,
      azimuth: az,
      length: 0.16 + r0 * 0.08,
      baseWidth: 0.009 + r1 * 0.0035,
      lean: 0.1 + r0 * 0.09,
      droop: 0.03 + r1 * 0.04,
      twistRad: (r1 - 0.5) * 1.0,
      keelDepth: 0.0026,
      segments: 5,
      uvBand: 'living',
      rootAO: 0.7,
      colorTint: [0.92 + r0 * 0.1, 1.0, 0.88],
    });
  }

  // 5. Young Emerging Central Shoot Blades (4 upright cupped blades: 0.12-0.17m)
  for (let i = 0; i < 4; i++) {
    const r0 = seededRand(vSeed, 110 + i * 5);
    const r1 = seededRand(vSeed, 111 + i * 5);
    const az = (i / 4) * Math.PI * 2 + 0.8 + (r0 - 0.5) * 0.6;
    appendKeeledBlade(acc, 'young-shoots', {
      ox: Math.cos(az) * 0.025,
      oy: 0.012,
      oz: Math.sin(az) * 0.025,
      azimuth: az,
      length: 0.12 + r1 * 0.055,
      baseWidth: 0.0075,
      lean: 0.025 + r0 * 0.04,
      droop: 0.01,
      twistRad: (r0 - 0.5) * 0.5,
      keelDepth: 0.0025,
      segments: 4,
      uvBand: 'living',
      rootAO: 0.74,
      colorTint: [0.92, 1.04, 0.86],
    });
  }

  // 6 & 7. Basal Leaf Sheath Wrappers (3 split sheaths) + Membranous Ligule Flanges
  for (let i = 0; i < 3; i++) {
    const az = (i / 3) * Math.PI * 2 + seededRand(vSeed, 140 + i) * 0.7;
    const rad = 0.022 + i * 0.012;
    const sx = Math.cos(az) * rad;
    const sz = Math.sin(az) * rad;
    const sheathH = 0.05 + seededRand(vSeed, 145 + i) * 0.025;
    appendOrganicLathe(acc, 'leaf-sheaths', {
      cx: sx,
      cy: 0.01,
      cz: sz,
      profile: [
        { r: 0.0085, y: 0.0 },
        { r: 0.007, y: sheathH * 0.55 },
        { r: 0.006, y: sheathH },
      ],
      radialSegs: 8,
      asymmetryAmp: 0.08,
      seed: vSeed + i,
      uvBox: { u0: 0.52, u1: 0.72, v0: 0.1, v1: 0.6 },
      colorTint: [0.85, 0.88, 0.68],
    });
    const fwd = new Vector3(Math.cos(az), 0.55, Math.sin(az)).normalize();
    const side = new Vector3(-Math.sin(az), 0, Math.cos(az));
    appendSculptedBractOrLeaflet(acc, 'ligules', {
      origin: new Vector3(sx, 0.01 + sheathH * 0.88, sz),
      forward: fwd,
      side,
      length: 0.013,
      width: 0.0065,
      cupDepth: 0.0028,
      uvBox: { u0: 0.55, u1: 0.7, v0: 0.4, v1: 0.8 },
      colorTint: [0.94, 0.92, 0.76],
    });
  }

  // 8. Creeping Ground Stolon Runners (2 branching surface stems)
  for (let i = 0; i < 2; i++) {
    const az = i * Math.PI * 0.95 + seededRand(vSeed, 170 + i) * 1.1;
    const pts: Vector3[] = [];
    const rads: number[] = [];
    const stolonLen = 0.18 + seededRand(vSeed, 175 + i) * 0.08;
    for (let s = 0; s < 8; s++) {
      const t = s / 7;
      const wiggle = Math.sin(t * 4.5 + i * 2) * 0.018;
      const x = Math.cos(az) * (0.04 + stolonLen * t) - Math.sin(az) * wiggle;
      const z = Math.sin(az) * (0.04 + stolonLen * t) + Math.cos(az) * wiggle;
      const y = 0.009 * (1 - t) + Math.sin(t * Math.PI) * 0.01;
      pts.push(new Vector3(x, y, z));
      rads.push(0.0032 * (1 - t * 0.45));
    }
    appendCurvedTube(acc, 'stolons', pts, rads, 6, { u0: 0.76, u1: 0.98, v0: 0.52, v1: 0.96 }, [0.84, 0.76, 0.56]);
  }

  // 9, 10, 11, 12, 13. Flowering Culm Stalks (2 real-scale jointed stems: 0.27-0.35m)
  for (let c = 0; c < 2; c++) {
    const r0 = seededRand(vSeed, 200 + c * 9);
    const r1 = seededRand(vSeed, 201 + c * 9);
    const az = c * 2.4 + r0 * 1.3;
    const baseR = 0.03 + c * 0.025;
    const culmH = 0.27 + r1 * 0.07;
    const bow = 0.055 + r0 * 0.045;

    const stemPts: Vector3[] = [];
    const stemRads: number[] = [];
    for (let s = 0; s <= 8; s++) {
      const t = s / 8;
      const bx = Math.cos(az) * (baseR + bow * t * t);
      const bz = Math.sin(az) * (baseR + bow * t * t);
      const by = 0.008 + culmH * t;
      stemPts.push(new Vector3(bx, by, bz));
      stemRads.push(0.003 * (1 - t * 0.42));
    }
    appendCurvedTube(acc, 'culms', stemPts, stemRads, 6, { u0: 0.76, u1: 0.98, v0: 0.52, v1: 0.98 }, [0.86, 0.9, 0.62], false);

    // 10. Swollen Internode Rings along culm
    for (const nodeIdx of [2, 5]) {
      const np = stemPts[nodeIdx];
      appendOrganicLathe(acc, 'culm-nodes', {
        cx: np.x,
        cy: np.y - 0.004,
        cz: np.z,
        profile: [
          { r: 0.0028, y: 0.0 },
          { r: 0.0045, y: 0.004 },
          { r: 0.0026, y: 0.008 },
        ],
        radialSegs: 8,
        asymmetryAmp: 0.04,
        seed: vSeed + nodeIdx,
        uvBox: { u0: 0.78, u1: 0.95, v0: 0.62, v1: 0.72 },
        colorTint: [0.64, 0.56, 0.36],
      });
    }

    // 11. Panicle / Spikelet Raceme Axis extending above culm
    const panicleStart = stemPts[stemPts.length - 1];
    const rachisPts: Vector3[] = [];
    const rachisRads: number[] = [];
    const panLen = 0.065 + r1 * 0.02;
    for (let s = 0; s <= 5; s++) {
      const t = s / 5;
      const px = panicleStart.x + Math.cos(az) * (0.03 * t) + Math.sin(t * 9) * 0.003;
      const py = panicleStart.y + panLen * t - t * t * 0.012;
      const pz = panicleStart.z + Math.sin(az) * (0.03 * t) + Math.cos(t * 9) * 0.003;
      rachisPts.push(new Vector3(px, py, pz));
      rachisRads.push(0.0018 * (1 - t * 0.45));
    }
    appendCurvedTube(acc, 'panicle-rachis', rachisPts, rachisRads, 5, { u0: 0.52, u1: 0.72, v0: 0.2, v1: 0.85 }, [0.92, 0.84, 0.54]);

    // 12 & 13. Overlapping Seed Spikelets & Fine Seed Awns
    for (let sp = 0; sp < 6; sp++) {
      if (seededRand(vSeed + c * 31, sp) < 0.2) continue;
      const pIdx = Math.min(rachisPts.length - 1, Math.floor((sp / 5) * (rachisPts.length - 1)));
      const anchor = rachisPts[pIdx];
      const spAz = az + (sp % 2 === 0 ? 1.15 : -1.15) + (seededRand(vSeed, sp * 3) - 0.5) * 0.4;
      const fwd = new Vector3(Math.cos(spAz) * 0.48, 0.86, Math.sin(spAz) * 0.48).normalize();
      const side = new Vector3(-Math.sin(spAz), 0, Math.cos(spAz));

      appendSculptedBractOrLeaflet(acc, 'spikelets', {
        origin: anchor,
        forward: fwd,
        side,
        length: 0.015,
        width: 0.0048,
        cupDepth: 0.0026,
        uvBox: { u0: 0.52, u1: 0.73, v0: 0.15, v1: 0.92 },
        colorTint: [0.98, 0.88, 0.58],
      });

      appendKeeledBlade(acc, 'awns', {
        ox: anchor.x + fwd.x * 0.011,
        oy: anchor.y + fwd.y * 0.011,
        oz: anchor.z + fwd.z * 0.011,
        azimuth: spAz,
        length: 0.017,
        baseWidth: 0.0011,
        lean: 0.008,
        droop: 0.003,
        twistRad: 0.2,
        keelDepth: 0.0004,
        segments: 2,
        uvBand: 'thatch',
        rootAO: 0.85,
        colorTint: [0.96, 0.86, 0.58],
      });
    }
  }

  // 14. Senescent Yellowing Outer Blades (3 aging blades: 0.17-0.23m)
  for (let i = 0; i < 3; i++) {
    const r0 = seededRand(vSeed, 300 + i * 5);
    const az = (i / 3) * Math.PI * 2 + 0.55 + r0 * 0.7;
    appendKeeledBlade(acc, 'senescent-blades', {
      ox: Math.cos(az) * 0.09,
      oy: 0.006,
      oz: Math.sin(az) * 0.09,
      azimuth: az,
      length: 0.17 + r0 * 0.06,
      baseWidth: 0.008,
      lean: 0.13 + r0 * 0.05,
      droop: 0.075,
      twistRad: (r0 - 0.5) * 1.2,
      keelDepth: 0.0022,
      segments: 5,
      uvBand: 'thatch',
      rootAO: 0.58,
      colorTint: [0.92, 0.86, 0.52],
    });
  }

  // 15. Dried Curled Thatch Litter Strands (4 matted ground-hugging dead blades)
  for (let i = 0; i < 4; i++) {
    const r0 = seededRand(vSeed, 330 + i * 5);
    const az = (i / 4) * Math.PI * 2 + r0 * 0.9;
    appendKeeledBlade(acc, 'thatch-litter', {
      ox: Math.cos(az) * 0.08,
      oy: 0.005,
      oz: Math.sin(az) * 0.08,
      azimuth: az,
      length: 0.12 + r0 * 0.055,
      baseWidth: 0.0075,
      lean: 0.12,
      droop: 0.1,
      twistRad: 1.55 * (i % 2 === 0 ? 1 : -1),
      keelDepth: 0.0018,
      segments: 4,
      uvBand: 'thatch',
      rootAO: 0.54,
      colorTint: [0.76, 0.64, 0.46],
    });
  }

  // 16. Wind-Snapped / Mechanically Creased Blades (2 hinged broken blades)
  for (let i = 0; i < 2; i++) {
    const az = i * Math.PI + seededRand(vSeed, 360 + i) * 1.4;
    appendKeeledBlade(acc, 'creased-blades', {
      ox: Math.cos(az) * 0.07,
      oy: 0.008,
      oz: Math.sin(az) * 0.07,
      azimuth: az,
      length: 0.21 + seededRand(vSeed, 365 + i) * 0.05,
      baseWidth: 0.009,
      lean: 0.07,
      droop: 0.018,
      twistRad: 0.4,
      keelDepth: 0.0028,
      segments: 6,
      uvBand: 'living',
      creaseAtT: 0.55 + i * 0.1,
      creaseBendRad: 1.35,
      rootAO: 0.62,
      colorTint: [0.88, 0.92, 0.68],
    });
  }

  // 17. Broadleaf Meadow Clover Rosette & Petioles (realistic ~5.5cm clover)
  const cloverAz = seededRand(vSeed, 400) * Math.PI * 2;
  const clovRoot = new Vector3(Math.cos(cloverAz) * 0.1, 0.01, Math.sin(cloverAz) * 0.1);
  const clovTop = clovRoot.add(new Vector3(Math.cos(cloverAz) * 0.02, 0.055, Math.sin(cloverAz) * 0.02));
  appendCurvedTube(
    acc,
    'clover-rosette',
    [clovRoot, Vector3.Lerp(clovRoot, clovTop, 0.5).add(new Vector3(0, 0.006, 0)), clovTop],
    [0.002, 0.0017, 0.0014],
    5,
    { u0: 0.78, u1: 0.96, v0: 0.55, v1: 0.9 },
    [0.72, 0.88, 0.54]
  );
  for (let lf = 0; lf < 3; lf++) {
    const lAz = cloverAz + (lf - 1) * 2.09;
    const fwd = new Vector3(Math.cos(lAz), 0.18, Math.sin(lAz)).normalize();
    const side = new Vector3(-Math.sin(lAz), 0, Math.cos(lAz));
    appendSculptedBractOrLeaflet(acc, 'clover-rosette', {
      origin: clovTop,
      forward: fwd,
      side,
      length: 0.028,
      width: 0.014,
      cupDepth: 0.0035,
      uvBox: { u0: 0.88, u1: 0.99, v0: 0.05, v1: 0.45 },
      colorTint: [0.72, 0.94, 0.58],
    });
  }

  // 18. Exposed Soil Clods & Rootlets (3 sculpted irregular crumbs around crown edge)
  for (let s = 0; s < 3; s++) {
    const az = (s / 3) * Math.PI * 2 + seededRand(vSeed, 420 + s);
    const dist = 0.14 + seededRand(vSeed, 425 + s) * 0.05;
    appendOrganicLathe(acc, 'soil-clods', {
      cx: Math.cos(az) * dist,
      cy: -0.004,
      cz: Math.sin(az) * dist,
      profile: [
        { r: 0.022, y: 0.0 },
        { r: 0.019, y: 0.012 },
        { r: 0.008, y: 0.022 },
      ],
      radialSegs: 7,
      asymmetryAmp: 0.28,
      seed: vSeed + s * 13,
      uvBox: { u0: 0.76, u1: 0.87, v0: 0.05, v1: 0.45 },
      colorTint: [0.48, 0.4, 0.32],
    });
  }

  // 19. Cuticle Micro-Dew Condensation Beads perched asymmetrically on hero blades
  for (let d = 0; d < 3; d++) {
    const az = d * 2.1 + seededRand(vSeed, 450 + d);
    appendOrganicLathe(acc, 'dew-beads', {
      cx: Math.cos(az) * 0.085,
      cy: 0.24 + d * 0.04,
      cz: Math.sin(az) * 0.085,
      profile: [
        { r: 0.001, y: 0.0 },
        { r: 0.0045, y: 0.002 },
        { r: 0.0035, y: 0.0055 },
        { r: 0.0005, y: 0.007 },
      ],
      radialSegs: 8,
      asymmetryAmp: 0.1,
      seed: vSeed + d,
      uvBox: { u0: 0.24, u1: 0.26, v0: 0.48, v1: 0.52 },
      colorTint: [1.0, 1.0, 1.0],
    });
  }

  const vd = new VertexData();
  vd.positions = acc.positions;
  vd.normals = acc.normals;
  vd.uvs = acc.uvs;
  vd.colors = acc.colors;
  vd.indices = acc.indices;

  const mesh = new Mesh(`hero-grass-clump-v${variantIndex}`, scene);
  vd.applyToMesh(mesh, false);
  mesh.material = materials.grassMat;
  mesh.isPickable = false;
  mesh.receiveShadows = true;
  return { mesh, partCount: acc.partNames.size };
}

/**
 * Builds the matching lightweight mid/far-distance LOD1 turf sward mat (~170 triangles)
 * spanning ~2.3m local diameter with 40 thin, real-life-scale (0.18-0.32m tall) V-keeled grass blades
 * so grass blankets the terrain completely without stretching individual blades to unnatural widths/heights.
 */
export function buildGrassLod1ClumpMesh(
  scene: Scene,
  materials: NatureMaterials,
  seed = 77
): Mesh {
  const acc = createAcc();

  // Compact low humus tuft anchor tucked cleanly beneath dense blades
  appendOrganicLathe(acc, 'humus-crown', {
    cx: 0,
    cy: -0.02,
    cz: 0,
    profile: [
      { r: 0.07, y: -0.02 },
      { r: 0.04, y: 0.008 },
      { r: 0.006, y: 0.014 },
    ],
    radialSegs: 6,
    asymmetryAmp: 0.1,
    seed: seed * 0.1,
    uvBox: { u0: 0.76, u1: 0.87, v0: 0.04, v1: 0.46 },
    colorTint: [0.68, 0.64, 0.48],
  });

  // 40 real-scale (0.18-0.32m tall, 1.5-2.2cm wide) blades spread across a ~2.3m meadow patch
  const bladeCount = 40;
  for (let b = 0; b < bladeCount; b++) {
    const r0 = seededRand(seed, b * 17 + 1);
    const r1 = seededRand(seed, b * 17 + 2);
    const r2 = seededRand(seed, b * 17 + 3);
    const az = (b / bladeCount) * Math.PI * 2 + (r0 - 0.5) * 0.55;
    const rad = Math.sqrt((b + 0.5) / bladeCount) * 1.15;
    const isSenescent = b % 11 === 5;
    appendKeeledBlade(acc, isSenescent ? 'senescent-blades' : 'primary-blades', {
      ox: Math.cos(az) * rad,
      oy: -0.01,
      oz: Math.sin(az) * rad,
      azimuth: az,
      length: (b % 3 === 0 ? 0.28 : 0.2) + r2 * 0.09,
      baseWidth: 0.016 + r1 * 0.008,
      lean: 0.08 + r1 * 0.12,
      droop: 0.03 + r0 * 0.045,
      twistRad: (r0 - 0.5) * 0.9,
      keelDepth: 0.004,
      segments: 2,
      uvBand: isSenescent ? 'thatch' : 'living',
      rootAO: 0.74,
      colorTint: isSenescent ? [0.98, 0.9, 0.58] : [0.95 + r0 * 0.08, 1.0, 0.9],
    });
  }

  const vd = new VertexData();
  vd.positions = acc.positions;
  vd.normals = acc.normals;
  vd.uvs = acc.uvs;
  vd.colors = acc.colors;
  vd.indices = acc.indices;

  const mesh = new Mesh('hero-grass-clump-lod1', scene);
  vd.applyToMesh(mesh, false);
  mesh.material = materials.grassMat;
  mesh.isPickable = false;
  mesh.receiveShadows = true;
  return mesh;
}
