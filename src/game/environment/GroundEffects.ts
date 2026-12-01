import {
  BaseTexture,
  Color3,
  Matrix,
  Mesh,
  MeshBuilder,
  PBRMaterial,
  Quaternion,
  Scene,
  Vector3,
} from '@babylonjs/core';
import type { LevelConfig } from '../types';
import type { WorldConfig } from '../world/WorldConfig';
import type { BiomeKind, RgbTuple, WorldWeatherState } from '../world/WorldState';
import type { SeasonalVisualProfile } from './SeasonalChanges';
import type { SurfaceSimulationState } from './SurfaceStateManager';

export interface PuddleSpot {
  x: number;
  y: number;
  z: number;
  maxRadius: number;
  threshold: number;
  active: boolean;
}

export interface GroundSurfaceParams {
  biome: BiomeKind;
  height: number;
  waterLevel: number;
  normalX: number;
  normalY: number;
  normalZ: number;
  x: number;
  z: number;
  scorch: number;
  weather: WorldWeatherState;
  surface: SurfaceSimulationState;
  seasonal: SeasonalVisualProfile;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function seededNoise(x: number, z: number, seed: number): number {
  const n = Math.sin(x * 12.9898 + z * 78.233 + seed * 37.719) * 43758.5453;
  return n - Math.floor(n);
}

/**
 * Pure terrain vertex color solver integrating:
 * - shoreline mud & wetness darkening
 * - drought drying / bleaching
 * - sandstorm wind-blown sand deposition
 * - slope-, aspect-, and wind-exposure-aware snow accumulation
 * - blast crater scorch mask preservation
 */
export function computeGroundVertexColor(params: GroundSurfaceParams): RgbTuple {
  const {
    biome,
    height,
    waterLevel,
    normalX,
    normalY,
    normalZ,
    x,
    z,
    scorch,
    weather,
    surface,
    seasonal,
  } = params;

  let r = 0.96;
  let g = 0.96;
  let b = 0.96;

  const wet = clamp01(surface.groundWetness);
  const mud = clamp01(surface.mudLevel);
  const snowAcc = clamp01(surface.snowAccumulation);
  const sandDep = clamp01(surface.sandDeposition);
  const dry = clamp01(surface.soilDryness);

  // 1. Shoreline wet mud/sand band near water
  if (height < waterLevel + 0.85) {
    r = 0.56;
    g = 0.5;
    b = 0.4;
  } else if (normalY < 0.78) {
    // 2. Steep rocky cliff face
    r = 0.54;
    g = 0.52;
    b = 0.5;
  } else {
    // 3. Seasonal & drought ground tone
    if (dry > 0.08 && biome !== 'snow') {
      const dt = dry * 0.55;
      r = lerp(r, seasonal.groundDrynessTint[0], dt);
      g = lerp(g, seasonal.groundDrynessTint[1], dt);
      b = lerp(b, seasonal.groundDrynessTint[2], dt);
    }

    if (surface.autumnProgress > 0.1 && biome === 'grass') {
      const at = surface.autumnProgress * 0.25;
      r = lerp(r, 0.94, at);
      g = lerp(g, 0.84, at);
      b = lerp(b, 0.7, at);
    }

    // 4. Sandstorm deposition on gentle/leeward areas
    if (sandDep > 0.08 && biome !== 'snow') {
      const slopeCarry = clamp01((normalY - 0.76) / 0.22);
      const driftNoise = 0.72 + 0.28 * Math.sin(x * 0.14 + z * 0.19);
      const sandBlend = clamp01(sandDep * slopeCarry * driftNoise * (biome === 'sand' ? 0.35 : 0.48));
      r = lerp(r, 0.9, sandBlend);
      g = lerp(g, 0.76, sandBlend);
      b = lerp(b, 0.55, sandBlend);
    }

    // 5. Rain soil darkening & low-ground mud pooling
    if (wet > 0.04) {
      const darkFactor = 1 - wet * 0.26;
      r *= darkFactor;
      g *= darkFactor;
      b *= darkFactor;

      if (mud > 0.08 && height < waterLevel + 2.2 && normalY > 0.86) {
        const basinFactor = clamp01((waterLevel + 2.2 - height) / 1.8) * mud * 0.65;
        r = lerp(r, 0.34, basinFactor);
        g = lerp(g, 0.28, basinFactor);
        b = lerp(b, 0.22, basinFactor);
      }
    }

    // 6. Slope-, orientation-, and wind-exposure-aware snow accumulation
    if (snowAcc > 0.06 && biome !== 'snow') {
      const slopeFactor = clamp01((normalY - 0.72) / 0.24);
      // Leeward faces accumulate more drifting snow; windward crests scour slightly
      const windAlign = -(normalX * weather.windDirection.x + normalZ * weather.windDirection.z);
      const windScour = clamp01((weather.windSpeed - 8) / 14);
      const exposureMod = 1 + windAlign * (0.28 + windScour * 0.25) - windScour * 0.14;
      const driftWave = 0.88 + 0.12 * Math.cos(x * 0.11 - z * 0.15);
      const localSnow = clamp01(snowAcc * slopeFactor * exposureMod * driftWave);
      if (localSnow > 0.12) {
        const s = clamp01((localSnow - 0.12) / 0.72);
        r = lerp(r, 0.96, s);
        g = lerp(g, 0.98, s);
        b = lerp(b, 1.0, s);
      }
    }
  }

  // 7. Crater blast charring preserved on top
  if (scorch > 0.01) {
    const k = Math.min(1, scorch);
    r = r * (1 - k) + 0.16 * k;
    g = g * (1 - k) + 0.14 * k;
    b = b * (1 - k) + 0.13 * k;
  }

  return [r, g, b];
}

export class GroundEffects {
  private puddleMesh: Mesh;
  private puddleMat: PBRMaterial;
  private puddles: PuddleSpot[] = [];
  private puddleMatrices: Float32Array;
  private level: LevelConfig;
  private isSoftwareRenderer: boolean;
  private lastPuddleLevel = -1;
  private lastPuddleDist = 1.0;
  private lastPuddleDepth = 1.0;

  private readonly scaleScratch = new Vector3();
  private readonly posScratch = new Vector3();
  private readonly rotScratch = new Quaternion();
  private readonly matScratch = new Matrix();

  constructor(params: {
    scene: Scene;
    level: LevelConfig;
    config: WorldConfig;
    sampleHeight: (x: number, z: number) => number;
    sampleNormalY: (x: number, z: number) => number;
  }) {
    const { scene, level, config, sampleHeight, sampleNormalY } = params;
    this.level = level;
    this.isSoftwareRenderer = config.isSoftwareRenderer;

    const maxPuddles = config.qualityTier === 'low' ? 18 : 42;
    this.puddleMesh = MeshBuilder.CreateDisc(
      'ground-puddle-pool',
      { radius: 1, tessellation: 16 },
      scene
    );
    this.puddleMesh.isPickable = false;

    const pMat = new PBRMaterial('ground-puddle-pbr', scene);
    pMat.albedoColor = new Color3(0.08, 0.11, 0.13);
    pMat.metallic = 0.22;
    pMat.roughness = 0.06;
    pMat.alpha = 0.74;
    pMat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    if (!this.isSoftwareRenderer) {
      pMat.clearCoat.isEnabled = true;
      pMat.clearCoat.intensity = 1.0;
      pMat.clearCoat.roughness = 0.04;
    }

    this.puddleMesh.material = pMat;
    this.puddleMat = pMat;

    // Locate natural terrain depressions suitable for puddle pooling
    const candidates: PuddleSpot[] = [];
    for (let i = 0; i < 240 && candidates.length < maxPuddles; i++) {
      const rx = (seededNoise(i * 3.1, 7.3, level.seed) * 2 - 1) * (level.width * 0.44);
      const rz = (seededNoise(11.7, i * 2.9, level.seed) * 2 - 1) * (level.depth * 0.42);
      const h = sampleHeight(rx, rz);
      if (h < level.waterLevel + 0.25 || h > level.waterLevel + 4.8) continue;
      if (sampleNormalY(rx, rz) < 0.92) continue;

      // Depression check against 4 cardinal neighbors
      const avgNeighbor =
        (sampleHeight(rx + 2.4, rz) +
          sampleHeight(rx - 2.4, rz) +
          sampleHeight(rx, rz + 2.4) +
          sampleHeight(rx, rz - 2.4)) *
        0.25;
      if (h > avgNeighbor + 0.08) continue;

      candidates.push({
        x: rx,
        y: h + 0.04,
        z: rz,
        maxRadius: 1.5 + seededNoise(i, i * 2, level.seed) * 2.1,
        threshold: 0.1 + (candidates.length / maxPuddles) * 0.45,
        active: true,
      });
    }

    this.puddles = candidates;
    const bufCount = Math.max(1, candidates.length);
    this.puddleMatrices = new Float32Array(bufCount * 16);

    if (candidates.length === 0) {
      this.puddleMesh.setEnabled(false);
    } else {
      this.writePuddleMatrices(0);
      this.puddleMesh.thinInstanceSetBuffer('matrix', this.puddleMatrices, 16, false);
      this.puddleMesh.thinInstanceRefreshBoundingInfo(false);
      this.puddleMesh.setEnabled(false);
    }
  }

  public getPuddleMesh(): Mesh {
    return this.puddleMesh;
  }

  public getPuddleMaterial(): PBRMaterial {
    return this.puddleMat;
  }

  public setReflectionTexture(tex: BaseTexture | null): void {
    this.puddleMat.reflectionTexture = tex;
  }

  public applyQualityConfig(config: WorldConfig): void {
    this.isSoftwareRenderer = config.isSoftwareRenderer;
    this.puddleMat.clearCoat.isEnabled = !this.isSoftwareRenderer;
  }

  public carveCrater(
    cx: number,
    cz: number,
    radius: number,
    sampleHeight: (x: number, z: number) => number
  ): void {
    const r2 = radius * radius;
    let dirty = false;
    for (const p of this.puddles) {
      if (!p.active) continue;
      const dx = p.x - cx;
      const dz = p.z - cz;
      if (dx * dx + dz * dz <= r2 * 1.15) {
        p.y = sampleHeight(p.x, p.z) + 0.04;
        dirty = true;
      }
    }
    if (dirty && this.lastPuddleLevel >= 0) {
      this.writePuddleMatrices(this.lastPuddleLevel);
      this.puddleMesh.thinInstanceBufferUpdated('matrix');
    }
  }

  public update(params: {
    terrainMat: PBRMaterial | null;
    weather: WorldWeatherState;
    surface: SurfaceSimulationState;
    reflectionScale: number;
    puddleDistribution?: number;
    puddleDepthScale?: number;
  }): void {
    const {
      terrainMat,
      weather,
      surface,
      reflectionScale,
      puddleDistribution = 1.0,
      puddleDepthScale = 1.0,
    } = params;
    const wet = clamp01(surface.groundWetness);
    const dry = clamp01(surface.soilDryness);
    const freeze = clamp01(surface.iceFreezeProgress);

    // Update terrain PBR roughness & clearCoat wet sheen
    if (terrainMat) {
      terrainMat.roughness = Math.max(0.24, Math.min(0.96, 0.9 - wet * 0.56 + dry * 0.07));
      terrainMat.clearCoat.isEnabled = !this.isSoftwareRenderer && wet > 0.34;
      if (terrainMat.clearCoat.isEnabled) {
        terrainMat.clearCoat.intensity = wet * 0.68;
        terrainMat.clearCoat.roughness = 0.2;
      }
    }

    // Effective puddle visibility (freezes over / shrinks when icy or dry)
    const distScale = Math.max(0, Math.min(2.5, puddleDistribution));
    const depthScale = Math.max(0.1, Math.min(2.5, puddleDepthScale));
    const effectivePuddle = clamp01(surface.puddleLevel * (1 - freeze * 0.65) * Math.min(1.5, distScale));
    if (this.puddles.length === 0) return;

    if (effectivePuddle <= 0.04 || distScale <= 0.02) {
      this.puddleMesh.setEnabled(false);
      this.lastPuddleLevel = 0;
      return;
    }

    this.puddleMesh.setEnabled(true);
    this.puddleMat.roughness = Math.max(0.04, 0.06 + weather.windSpeed * 0.008 + freeze * 0.22);
    this.puddleMat.alpha = Math.max(0.25, Math.min(0.96, 0.56 + 0.18 * depthScale));
    if (freeze > 0.35) {
      this.puddleMat.albedoColor.set(0.56, 0.7, 0.82);
    } else {
      const dark = Math.max(0.03, 0.09 - (depthScale - 1) * 0.025);
      this.puddleMat.albedoColor.set(dark, dark + 0.03, dark + 0.05);
    }

    if (this.puddleMat.reflectionTexture && 'level' in this.puddleMat.reflectionTexture) {
      (this.puddleMat.reflectionTexture as { level: number }).level =
        0.52 * reflectionScale * (1 - freeze * 0.5);
    }

    if (
      this.lastPuddleLevel < 0 ||
      Math.abs(effectivePuddle - this.lastPuddleLevel) >= 0.025 ||
      Math.abs(distScale - this.lastPuddleDist) >= 0.05 ||
      Math.abs(depthScale - this.lastPuddleDepth) >= 0.05
    ) {
      this.lastPuddleLevel = effectivePuddle;
      this.lastPuddleDist = distScale;
      this.lastPuddleDepth = depthScale;
      this.writePuddleMatrices(effectivePuddle, distScale, depthScale);
      this.puddleMesh.thinInstanceBufferUpdated('matrix');
    }
  }

  private writePuddleMatrices(
    puddleLevel: number,
    distScale = 1.0,
    depthScale = 1.0
  ): void {
    Quaternion.RotationYawPitchRollToRef(0, Math.PI / 2, 0, this.rotScratch);
    const activeCountLimit = Math.round(this.puddles.length * Math.min(1, distScale));
    for (let i = 0; i < this.puddles.length; i++) {
      const p = this.puddles[i];
      if (!p.active || i >= activeCountLimit || puddleLevel <= p.threshold) {
        this.scaleScratch.set(0, 0, 0);
        this.posScratch.set(p.x, p.y - 4, p.z);
      } else {
        const grow = clamp01((puddleLevel - p.threshold) / (1 - p.threshold * 0.65));
        const r = p.maxRadius * (0.35 + grow * 0.65) * (0.75 + 0.25 * depthScale);
        this.scaleScratch.set(r, r * 0.82, 1);
        this.posScratch.set(p.x, p.y, p.z);
      }
      Matrix.ComposeToRef(this.scaleScratch, this.rotScratch, this.posScratch, this.matScratch);
      this.matScratch.copyToArray(this.puddleMatrices, i * 16);
    }
  }

  public dispose(): void {
    this.puddleMesh.dispose();
    this.puddleMat.dispose();
    this.puddles = [];
  }
}
