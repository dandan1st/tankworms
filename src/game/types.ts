import type { TimeOfDayPreset } from './atmosphere/SunSystem';
import type { EnvironmentHudSnapshot } from './environment/WeatherEnvironmentInteraction';
import type { WeatherPresetId } from './world/WorldState';
import type { EnvironmentStudioConfig, EnvironmentDiagnostics } from './world/StudioConfig';

export type WorldQualityTier = 'low' | 'medium' | 'high' | 'ultra';

export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';

export type AmmoType = 'he' | 'ap' | 'cluster' | 'smoke' | 'airstrike';

export type WeatherType = 'clear' | 'rain' | 'sandstorm' | 'blizzard';

export type CameraMode = 'longshot' | 'chase' | 'dynamic';

export type CamoPattern = 'solid' | 'digital' | 'stripes' | 'arctic';

export interface AmmoSpec {
  id: AmmoType;
  name: string;
  shortName: string;
  keyBind: string;
  role: string;
  baseDamage: number;
  blastRadius: number;
  craterDepth: number;
  craterRadius: number;
  muzzleSpeedScale: number;
  windSensitivity: number;
  armorPenetration: number;
  initialStock: number; // -1 for unlimited
  accentHex: string;
}

export interface TankUpgrades {
  armorLevel: number; // 0..3 (+HP & blast resistance)
  barrelLevel: number; // 0..3 (+muzzle velocity & direct damage)
  engineLevel: number; // 0..3 (+fuel per turn & climb torque)
  ballisticsLevel: number; // 0..3 (+aim arc preview length & stability)
}

export interface TankLivery {
  id: string;
  name: string;
  primaryHex: string;
  secondaryHex: string;
  accentHex: string;
  pattern: CamoPattern;
}

export interface TankState {
  id: string;
  name: string;
  team: 'player' | 'enemy';
  isAI: boolean;
  x: number;
  y: number;
  z: number;
  headingRad: number; // chassis yaw in XZ
  turretYawRad: number; // relative to chassis
  barrelPitchRad: number; // 0.08 .. 1.38 rad (5 deg .. 79 deg)
  power: number; // 20 .. 100
  hp: number;
  maxHp: number;
  fuel: number;
  maxFuel: number;
  alive: boolean;
  livery: TankLivery;
  upgrades: TankUpgrades;
  ammoStock: Record<AmmoType, number>;
  selectedAmmo: AmmoType;
  kills: number;
  damageDealt: number;
}

export interface CoverObject {
  id: string;
  kind: 'bunker' | 'sandbags' | 'crate' | 'tree' | 'rock';
  x: number;
  y: number;
  z: number;
  radius: number;
  height: number;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  rotationY: number;
  scale: number;
}

export interface SmokeZone {
  id: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  turnsRemaining: number;
}

export interface WeatherState {
  type: WeatherType;
  label: string;
  windX: number; // m/s along battlefield X axis (-18 .. +18)
  windZ: number; // slight cross-wind (-4 .. +4)
  visibilityFog: number; // 0.0 .. 1.0
  wetness: number; // 0.0 .. 1.0 (drives PBR roughness & wet sheen shader)
  snowCoverage: number; // 0.0 .. 1.0 (drives frost shader)
  turbulence: number; // jitter factor on high-drag shells
}

export type TankSpawnRole = 'peak' | 'ridge' | 'valley' | 'flank';

export interface TankSpawnPoint {
  x: number;
  z: number;
  role: TankSpawnRole;
}

export type TerrainTopographyProfile =
  | 'valley-river'
  | 'dune-basin'
  | 'alpine-ridge'
  | 'archipelago'
  | 'ocean-shore'
  | 'desert-canyon'
  | 'deep-valley'
  | 'caldera';

export interface LevelTypography {
  titleFontClass: string;
  trackingClass: string;
  caseStyle: 'uppercase' | 'normal';
  accentColor: string;
  badgeColor: string;
  subtitle: string;
}

export interface LevelConfig {
  id: string;
  name: string;
  theater: string;
  biome: 'grass' | 'sand' | 'snow' | 'coastal';
  description: string;
  width: number; // world X span (e.g. 280..320m)
  depth: number; // world Z span (e.g. 180..200m)
  gridX: number; // heightmap resolution X
  gridZ: number; // heightmap resolution Z
  waterLevel: number;
  sunDirection: [number, number, number];
  sunColor: [number, number, number];
  sunIntensity: number;
  skyTopColor: [number, number, number];
  skyHorizonColor: [number, number, number];
  fogColor: [number, number, number];
  fogDensity: number;
  allowedWeathers: WeatherType[];
  defaultWeather: WeatherType;
  typography: LevelTypography;
  seed: number;
  spawnXs?: [number, number, number, number];
  spawnPoints?: readonly [TankSpawnPoint, TankSpawnPoint, TankSpawnPoint, TankSpawnPoint];
  terrainProfile?: TerrainTopographyProfile;
  waterBody?: 'ocean' | 'coastal' | 'lake' | 'river';
  oceanSide?: 'all' | 'left';
}

export interface GraphicsSettings {
  shadows: boolean;
  shadowMapSize: 512 | 1024 | 2048 | 4096;
  ssao: boolean;
  ssaoRatio: 0.5 | 0.75 | 1.0;
  bloom: boolean;
  fxaa: boolean;
  msaaSamples: 1 | 2 | 4;
  motionBlur: boolean;
  ssr: boolean;
  planarWaterReflections: boolean;
  waterReflectionSize: 256 | 512 | 1024;
  renderScale: number; // 0.5 .. 1.0
  sharpen: boolean;
  edgeDetection?: boolean;
}

export interface RenderPipelineDiagnostics {
  qualityTier: WorldQualityTier | 'custom';
  backend: 'WebGL2';
  rendererName: string;
  isSoftwareRenderer: boolean;
  cpuFrameTimeMs?: number;
  gpuRenderTimeMs?: number;
  simulationTimeMs?: number;
  simulationCatchupSteps?: number;
  drawingBufferWidth: number;
  drawingBufferHeight: number;
  cssWidth: number;
  cssHeight: number;
  devicePixelRatio: number;
  hardwareScalingLevel: number;
  renderScale: number;
  fxaaEnabled: boolean;
  msaaSamples: number;
  maxMSAASamples: number;
  motionBlurEnabled: boolean;
  ssaoEnabled: boolean;
  ssaoRatio: number;
  bloomEnabled: boolean;
  sharpenEnabled: boolean;
  ssrEnabled: boolean;
  planarWaterReflectionsEnabled: boolean;
  waterReflectionSize: number;
  shadowEnabled: boolean;
  shadowMapSize: number;
  edgeDetectionEnabled?: boolean;
}

export interface MatchStats {
  winnerTeam: 'player' | 'enemy';
  turnsElapsed: number;
  cratersCarved: number;
  directHits: number;
  totalDamageDealt: number;
  coverDestroyed: number;
  levelName: string;
  durationSec: number;
}

export interface HudSnapshot {
  phase: GamePhase;
  levelId: string;
  turnNumber: number;
  activeTankId: string;
  isAwaitingImpact: boolean;
  isAITurn: boolean;
  playerTanks: TankState[];
  enemyTanks: TankState[];
  weather: WeatherState;
  cameraMode: CameraMode;
  trackProjectile: boolean;
  chargingPower: number | null;
  engineBackend: 'WebGL2';
  lastEventBanner: string | null;
  muted: boolean;
  stats: MatchStats | null;
  resolvedGraphics?: GraphicsSettings;
  renderDiagnostics?: RenderPipelineDiagnostics;
  engineError?: string | null;
  timeOfDay?: TimeOfDayPreset;
  weatherPreset?: WeatherPresetId;
  environment?: EnvironmentHudSnapshot | null;
  studioConfig?: EnvironmentStudioConfig;
  diagnostics?: EnvironmentDiagnostics;
  freeCameraActive?: boolean;
  qualityTier?: WorldQualityTier;
}

export const AMMO_SPECS: Record<AmmoType, AmmoSpec> = {
  he: {
    id: 'he',
    name: 'HE-105 High Explosive',
    shortName: 'HE-105',
    keyBind: '1',
    role: 'Wide blast & deep terrain crater',
    baseDamage: 38,
    blastRadius: 11.5,
    craterDepth: 3.1,
    craterRadius: 7.4,
    muzzleSpeedScale: 1.0,
    windSensitivity: 1.0,
    armorPenetration: 0.15,
    initialStock: -1,
    accentHex: '#f59e0b',
  },
  ap: {
    id: 'ap',
    name: 'APFSDS Sabot',
    shortName: 'AP Sabot',
    keyBind: '2',
    role: 'High velocity · pierces cover',
    baseDamage: 56,
    blastRadius: 4.5,
    craterDepth: 1.1,
    craterRadius: 3.0,
    muzzleSpeedScale: 1.34,
    windSensitivity: 0.3,
    armorPenetration: 0.85,
    initialStock: 4,
    accentHex: '#ef4444',
  },
  cluster: {
    id: 'cluster',
    name: 'Hydra Cluster Shell',
    shortName: 'Cluster',
    keyBind: '3',
    role: 'Splits mid-air into 5 bomblets',
    baseDamage: 22,
    blastRadius: 7.5,
    craterDepth: 1.8,
    craterRadius: 4.6,
    muzzleSpeedScale: 0.96,
    windSensitivity: 1.25,
    armorPenetration: 0.1,
    initialStock: 3,
    accentHex: '#fb923c',
  },
  smoke: {
    id: 'smoke',
    name: 'Tactical Smoke Screen',
    shortName: 'Smoke',
    keyBind: '4',
    role: 'Obscures sight & disrupts AI aim',
    baseDamage: 4,
    blastRadius: 13.0,
    craterDepth: 0.4,
    craterRadius: 2.2,
    muzzleSpeedScale: 1.02,
    windSensitivity: 1.1,
    armorPenetration: 0,
    initialStock: 3,
    accentHex: '#94a3b8',
  },
  airstrike: {
    id: 'airstrike',
    name: 'Orbital Air Support',
    shortName: 'Air Strike',
    keyBind: '5',
    role: 'Beacon calls 3-bomb jet salvo',
    baseDamage: 34,
    blastRadius: 10.5,
    craterDepth: 2.7,
    craterRadius: 6.5,
    muzzleSpeedScale: 0.92,
    windSensitivity: 0.65,
    armorPenetration: 0.35,
    initialStock: 2,
    accentHex: '#38bdf8',
  },
};

export const LIVERY_PRESETS: TankLivery[] = [
  {
    id: 'olive',
    name: 'Olive Drab',
    primaryHex: '#4b5842',
    secondaryHex: '#2f3829',
    accentHex: '#d97706',
    pattern: 'solid',
  },
  {
    id: 'desert',
    name: 'Sahara Ochre',
    primaryHex: '#b89768',
    secondaryHex: '#8a6b43',
    accentHex: '#dc2626',
    pattern: 'stripes',
  },
  {
    id: 'arctic',
    name: 'Arctic Digital',
    primaryHex: '#cbd5e1',
    secondaryHex: '#475569',
    accentHex: '#0284c7',
    pattern: 'arctic',
  },
  {
    id: 'obsidian',
    name: 'Obsidian Recon',
    primaryHex: '#27272a',
    secondaryHex: '#18181b',
    accentHex: '#f59e0b',
    pattern: 'digital',
  },
  {
    id: 'crimson',
    name: 'Crimson Vanguard',
    primaryHex: '#7f1d1d',
    secondaryHex: '#3f1212',
    accentHex: '#fbbf24',
    pattern: 'stripes',
  },
  {
    id: 'cobalt',
    name: 'Naval Cobalt',
    primaryHex: '#1e3a5f',
    secondaryHex: '#0f172a',
    accentHex: '#38bdf8',
    pattern: 'digital',
  },
];
