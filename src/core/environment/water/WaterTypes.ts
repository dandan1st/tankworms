export type WaterPresetId = 'calm' | 'open-sea' | 'storm' | 'sunset';

export type WaterBodyKind = 'ocean' | 'coastal' | 'lake' | 'river';

export type WaterQualityMode = 'low' | 'medium' | 'high' | 'ultra';

export interface WaterParams {
  windSpeed: number; // m/s (0..25+)
  autoWaves: boolean;
  waveHeight: number; // m (0.05..4)
  wavelength: number; // m (15..90)
  chop: number; // 0..1
  speed: number; // wave time multiplier (0..3)
  windDirectionDeg: number; // 0..360
  spreadDeg: number; // 0..90
  ripple: number; // 0..1.5+
  foam: number; // 0..1
  scatter: number; // 0..2
  deepColor: string; // hex
  shallowColor: string; // hex
  sunElevationDeg: number; // -8..80
  sunAzimuthDeg: number; // 0..360
  sunIntensity: number; // 0..1.5+
  sunColor: string; // hex
  skyZenithColor: string; // hex
  skyHorizonColor: string; // hex
  cloudCover: number; // 0..1
  rain: number; // 0..1
  haze: number; // 0..3+
  exposure: number; // 0.3..2.5
  toneMapOutput: boolean;
  pause: boolean;
  // Integration controls
  opacity: number; // 0.25..1.0
  reflectionScale: number; // 0..1.5
  roughnessBias: number; // -0.2..0.85
  shoreFoamStrength: number; // 0..1.5
}

export interface WaterEnvironmentState {
  windSpeed: number;
  windDirection: { x: number; z: number } | number;
  rainIntensity: number;
  cloudCover: number;
  sunDirection?: readonly [number, number, number];
  sunElevationDeg?: number;
  sunAzimuthDeg?: number;
  sunIntensity: number;
  sunColor: readonly [number, number, number];
  skyZenithColor: readonly [number, number, number];
  skyHorizonColor: readonly [number, number, number];
  fogDensity?: number;
  fogColor?: readonly [number, number, number];
  haze?: number;
  exposure?: number;
  timeOfDay?: 'sunrise' | 'daytime' | 'sunset' | 'overcast';
  biome?: 'grass' | 'sand' | 'snow' | 'coastal';
  iceFreezeProgress?: number;
  turbidity?: number;
  waveIntensityScale?: number;
  tintStrength?: number;
  reflectionScale?: number;
  roughnessOverride?: number | null;
  opacityOverride?: number | null;
  toneMapOutput?: boolean;
}

export interface WaterBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface WaterGeometryConfig {
  kind: WaterBodyKind;
  waterLevel: number;
  width: number;
  depth: number;
  quality: WaterQualityMode;
  isSoftwareRenderer?: boolean;
  oceanRadius?: number;
  oceanSide?: 'all' | 'left';
  sampleHeight?: (x: number, z: number) => number;
  bounds?: WaterBounds;
  cullDryThreshold?: number;
}

export interface WaterGeometryData {
  positions: Float32Array;
  indices: Uint32Array;
  uvs: Float32Array;
  baseGroundHeights: Float32Array;
  isOpenSeaVertex: Uint8Array;
  cellSize: number;
  vertexCount: number;
  triangleCount: number;
  originXZ: [number, number];
}

export interface WaterSampleResult {
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
}
