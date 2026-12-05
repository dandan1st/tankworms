import { sampleTerrainNormal } from './ballistics';
import {
  buildMultiLevelHeightmap,
  resolveSpawnPoints,
  seededNoise,
} from './terrain/TerrainGenerator';
import type { CoverObject, LevelConfig } from './types';

export const LEVELS: LevelConfig[] = [
  {
    id: 'verdant-valley',
    name: 'Verdant Valley',
    theater: 'Sector 01 · Central Highlands',
    biome: 'grass',
    description:
      'Wide multi-tier highland meadows bisected by a winding river gorge, forested ridges, and staggered concrete pillboxes.',
    width: 280,
    depth: 180,
    gridX: 192,
    gridZ: 128,
    waterLevel: -2.6,
    sunDirection: [-0.55, -0.72, 0.42],
    sunColor: [1.0, 0.94, 0.84],
    sunIntensity: 2.8,
    skyTopColor: [0.18, 0.41, 0.72],
    skyHorizonColor: [0.68, 0.81, 0.92],
    fogColor: [0.66, 0.78, 0.88],
    fogDensity: 0.0018,
    allowedWeathers: ['clear', 'rain'],
    defaultWeather: 'clear',
    typography: {
      titleFontClass: 'font-display-tactical',
      trackingClass: 'tracking-wide',
      caseStyle: 'uppercase',
      accentColor: '#f59e0b',
      badgeColor: '#65a30d',
      subtitle: 'Temperate Highland Front · Terraced Ridges & River Gorge',
    },
    seed: 101,
    terrainProfile: 'valley-river',
    waterBody: 'river',
    spawnPoints: [
      { x: -78, z: 30, role: 'ridge' },
      { x: -56, z: -26, role: 'valley' },
      { x: 64, z: -24, role: 'ridge' },
      { x: 82, z: 32, role: 'peak' },
    ],
  },
  {
    id: 'scorched-dunes',
    name: 'Scorched Dunes',
    theater: 'Sector 02 · Red Erg Basin',
    biome: 'sand',
    description:
      'Sweeping desert dune ridges and sandstone mesas surrounding a sunken oasis hollow across broad Z-depth flanks.',
    width: 280,
    depth: 180,
    gridX: 192,
    gridZ: 128,
    waterLevel: -3.2,
    sunDirection: [-0.45, -0.78, 0.43],
    sunColor: [1.0, 0.86, 0.68],
    sunIntensity: 3.1,
    skyTopColor: [0.24, 0.44, 0.68],
    skyHorizonColor: [0.91, 0.76, 0.56],
    fogColor: [0.85, 0.71, 0.52],
    fogDensity: 0.0022,
    allowedWeathers: ['clear', 'sandstorm'],
    defaultWeather: 'sandstorm',
    typography: {
      titleFontClass: 'font-display-tech',
      trackingClass: 'tracking-widest',
      caseStyle: 'uppercase',
      accentColor: '#fb923c',
      badgeColor: '#d97706',
      subtitle: 'Arid Dune Corridor · Elevated Mesas & Oasis Hollow',
    },
    seed: 207,
    terrainProfile: 'dune-basin',
    waterBody: 'lake',
    spawnPoints: [
      { x: -82, z: 34, role: 'peak' },
      { x: -48, z: -24, role: 'valley' },
      { x: 54, z: 22, role: 'flank' },
      { x: 84, z: -34, role: 'peak' },
    ],
  },
  {
    id: 'glacial-ridge',
    name: 'Glacial Ridge',
    theater: 'Sector 03 · Boreal Pass',
    biome: 'snow',
    description:
      'Towering alpine saddle overlooking frozen trenches and elevated glacial shelves lashed by crosswind blizzards.',
    width: 280,
    depth: 180,
    gridX: 192,
    gridZ: 128,
    waterLevel: -2.4,
    sunDirection: [-0.62, -0.58, 0.52],
    sunColor: [0.9, 0.95, 1.0],
    sunIntensity: 2.6,
    skyTopColor: [0.16, 0.28, 0.46],
    skyHorizonColor: [0.76, 0.84, 0.92],
    fogColor: [0.74, 0.82, 0.9],
    fogDensity: 0.0025,
    allowedWeathers: ['clear', 'blizzard'],
    defaultWeather: 'blizzard',
    typography: {
      titleFontClass: 'font-display-tech',
      trackingClass: 'tracking-wider',
      caseStyle: 'normal',
      accentColor: '#38bdf8',
      badgeColor: '#0284c7',
      subtitle: 'Sub-Zero Alpine Peaks · Elevated Shelves & Frozen Ravines',
    },
    seed: 319,
    terrainProfile: 'alpine-ridge',
    waterBody: 'lake',
    spawnPoints: [
      { x: -86, z: 36, role: 'peak' },
      { x: -58, z: -28, role: 'flank' },
      { x: 56, z: 26, role: 'valley' },
      { x: 86, z: -36, role: 'peak' },
    ],
  },
  {
    id: 'iron-archipelago',
    name: 'Iron Archipelago',
    theater: 'Sector 04 · Breakwater Strait',
    biome: 'coastal',
    description:
      'Clustered coastal bastion islands separated by deep tidal channels across foreground and background straits.',
    width: 280,
    depth: 180,
    gridX: 192,
    gridZ: 128,
    waterLevel: -0.6,
    sunDirection: [-0.5, -0.66, 0.56],
    sunColor: [1.0, 0.91, 0.78],
    sunIntensity: 2.9,
    skyTopColor: [0.12, 0.3, 0.54],
    skyHorizonColor: [0.64, 0.77, 0.86],
    fogColor: [0.58, 0.72, 0.82],
    fogDensity: 0.002,
    allowedWeathers: ['clear', 'rain'],
    defaultWeather: 'rain',
    typography: {
      titleFontClass: 'font-display-tactical',
      trackingClass: 'tracking-normal',
      caseStyle: 'uppercase',
      accentColor: '#34d399',
      badgeColor: '#0d9488',
      subtitle: 'Coastal Bastion Atoll · Multi-Island Crossfire & Tidal Straits',
    },
    seed: 443,
    terrainProfile: 'archipelago',
    waterBody: 'coastal',
    spawnPoints: [
      { x: -80, z: -24, role: 'ridge' },
      { x: -62, z: 32, role: 'flank' },
      { x: 68, z: -30, role: 'flank' },
      { x: 78, z: 28, role: 'peak' },
    ],
  },
  {
    id: 'pacific-beachhead',
    name: 'Pacific Beachhead',
    theater: 'Sector 05 · Outer Surfline',
    biome: 'sand',
    description:
      'Broad coastal beachhead rising from rolling western surf into terraced inland dune bluffs and flanking headlands.',
    width: 280,
    depth: 180,
    gridX: 192,
    gridZ: 128,
    waterLevel: -0.2,
    sunDirection: [-0.62, -0.58, 0.52],
    sunColor: [1.0, 0.92, 0.78],
    sunIntensity: 3.0,
    skyTopColor: [0.14, 0.37, 0.68],
    skyHorizonColor: [0.74, 0.85, 0.94],
    fogColor: [0.68, 0.8, 0.89],
    fogDensity: 0.0017,
    allowedWeathers: ['clear', 'rain'],
    defaultWeather: 'clear',
    typography: {
      titleFontClass: 'font-display-tactical',
      trackingClass: 'tracking-wide',
      caseStyle: 'uppercase',
      accentColor: '#22d3ee',
      badgeColor: '#0891b2',
      subtitle: 'Western Ocean Surfline · Terraced Dunes & Coastal Bluffs',
    },
    seed: 557,
    terrainProfile: 'ocean-shore',
    spawnXs: [16, 36, 78, 98],
    spawnPoints: [
      { x: 16, z: -24, role: 'valley' },
      { x: 36, z: 26, role: 'ridge' },
      { x: 78, z: -22, role: 'flank' },
      { x: 96, z: 34, role: 'peak' },
    ],
    waterBody: 'ocean',
    oceanSide: 'left',
  },
  {
    id: 'redrock-canyons',
    name: 'Redrock Canyons',
    theater: 'Sector 06 · Deep Desert Gorge',
    biome: 'sand',
    description:
      'Towering red sandstone mesas and terraced canyon walls towering above a deep winding desert gorge. Duel between rimrock overlooks and shadowed canyon ambush pockets.',
    width: 320,
    depth: 200,
    gridX: 192,
    gridZ: 128,
    waterLevel: -8.5,
    sunDirection: [-0.48, -0.74, 0.47],
    sunColor: [1.0, 0.84, 0.64],
    sunIntensity: 3.15,
    skyTopColor: [0.22, 0.42, 0.7],
    skyHorizonColor: [0.92, 0.73, 0.52],
    fogColor: [0.84, 0.66, 0.46],
    fogDensity: 0.0016,
    allowedWeathers: ['clear', 'sandstorm'],
    defaultWeather: 'clear',
    typography: {
      titleFontClass: 'font-display-tactical',
      trackingClass: 'tracking-widest',
      caseStyle: 'uppercase',
      accentColor: '#f97316',
      badgeColor: '#c2410c',
      subtitle: 'Deep Desert Canyons · Towering Mesa Rims & Sunken Slot Gorges',
    },
    seed: 673,
    terrainProfile: 'desert-canyon',
    waterBody: 'river',
    spawnPoints: [
      { x: -102, z: -46, role: 'peak' },
      { x: -58, z: 20, role: 'valley' },
      { x: 52, z: -22, role: 'valley' },
      { x: 98, z: 48, role: 'peak' },
    ],
  },
  {
    id: 'ironbound-valley',
    name: 'Ironbound Valley',
    theater: 'Sector 07 · Glacial Mountain Trough',
    biome: 'grass',
    description:
      'A vast sunken green valley framed by massive terraced mountain walls and foothill spurs. Fight up from creek-bed trenches or rain fire down from towering ridge overlooks.',
    width: 320,
    depth: 200,
    gridX: 192,
    gridZ: 128,
    waterLevel: -6.5,
    sunDirection: [-0.58, -0.68, 0.45],
    sunColor: [1.0, 0.95, 0.86],
    sunIntensity: 2.9,
    skyTopColor: [0.16, 0.39, 0.7],
    skyHorizonColor: [0.7, 0.83, 0.93],
    fogColor: [0.64, 0.77, 0.87],
    fogDensity: 0.0016,
    allowedWeathers: ['clear', 'rain'],
    defaultWeather: 'clear',
    typography: {
      titleFontClass: 'font-display-tactical',
      trackingClass: 'tracking-wide',
      caseStyle: 'uppercase',
      accentColor: '#4ade80',
      badgeColor: '#15803d',
      subtitle: 'Deep Highland Valley · Steep Flanking Peaks & Sunken Creek',
    },
    seed: 787,
    terrainProfile: 'deep-valley',
    waterBody: 'river',
    spawnPoints: [
      { x: -84, z: 54, role: 'peak' },
      { x: -46, z: -12, role: 'valley' },
      { x: 48, z: 14, role: 'valley' },
      { x: 88, z: -56, role: 'peak' },
    ],
  },
  {
    id: 'obsidian-caldera',
    name: 'Obsidian Caldera',
    theater: 'Sector 08 · Volcanic Tarn',
    biome: 'coastal',
    description:
      'Ancient multi-tiered volcanic crater ringed by stepped basalt bastions, radial mountain passes, and a deep central tarn lake.',
    width: 320,
    depth: 200,
    gridX: 192,
    gridZ: 128,
    waterLevel: -4.2,
    sunDirection: [-0.52, -0.64, 0.56],
    sunColor: [1.0, 0.9, 0.76],
    sunIntensity: 2.95,
    skyTopColor: [0.14, 0.32, 0.58],
    skyHorizonColor: [0.68, 0.78, 0.88],
    fogColor: [0.6, 0.7, 0.82],
    fogDensity: 0.0017,
    allowedWeathers: ['clear', 'rain'],
    defaultWeather: 'clear',
    typography: {
      titleFontClass: 'font-display-tech',
      trackingClass: 'tracking-wider',
      caseStyle: 'uppercase',
      accentColor: '#a78bfa',
      badgeColor: '#7c3aed',
      subtitle: 'Multi-Tier Caldera · Stepped Basalt Ridges & Central Crater Lake',
    },
    seed: 881,
    terrainProfile: 'caldera',
    waterBody: 'lake',
    spawnPoints: [
      { x: -84, z: -36, role: 'peak' },
      { x: -46, z: 22, role: 'flank' },
      { x: 48, z: -20, role: 'flank' },
      { x: 86, z: 38, role: 'peak' },
    ],
  },
];

export function generateLevelHeightmap(level: LevelConfig): Float32Array {
  return buildMultiLevelHeightmap(level);
}

export function generateLevelCover(
  level: LevelConfig,
  sampleHeight: (x: number, z: number) => number
): CoverObject[] {
  const objects: CoverObject[] = [];
  let idx = 0;

  const spawns = resolveSpawnPoints(level);
  const nearAnySpawn = (x: number, z: number, pad = 10.5) =>
    spawns.some((sp) => Math.hypot(x - sp.x, z - sp.z) < pad);

  // Tactical cover across varied X, Y, Z elevations, plateaus, and valley/canyon floors
  const sx = level.width / 260;
  const sz = level.depth / 160;
  const coverSpots: Array<{ x: number; z: number; kind: CoverObject['kind'] }> =
    level.oceanSide === 'left'
      ? [
          { x: 24, z: -6, kind: 'sandbags' },
          { x: 46, z: 12, kind: 'bunker' },
          { x: 58, z: -18, kind: 'crate' },
          { x: 64, z: 4, kind: 'sandbags' },
          { x: 88, z: 10, kind: 'bunker' },
          { x: 106, z: -28, kind: 'rock' },
          { x: 26, z: 38, kind: 'crate' },
        ]
      : [
          { x: -64 * sx, z: -4 * sz, kind: 'bunker' },
          { x: -42 * sx, z: 18 * sz, kind: 'sandbags' },
          { x: -24 * sx, z: -26 * sz, kind: 'crate' },
          { x: 0, z: 0, kind: level.biome === 'coastal' ? 'bunker' : 'rock' },
          { x: 22 * sx, z: 28 * sz, kind: 'crate' },
          { x: 42 * sx, z: -18 * sz, kind: 'sandbags' },
          { x: 64 * sx, z: 6 * sz, kind: 'bunker' },
          { x: -12 * sx, z: 42 * sz, kind: 'sandbags' },
          { x: 14 * sx, z: -44 * sz, kind: 'sandbags' },
          { x: -88 * sx, z: 4 * sz, kind: 'rock' },
          { x: 88 * sx, z: -6 * sz, kind: 'rock' },
        ];

  for (const spot of coverSpots) {
    if (nearAnySpawn(spot.x, spot.z, 9.5)) continue;
    const y = sampleHeight(spot.x, spot.z);
    if (y < level.waterLevel + 0.45) continue;
    const normal = sampleTerrainNormal(sampleHeight, spot.x, spot.z);
    if (normal.y < 0.72) continue;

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
      radius: isBunker ? 3.2 : isRock ? 2.8 : isSandbags ? 2.4 : 1.15,
      height: isBunker ? 3.4 : isRock ? 3.2 : isSandbags ? 1.8 : 1.2,
      hp: maxHp,
      maxHp,
      destroyed: false,
      rotationY: (seededNoise(spot.x, spot.z, level.seed) - 0.5) * 0.9,
      scale: 1,
    });
  }

  // Environmental trees & rock outcrops across full 3D foreground, midground, valleys, and ridges
  const treeCount = level.biome === 'sand' ? 22 : level.biome === 'snow' ? 46 : 56;
  const halfW = level.width * 0.45;
  const halfD = level.depth * 0.44;
  for (let i = 0; i < treeCount * 2 && objects.length < treeCount + 12; i++) {
    const rx = (seededNoise(i * 3.1, 1.7, level.seed) * 2 - 1) * halfW;
    const rz = (seededNoise(i * 5.7, 9.3, level.seed) * 2 - 1) * halfD;
    if (nearAnySpawn(rx, rz, 10.5)) continue;

    const y = sampleHeight(rx, rz);
    if (y < level.waterLevel + 0.55) continue;
    const normal = sampleTerrainNormal(sampleHeight, rx, rz);
    const kind: CoverObject['kind'] =
      level.biome === 'sand'
        ? i % 3 === 0
          ? 'tree'
          : 'rock'
        : i % 5 === 0
          ? 'rock'
          : 'tree';
    if (normal.y < (kind === 'rock' ? 0.62 : 0.78)) continue;

    objects.push({
      id: `prop-${idx++}`,
      kind,
      x: rx,
      y,
      z: rz,
      radius: kind === 'tree' ? 1.8 : 2.3,
      height: kind === 'tree' ? 12.5 : 3.0,
      hp: kind === 'tree' ? 30 : 110,
      maxHp: kind === 'tree' ? 30 : 110,
      destroyed: false,
      rotationY: seededNoise(i, 4.4, level.seed) * Math.PI * 2,
      scale: 0.78 + seededNoise(i, 8.8, level.seed) * 0.58,
    });
  }

  return objects;
}

export function getLevelById(id: string): LevelConfig {
  return LEVELS.find((l) => l.id === id) ?? LEVELS[0];
}
