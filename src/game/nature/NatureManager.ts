import {
  Matrix,
  Mesh,
  Quaternion,
  Scene,
  Vector3,
} from '@babylonjs/core';
import type { VegetationReactionState } from '../environment/VegetationReactions';
import type { ProceduralTextureFactory } from '../graphics/procedural/ProceduralTextureFactory';
import { computeDistanceLodBand } from '../performance/EnvironmentLOD';
import type { CoverObject, LevelConfig } from '../types';
import type { WindSample } from '../weather/WindSystem';
import { TREE_SPECIES_LIST, type NatureStudioConfig } from '../world/StudioConfig';
import type { WorldConfig, WorldQualityTier } from '../world/WorldConfig';
import type { BiomeKind, WorldWeatherState } from '../world/WorldState';
import { GrassSystem, type GrassPlacement } from './GrassSystem';
import { NatureMaterials } from './NatureMaterials';
import { buildDetailedRockMesh, createShrubTemplate } from './ShrubGenerator';
import {
  createTreeTemplateSet,
  type ProceduralTreeSpecies,
  type TreeTemplateSet,
} from './TreeGenerator';

export interface ScenicTreeInstance {
  species: ProceduralTreeSpecies;
  x: number;
  y: number;
  z: number;
  rotY: number;
  scale: number;
  phase: number;
  tint: number;
}

export interface ScenicPropInstance {
  x: number;
  y: number;
  z: number;
  rotY: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  tint: number;
}

export interface NatureInstanceCounts {
  trees: number;
  shrubs: number;
  rocks: number;
  grass: number;
  total: number;
}

function seededRandom(seed: number, index: number): number {
  const x = Math.sin(seed * 12.9898 + index * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Pure placement safety filter ensuring scenic nature NEVER overlaps:
 * - active combat lane (|z| < 7.5)
 * - tank spawn pads (-68, -46, +46, +68)
 * - destructible gameplay CoverObjects
 * - underwater basin (y < waterLevel + 0.35)
 */
export function isScenicPlacementSafe(
  x: number,
  z: number,
  y: number,
  waterLevel: number,
  covers: readonly CoverObject[],
  minCoverClearance = 3.8,
  spawnPointsOrXs: readonly number[] | ReadonlyArray<{ x: number; z: number }> = [-68, -46, 46, 68],
  enforceLegacyCenterLane = typeof spawnPointsOrXs[0] === 'number'
): boolean {
  if (y < waterLevel + 0.35) return false;
  if (enforceLegacyCenterLane && Math.abs(z) < 7.5) return false;

  for (const sp of spawnPointsOrXs) {
    const sx = typeof sp === 'number' ? sp : sp.x;
    const sz = typeof sp === 'number' ? 0 : sp.z;
    if (Math.hypot(x - sx, z - sz) < 11.5) return false;
  }

  for (const c of covers) {
    if (Math.hypot(x - c.x, z - c.z) < c.radius + minCoverClearance) {
      return false;
    }
  }

  return true;
}

export function getBiomeTreeSpecies(biome: BiomeKind, index: number): ProceduralTreeSpecies {
  if (biome === 'sand') {
    return index % 4 === 0 ? 'dead' : 'broadleaf';
  }
  if (biome === 'snow') {
    const r = index % 5;
    if (r === 0) return 'fir';
    if (r === 1) return 'dead';
    return 'spruce';
  }
  if (biome === 'coastal') {
    const r = index % 4;
    return r === 0 ? 'broadleaf' : r === 1 ? 'fir' : 'pine';
  }
  const r = index % 6;
  if (r === 0) return 'broadleaf';
  if (r === 1) return 'spruce';
  if (r === 2) return 'fir';
  return 'pine';
}

interface TreeBatch {
  template: TreeTemplateSet;
  instances: ScenicTreeInstance[];
  trunkMatrices: Float32Array;
  crownMatrices: Float32Array;
  snowMatrices: Float32Array;
}

function buildNatureStructuralKey(config: WorldConfig, studio?: NatureStudioConfig): string {
  if (!studio) {
    return `${config.qualityTier}:${config.natureDensityScale}:${config.grassTuftCount}`;
  }
  const sp = studio.speciesDensityScales;
  return [
    config.qualityTier,
    config.natureDensityScale,
    config.grassTuftCount,
    studio.treeDensityScale,
    sp.pine,
    sp.spruce,
    sp.fir,
    sp.broadleaf,
    sp.dead,
    sp.log,
    studio.treeSizeScale,
    studio.treeSizeVariation,
    studio.grassDensityScale,
    studio.grassVariation,
    studio.shrubDensityScale,
    studio.rockDensityScale,
  ].join('|');
}

export class NatureManager {
  private scene: Scene;
  private materials: NatureMaterials;
  private treeBatches: TreeBatch[] = [];
  private shrubMeshes: Mesh[] = [];
  private stoneMeshes: Mesh[] = [];
  private grassSystem: GrassSystem | null = null;
  private level: LevelConfig;
  private qualityTier: WorldQualityTier;
  private lodDistanceScale = 1.0;
  private crownSwayAccum = 0;

  private treeCountTotal = 0;
  private shrubCountTotal = 0;
  private stoneCountTotal = 0;
  private lastStructuralKey = '';
  private lastWeather: WorldWeatherState;
  private lastReaction: VegetationReactionState | undefined;

  private readonly scaleScratch = new Vector3();
  private readonly posScratch = new Vector3();
  private readonly rotScratch = new Quaternion();
  private readonly matScratch = new Matrix();

  constructor(params: {
    scene: Scene;
    level: LevelConfig;
    config: WorldConfig;
    initialWeather: WorldWeatherState;
    covers: readonly CoverObject[];
    sampleHeight: (x: number, z: number) => number;
    sampleNormalY: (x: number, z: number) => number;
    natureStudio?: NatureStudioConfig;
    textureFactory?: ProceduralTextureFactory;
  }) {
    const {
      scene,
      level,
      config,
      initialWeather,
      covers,
      sampleHeight,
      sampleNormalY,
      natureStudio,
      textureFactory,
    } = params;
    this.scene = scene;
    this.level = level;
    this.qualityTier = config.qualityTier;
    this.lodDistanceScale = config.lodDistanceScale ?? 1.0;
    this.lastWeather = initialWeather;
    this.materials = new NatureMaterials(
      scene,
      level.biome,
      initialWeather,
      config.anisotropy,
      textureFactory,
      config.qualityTier,
      config.isSoftwareRenderer
    );
    this.lastStructuralKey = buildNatureStructuralKey(config, natureStudio);

    this.populateAll(config, covers, sampleHeight, sampleNormalY, natureStudio);
    this.applyWeather(initialWeather);
  }

  private populateAll(
    config: WorldConfig,
    covers: readonly CoverObject[],
    sampleHeight: (x: number, z: number) => number,
    sampleNormalY: (x: number, z: number) => number,
    natureStudio?: NatureStudioConfig
  ): void {
    this.treeCountTotal = 0;
    this.shrubCountTotal = 0;
    this.stoneCountTotal = 0;
    this.populateTrees(this.scene, this.level, config, covers, sampleHeight, sampleNormalY, natureStudio);
    this.populateShrubsAndStones(this.scene, this.level, config, covers, sampleHeight, sampleNormalY, natureStudio);
    this.populateGrass(this.scene, this.level, config, covers, sampleHeight, sampleNormalY, natureStudio);
  }

  private clearGeometryBatches(): void {
    for (const batch of this.treeBatches) {
      batch.template.trunkMesh.dispose();
      batch.template.crownMesh?.dispose();
      batch.template.snowMesh?.dispose();
    }
    this.treeBatches = [];

    for (const m of this.shrubMeshes) m.dispose();
    this.shrubMeshes = [];

    for (const m of this.stoneMeshes) m.dispose();
    this.stoneMeshes = [];

    this.grassSystem?.dispose();
    this.grassSystem = null;
  }

  public rebuildIfStructuralChanged(params: {
    config: WorldConfig;
    natureStudio: NatureStudioConfig;
    covers: readonly CoverObject[];
    sampleHeight: (x: number, z: number) => number;
    sampleNormalY: (x: number, z: number) => number;
  }): boolean {
    const key = buildNatureStructuralKey(params.config, params.natureStudio);
    if (key === this.lastStructuralKey) {
      return false;
    }
    this.lastStructuralKey = key;
    this.qualityTier = params.config.qualityTier;
    this.clearGeometryBatches();
    this.populateAll(
      params.config,
      params.covers,
      params.sampleHeight,
      params.sampleNormalY,
      params.natureStudio
    );
    this.applyWeather(this.lastWeather, this.lastReaction);
    return true;
  }

  private populateTrees(
    scene: Scene,
    level: LevelConfig,
    config: WorldConfig,
    covers: readonly CoverObject[],
    sampleHeight: (x: number, z: number) => number,
    sampleNormalY: (x: number, z: number) => number,
    natureStudio?: NatureStudioConfig
  ): void {
    const baseTreeCount =
      level.biome === 'sand' ? 14 : level.biome === 'snow' ? 34 : 44;
    const densityMult = config.natureDensityScale * (natureStudio?.treeDensityScale ?? 1.0);
    const sizeScale = natureStudio?.treeSizeScale ?? 1.0;
    const sizeVariation = natureStudio?.treeSizeVariation ?? 0.56;

    // Distribute natural biome species quotas + fallen logs + explicit boosted non-biome species
    const biomeTargets = new Map<ProceduralTreeSpecies, number>();
    for (const sp of TREE_SPECIES_LIST) {
      biomeTargets.set(sp, 0);
    }

    const totalBase = Math.max(0, Math.round(baseTreeCount * densityMult));
    for (let i = 0; i < totalBase; i++) {
      const sp = getBiomeTreeSpecies(level.biome, i);
      biomeTargets.set(sp, (biomeTargets.get(sp) ?? 0) + 1);
    }
    // Natural scattered fallen logs scaled with forest density
    const logBase = level.biome === 'sand' ? 2 : 5;
    biomeTargets.set('log', Math.round(logBase * densityMult));

    const speciesTargets = new Map<ProceduralTreeSpecies, number>();
    for (const sp of TREE_SPECIES_LIST) {
      const spScale = natureStudio?.speciesDensityScales[sp] ?? 1.0;
      const baseSp = biomeTargets.get(sp) ?? 0;
      const count =
        baseSp > 0
          ? Math.round(baseSp * spScale)
          : spScale > 1.02
            ? Math.round((spScale - 1) * 10 * Math.max(0.5, densityMult))
            : 0;
      if (count > 0) speciesTargets.set(sp, count);
    }

    const bySpecies = new Map<ProceduralTreeSpecies, ScenicTreeInstance[]>();
    const halfW = level.width * 0.45;
    const halfD = level.depth * 0.44;

    let seedIdx = 0;
    for (const sp of TREE_SPECIES_LIST) {
      const targetForSp = speciesTargets.get(sp) ?? 0;
      if (targetForSp <= 0) continue;

      const list: ScenicTreeInstance[] = [];
      const levelSpawns: ReadonlyArray<{ x: number; z: number }> =
        level.spawnPoints ?? (level.spawnXs ?? [-68, -46, 46, 68]).map((x) => ({ x, z: 0 }));
      for (let attempt = 0; attempt < targetForSp * 3 && list.length < targetForSp; attempt++) {
        seedIdx++;
        const rx = (seededRandom(level.seed, seedIdx * 17 + 1) * 2 - 1) * halfW;
        const rz = (seededRandom(level.seed, seedIdx * 17 + 2) * 2 - 1) * halfD;

        const ry = sampleHeight(rx, rz);
        if (!isScenicPlacementSafe(rx, rz, ry, level.waterLevel, covers, 4.2, levelSpawns, false)) continue;
        if (sampleNormalY(rx, rz) < 0.74) continue;

        const varRand = seededRandom(level.seed, seedIdx * 17 + 4) - 0.5;
        const instScale = Math.max(0.55, (0.98 + varRand * sizeVariation) * sizeScale);

        list.push({
          species: sp,
          x: rx,
          y: ry - 0.12,
          z: rz,
          rotY: seededRandom(level.seed, seedIdx * 17 + 3) * Math.PI * 2,
          scale: instScale,
          phase: (rx * 0.31 + rz * 0.27) % (Math.PI * 2),
          tint: seededRandom(level.seed, seedIdx * 17 + 5),
        });
      }
      if (list.length > 0) {
        bySpecies.set(sp, list);
        this.treeCountTotal += list.length;
      }
    }

    bySpecies.forEach((instances, species) => {
      if (instances.length === 0) return;
      const template = createTreeTemplateSet(species, level.seed + instances.length, scene, this.materials);
      const n = instances.length;
      const trunkMatrices = new Float32Array(n * 16);
      const crownMatrices = new Float32Array(n * 16);
      const snowMatrices = new Float32Array(n * 16);
      const crownColors = new Float32Array(n * 4);

      for (let i = 0; i < n; i++) {
        const inst = instances[i];
        this.scaleScratch.set(inst.scale, inst.scale, inst.scale);
        this.posScratch.set(inst.x, inst.y, inst.z);
        Quaternion.RotationYawPitchRollToRef(inst.rotY, 0, 0, this.rotScratch);
        Matrix.ComposeToRef(this.scaleScratch, this.rotScratch, this.posScratch, this.matScratch);
        this.matScratch.copyToArray(trunkMatrices, i * 16);
        this.matScratch.copyToArray(crownMatrices, i * 16);
        this.matScratch.copyToArray(snowMatrices, i * 16);

        const shade = 0.82 + inst.tint * 0.34;
        crownColors[i * 4] = shade;
        crownColors[i * 4 + 1] = Math.min(1, shade * 1.03);
        crownColors[i * 4 + 2] = shade;
        crownColors[i * 4 + 3] = 1;
      }

      template.trunkMesh.thinInstanceSetBuffer('matrix', trunkMatrices, 16, true);
      template.trunkMesh.thinInstanceRefreshBoundingInfo(false);
      template.trunkMesh.freezeWorldMatrix();

      if (template.crownMesh) {
        template.crownMesh.thinInstanceSetBuffer('matrix', crownMatrices, 16, false);
        template.crownMesh.thinInstanceSetBuffer('color', crownColors, 4, true);
        template.crownMesh.thinInstanceRefreshBoundingInfo(false);
      }
      if (template.snowMesh) {
        template.snowMesh.thinInstanceSetBuffer('matrix', snowMatrices, 16, false);
        template.snowMesh.thinInstanceRefreshBoundingInfo(false);
      }

      this.treeBatches.push({
        template,
        instances,
        trunkMatrices,
        crownMatrices,
        snowMatrices,
      });
    });
  }

  private populateShrubsAndStones(
    scene: Scene,
    level: LevelConfig,
    config: WorldConfig,
    covers: readonly CoverObject[],
    sampleHeight: (x: number, z: number) => number,
    sampleNormalY: (x: number, z: number) => number,
    natureStudio?: NatureStudioConfig
  ): void {
    const shrubCount = Math.round(
      (level.biome === 'sand' ? 28 : 56) *
        config.natureDensityScale *
        (natureStudio?.shrubDensityScale ?? 1.0)
    );
    const stoneCount = Math.round(
      42 * config.natureDensityScale * (natureStudio?.rockDensityScale ?? 1.0)
    );

    const primaryShrub = createShrubTemplate(
      level.biome === 'sand' ? 'desertScrub' : 'bush',
      level.seed + 11,
      scene,
      this.materials
    );
    const fernShrub = createShrubTemplate(
      level.biome === 'sand' ? 'desertScrub' : 'fern',
      level.seed + 23,
      scene,
      this.materials
    );

    const buildPropBatch = (
      mesh: Mesh,
      count: number,
      seedOffset: number,
      minNormalY: number,
      scaleMin: number,
      scaleMax: number,
      allowNearLane: boolean
    ): { mesh: Mesh; count: number } | null => {
      if (count <= 0) {
        mesh.dispose();
        return null;
      }
      const matrices: number[] = [];
      const colors: number[] = [];
      let placed = 0;
      const levelSpawns: ReadonlyArray<{ x: number; z: number }> =
        level.spawnPoints ?? (level.spawnXs ?? [-68, -46, 46, 68]).map((x) => ({ x, z: 0 }));
      for (let i = 0; i < count * 2 && placed < count; i++) {
        const rx = (seededRandom(level.seed + seedOffset, i * 13 + 1) * 2 - 1) * (level.width * 0.45);
        const rz = (seededRandom(level.seed + seedOffset, i * 13 + 2) * 2 - 1) * (level.depth * 0.44);
        const ry = sampleHeight(rx, rz);

        const clearance = allowNearLane ? 2.8 : 3.2;
        if (!isScenicPlacementSafe(rx, rz, ry, level.waterLevel, covers, clearance, levelSpawns, false)) continue;

        if (sampleNormalY(rx, rz) < minNormalY) continue;

        const rScale = seededRandom(level.seed + seedOffset, i * 13 + 3);
        const s = scaleMin + rScale * (scaleMax - scaleMin);
        const rotY = seededRandom(level.seed + seedOffset, i * 13 + 4) * Math.PI * 2;
        const tint = 0.78 + seededRandom(level.seed + seedOffset, i * 13 + 5) * 0.36;

        this.scaleScratch.set(s, s * (0.85 + rScale * 0.3), s);
        this.posScratch.set(rx, ry - 0.05, rz);
        Quaternion.RotationYawPitchRollToRef(rotY, 0, 0, this.rotScratch);
        Matrix.ComposeToRef(this.scaleScratch, this.rotScratch, this.posScratch, this.matScratch);
        const arr = this.matScratch.asArray();
        for (let m = 0; m < 16; m++) matrices.push(arr[m]);
        colors.push(tint, tint, tint, 1);
        placed++;
      }

      if (matrices.length === 0) {
        mesh.dispose();
        return null;
      }

      mesh.thinInstanceSetBuffer('matrix', new Float32Array(matrices), 16, true);
      mesh.thinInstanceSetBuffer('color', new Float32Array(colors), 4, true);
      mesh.thinInstanceRefreshBoundingInfo(false);
      mesh.freezeWorldMatrix();
      return { mesh, count: placed };
    };

    const bushRes = buildPropBatch(primaryShrub, Math.ceil(shrubCount * 0.55), 300, 0.76, 0.55, 0.92, false);
    if (bushRes) {
      this.shrubMeshes.push(bushRes.mesh);
      this.shrubCountTotal += bushRes.count;
    }
    const fernRes = buildPropBatch(fernShrub, Math.floor(shrubCount * 0.45), 450, 0.76, 0.42, 0.72, true);
    if (fernRes) {
      this.shrubMeshes.push(fernRes.mesh);
      this.shrubCountTotal += fernRes.count;
    }

    const pebbles = buildDetailedRockMesh(
      'pebbleCluster',
      level.biome,
      level.seed + 51,
      1,
      scene,
      this.materials
    );
    const fieldstone = buildDetailedRockMesh(
      level.biome === 'sand' ? 'sandstoneSlab' : 'fieldstone',
      level.biome,
      level.seed + 67,
      2,
      scene,
      this.materials
    );

    const pebRes = buildPropBatch(pebbles, Math.ceil(stoneCount * 0.6), 600, 0.55, 0.24, 0.48, true);
    if (pebRes) {
      this.stoneMeshes.push(pebRes.mesh);
      this.stoneCountTotal += pebRes.count;
    }
    const stoneRes = buildPropBatch(fieldstone, Math.floor(stoneCount * 0.4), 750, 0.58, 0.38, 0.78, false);
    if (stoneRes) {
      this.stoneMeshes.push(stoneRes.mesh);
      this.stoneCountTotal += stoneRes.count;
    }
  }

  private populateGrass(
    scene: Scene,
    level: LevelConfig,
    config: WorldConfig,
    covers: readonly CoverObject[],
    sampleHeight: (x: number, z: number) => number,
    sampleNormalY: (x: number, z: number) => number,
    natureStudio?: NatureStudioConfig
  ): void {
    const grassScale = natureStudio?.grassDensityScale ?? 1.0;
    const grassHeightScale = natureStudio?.grassHeightScale ?? 1.0;
    const grassVar = natureStudio?.grassVariation ?? 0.85;
    const isGrassBiome = level.biome === 'grass' || level.biome === 'coastal';
    const placements: GrassPlacement[] = [];

    const levelSpawns: ReadonlyArray<{ x: number; z: number }> =
      level.spawnPoints ?? (level.spawnXs ?? [-68, -46, 46, 68]).map((x) => ({ x, z: 0 }));

    if (isGrassBiome) {
      // Stratified jittered grid carpeting 100% of grassy terrain surfaces (above shoreline mud & below sheer cliff rock)
      const targetCells = Math.max(
        180,
        Math.round(config.grassTuftCount * grassScale * 1.08)
      );
      const spanX = level.width * 0.96;
      const spanZ = level.depth * 0.94;
      const cellSize = Math.max(1.3, Math.sqrt((spanX * spanZ) / targetCells));
      const cols = Math.max(8, Math.round(spanX / cellSize));
      const rows = Math.max(8, Math.round(spanZ / cellSize));
      const dxCell = spanX / cols;
      const dzCell = spanZ / rows;
      const startX = -spanX * 0.5;
      const startZ = -spanZ * 0.5;
      // LOD1 mat already spans ~2.3m locally, so ~0.54*cell keeps dense overlap without stretching blade thickness
      const overlapXZ = Math.max(0.95, Math.max(dxCell, dzCell) * 0.54);

      for (let gz = 0; gz < rows; gz++) {
        for (let gx = 0; gx < cols; gx++) {
          const cellSeed = level.seed + 900 + gz * 997 + gx * 131;
          const jx = (seededRandom(cellSeed, 1) - 0.5) * 0.92 * dxCell;
          const jz = (seededRandom(cellSeed, 2) - 0.5) * 0.92 * dzCell;
          const rx = startX + (gx + 0.5) * dxCell + jx;
          const rz = startZ + (gz + 0.5) * dzCell + jz;

          const ry = sampleHeight(rx, rz);
          const minElevation = level.biome === 'coastal' ? level.waterLevel + 0.72 : level.waterLevel + 0.52;
          if (ry < minElevation) continue;

          const ny = sampleNormalY(rx, rz);
          // Match GroundEffects cliff threshold cleanly so all grassy meadows & slopes are blanketed
          if (ny < 0.72) continue;

          let blockedByCover = false;
          for (const c of covers) {
            if (Math.hypot(rx - c.x, rz - c.z) < c.radius * 0.45 + 0.4) {
              blockedByCover = true;
              break;
            }
          }
          if (blockedByCover) continue;

          // Gently tamp height directly beneath tank spawn pads so tanks sit naturally in grass
          let spawnTamp = 1.0;
          for (const sp of levelSpawns) {
            const distSp = Math.hypot(rx - sp.x, rz - sp.z);
            if (distSp < 4.2) {
              spawnTamp = Math.min(spawnTamp, 0.56 + (distSp / 4.2) * 0.35);
            }
          }

          const rScale = seededRandom(cellSeed, 3) - 0.5;
          const rHeight = seededRandom(cellSeed, 4) - 0.5;
          const meadowWave = 0.92 + 0.22 * Math.sin(rx * 0.08 + rz * 0.11);
          const sxz = overlapXZ * (1.0 + rScale * 0.26 * grassVar);
          const sy = Math.max(
            0.42,
            0.9 * grassHeightScale * meadowWave * spawnTamp * (1.0 + rHeight * 0.42 * grassVar)
          );

          placements.push({
            x: rx,
            y: ry,
            z: rz,
            rotY: seededRandom(cellSeed, 5) * Math.PI * 2,
            scaleX: sxz,
            scaleY: sy,
            scaleZ: sxz,
            phase: (rx * 0.45 + rz * 0.35) % (Math.PI * 2),
            tint: seededRandom(cellSeed, 6),
            active: true,
          });
        }
      }
    } else {
      // Arid & alpine biomes keep scattered sheltered tufts rather than continuous meadow turf
      const targetTufts = Math.round(
        config.grassTuftCount * (level.biome === 'sand' ? 0.06 : 0.1) * grassScale
      );
      for (let i = 0; i < targetTufts * 2 && placements.length < targetTufts; i++) {
        const rx = (seededRandom(level.seed + 900, i * 11 + 1) * 2 - 1) * (level.width * 0.46);
        const rz = (seededRandom(level.seed + 900, i * 11 + 2) * 2 - 1) * (level.depth * 0.44);
        const ry = sampleHeight(rx, rz);
        if (ry < level.waterLevel + 0.45) continue;
        if (sampleNormalY(rx, rz) < 0.8) continue;

        let blocked = false;
        for (const c of covers) {
          if (Math.hypot(rx - c.x, rz - c.z) < c.radius + 1.2) {
            blocked = true;
            break;
          }
        }
        if (blocked) continue;

        const rScale = seededRandom(level.seed + 900, i * 11 + 3) - 0.5;
        const rHeight = seededRandom(level.seed + 900, i * 11 + 4) - 0.5;
        const sxz = Math.max(0.5, 0.92 + rScale * 0.45 * grassVar);
        const sy = Math.max(0.4, 0.85 * grassHeightScale + rHeight * 0.45 * grassVar);
        placements.push({
          x: rx,
          y: ry,
          z: rz,
          rotY: seededRandom(level.seed + 900, i * 11 + 5) * Math.PI * 2,
          scaleX: sxz,
          scaleY: sy,
          scaleZ: sxz,
          phase: (rx * 0.45 + rz * 0.35) % (Math.PI * 2),
          tint: seededRandom(level.seed + 900, i * 11 + 6),
          active: true,
        });
      }
    }

    this.grassSystem = new GrassSystem(scene, level, config, this.materials, placements);
  }

  public applyWeather(weather: WorldWeatherState, reaction?: VegetationReactionState): void {
    this.lastWeather = weather;
    this.lastReaction = reaction;
    const palette = this.materials.applyWeather(this.level.biome, weather, reaction);
    this.grassSystem?.updatePaletteColors(palette);

    const snowAmount = reaction ? reaction.branchSnowLoad : weather.snowCoverage;
    const showSnow = snowAmount > 0.28 || (this.level.biome === 'snow' && snowAmount > 0.05);
    for (const batch of this.treeBatches) {
      if (batch.template.snowMesh) {
        batch.template.snowMesh.setEnabled(showSnow);
      }
    }
  }

  public notifyCrater(
    cx: number,
    cz: number,
    radius: number,
    sampleHeight: (x: number, z: number) => number
  ): void {
    this.grassSystem?.carveRadius(cx, cz, radius, sampleHeight);
  }

  public update(
    wind: WindSample,
    camX: number,
    camZ: number,
    dt: number,
    grassScaleFactor = 1.0,
    foliageFlutterScale = 1.0
  ): void {
    this.grassSystem?.update(wind, camX, camZ, dt, grassScaleFactor);

    // Subtle wind-responsive foliage sway on tree crowns
    const swayInterval =
      this.qualityTier === 'low'
        ? 0.25
        : this.qualityTier === 'medium'
          ? 0.14
          : this.qualityTier === 'high'
            ? 0.07
            : 0.05;
    this.crownSwayAccum += dt;
    if (this.crownSwayAccum < swayInterval) return;
    this.crownSwayAccum = 0;

    if (wind.speed < 1.8 && foliageFlutterScale <= 1.05 && this.treeBatches.length > 0) {
      return;
    }

    const baseLeanZ = -(wind.x * 0.0042);
    const baseLeanX = wind.z * 0.0032;

    for (const batch of this.treeBatches) {
      const crown = batch.template.crownMesh;
      const snow = batch.template.snowMesh;
      if (!crown && !snow) continue;

      const list = batch.instances;
      let anyUpdated = false;
      for (let i = 0; i < list.length; i++) {
        const inst = list[i];
        const dx = inst.x - camX;
        const dz = inst.z - camZ;
        const band = computeDistanceLodBand(dx * dx + dz * dz, 85, 165, this.lodDistanceScale);
        if (band === 'culled') continue;

        const lodAmp = band === 'far' ? 0.35 : 1.0;
        const osc =
          Math.sin(wind.elapsedSeconds * 1.9 + inst.phase) *
          (0.012 + wind.speed * 0.0022) *
          foliageFlutterScale *
          lodAmp;
        const tiltZ = baseLeanZ - osc;
        const tiltX =
          baseLeanX +
          Math.cos(wind.elapsedSeconds * 1.5 + inst.phase) *
            0.008 *
            foliageFlutterScale *
            lodAmp;

        this.scaleScratch.set(inst.scale, inst.scale, inst.scale);
        this.posScratch.set(inst.x, inst.y, inst.z);
        Quaternion.RotationYawPitchRollToRef(inst.rotY, tiltX, tiltZ, this.rotScratch);
        Matrix.ComposeToRef(this.scaleScratch, this.rotScratch, this.posScratch, this.matScratch);
        this.matScratch.copyToArray(batch.crownMatrices, i * 16);
        if (snow && snow.isEnabled()) {
          this.matScratch.copyToArray(batch.snowMatrices, i * 16);
        }
        anyUpdated = true;
      }

      if (!anyUpdated) continue;
      if (crown) {
        crown.thinInstanceBufferUpdated('matrix');
      }
      if (snow && snow.isEnabled()) {
        snow.thinInstanceBufferUpdated('matrix');
      }
    }
  }

  public applyQualityConfig(config: WorldConfig): void {
    this.qualityTier = config.qualityTier;
    this.lodDistanceScale = config.lodDistanceScale ?? 1.0;
    this.materials.applyQualityConfig(config.anisotropy, config.isSoftwareRenderer);
    this.grassSystem?.applyQualityConfig(config);
  }

  public getMaterials(): NatureMaterials {
    return this.materials;
  }

  public getInstanceCounts(): NatureInstanceCounts {
    const grass = this.grassSystem?.getActiveInstanceCount() ?? 0;
    return {
      trees: this.treeCountTotal,
      shrubs: this.shrubCountTotal,
      rocks: this.stoneCountTotal,
      grass,
      total: this.treeCountTotal + this.shrubCountTotal + this.stoneCountTotal + grass,
    };
  }

  public getReflectionMeshes(): Mesh[] {
    const meshes: Mesh[] = [];
    for (const batch of this.treeBatches) {
      meshes.push(batch.template.trunkMesh);
      if (batch.template.crownMesh) meshes.push(batch.template.crownMesh);
      if (batch.template.snowMesh && batch.template.snowMesh.isEnabled()) {
        meshes.push(batch.template.snowMesh);
      }
    }
    for (const m of this.shrubMeshes) meshes.push(m);
    for (const m of this.stoneMeshes) meshes.push(m);
    return meshes;
  }

  public dispose(): void {
    this.clearGeometryBatches();
    this.materials.dispose();
  }
}

