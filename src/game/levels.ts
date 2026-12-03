import type { CoverObject, LevelConfig } from './types';

export const LEVELS: LevelConfig[] = [
  {
    id: 'verdant-valley',
    name: 'Verdant Valley',
    theater: 'Sector 01 · Central Highlands',
    biome: 'grass',
    description:
      'Lush rolling meadows bisected by a shallow river basin, dense pine groves, and reinforced concrete pillboxes.',
    width: 220,
    depth: 110,
    gridX: 160,
    gridZ: 80,
    waterLevel: -2.6,
    sunDirection: [-0.55, -0.72, 0.42],
    sunColor: [1.0, 0.94, 0.84],
    sunIntensity: 2.8,
    skyTopColor: [0.18, 0.41, 0.72],
    skyHorizonColor: [0.68, 0.81, 0.92],
    fogColor: [0.66, 0.78, 0.88],
    fogDensity: 0.0022,
    allowedWeathers: ['clear', 'rain'],
    defaultWeather: 'clear',
    typography: {
      titleFontClass: 'font-display-tactical',
      trackingClass: 'tracking-wide',
      caseStyle: 'uppercase',
      accentColor: '#f59e0b',
      badgeColor: '#65a30d',
      subtitle: 'Temperate Highland Front · Mixed Canopy & River Crossing',
    },
    seed: 101,
  },
  {
    id: 'scorched-dunes',
    name: 'Scorched Dunes',
    theater: 'Sector 02 · Red Erg Basin',
    biome: 'sand',
    description:
      'Sweeping sandstone ridges and wind-carved dunes around a sunken desert oasis, lashed by sudden sandstorms.',
    width: 220,
    depth: 110,
    gridX: 160,
    gridZ: 80,
    waterLevel: -3.2,
    sunDirection: [-0.45, -0.78, 0.43],
    sunColor: [1.0, 0.86, 0.68],
    sunIntensity: 3.1,
    skyTopColor: [0.24, 0.44, 0.68],
    skyHorizonColor: [0.91, 0.76, 0.56],
    fogColor: [0.85, 0.71, 0.52],
    fogDensity: 0.0028,
    allowedWeathers: ['clear', 'sandstorm'],
    defaultWeather: 'sandstorm',
    typography: {
      titleFontClass: 'font-display-tech',
      trackingClass: 'tracking-widest',
      caseStyle: 'uppercase',
      accentColor: '#fb923c',
      badgeColor: '#d97706',
      subtitle: 'Arid Dune Corridor · High Wind Shear & Exposed Mesas',
    },
    seed: 207,
  },
  {
    id: 'glacial-ridge',
    name: 'Glacial Ridge',
    theater: 'Sector 03 · Boreal Pass',
    biome: 'snow',
    description:
      'High-altitude alpine saddle overlooking an icy fjord. Freezing blizzards drive heavy crosswinds across frosted pines.',
    width: 220,
    depth: 110,
    gridX: 160,
    gridZ: 80,
    waterLevel: -2.4,
    sunDirection: [-0.62, -0.58, 0.52],
    sunColor: [0.9, 0.95, 1.0],
    sunIntensity: 2.6,
    skyTopColor: [0.16, 0.28, 0.46],
    skyHorizonColor: [0.76, 0.84, 0.92],
    fogColor: [0.74, 0.82, 0.9],
    fogDensity: 0.0032,
    allowedWeathers: ['clear', 'blizzard'],
    defaultWeather: 'blizzard',
    typography: {
      titleFontClass: 'font-display-tech',
      trackingClass: 'tracking-wider',
      caseStyle: 'normal',
      accentColor: '#38bdf8',
      badgeColor: '#0284c7',
      subtitle: 'Sub-Zero Alpine Ridge · Blizzard Turbulence & Glacial Shelf',
    },
    seed: 319,
  },
  {
    id: 'iron-archipelago',
    name: 'Iron Archipelago',
    theater: 'Sector 04 · Breakwater Strait',
    biome: 'coastal',
    description:
      'Fortified coastal islands separated by deep tidal channels. Mind the water hazards when carving craters near shore.',
    width: 220,
    depth: 110,
    gridX: 160,
    gridZ: 80,
    waterLevel: -0.6,
    sunDirection: [-0.5, -0.66, 0.56],
    sunColor: [1.0, 0.91, 0.78],
    sunIntensity: 2.9,
    skyTopColor: [0.12, 0.3, 0.54],
    skyHorizonColor: [0.64, 0.77, 0.86],
    fogColor: [0.58, 0.72, 0.82],
    fogDensity: 0.0025,
    allowedWeathers: ['clear', 'rain'],
    defaultWeather: 'rain',
    typography: {
      titleFontClass: 'font-display-tactical',
      trackingClass: 'tracking-normal',
      caseStyle: 'uppercase',
      accentColor: '#34d399',
      badgeColor: '#0d9488',
      subtitle: 'Coastal Breakwater Atoll · Tidal Channels & Sea Fortifications',
    },
    seed: 443,
  },
  {
    id: 'pacific-beachhead',
    name: 'Pacific Beachhead',
    theater: 'Sector 05 · Outer Surfline',
    biome: 'sand',
    description:
      'Golden coastal sandbars overlooking a vast rolling western ocean. Fight along the windswept shore and dunes while surf crashes on your left flank.',
    width: 220,
    depth: 110,
    gridX: 160,
    gridZ: 80,
    waterLevel: -0.2,
    sunDirection: [-0.62, -0.58, 0.52],
    sunColor: [1.0, 0.92, 0.78],
    sunIntensity: 3.0,
    skyTopColor: [0.14, 0.37, 0.68],
    skyHorizonColor: [0.74, 0.85, 0.94],
    fogColor: [0.68, 0.8, 0.89],
    fogDensity: 0.0019,
    allowedWeathers: ['clear', 'rain'],
    defaultWeather: 'clear',
    typography: {
      titleFontClass: 'font-display-tactical',
      trackingClass: 'tracking-wide',
      caseStyle: 'uppercase',
      accentColor: '#22d3ee',
      badgeColor: '#0891b2',
      subtitle: 'Western Ocean Surfline · Sandy Shore & Coastal Dunes',
    },
    seed: 557,
    spawnXs: [2, 22, 62, 84],
    waterBody: 'ocean',
    oceanSide: 'left',
  },
];

function seededNoise(x: number, z: number, seed: number): number {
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

function fbm(x: number, z: number, seed: number): number {
  let value = 0;
  let amp = 0.55;
  let freq = 1.0;
  for (let i = 0; i < 4; i++) {
    value += amp * (smoothNoise(x * freq, z * freq, seed + i * 17) * 2 - 1);
    freq *= 2.04;
    amp *= 0.48;
  }
  return value;
}

export function generateLevelHeightmap(level: LevelConfig): Float32Array {
  const cols = level.gridX + 1;
  const rows = level.gridZ + 1;
  const heights = new Float32Array(cols * rows);

  for (let rz = 0; rz < rows; rz++) {
    const vz = (rz / level.gridZ - 0.5) * level.depth;
    // Playable tactical lane runs near Z = 0; background mountains rise at negative/positive Z flanks
    const laneMask = Math.exp(-(vz * vz) / (2 * 18 * 18));
    const backRidge = Math.max(0, (vz - 18) / 36);

    for (let cx = 0; cx < cols; cx++) {
      const vx = (cx / level.gridX - 0.5) * level.width;
      const nx = vx * 0.028;
      const nz = vz * 0.028;

      let h = fbm(nx, nz, level.seed) * 7.5;
      let vistaScale = 1.0;

      if (level.oceanSide === 'left' && level.waterBody === 'ocean') {
        // Sweeping coastline along X ≈ -8: dominant deep open ocean on left (-X), sandy shore & dunes on right (+X)
        const coastX = -8 + Math.sin(vz * 0.055) * 3.8 - vz * 0.12;
        const dx = vx - coastX;

        if (dx <= 0) {
          const seaDist = -dx;
          const shelfDrop = seaDist * 0.25 + Math.pow(seaDist / 26, 1.35) * 2.8;
          const seabedRipple = Math.sin(vx * 0.18 + vz * 0.08) * 0.15;
          h = level.waterLevel - 0.12 - Math.min(10.5, shelfDrop) + seabedRipple;
          vistaScale = 0;
        } else {
          const shoreRise = 1 - Math.exp(-dx / 20);
          const duneMask = Math.min(1, Math.max(0, (dx - 8) / 34));
          const duneWave =
            (Math.sin(vx * 0.058 + vz * 0.032) * 1.9 +
              Math.cos(vx * 0.031 - vz * 0.022) * 1.4) *
            duneMask;
          const sandDetail = fbm(nx * 0.9, nz * 0.9, level.seed) * 2.2 * duneMask;
          const inlandLift = Math.max(0, dx - 32) * 0.048;
          h = level.waterLevel + 0.05 + shoreRise * 4.2 + inlandLift + Math.abs(duneWave) * 0.65 + sandDetail;
          vistaScale = Math.min(1, Math.max(0, (dx - 10) / 38));
        }
      } else if (level.biome === 'grass') {
        // River dip near center x=0, twin elevated plateaus on left/right
        const riverDip = Math.exp(-(vx * vx) / (2 * 14 * 14)) * 7.8;
        const hillLeft = Math.exp(-((vx + 48) * (vx + 48)) / (2 * 26 * 26)) * 5.8;
        const hillRight = Math.exp(-((vx - 48) * (vx - 48)) / (2 * 26 * 26)) * 6.4;
        h = h * 0.65 + hillLeft + hillRight - riverDip + 2.4;
      } else if (level.biome === 'sand') {
        // Sharp dune crests + central oasis depression
        const duneWave = Math.sin(vx * 0.065 + vz * 0.03) * 4.2 + Math.cos(vx * 0.032) * 3.4;
        const oasisDip = Math.exp(-(vx * vx) / (2 * 12 * 12)) * 7.2;
        h = h * 0.55 + Math.abs(duneWave) * 0.85 - oasisDip + 1.2;
      } else if (level.biome === 'snow') {
        // Steep central ridge saddle + icy trench flanks
        const centerPeak = Math.exp(-(vx * vx) / (2 * 24 * 24)) * 10.5;
        const icyBasinL = Math.exp(-((vx + 36) * (vx + 36)) / (2 * 12 * 12)) * 5.2;
        const icyBasinR = Math.exp(-((vx - 36) * (vx - 36)) / (2 * 12 * 12)) * 5.2;
        h = h * 0.7 + centerPeak - icyBasinL - icyBasinR + 2.8;
      } else {
        // Coastal archipelago: islands separated by tidal water channels
        const islandL = Math.exp(-((vx + 56) * (vx + 56)) / (2 * 24 * 24)) * 9.5;
        const islandC = Math.exp(-(vx * vx) / (2 * 16 * 16)) * 7.8;
        const islandR = Math.exp(-((vx - 56) * (vx - 56)) / (2 * 24 * 24)) * 9.5;
        h = h * 0.45 + islandL + islandC + islandR - 3.6;
      }

      // Flatten slightly along the combat lane Z~0 so tanks have playable footing,
      // while boosting majestic background mountain ridges at +Z
      const combatSmooth =
        level.oceanSide === 'left' && vistaScale === 0
          ? h
          : h * (0.78 + 0.22 * (1 - laneMask));
      const vistaBoost =
        vistaScale *
        backRidge *
        backRidge *
        (18 + fbm(nx * 1.4, nz * 1.4, level.seed + 99) * 10);

      heights[rz * cols + cx] = combatSmooth + vistaBoost;
    }
  }

  // Ensure smooth spawn pads for all 4 tanks along Z=0
  const spawnXs = level.spawnXs ?? [-68, -46, 46, 68];
  for (const sx of spawnXs) {
    const padRadius = 9;
    let centerSum = 0;
    let count = 0;
    for (let rz = 0; rz < rows; rz++) {
      const vz = (rz / level.gridZ - 0.5) * level.depth;
      for (let cx = 0; cx < cols; cx++) {
        const vx = (cx / level.gridX - 0.5) * level.width;
        const d = Math.hypot(vx - sx, vz);
        if (d < 3.5) {
          centerSum += heights[rz * cols + cx];
          count++;
        }
      }
    }
    const targetH = Math.max(level.waterLevel + 2.2, count > 0 ? centerSum / count : 2.5);
    for (let rz = 0; rz < rows; rz++) {
      const vz = (rz / level.gridZ - 0.5) * level.depth;
      for (let cx = 0; cx < cols; cx++) {
        const vx = (cx / level.gridX - 0.5) * level.width;
        const d = Math.hypot(vx - sx, vz);
        if (d < padRadius) {
          const t = 1 - d / padRadius;
          const blend = t * t * (3 - 2 * t);
          heights[rz * cols + cx] = heights[rz * cols + cx] * (1 - blend) + targetH * blend;
        }
      }
    }
  }

  return heights;
}

export function generateLevelCover(
  level: LevelConfig,
  sampleHeight: (x: number, z: number) => number
): CoverObject[] {
  const objects: CoverObject[] = [];
  let idx = 0;

  const spawnXs = level.spawnXs ?? [-68, -46, 46, 68];

  // Tactical cover along combat lane Z in [-7, +7] (avoiding spawn pads)
  const coverSpots: Array<{ x: number; z: number; kind: CoverObject['kind'] }> =
    level.oceanSide === 'left'
      ? [
          { x: 11, z: 0.9, kind: 'sandbags' },
          { x: 31, z: -1.3, kind: 'crate' },
          { x: 38, z: 0.5, kind: 'bunker' },
          { x: 45, z: -1.1, kind: 'sandbags' },
          { x: 52, z: 1.5, kind: 'crate' },
          { x: 73, z: -2.2, kind: 'sandbags' },
          { x: 94, z: 1.8, kind: 'bunker' },
        ]
      : [
          { x: -32, z: 0.4, kind: 'bunker' },
          { x: -24, z: -1.8, kind: 'sandbags' },
          { x: -16, z: 1.2, kind: 'crate' },
          { x: 0, z: 0.2, kind: level.biome === 'coastal' ? 'bunker' : 'rock' },
          { x: 16, z: -1.1, kind: 'crate' },
          { x: 24, z: 1.5, kind: 'sandbags' },
          { x: 32, z: -0.4, kind: 'bunker' },
          { x: -57, z: 2.8, kind: 'sandbags' },
          { x: 57, z: -2.6, kind: 'sandbags' },
        ];

  for (const spot of coverSpots) {
    const y = sampleHeight(spot.x, spot.z);
    if (y < level.waterLevel + 0.35) continue;
    const isBunker = spot.kind === 'bunker';
    const isRock = spot.kind === 'rock';
    const isSandbags = spot.kind === 'sandbags';
    const maxHp = isBunker ? 95 : isRock ? 120 : isSandbags ? 55 : 35;

    objects.push({
      id: `cover-${idx++}`,
      kind: spot.kind,
      x: spot.x,
      y,
      z: spot.z,
      radius: isBunker ? 3.2 : isRock ? 2.8 : isSandbags ? 2.4 : 1.7,
      height: isBunker ? 3.4 : isRock ? 3.2 : isSandbags ? 1.8 : 2.1,
      hp: maxHp,
      maxHp,
      destroyed: false,
      rotationY: (seededNoise(spot.x, spot.z, level.seed) - 0.5) * 0.7,
      scale: 1,
    });
  }

  // Environmental trees & rock outcrops in foreground/midground/background for 2.5D depth
  const treeCount = level.biome === 'sand' ? 16 : level.biome === 'snow' ? 38 : 48;
  for (let i = 0; i < treeCount; i++) {
    const rx = (seededNoise(i * 3.1, 1.7, level.seed) - 0.5) * (level.width - 24);
    const rzRaw = seededNoise(i * 5.7, 9.3, level.seed);
    // Keep foreground camera corridor (-24 < Z < -4) clear while populating deep backdrop & flanks
    const rz = rzRaw < 0.16 ? -26 - rzRaw * 40 : 8 + (rzRaw - 0.16) * 46;
    const y = sampleHeight(rx, rz);
    if (y < level.waterLevel + 0.5) continue;
    // Keep away from spawn pads
    if (Math.abs(rz) < 6 && spawnXs.some((sx) => Math.abs(rx - sx) < 9)) {
      continue;
    }
    const kind: CoverObject['kind'] =
      level.biome === 'sand'
        ? i % 3 === 0
          ? 'tree'
          : 'rock'
        : i % 5 === 0
          ? 'rock'
          : 'tree';

    objects.push({
      id: `prop-${idx++}`,
      kind,
      x: rx,
      y,
      z: rz,
      radius: kind === 'tree' ? 1.8 : 2.3,
      height: kind === 'tree' ? 7.5 : 3.0,
      hp: kind === 'tree' ? 30 : 110,
      maxHp: kind === 'tree' ? 30 : 110,
      destroyed: false,
      rotationY: seededNoise(i, 4.4, level.seed) * Math.PI * 2,
      scale: 0.78 + seededNoise(i, 8.8, level.seed) * 0.55,
    });
  }

  return objects;
}

export function getLevelById(id: string): LevelConfig {
  return LEVELS.find((l) => l.id === id) ?? LEVELS[0];
}
