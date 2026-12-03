import { Mesh, Scene, VertexData } from '@babylonjs/core';
import type {
  WaterBounds,
  WaterGeometryConfig,
  WaterGeometryData,
  WaterQualityMode,
} from './WaterTypes';

const QUALITY_GRID_SIZE: Record<
  WaterQualityMode,
  { ocean: number; coastalInnerX: number; coastalInnerZ: number; basin: number }
> = {
  low: { ocean: 56, coastalInnerX: 52, coastalInnerZ: 32, basin: 36 },
  medium: { ocean: 84, coastalInnerX: 76, coastalInnerZ: 44, basin: 52 },
  high: { ocean: 112, coastalInnerX: 100, coastalInnerZ: 58, basin: 68 },
  ultra: { ocean: 144, coastalInnerX: 128, coastalInnerZ: 74, basin: 88 },
};

function resolveEffectiveQuality(
  quality: WaterQualityMode,
  isSoftwareRenderer?: boolean
): WaterQualityMode {
  if (isSoftwareRenderer) return 'low';
  return quality;
}

/**
 * Scans terrain heightmap to locate bounded underwater basins (lakes, ponds, river corridors)
 * while including margin for dynamic waterLevelOffset adjustments.
 */
export function scanWaterBasinBounds(
  width: number,
  depth: number,
  waterLevel: number,
  sampleHeight?: (x: number, z: number) => number,
  marginHeight = 3.8
): WaterBounds {
  const halfW = width * 0.5;
  const halfD = depth * 0.5;
  if (!sampleHeight) {
    return { minX: -halfW, maxX: halfW, minZ: -halfD, maxZ: halfD };
  }

  const samplesX = 44;
  const samplesZ = 28;
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let found = false;

  const threshold = waterLevel + marginHeight;
  for (let iz = 0; iz <= samplesZ; iz++) {
    const z = -halfD + (iz / samplesZ) * depth;
    for (let ix = 0; ix <= samplesX; ix++) {
      const x = -halfW + (ix / samplesX) * width;
      if (sampleHeight(x, z) <= threshold) {
        found = true;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (z < minZ) minZ = z;
        if (z > maxZ) maxZ = z;
      }
    }
  }

  if (!found) {
    return {
      minX: -halfW * 0.35,
      maxX: halfW * 0.35,
      minZ: -halfD * 0.45,
      maxZ: halfD * 0.45,
    };
  }

  const padX = Math.max(8, width * 0.05);
  const padZ = Math.max(8, depth * 0.08);
  return {
    minX: Math.max(-halfW - 12, minX - padX),
    maxX: Math.min(halfW + 12, maxX + padX),
    minZ: Math.max(-halfD - 12, minZ - padZ),
    maxZ: Math.min(halfD + 12, maxZ + padZ),
  };
}

/**
 * Maps normalized [-1..1] coordinate into world coordinate so the inner 66% stays dense
 * over the battlefield and the outer 34% smoothly stretches out to oceanRadius.
 */
function warpCoastalCoordinate(u: number, innerHalfSpan: number, outerRadius: number): number {
  const absU = Math.abs(u);
  const sign = u < 0 ? -1 : 1;
  const split = 0.66;
  if (absU <= split) {
    return (u / split) * innerHalfSpan;
  }
  const t = (absU - split) / (1 - split);
  return sign * (innerHalfSpan + Math.pow(t, 2.5) * Math.max(40, outerRadius - innerHalfSpan));
}

export function buildWaterGeometryData(config: WaterGeometryConfig): WaterGeometryData {
  const quality = resolveEffectiveQuality(config.quality, config.isSoftwareRenderer);
  const spec = QUALITY_GRID_SIZE[quality];
  const cullThreshold = config.cullDryThreshold ?? 3.8;
  const maxGroundHeightToKeep = config.waterLevel + cullThreshold;
  const halfArenaX = config.width * 0.5;
  const halfArenaZ = config.depth * 0.5;

  const rawPos: number[] = [];
  const rawUvs: number[] = [];
  const rawBaseGround: number[] = [];
  const rawOpenSea: number[] = [];
  const rawIdx: number[] = [];

  let nx = spec.basin;
  let nz = spec.basin;
  let cellSize = 2.0;

  if (config.kind === 'ocean') {
    const N = spec.ocean;
    nx = N;
    nz = N;
    const R = config.oceanRadius ?? 900;
    const hasTerrain = Boolean(config.sampleHeight);
    const innerHalfX = halfArenaX + 20;
    const innerHalfZ = halfArenaZ + 20;
    cellSize = hasTerrain
      ? (innerHalfX * 2) / (N * 0.66)
      : (config.width / N) * 1.4;

    for (let j = 0; j <= N; j++) {
      const v = (j / N) * 2 - 1;
      const wz = hasTerrain
        ? warpCoastalCoordinate(v, innerHalfZ, R)
        : Math.sign(v) * Math.pow(Math.abs(v), 2.35) * R;
      for (let i = 0; i <= N; i++) {
        const u = (i / N) * 2 - 1;
        const wx = hasTerrain
          ? warpCoastalCoordinate(u, innerHalfX, R)
          : Math.sign(u) * Math.pow(Math.abs(u), 2.35) * R;
        const inTerrain =
          config.sampleHeight &&
          Math.abs(wx) <= halfArenaX + 2 &&
          Math.abs(wz) <= halfArenaZ + 2;

        let groundH: number;
        let depth: number;
        let openSea = 0;

        if (inTerrain) {
          groundH = config.sampleHeight!(wx, wz);
          depth = config.waterLevel - groundH;
        } else if (config.oceanSide === 'left' && config.sampleHeight) {
          const cx = Math.max(-halfArenaX, Math.min(halfArenaX, wx));
          const cz = Math.max(-halfArenaZ, Math.min(halfArenaZ, wz));
          const edgeH = config.sampleHeight(cx, cz);
          if (wx <= halfArenaX * 0.35 && edgeH <= maxGroundHeightToKeep) {
            groundH = config.waterLevel - 14;
            depth = 14;
            openSea = 1;
          } else {
            groundH = Math.max(maxGroundHeightToKeep + 1.5, edgeH);
            depth = config.waterLevel - groundH;
            openSea = 0;
          }
        } else {
          groundH = config.waterLevel - 14;
          depth = 14;
          openSea = 1;
        }

        rawPos.push(wx, 0, wz);
        rawUvs.push(depth, 1.0);
        rawBaseGround.push(groundH);
        rawOpenSea.push(openSea);
      }
    }
  } else if (config.kind === 'coastal') {
    nx = spec.coastalInnerX;
    nz = spec.coastalInnerZ;
    const outerRadius = config.oceanRadius ?? 680;
    const innerHalfX = halfArenaX + 18;
    const innerHalfZ = halfArenaZ + 18;
    cellSize = (innerHalfX * 2) / (nx * 0.66);

    for (let j = 0; j <= nz; j++) {
      const v = (j / nz) * 2 - 1;
      const wz = warpCoastalCoordinate(v, innerHalfZ, outerRadius);
      for (let i = 0; i <= nx; i++) {
        const u = (i / nx) * 2 - 1;
        const wx = warpCoastalCoordinate(u, innerHalfX, outerRadius);
        const inTerrain =
          config.sampleHeight &&
          Math.abs(wx) <= halfArenaX + 2 &&
          Math.abs(wz) <= halfArenaZ + 2;
        const groundH = inTerrain ? config.sampleHeight!(wx, wz) : config.waterLevel - 12;
        const depth = inTerrain ? config.waterLevel - groundH : 12;
        rawPos.push(wx, 0, wz);
        rawUvs.push(depth, 1.0);
        rawBaseGround.push(groundH);
        rawOpenSea.push(inTerrain ? 0 : 1);
      }
    }
  } else {
    // Bounded lake, pond, or river corridor fitted to terrain depression
    const bounds =
      config.bounds ??
      scanWaterBasinBounds(config.width, config.depth, config.waterLevel, config.sampleHeight, cullThreshold);
    const spanX = Math.max(12, bounds.maxX - bounds.minX);
    const spanZ = Math.max(12, bounds.maxZ - bounds.minZ);
    const aspect = spanX / spanZ;
    if (config.kind === 'river') {
      nx = Math.max(24, Math.round(spec.basin * Math.min(1.1, Math.max(0.65, aspect))));
      nz = Math.max(28, Math.round(spec.basin * Math.min(1.45, Math.max(0.85, 1 / Math.max(0.45, aspect)))));
    } else {
      nx = Math.max(24, Math.round(spec.basin * Math.min(1.3, Math.max(0.75, Math.sqrt(aspect)))));
      nz = Math.max(24, Math.round(spec.basin * Math.min(1.3, Math.max(0.75, Math.sqrt(1 / aspect)))));
    }
    cellSize = Math.max(spanX / nx, spanZ / nz);

    for (let j = 0; j <= nz; j++) {
      const wz = bounds.minZ + (j / nz) * spanZ;
      for (let i = 0; i <= nx; i++) {
        const wx = bounds.minX + (i / nx) * spanX;
        const groundH = config.sampleHeight ? config.sampleHeight(wx, wz) : config.waterLevel - 4;
        const depth = config.sampleHeight ? config.waterLevel - groundH : 4;
        rawPos.push(wx, 0, wz);
        rawUvs.push(depth, 1.0);
        rawBaseGround.push(groundH);
        rawOpenSea.push(0);
      }
    }
  }

  // Filter out completely dry interior triangles so we never draw water under hills/roads/buildings
  const stride = nx + 1;
  const shouldCullDry = Boolean(config.sampleHeight);
  const remap = new Int32Array(rawBaseGround.length).fill(-1);
  const packedPos: number[] = [];
  const packedUvs: number[] = [];
  const packedGround: number[] = [];
  const packedOpenSea: number[] = [];

  const getPackedIndex = (rawVertIdx: number): number => {
    const existing = remap[rawVertIdx];
    if (existing >= 0) return existing;
    const nextIdx = packedGround.length;
    remap[rawVertIdx] = nextIdx;
    packedPos.push(rawPos[rawVertIdx * 3], rawPos[rawVertIdx * 3 + 1], rawPos[rawVertIdx * 3 + 2]);
    packedUvs.push(rawUvs[rawVertIdx * 2], rawUvs[rawVertIdx * 2 + 1]);
    packedGround.push(rawBaseGround[rawVertIdx]);
    packedOpenSea.push(rawOpenSea[rawVertIdx]);
    return nextIdx;
  };

  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const a = j * stride + i;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;

      if (shouldCullDry) {
        const tri1Wet =
          rawOpenSea[a] === 1 ||
          rawOpenSea[c] === 1 ||
          rawOpenSea[b] === 1 ||
          rawBaseGround[a] <= maxGroundHeightToKeep ||
          rawBaseGround[c] <= maxGroundHeightToKeep ||
          rawBaseGround[b] <= maxGroundHeightToKeep;
        if (tri1Wet) {
          rawIdx.push(getPackedIndex(a), getPackedIndex(c), getPackedIndex(b));
        }

        const tri2Wet =
          rawOpenSea[b] === 1 ||
          rawOpenSea[c] === 1 ||
          rawOpenSea[d] === 1 ||
          rawBaseGround[b] <= maxGroundHeightToKeep ||
          rawBaseGround[c] <= maxGroundHeightToKeep ||
          rawBaseGround[d] <= maxGroundHeightToKeep;
        if (tri2Wet) {
          rawIdx.push(getPackedIndex(b), getPackedIndex(c), getPackedIndex(d));
        }
      } else {
        rawIdx.push(getPackedIndex(a), getPackedIndex(c), getPackedIndex(b));
        rawIdx.push(getPackedIndex(b), getPackedIndex(c), getPackedIndex(d));
      }
    }
  }

  // Ensure non-empty valid geometry even if a map starts completely dry
  if (rawIdx.length === 0 && rawBaseGround.length >= 4) {
    const a = getPackedIndex(0);
    const b = getPackedIndex(1);
    const c = getPackedIndex(stride);
    rawIdx.push(a, c, b);
  }

  return {
    positions: new Float32Array(packedPos),
    indices: new Uint32Array(rawIdx),
    uvs: new Float32Array(packedUvs),
    baseGroundHeights: new Float32Array(packedGround),
    isOpenSeaVertex: new Uint8Array(packedOpenSea),
    cellSize,
    vertexCount: packedGround.length,
    triangleCount: rawIdx.length / 3,
    originXZ: [0, 0],
  };
}

export function createWaterMesh(
  scene: Scene,
  config: WaterGeometryConfig,
  name = 'water-surface'
): { mesh: Mesh; data: WaterGeometryData } {
  const data = buildWaterGeometryData(config);
  const mesh = new Mesh(name, scene);
  const vd = new VertexData();
  vd.positions = data.positions;
  vd.indices = data.indices;
  vd.uvs = data.uvs;
  vd.applyToMesh(mesh, true);

  mesh.position.y = config.waterLevel;
  mesh.isPickable = false;
  mesh.receiveShadows = false;
  mesh.alwaysSelectAsActiveMesh = config.kind === 'ocean' || config.kind === 'coastal';

  return { mesh, data };
}
