import {
  Mesh,
  MeshBuilder,
  Quaternion,
  Scene,
  ShadowGenerator,
  VertexBuffer,
} from '@babylonjs/core';
import type { BiomeKind } from '../world/WorldState';
import type { NatureMaterials } from './NatureMaterials';

export type ShrubSpecies = 'bush' | 'fern' | 'desertScrub';
export type StoneSpecies = 'pebbleCluster' | 'fieldstone' | 'sandstoneSlab' | 'cliffOutcrop';

function seededRandom(seed: number, index: number): number {
  const x = Math.sin(seed * 12.9898 + index * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function displaceVertices(mesh: Mesh, seed: number, strength: number, flattenY = 1.0): void {
  const pos = mesh.getVerticesData(VertexBuffer.PositionKind);
  if (!pos) return;
  for (let i = 0; i < pos.length; i += 3) {
    const vx = pos[i];
    const vy = pos[i + 1];
    const vz = pos[i + 2];
    const n1 = Math.sin(vx * 2.8 + vy * 3.1 + seed * 1.7);
    const n2 = Math.cos(vz * 3.2 - vy * 2.4 + seed * 2.9);
    const disp = 1 + (n1 * 0.6 + n2 * 0.4) * strength;
    pos[i] = vx * disp;
    pos[i + 1] = vy * disp * flattenY;
    pos[i + 2] = vz * disp;
  }
  mesh.updateVerticesData(VertexBuffer.PositionKind, pos);
  mesh.createNormals(false);
}

/**
 * Builds a reusable multi-cluster shrub or radiating fern/scrub template mesh for ThinInstances.
 */
export function createShrubTemplate(
  species: ShrubSpecies,
  seed: number,
  scene: Scene,
  materials: NatureMaterials
): Mesh {
  const parts: Mesh[] = [];

  if (species === 'fern') {
    const frondCount = 6;
    for (let i = 0; i < frondCount; i++) {
      const r = seededRandom(seed, i * 11 + 3);
      const angle = (i / frondCount) * Math.PI * 2 + r * 0.4;
      const frond = MeshBuilder.CreateBox(
        `fern-frond-${seed}-${i}`,
        { width: 0.24, height: 0.04, depth: 0.95 + r * 0.35 },
        scene
      );
      const tilt = 0.42 + r * 0.22;
      frond.position.set(Math.cos(angle) * 0.34, 0.26 + r * 0.1, Math.sin(angle) * 0.34);
      Quaternion.RotationYawPitchRoll(
        -angle + Math.PI / 2,
        -tilt,
        0
      ).toEulerAnglesToRef(frond.rotation);
      parts.push(frond);
    }
  } else if (species === 'desertScrub') {
    const clusterCount = 5;
    for (let i = 0; i < clusterCount; i++) {
      const r = seededRandom(seed, i * 13 + 7);
      const angle = (i / clusterCount) * Math.PI * 2 + r * 0.5;
      const tuft = MeshBuilder.CreatePolyhedron(
        `scrub-tuft-${seed}-${i}`,
        { type: 1, size: 0.38 + r * 0.2 },
        scene
      );
      tuft.position.set(Math.cos(angle) * 0.32, 0.32 + r * 0.18, Math.sin(angle) * 0.32);
      tuft.scaling.set(1.15, 0.82, 1.15);
      displaceVertices(tuft, seed + i * 5, 0.22);
      parts.push(tuft);
    }
  } else {
    // Rich woody meadow bush with asymmetric multi-lobe puffs
    const lobeCount = 6;
    for (let i = 0; i < lobeCount; i++) {
      const r = seededRandom(seed, i * 19 + 2);
      const angle = (i / lobeCount) * Math.PI * 2 + r * 0.6;
      const dist = i === 0 ? 0 : 0.36 + r * 0.24;
      const puff = MeshBuilder.CreatePolyhedron(
        `bush-puff-${seed}-${i}`,
        { type: 1, size: i === 0 ? 0.68 : 0.48 + r * 0.18 },
        scene
      );
      puff.position.set(
        Math.cos(angle) * dist,
        (i === 0 ? 0.55 : 0.38) + r * 0.15,
        Math.sin(angle) * dist
      );
      puff.scaling.set(1.1 + r * 0.3, 0.85 + r * 0.2, 1.05 + r * 0.3);
      displaceVertices(puff, seed + i * 9, 0.18);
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
 * Builds a deterministic craggy rock/stone mesh (used both for ThinInstance scenic stones
 * and upgraded destructible cover boulders).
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
    for (let i = 0; i < 3; i++) {
      const pr = seededRandom(seed, index * 37 + i);
      const p = MeshBuilder.CreatePolyhedron(
        `pebble-${seed}-${index}-${i}`,
        { type: 1, size: 0.32 + pr * 0.2 },
        scene
      );
      const ang = (i / 3) * Math.PI * 2 + pr;
      p.position.set(Math.cos(ang) * 0.36, 0.16, Math.sin(ang) * 0.34);
      p.scaling.set(1.2, 0.68, 1.0 + pr * 0.3);
      displaceVertices(p, seed + i * 7, 0.2);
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
      const slab = MeshBuilder.CreatePolyhedron(
        `slab-${seed}-${index}-${layer}`,
        { type: 1, size: (1.85 - layer * 0.38) * (0.9 + lr * 0.2) },
        scene
      );
      slab.position.set((lr - 0.5) * 0.35, 0.45 + layer * 0.65, (r1 - 0.5) * 0.28);
      slab.scaling.set(1.35, 0.44, 1.12);
      slab.rotation.y = lr * Math.PI;
      displaceVertices(slab, seed + layer * 13, 0.18, 0.85);
      parts.push(slab);
    }
    const merged = Mesh.MergeMeshes(parts, true, true, undefined, false, false)!;
    merged.name = `stone-sandstone-${seed}-${index}`;
    merged.material = materials.stoneMat;
    merged.receiveShadows = true;
    shadowGenerator?.addShadowCaster(merged);
    return merged;
  }

  const baseSize = species === 'cliffOutcrop' ? 2.8 : 1.35;
  const rock = MeshBuilder.CreatePolyhedron(
    `rock-${species}-${seed}-${index}`,
    { type: biome === 'snow' || species === 'cliffOutcrop' ? 2 : 1, size: baseSize },
    scene
  );
  rock.scaling.set(
    1.1 + r1 * 0.45,
    species === 'cliffOutcrop' ? 1.25 + r2 * 0.35 : 0.72 + r2 * 0.3,
    1.05 + r1 * 0.4
  );
  displaceVertices(rock, seed + index * 17, 0.24);
  rock.material = materials.stoneMat;
  rock.receiveShadows = true;
  shadowGenerator?.addShadowCaster(rock);
  return rock;
}
