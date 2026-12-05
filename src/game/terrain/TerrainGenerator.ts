import type { LevelConfig, TankSpawnPoint } from '../types';

export function seededNoise(x: number, z: number, seed: number): number {
  const n = Math.sin(x * 12.9898 + z * 78.233 + seed * 37.719) * 43758.5453;
  return n - Math.floor(n);
}

function smoothNoise(x: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);

  const a = seededNoise(ix, iz, seed);
  const b = seededNoise(ix + 1, iz, seed);
  const c = seededNoise(ix, iz + 1, seed);
  const d = seededNoise(ix + 1, iz + 1, seed);

  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

export function fbm(x: number, z: number, seed: number, octaves = 4): number {
  let value = 0;
  let amp = 0.55;
  let freq = 1.0;
  for (let i = 0; i < octaves; i++) {
    value += amp * (smoothNoise(x * freq, z * freq, seed + i * 17) * 2 - 1);
    freq *= 2.04;
    amp *= 0.48;
  }
  return value;
}

export function ridgedFbm(x: number, z: number, seed: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.52;
  let freq = 1.0;
  let weight = 1.0;
  for (let i = 0; i < octaves; i++) {
    const n = smoothNoise(x * freq, z * freq, seed + i * 29) * 2 - 1;
    let signal = 1 - Math.abs(n);
    signal = signal * signal * weight;
    weight = Math.max(0.25, Math.min(1, signal * 1.4));
    sum += signal * amp;
    freq *= 2.08;
    amp *= 0.5;
  }
  return sum;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0 || 1e-5)));
  return t * t * (3 - 2 * t);
}

function gaussian2D(x: number, z: number, cx: number, cz: number, rx: number, rz: number): number {
  const dx = (x - cx) / rx;
  const dz = (z - cz) / rz;
  return Math.exp(-0.5 * (dx * dx + dz * dz));
}

function mesaPlateau(
  x: number,
  z: number,
  cx: number,
  cz: number,
  rx: number,
  rz: number,
  height: number,
  flatness = 0.45
): number {
  const d = Math.hypot((x - cx) / rx, (z - cz) / rz);
  const t = 1 - smoothstep(flatness, 1.0, d);
  return t * height;
}

function terraceQuantize(h: number, stepHeight: number, sharpness = 0.55): number {
  const band = Math.floor(h / stepHeight);
  const frac = h / stepHeight - band;
  const stepped = band + smoothstep(0.15, 0.85, frac);
  return h * (1 - sharpness) + stepped * stepHeight * sharpness;
}

export function resolveSpawnPoints(level: Pick<LevelConfig, 'spawnPoints' | 'spawnXs'>): TankSpawnPoint[] {
  if (level.spawnPoints && level.spawnPoints.length === 4) {
    return level.spawnPoints.map((p) => ({ ...p }));
  }
  const xs = level.spawnXs ?? [-68, -46, 46, 68];
  const zs = [-18, 22, -16, 20];
  const roles: TankSpawnPoint['role'][] = ['ridge', 'valley', 'flank', 'peak'];
  return xs.map((x, idx) => ({
    x,
    z: level.spawnXs ? 0 : zs[idx],
    role: roles[idx],
  }));
}

function sampleDesertCanyonHeight(vx: number, vz: number, level: LevelConfig): number {
  const nx = vx * 0.017;
  const nz = vz * 0.017;

  // High desert mesa plateau baseline (+15m..+24m)
  const baseStrata = 14.5 + fbm(nx * 0.9, nz * 0.9, level.seed, 4) * 5.2 + ridgedFbm(nx * 0.6, nz * 0.6, level.seed + 11) * 4.5;

  // Main winding canyon centerline curving across the wide battlefield
  const mainCanyonZ =
    Math.sin(vx * 0.022 + 0.4) * 28 + Math.cos(vx * 0.011 - 0.5) * 14;
  const mainWidth = 22 + Math.sin(vx * 0.037) * 5;
  const dMain = Math.abs(vz - mainCanyonZ);
  const mainCut = 1 - smoothstep(mainWidth * 0.42, mainWidth * 1.38, dMain);

  // Secondary cross-gorge intersecting near center & right flank
  const crossX = 12 + Math.sin(vz * 0.026) * 24;
  const dCross = Math.abs(vx - crossX);
  const crossCut = (1 - smoothstep(10, 26, dCross)) * (1 - smoothstep(55, 88, Math.abs(vz)));

  // Western side-canyon ambush pocket
  const westPocket = gaussian2D(vx, vz, -78, 34, 24, 18) * 0.85;
  const canyonCarve = Math.min(1, Math.max(mainCut, crossCut * 0.88, westPocket));

  // Terraced canyon walls (distinct sandstone rock ledges during climb)
  const terracedPlateau = terraceQuantize(baseStrata, 4.2, 0.58);
  const floorHeight = -6.2 + fbm(nx * 1.8, nz * 1.8, level.seed + 37, 3) * 1.6;
  let h = terracedPlateau * (1 - canyonCarve) + floorHeight * canyonCarve;

  // Sculpt distinct sandstone buttes/spires on opposing flanks & tactical overlook mesas
  h += mesaPlateau(vx, vz, -102, -46, 30, 24, 8.5, 0.42);
  h += mesaPlateau(vx, vz, 98, 48, 32, 24, 9.2, 0.4);
  h += mesaPlateau(vx, vz, -40, 56, 26, 20, 6.2, 0.35);
  h += mesaPlateau(vx, vz, 46, -54, 28, 22, 6.8, 0.38);

  // Deep seasonal slot depression right along lowest gorge channel (pools near waterLevel = -8.5)
  const riverBed = (1 - smoothstep(4.5, 11.5, dMain)) * 3.1;
  h -= riverBed;

  return h;
}

function sampleDeepValleyHeight(vx: number, vz: number, level: LevelConfig): number {
  const nx = vx * 0.018;
  const nz = vz * 0.018;

  // Sinuous fertile valley corridor curving gently across X & Z
  const valleyCenterZ = Math.sin(vx * 0.018 - 0.3) * 18;
  const distFromValley = Math.abs(vz - valleyCenterZ);
  const valleyHalfWidth = 34 + Math.cos(vx * 0.025) * 7;

  // Dramatic rise from deep sunken floor (-5m) to towering mountain walls (+24m)
  const wallT = smoothstep(valleyHalfWidth * 0.35, valleyHalfWidth * 2.15, distFromValley);
  const ridgeDetail = ridgedFbm(nx * 1.15, nz * 1.15, level.seed + 19, 4) * 13.5;
  const rollingHills = fbm(nx * 1.3, nz * 1.3, level.seed, 4) * 3.8;

  const baseFloor = -5.2 + rollingHills * 0.55;
  const mountainHeight = 14.0 + ridgeDetail + rollingHills * 0.9;

  let h = baseFloor * (1 - wallT) + mountainHeight * wallT;

  // Mid-valley foothill terraces & defensive spurs jutting into the basin
  h += mesaPlateau(vx, vz, -74, -22, 24, 18, 8.8, 0.35);
  h += mesaPlateau(vx, vz, 76, 24, 24, 18, 9.4, 0.35);
  h += gaussian2D(vx, vz, -18, 28, 22, 16) * 5.8;
  h += gaussian2D(vx, vz, 24, -26, 22, 16) * 6.2;

  // Natural creek trough meandering along deepest valley spine
  const creekZ = valleyCenterZ + Math.sin(vx * 0.042 + 1.1) * 7;
  const creekCut = (1 - smoothstep(3.5, 11.0, Math.abs(vz - creekZ))) * 2.4;
  h -= creekCut;

  // Outer perimeter alpine rim lift at far ±X ends so valley feels enclosed by peaks
  const endBowl = smoothstep(level.width * 0.34, level.width * 0.49, Math.abs(vx));
  h += endBowl * (10.5 + ridgedFbm(nx, nz, level.seed + 71, 3) * 6.5);

  return h;
}

function sampleCalderaHeight(vx: number, vz: number, level: LevelConfig): number {
  const nx = vx * 0.019;
  const nz = vz * 0.019;
  const r = Math.hypot(vx / 1.18, vz);

  // Sunken central crater lake around r < 28, inner ring terrace r ~ 48, high outer bastion rim r ~ 88
  const centerPool = gaussian2D(vx, vz, 0, 0, 28, 22) * 8.2;
  const innerRing = Math.exp(-Math.pow((r - 50) / 17, 2)) * 8.5;
  const outerRim = Math.exp(-Math.pow((r - 92) / 26, 2)) * 16.5;

  // Radial saddles / mountain passes cutting through the crater ring for multi-lane combat
  const angle = Math.atan2(vz, vx);
  const passMask = 0.55 + 0.45 * Math.cos(angle * 3 + 0.6);

  const crag = ridgedFbm(nx * 1.25, nz * 1.25, level.seed + 23, 4) * 9.5;
  const detail = fbm(nx * 1.4, nz * 1.4, level.seed, 4) * 3.4;

  let h = (innerRing + outerRim * passMask + crag * 0.68 + detail) - centerPool - 1.5;
  h = terraceQuantize(h, 3.8, 0.32);

  // Twin citadel plateaus on diagonal flanks for dramatic vertical duels
  h += mesaPlateau(vx, vz, -84, -36, 22, 18, 6.2, 0.45);
  h += mesaPlateau(vx, vz, 86, 38, 22, 18, 6.8, 0.45);
  return h;
}

function sampleUpgradedStandardHeight(vx: number, vz: number, level: LevelConfig): number {
  const nx = vx * 0.022;
  const nz = vz * 0.022;
  const noiseBase = fbm(nx, nz, level.seed, 4) * 6.2;
  const ridge = ridgedFbm(nx * 0.9, nz * 0.9, level.seed + 53, 3) * 7.5;
  const outerRimLift =
    smoothstep(level.depth * 0.24, level.depth * 0.48, Math.abs(vz)) * (11.5 + ridge * 0.65);

  if (level.terrainProfile === 'ocean-shore' || (level.oceanSide === 'left' && level.waterBody === 'ocean')) {
    // Sweeping coastline along X ≈ -8: deep ocean (-X) and multi-level sandy dunes + bluffs (+X)
    const coastX = -8 + Math.sin(vz * 0.042) * 5.2 - vz * 0.09;
    const dx = vx - coastX;

    if (dx <= 0) {
      const seaDist = -dx;
      const shelfDrop = seaDist * 0.25 + Math.pow(seaDist / 26, 1.35) * 2.8;
      const seabedRipple = Math.sin(vx * 0.16 + vz * 0.08) * 0.15;
      return level.waterLevel - 0.12 - Math.min(11.5, shelfDrop) + seabedRipple;
    }

    const shoreRise = 1 - Math.exp(-dx / 22);
    const duneMask = Math.min(1, Math.max(0, (dx - 8) / 30));
    const duneWave =
      (Math.sin(vx * 0.052 + vz * 0.036) * 2.4 +
        Math.cos(vx * 0.028 - vz * 0.024) * 1.9) *
      duneMask;
    const sandDetail = fbm(nx * 0.95, nz * 0.95, level.seed, 4) * 2.6 * duneMask;
    const headlandNorth = gaussian2D(vx, vz, 88, 52, 34, 24) * 9.5;
    const headlandSouth = gaussian2D(vx, vz, 72, -48, 30, 22) * 7.5;
    const inlandLift = Math.max(0, dx - 30) * 0.065;
    return (
      level.waterLevel +
      0.1 +
      shoreRise * 4.4 +
      inlandLift +
      Math.abs(duneWave) * 0.72 +
      sandDetail +
      headlandNorth +
      headlandSouth
    );
  }

  if (level.biome === 'grass') {
    // Winding river gorge + multi-tier opposing hillside ridges & flanking terraces
    const riverX = Math.sin(vz * 0.03) * 14;
    const riverDip = Math.exp(-Math.pow((vx - riverX) / 14, 2)) * 7.8;
    const ridgeNW = gaussian2D(vx, vz, -78, 32, 34, 24) * 10.5;
    const ridgeSW = gaussian2D(vx, vz, -68, -28, 28, 22) * 7.2;
    const ridgeNE = gaussian2D(vx, vz, 74, -26, 32, 24) * 10.8;
    const ridgeSE = gaussian2D(vx, vz, 82, 34, 30, 22) * 8.4;
    return noiseBase * 0.65 + ridge * 0.32 + ridgeNW + ridgeSW + ridgeNE + ridgeSE - riverDip + outerRimLift + 1.4;
  }

  if (level.biome === 'sand') {
    // Sculpted mega-dunes, desert sandstone mesas & sunken oasis hollow
    const duneWave = Math.sin(vx * 0.052 + vz * 0.034) * 4.8 + Math.cos(vx * 0.028 - vz * 0.022) * 3.8;
    const oasisDip = gaussian2D(vx, vz, 0, 4, 16, 14) * 7.4;
    const mesaNW = mesaPlateau(vx, vz, -82, 36, 24, 18, 8.8, 0.42);
    const mesaSE = mesaPlateau(vx, vz, 84, -34, 26, 18, 9.6, 0.42);
    return noiseBase * 0.52 + Math.abs(duneWave) * 0.85 - oasisDip + mesaNW + mesaSE + outerRimLift * 0.85 + 0.8;
  }

  if (level.biome === 'snow') {
    // Alpine spine with stepped glacial shelves, flanking peaks & frozen ravines
    const centralSpine = gaussian2D(vx, vz, 0, 0, 32, 46) * 11.2;
    const trenchL = gaussian2D(vx, vz, -46, -12, 16, 34) * 5.6;
    const trenchR = gaussian2D(vx, vz, 46, 12, 16, 34) * 5.6;
    const peakNW = gaussian2D(vx, vz, -88, 38, 28, 22) * 12.2;
    const peakSE = gaussian2D(vx, vz, 86, -36, 28, 22) * 12.5;
    return noiseBase * 0.62 + ridge * 0.55 + centralSpine + peakNW + peakSE - trenchL - trenchR + outerRimLift + 1.8;
  }

  // Coastal archipelago: multi-island bastion scattered across X and Z deep tidal channels
  const islSW = gaussian2D(vx, vz, -82, -26, 28, 22) * 14.5 + mesaPlateau(vx, vz, -82, -26, 20, 16, 4.2, 0.4);
  const islNW = gaussian2D(vx, vz, -64, 34, 26, 20) * 13.8 + mesaPlateau(vx, vz, -64, 34, 18, 14, 3.6, 0.4);
  const islC = gaussian2D(vx, vz, 0, 2, 22, 18) * 11.8 + ridge * 0.35;
  const islNE = gaussian2D(vx, vz, 78, 28, 28, 22) * 15.2 + mesaPlateau(vx, vz, 78, 28, 20, 16, 4.5, 0.4);
  const islSE = gaussian2D(vx, vz, 70, -32, 24, 20) * 12.6;
  return noiseBase * 0.55 + islSW + islNW + islC + islNE + islSE - 6.2 + outerRimLift * 0.65;
}

/**
 * Generates a genuinely multi-level 3D heightfield with per-spawn landing pads
 * instead of flattening Z = 0 into a single horizontal line.
 */
export function buildMultiLevelHeightmap(level: LevelConfig): Float32Array {
  const cols = level.gridX + 1;
  const rows = level.gridZ + 1;
  const heights = new Float32Array(cols * rows);
  const profile = level.terrainProfile;

  for (let rz = 0; rz < rows; rz++) {
    const vz = (rz / level.gridZ - 0.5) * level.depth;
    for (let cx = 0; cx < cols; cx++) {
      const vx = (cx / level.gridX - 0.5) * level.width;
      let h: number;

      if (profile === 'desert-canyon') {
        h = sampleDesertCanyonHeight(vx, vz, level);
      } else if (profile === 'deep-valley') {
        h = sampleDeepValleyHeight(vx, vz, level);
      } else if (profile === 'caldera') {
        h = sampleCalderaHeight(vx, vz, level);
      } else {
        h = sampleUpgradedStandardHeight(vx, vz, level);
      }

      heights[rz * cols + cx] = h;
    }
  }

  // Carve localized level firing pads strictly around each 3D tank spawn point (x, z)
  const spawns = resolveSpawnPoints(level);
  for (const sp of spawns) {
    const padRadius = sp.role === 'valley' ? 9.5 : 8.5;
    let centerSum = 0;
    let count = 0;
    for (let rz = 0; rz < rows; rz++) {
      const vz = (rz / level.gridZ - 0.5) * level.depth;
      if (Math.abs(vz - sp.z) > 4.2) continue;
      for (let cx = 0; cx < cols; cx++) {
        const vx = (cx / level.gridX - 0.5) * level.width;
        if (Math.hypot(vx - sp.x, vz - sp.z) <= 3.6) {
          centerSum += heights[rz * cols + cx];
          count++;
        }
      }
    }
    const rawCenter = count > 0 ? centerSum / count : level.waterLevel + 3.0;
    const minSafeY = level.waterLevel + 2.0;
    const targetH = Math.max(minSafeY, rawCenter);

    for (let rz = 0; rz < rows; rz++) {
      const vz = (rz / level.gridZ - 0.5) * level.depth;
      if (Math.abs(vz - sp.z) > padRadius) continue;
      for (let cx = 0; cx < cols; cx++) {
        const vx = (cx / level.gridX - 0.5) * level.width;
        const d = Math.hypot(vx - sp.x, vz - sp.z);
        if (d < padRadius) {
          const t = 1 - d / padRadius;
          const blend = t * t * (3 - 2 * t);
          const idx = rz * cols + cx;
          heights[idx] = heights[idx] * (1 - blend) + targetH * blend;
        }
      }
    }
  }

  return heights;
}
