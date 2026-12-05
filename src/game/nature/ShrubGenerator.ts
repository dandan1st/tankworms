import {
  Mesh,
  MeshBuilder,
  Scene,
  ShadowGenerator,
  VertexBuffer,
  VertexData,
} from '@babylonjs/core';
import type { BiomeKind } from '../world/WorldState';
import type { NatureMaterials } from './NatureMaterials';

export type ShrubSpecies = 'bush' | 'fern' | 'desertScrub';
export type StoneSpecies = 'pebbleCluster' | 'fieldstone' | 'sandstoneSlab' | 'cliffOutcrop';

function seededRandom(seed: number, index: number): number {
  const x = Math.sin(seed * 12.9898 + index * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Sculpts rock geometry using deterministic angular fracture planes + sedimentary strata
 * ledges + crevice vertex-color ambient occlusion so rocks look realistically quarried/eroded
 * rather than smooth spheres.
 */
function sculptGeologicalRock(
  mesh: Mesh,
  seed: number,
  strength: number,
  flattenY = 1.0,
  strataBias = 0.08
): void {
  const pos = mesh.getVerticesData(VertexBuffer.PositionKind);
  if (!pos) return;

  // Deterministic fracture plane normals for crisp geological cleavage faces
  const planes: Array<{ nx: number; ny: number; nz: number; dist: number }> = [];
  for (let p = 0; p < 4; p++) {
    const a1 = seededRandom(seed, p * 7 + 1) * Math.PI * 2;
    const a2 = (seededRandom(seed, p * 7 + 2) - 0.35) * 1.4;
    const nx = Math.cos(a1) * Math.cos(a2);
    const ny = Math.sin(a2);
    const nz = Math.sin(a1) * Math.cos(a2);
    planes.push({ nx, ny, nz, dist: 0.66 + seededRandom(seed, p * 7 + 3) * 0.24 });
  }

  const colors = new Float32Array((pos.length / 3) * 4);

  for (let i = 0, v = 0; i < pos.length; i += 3, v++) {
    let vx = pos[i];
    let vy = pos[i + 1];
    let vz = pos[i + 2];

    const rOrig = Math.hypot(vx, vy, vz) || 1;
    const dx = vx / rOrig;
    const dy = vy / rOrig;
    const dz = vz / rOrig;

    // Fracture plane clipping (creates natural flat mineral cleavage faces)
    let cleaveFactor = 1.0;
    for (let p = 0; p < planes.length; p++) {
      const pl = planes[p];
      const dot = dx * pl.nx + dy * pl.ny + dz * pl.nz;
      if (dot > pl.dist) {
        const cut = pl.dist / dot;
        cleaveFactor = Math.min(cleaveFactor, 0.32 + cut * 0.68);
      }
    }

    const n1 = Math.sin(vx * 2.4 + vy * 2.9 + seed * 1.7);
    const n2 = Math.cos(vz * 3.1 - vy * 2.2 + seed * 2.9);
    const n3 = Math.sin((vx + vz) * 5.2 + seed * 4.1) * 0.35;
    const strata = strataBias > 0 ? Math.sin(vy * 7.2 + seed + n1 * 0.6) * strataBias : 0;
    const disp = cleaveFactor * (1 + (n1 * 0.48 + n2 * 0.34 + n3 * 0.22) * strength + strata);

    vx *= disp;
    vy *= disp * flattenY;
    vz *= disp;

    pos[i] = vx;
    pos[i + 1] = vy;
    pos[i + 2] = vz;

    // Crevice & underside ambient occlusion vertex color
    const crevice = Math.max(0, Math.min(1, disp * 0.65 + dy * 0.32 + 0.12));
    const shade = 0.54 + crevice * 0.46;
    const c4 = v * 4;
    colors[c4] = shade;
    colors[c4 + 1] = shade;
    colors[c4 + 2] = shade * 0.99;
    colors[c4 + 3] = 1;
  }

  mesh.updateVerticesData(VertexBuffer.PositionKind, pos);
  mesh.setVerticesData(VertexBuffer.ColorKind, colors, false);
  mesh.createNormals(false);
}

function deformShrubLobe(mesh: Mesh, seed: number, strength: number): void {
  const pos = mesh.getVerticesData(VertexBuffer.PositionKind);
  if (!pos) return;
  const colors = new Float32Array((pos.length / 3) * 4);
  let maxR = 0.001;
  for (let i = 0; i < pos.length; i += 3) {
    const vx = pos[i];
    const vy = pos[i + 1];
    const vz = pos[i + 2];
    const n1 = Math.sin(vx * 3.2 + vy * 2.8 + seed * 1.3);
    const n2 = Math.cos(vz * 3.7 - vy * 2.4 + seed * 2.5);
    const disp = 1 + (n1 * 0.55 + n2 * 0.45) * strength;
    pos[i] = vx * disp;
    pos[i + 1] = vy * disp;
    pos[i + 2] = vz * disp;
    const r = Math.hypot(pos[i], pos[i + 1], pos[i + 2]);
    if (r > maxR) maxR = r;
  }
  for (let i = 0, v = 0; i < pos.length; i += 3, v++) {
    const r = Math.hypot(pos[i], pos[i + 1], pos[i + 2]) / maxR;
    const shade = 0.52 + r * 0.48;
    const c4 = v * 4;
    colors[c4] = shade;
    colors[c4 + 1] = Math.min(1, shade * 1.03);
    colors[c4 + 2] = shade * 0.96;
    colors[c4 + 3] = 1;
  }
  mesh.updateVerticesData(VertexBuffer.PositionKind, pos);
  mesh.setVerticesData(VertexBuffer.ColorKind, colors, false);
  mesh.createNormals(false);
}

/**
 * Builds a gracefully arched, tapered 3-segment curved fern rosette mesh
 * with root-to-tip ambient occlusion shading.
 */
function buildCurvedFernRosette(seed: number, scene: Scene): Mesh {
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  let vertOffset = 0;

  const frondCount = 11;
  for (let f = 0; f < frondCount; f++) {
    const r = seededRandom(seed, f * 13 + 3);
    const angle = (f / frondCount) * Math.PI * 2 + (r - 0.5) * 0.4;
    const dirX = Math.cos(angle);
    const dirZ = Math.sin(angle);
    const sideX = -dirZ;
    const sideZ = dirX;

    const length = 0.72 + r * 0.44;
    const maxWidth = 0.14 + r * 0.05;
    const archPeak = 0.38 + r * 0.18;

    const stations = [
      { t: 0.0, y: 0.02, w: maxWidth * 0.28, shade: 0.44 },
      { t: 0.34, y: archPeak * 0.78, w: maxWidth * 0.94, shade: 0.74 },
      { t: 0.68, y: archPeak, w: maxWidth * 0.72, shade: 0.94 },
      { t: 1.0, y: archPeak * 0.46, w: 0.0, shade: 1.0 },
    ];

    for (let s = 0; s < stations.length; s++) {
      const st = stations[s];
      const cx = dirX * (st.t * length);
      const cz = dirZ * (st.t * length);
      if (s === stations.length - 1) {
        positions.push(cx, st.y, cz);
        colors.push(st.shade, st.shade, st.shade * 0.94, 1);
      } else {
        positions.push(
          cx - sideX * st.w, st.y, cz - sideZ * st.w,
          cx, st.y + 0.028, cz,
          cx + sideX * st.w, st.y, cz + sideZ * st.w
        );
        for (let k = 0; k < 3; k++) {
          colors.push(st.shade, st.shade, st.shade * 0.94, 1);
        }
      }
    }

    for (let s = 0; s < 2; s++) {
      const row0 = vertOffset + s * 3;
      const row1 = vertOffset + (s + 1) * 3;
      indices.push(
        row0 + 0, row0 + 1, row1 + 0,
        row0 + 1, row1 + 1, row1 + 0,
        row0 + 1, row0 + 2, row1 + 1,
        row0 + 2, row1 + 2, row1 + 1
      );
    }
    const rowLast = vertOffset + 6;
    const tip = vertOffset + 9;
    indices.push(
      rowLast + 0, rowLast + 1, tip,
      rowLast + 1, rowLast + 2, tip
    );

    vertOffset += 10;
  }

  const normals: number[] = [];
  VertexData.ComputeNormals(positions, indices, normals);

  const vd = new VertexData();
  vd.positions = positions;
  vd.normals = normals;
  vd.colors = colors;
  vd.indices = indices;

  const mesh = new Mesh(`fern-rosette-${seed}`, scene);
  vd.applyToMesh(mesh, false);
  return mesh;
}

/**
 * Builds a reusable multi-lobe sculpted shrub or curved fern/scrub template mesh for ThinInstances.
 */
export function createShrubTemplate(
  species: ShrubSpecies,
  seed: number,
  scene: Scene,
  materials: NatureMaterials
): Mesh {
  if (species === 'fern') {
    const fern = buildCurvedFernRosette(seed, scene);
    fern.name = `shrub-tpl-fern-${seed}`;
    fern.material = materials.shrubMat;
    fern.isPickable = false;
    fern.receiveShadows = true;
    return fern;
  }

  const parts: Mesh[] = [];
  if (species === 'desertScrub') {
    const clusterCount = 6;
    for (let i = 0; i < clusterCount; i++) {
      const r = seededRandom(seed, i * 13 + 7);
      const angle = (i / clusterCount) * Math.PI * 2 + r * 0.5;
      const tuft = MeshBuilder.CreateIcoSphere(
        `scrub-tuft-${seed}-${i}`,
        { radius: 0.34 + r * 0.16, subdivisions: 2 },
        scene
      );
      tuft.position.set(Math.cos(angle) * 0.3, 0.28 + r * 0.16, Math.sin(angle) * 0.3);
      tuft.scaling.set(1.15, 0.78, 1.15);
      deformShrubLobe(tuft, seed + i * 5, 0.22);
      parts.push(tuft);
    }
  } else {
    const lobeCount = 7;
    for (let i = 0; i < lobeCount; i++) {
      const r = seededRandom(seed, i * 19 + 2);
      const angle = (i / lobeCount) * Math.PI * 2 + r * 0.6;
      const dist = i === 0 ? 0 : 0.34 + r * 0.22;
      const puff = MeshBuilder.CreateIcoSphere(
        `bush-puff-${seed}-${i}`,
        { radius: i === 0 ? 0.62 : 0.44 + r * 0.16, subdivisions: 2 },
        scene
      );
      puff.position.set(
        Math.cos(angle) * dist,
        (i === 0 ? 0.52 : 0.36) + r * 0.15,
        Math.sin(angle) * dist
      );
      puff.scaling.set(1.12 + r * 0.28, 0.86 + r * 0.2, 1.08 + r * 0.26);
      deformShrubLobe(puff, seed + i * 9, 0.18);
      parts.push(puff);
    }
  }

  const merged = Mesh.MergeMeshes(parts, true, true, undefined, false, false)!;
  merged.name = `shrub-tpl-${species}-${seed}`;
  merged.material = materials.shrubMat;
  merged.isPickable = false;
  merged.receiveShadows = true;
  return merged;
}

/**
 * Builds a deterministic sculpted geological rock/stone mesh with fracture planes,
 * strata steps, and crevice vertex AO shading.
 */
export function buildDetailedRockMesh(
  species: StoneSpecies,
  biome: BiomeKind,
  seed: number,
  index: number,
  scene: Scene,
  materials: NatureMaterials,
  shadowGenerator: ShadowGenerator | null = null
): Mesh {
  const r1 = seededRandom(seed, index * 23 + 1);
  const r2 = seededRandom(seed, index * 23 + 2);

  if (species === 'pebbleCluster') {
    const parts: Mesh[] = [];
    for (let i = 0; i < 4; i++) {
      const pr = seededRandom(seed, index * 37 + i);
      const p = MeshBuilder.CreateIcoSphere(
        `pebble-${seed}-${index}-${i}`,
        { radius: 0.28 + pr * 0.16, subdivisions: 2 },
        scene
      );
      const ang = (i / 4) * Math.PI * 2 + pr;
      p.position.set(Math.cos(ang) * 0.36, 0.14, Math.sin(ang) * 0.34);
      p.scaling.set(1.25, 0.62, 1.0 + pr * 0.28);
      sculptGeologicalRock(p, seed + i * 7, 0.18, 0.9, 0.03);
      parts.push(p);
    }
    const merged = Mesh.MergeMeshes(parts, true, true, undefined, false, false)!;
    merged.name = `stone-pebbles-${seed}-${index}`;
    merged.material = materials.stoneMat;
    merged.isPickable = false;
    merged.receiveShadows = true;
    return merged;
  }

  if (species === 'sandstoneSlab') {
    const parts: Mesh[] = [];
    for (let layer = 0; layer < 3; layer++) {
      const lr = seededRandom(seed, index * 41 + layer);
      const slab = MeshBuilder.CreateIcoSphere(
        `slab-${seed}-${index}-${layer}`,
        { radius: (1.58 - layer * 0.34) * (0.9 + lr * 0.2), subdivisions: 2 },
        scene
      );
      slab.position.set((lr - 0.5) * 0.34, 0.4 + layer * 0.62, (r1 - 0.5) * 0.28);
      slab.scaling.set(1.38, 0.44, 1.15);
      slab.rotation.y = lr * Math.PI;
      sculptGeologicalRock(slab, seed + layer * 13, 0.22, 0.85, 0.12);
      parts.push(slab);
    }
    const merged = Mesh.MergeMeshes(parts, true, true, undefined, false, false)!;
    merged.name = `stone-sandstone-${seed}-${index}`;
    merged.material = materials.stoneMat;
    merged.receiveShadows = true;
    shadowGenerator?.addShadowCaster(merged);
    return merged;
  }

  if (species === 'cliffOutcrop') {
    const parts: Mesh[] = [];
    const lobeCount = 4;
    for (let l = 0; l < lobeCount; l++) {
      const lr = seededRandom(seed, index * 53 + l * 7);
      const lr2 = seededRandom(seed, index * 61 + l * 11);
      const radius = l === 0 ? 1.85 : 1.05 + lr * 0.48;
      const lobe = MeshBuilder.CreateIcoSphere(
        `outcrop-${seed}-${index}-${l}`,
        { radius, subdivisions: 2 },
        scene
      );
      const ang = (l / lobeCount) * Math.PI * 2 + r1 * 1.4;
      const dist = l === 0 ? 0 : 1.08 + lr2 * 0.48;
      lobe.position.set(
        Math.cos(ang) * dist,
        l === 0 ? 0.18 : -0.18 + lr * 0.44,
        Math.sin(ang) * dist
      );
      lobe.scaling.set(1.18 + lr * 0.35, 0.78 + lr2 * 0.42, 1.08 + r2 * 0.32);
      lobe.rotation.set((lr - 0.5) * 0.35, lr2 * Math.PI, (r1 - 0.5) * 0.35);
      sculptGeologicalRock(lobe, seed + index * 17 + l * 19, 0.28, 0.96, 0.1);
      parts.push(lobe);
    }
    const merged = Mesh.MergeMeshes(parts, true, true, undefined, false, false)!;
    merged.name = `rock-cliffOutcrop-${seed}-${index}`;
    merged.material = materials.stoneMat;
    merged.receiveShadows = true;
    shadowGenerator?.addShadowCaster(merged);
    return merged;
  }

  const rock = MeshBuilder.CreateIcoSphere(
    `rock-${species}-${seed}-${index}`,
    {
      radius: 1.15,
      subdivisions: biome === 'snow' ? 3 : 2,
    },
    scene
  );
  rock.scaling.set(1.18 + r1 * 0.42, 0.68 + r2 * 0.28, 1.05 + r1 * 0.38);
  sculptGeologicalRock(rock, seed + index * 17, 0.28, 0.94, 0.08);
  rock.material = materials.stoneMat;
  rock.receiveShadows = true;
  shadowGenerator?.addShadowCaster(rock);
  return rock;
}
