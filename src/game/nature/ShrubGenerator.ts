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
 * Multi-octave deterministic displacement producing natural rounded pebbles,
 * chipped fieldstones, or stratified sandstone outcrops without rigid polyhedron facets.
 */
function displaceRockVertices(
  mesh: Mesh,
  seed: number,
  strength: number,
  flattenY = 1.0,
  strataBias = 0
): void {
  const pos = mesh.getVerticesData(VertexBuffer.PositionKind);
  if (!pos) return;
  for (let i = 0; i < pos.length; i += 3) {
    const vx = pos[i];
    const vy = pos[i + 1];
    const vz = pos[i + 2];
    const n1 = Math.sin(vx * 2.4 + vy * 2.9 + seed * 1.7);
    const n2 = Math.cos(vz * 3.1 - vy * 2.2 + seed * 2.9);
    const n3 = Math.sin((vx + vz) * 5.2 + seed * 4.1) * 0.35;
    const strata = strataBias > 0 ? Math.sin(vy * 6.5 + seed) * strataBias : 0;
    const disp = 1 + (n1 * 0.5 + n2 * 0.35 + n3 * 0.25) * strength + strata;
    pos[i] = vx * disp;
    pos[i + 1] = vy * disp * flattenY;
    pos[i + 2] = vz * disp;
  }
  mesh.updateVerticesData(VertexBuffer.PositionKind, pos);
  mesh.createNormals(false);
}

/**
 * Builds a single gracefully arched, tapered 3-segment curved fern rosette mesh
 * (replaces flat rectangular boxes).
 */
function buildCurvedFernRosette(seed: number, scene: Scene): Mesh {
  const positions: number[] = [];
  const indices: number[] = [];
  let vertOffset = 0;

  const frondCount = 9;
  for (let f = 0; f < frondCount; f++) {
    const r = seededRandom(seed, f * 13 + 3);
    const angle = (f / frondCount) * Math.PI * 2 + (r - 0.5) * 0.42;
    const dirX = Math.cos(angle);
    const dirZ = Math.sin(angle);
    const sideX = -dirZ;
    const sideZ = dirX;

    const length = 0.72 + r * 0.42;
    const maxWidth = 0.14 + r * 0.05;
    const archPeak = 0.36 + r * 0.18;

    // 4 stations along curved drooping frond
    const stations = [
      { t: 0.0, y: 0.02, w: maxWidth * 0.28 },
      { t: 0.34, y: archPeak * 0.78, w: maxWidth * 0.92 },
      { t: 0.68, y: archPeak, w: maxWidth * 0.7 },
      { t: 1.0, y: archPeak * 0.48, w: 0.0 },
    ];

    for (let s = 0; s < stations.length; s++) {
      const st = stations[s];
      const cx = dirX * (st.t * length);
      const cz = dirZ * (st.t * length);
      if (s === stations.length - 1) {
        positions.push(cx, st.y, cz);
      } else {
        positions.push(
          cx - sideX * st.w, st.y, cz - sideZ * st.w,
          cx, st.y + 0.025, cz,
          cx + sideX * st.w, st.y, cz + sideZ * st.w
        );
      }
    }

    // 3 verts per station for s=0,1,2 -> 9 verts + 1 tip vert = 10 verts per frond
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
  vd.indices = indices;

  const mesh = new Mesh(`fern-rosette-${seed}`, scene);
  vd.applyToMesh(mesh, false);
  return mesh;
}

/**
 * Builds a reusable multi-lobe rounded shrub or curved fern/scrub template mesh for ThinInstances.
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
      displaceRockVertices(tuft, seed + i * 5, 0.22);
      parts.push(tuft);
    }
  } else {
    // Rich woody meadow bush with rounded multi-lobe foliage puffs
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
      displaceRockVertices(puff, seed + i * 9, 0.16);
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
 * Builds a deterministic sculpted craggy rock/stone mesh (used both for ThinInstance
 * scenic stones and destructible cover boulders).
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
      const p = MeshBuilder.CreateSphere(
        `pebble-${seed}-${index}-${i}`,
        { diameter: (0.26 + pr * 0.16) * 2, segments: 6 },
        scene
      );
      const ang = (i / 4) * Math.PI * 2 + pr;
      p.position.set(Math.cos(ang) * 0.36, 0.14, Math.sin(ang) * 0.34);
      p.scaling.set(1.25, 0.62, 1.0 + pr * 0.28);
      displaceRockVertices(p, seed + i * 7, 0.18);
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
      const slab = MeshBuilder.CreateSphere(
        `slab-${seed}-${index}-${layer}`,
        { diameter: (1.6 - layer * 0.34) * (0.9 + lr * 0.2) * 2, segments: 8 },
        scene
      );
      slab.position.set((lr - 0.5) * 0.32, 0.4 + layer * 0.62, (r1 - 0.5) * 0.26);
      slab.scaling.set(1.38, 0.42, 1.15);
      slab.rotation.y = lr * Math.PI;
      displaceRockVertices(slab, seed + layer * 13, 0.16, 0.85, 0.09);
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
    const lobeCount = 3;
    for (let l = 0; l < lobeCount; l++) {
      const lr = seededRandom(seed, index * 53 + l * 7);
      const lr2 = seededRandom(seed, index * 61 + l * 11);
      const radius = l === 0 ? 1.85 : 1.15 + lr * 0.45;
      const lobe = MeshBuilder.CreateSphere(
        `outcrop-${seed}-${index}-${l}`,
        { diameter: radius * 2, segments: 8 },
        scene
      );
      const ang = (l / lobeCount) * Math.PI * 2 + r1 * 1.4;
      const dist = l === 0 ? 0 : 1.05 + lr2 * 0.45;
      lobe.position.set(
        Math.cos(ang) * dist,
        l === 0 ? 0.15 : -0.18 + lr * 0.42,
        Math.sin(ang) * dist
      );
      lobe.scaling.set(1.18 + lr * 0.35, 0.78 + lr2 * 0.42, 1.08 + r2 * 0.32);
      lobe.rotation.set((lr - 0.5) * 0.35, lr2 * Math.PI, (r1 - 0.5) * 0.35);
      displaceRockVertices(lobe, seed + index * 17 + l * 19, 0.3, 0.96, 0.08);
      parts.push(lobe);
    }
    const merged = Mesh.MergeMeshes(parts, true, true, undefined, false, false)!;
    merged.name = `rock-cliffOutcrop-${seed}-${index}`;
    merged.material = materials.stoneMat;
    merged.receiveShadows = true;
    shadowGenerator?.addShadowCaster(merged);
    return merged;
  }

  const rock = MeshBuilder.CreateSphere(
    `rock-${species}-${seed}-${index}`,
    {
      diameter: 2.25,
      segments: biome === 'snow' ? 9 : 7,
    },
    scene
  );
  rock.scaling.set(1.18 + r1 * 0.42, 0.68 + r2 * 0.28, 1.05 + r1 * 0.38);
  displaceRockVertices(rock, seed + index * 17, 0.28, 0.94, 0.05);
  rock.material = materials.stoneMat;
  rock.receiveShadows = true;
  shadowGenerator?.addShadowCaster(rock);
  return rock;
}
