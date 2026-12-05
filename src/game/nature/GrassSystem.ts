import {
  Mesh,
  Scene,
} from '@babylonjs/core';
import type { LevelConfig } from '../types';
import type { WorldConfig } from '../world/WorldConfig';
import type { WindSample } from '../weather/WindSystem';
import {
  buildGrassLod1ClumpMesh,
  buildHeroGrassClumpMesh,
} from './HeroGrassBuilder';
import type { NatureMaterials, SeasonalNaturePalette } from './NatureMaterials';

export interface GrassPlacement {
  x: number;
  y: number;
  z: number;
  rotY: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  phase: number;
  tint: number;
  active: boolean;
}

/**
 * Pure LOD density & scale falloff helper for ThinInstance grass tufts.
 * Smoothly thins distant tufts and tapers height before culling at farDist.
 */
export function computeGrassLodFactor(
  distSq: number,
  midDistSq: number,
  farDistSq: number,
  instanceIndex: number
): number {
  if (distSq >= farDistSq) return 0;
  if (distSq <= midDistSq) return 1;

  const t = (distSq - midDistSq) / Math.max(1, farDistSq - midDistSq);
  // Deterministic density thinning in the outer band (keeps 50% -> 25% of tufts smoothly)
  if (t > 0.35 && instanceIndex % 2 === 1) return 0;
  if (t > 0.7 && instanceIndex % 4 === 2) return 0;
  return Math.max(0.22, 1 - t * 0.72);
}

interface ClumpBatch {
  mesh: Mesh;
  indices: number[];
  matrixBuffer: Float32Array;
  colorBuffer: Float32Array;
  lastCount: number;
}

export class GrassSystem {
  private heroBatches: ClumpBatch[] = [];
  private lod1Batch: ClumpBatch;
  private placements: GrassPlacement[] = [];
  private cosRotY: Float32Array;
  private sinRotY: Float32Array;
  private swayAccum = 0;
  private heightScaleMultiplier = 1.0;
  private qualityTier: WorldConfig['qualityTier'];
  private lodDistanceScale = 1.0;
  private lastCamX = Number.NaN;
  private lastCamZ = Number.NaN;
  private lastHeightScale = 1.0;
  private matrixDirty = true;
  private boundsDirty = true;
  private lastPalette: SeasonalNaturePalette | null = null;

  constructor(
    scene: Scene,
    level: LevelConfig,
    config: WorldConfig,
    materials: NatureMaterials,
    placements: GrassPlacement[]
  ) {
    this.qualityTier = config.qualityTier;
    this.lodDistanceScale = config.lodDistanceScale ?? 1.0;
    this.placements = placements;

    const count = Math.max(1, placements.length);
    this.cosRotY = new Float32Array(count);
    this.sinRotY = new Float32Array(count);
    for (let i = 0; i < placements.length; i++) {
      this.cosRotY[i] = Math.cos(placements[i].rotY);
      this.sinRotY[i] = Math.sin(placements[i].rotY);
    }

    // 3 seeded asymmetric multi-part Hero LOD0 variants for close/hero distances
    const heroCap = Math.max(64, Math.min(count, 1600));
    for (let v = 0; v < 3; v++) {
      const { mesh } = buildHeroGrassClumpMesh(scene, materials, v, level.seed + 77);
      mesh.alwaysSelectAsActiveMesh = true;
      this.heroBatches.push({
        mesh,
        indices: [],
        matrixBuffer: new Float32Array(heroCap * 16),
        colorBuffer: new Float32Array(heroCap * 4),
        lastCount: -1,
      });
      if (placements.length === 0) mesh.setEnabled(false);
    }

    // Matching V-keeled LOD1 meadow sward mesh for full-battlefield coverage
    const lod1Mesh = buildGrassLod1ClumpMesh(scene, materials, level.seed + 77);
    lod1Mesh.alwaysSelectAsActiveMesh = true;
    this.lod1Batch = {
      mesh: lod1Mesh,
      indices: [],
      matrixBuffer: new Float32Array(count * 16),
      colorBuffer: new Float32Array(count * 4),
      lastCount: -1,
    };

    if (placements.length === 0) {
      lod1Mesh.setEnabled(false);
    } else {
      this.writeAllMatrices(0, 0, 0, 0, 1000, true);
      this.flushThinBuffers(true);
    }
  }

  public getActiveInstanceCount(): number {
    let count = 0;
    for (let i = 0; i < this.placements.length; i++) {
      if (this.placements[i].active) count++;
    }
    return count;
  }

  public getHeroMeshCount(): number {
    return this.heroBatches.length;
  }

  public updatePaletteColors(palette: SeasonalNaturePalette): void {
    this.lastPalette = palette;
    if (this.placements.length === 0) return;
    this.writeAllColors();
    this.flushColorBuffers();
  }

  private writeInstanceColor(buf: Float32Array, outIdx: number, p: GrassPlacement): void {
    // grassMat.albedoColor is neutral (1,1,1), so thinInstance color carries the full sunlit meadow palette
    const tip = this.lastPalette?.grassTip ?? [0.34, 0.58, 0.24];
    const base = this.lastPalette?.grassBase ?? [0.17, 0.34, 0.15];
    const t = p.tint;
    // Blend lush mid-meadow tones with sunlit warm olive/gold highlights
    const mixR = base[0] * 0.35 + tip[0] * 0.95;
    const mixG = base[1] * 0.35 + tip[1] * 0.95;
    const mixB = base[2] * 0.35 + tip[2] * 0.95;
    const warmShift = (t - 0.5) * 0.16;
    const lum = 0.88 + t * 0.3;
    const o = outIdx * 4;
    buf[o] = Math.min(1, Math.max(0.08, mixR * (lum + warmShift)));
    buf[o + 1] = Math.min(1, Math.max(0.1, mixG * (lum + 0.05)));
    buf[o + 2] = Math.min(1, Math.max(0.06, mixB * (lum - warmShift * 0.5)));
    buf[o + 3] = 1;
  }

  private writeAllColors(): void {
    for (const batch of this.heroBatches) {
      for (let k = 0; k < batch.indices.length; k++) {
        this.writeInstanceColor(batch.colorBuffer, k, this.placements[batch.indices[k]]);
      }
    }
    for (let k = 0; k < this.lod1Batch.indices.length; k++) {
      this.writeInstanceColor(this.lod1Batch.colorBuffer, k, this.placements[this.lod1Batch.indices[k]]);
    }
  }

  private flushThinBuffers(colorChanged: boolean): void {
    for (const batch of this.heroBatches) {
      const n = batch.indices.length;
      if (n === 0) {
        batch.mesh.setEnabled(false);
        batch.lastCount = 0;
      } else {
        batch.mesh.setEnabled(true);
        if (this.boundsDirty || batch.lastCount !== n) {
          batch.mesh.thinInstanceSetBuffer('matrix', batch.matrixBuffer.subarray(0, n * 16), 16, false);
          batch.mesh.thinInstanceSetBuffer('color', batch.colorBuffer.subarray(0, n * 4), 4, false);
          batch.mesh.thinInstanceRefreshBoundingInfo(false);
          batch.lastCount = n;
        } else {
          batch.mesh.thinInstanceBufferUpdated('matrix');
          if (colorChanged) {
            batch.mesh.thinInstanceBufferUpdated('color');
          }
        }
      }
    }
    const lod1N = this.lod1Batch.indices.length;
    if (lod1N === 0) {
      this.lod1Batch.mesh.setEnabled(false);
      this.lod1Batch.lastCount = 0;
    } else {
      this.lod1Batch.mesh.setEnabled(true);
      if (this.boundsDirty || this.lod1Batch.lastCount !== lod1N) {
        this.lod1Batch.mesh.thinInstanceSetBuffer(
          'matrix',
          this.lod1Batch.matrixBuffer.subarray(0, lod1N * 16),
          16,
          false
        );
        this.lod1Batch.mesh.thinInstanceSetBuffer(
          'color',
          this.lod1Batch.colorBuffer.subarray(0, lod1N * 4),
          4,
          false
        );
        this.lod1Batch.mesh.thinInstanceRefreshBoundingInfo(false);
        this.lod1Batch.lastCount = lod1N;
      } else {
        this.lod1Batch.mesh.thinInstanceBufferUpdated('matrix');
        if (colorChanged) {
          this.lod1Batch.mesh.thinInstanceBufferUpdated('color');
        }
      }
    }
    this.boundsDirty = false;
  }

  private flushColorBuffers(): void {
    for (const batch of this.heroBatches) {
      const n = batch.indices.length;
      if (n > 0) {
        batch.mesh.thinInstanceSetBuffer('color', batch.colorBuffer.subarray(0, n * 4), 4, false);
      }
    }
    const lod1N = this.lod1Batch.indices.length;
    if (lod1N > 0) {
      this.lod1Batch.mesh.thinInstanceSetBuffer(
        'color',
        this.lod1Batch.colorBuffer.subarray(0, lod1N * 4),
        4,
        false
      );
    }
  }

  public carveRadius(
    cx: number,
    cz: number,
    radius: number,
    sampleHeight: (x: number, z: number) => number
  ): void {
    const r2 = radius * radius;
    let changed = false;
    for (let i = 0; i < this.placements.length; i++) {
      const p = this.placements[i];
      if (!p.active) continue;
      const dx = p.x - cx;
      const dz = p.z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 <= r2 * 0.92) {
        p.active = false;
        changed = true;
      } else if (d2 <= r2 * 1.45) {
        p.y = sampleHeight(p.x, p.z);
        changed = true;
      }
    }
    if (changed) {
      this.matrixDirty = true;
      this.boundsDirty = true;
      this.writeAllMatrices(
        0,
        0,
        0,
        Number.isFinite(this.lastCamX) ? this.lastCamX : 0,
        Number.isFinite(this.lastCamZ) ? this.lastCamZ : 1000,
        true
      );
      this.flushThinBuffers(true);
      this.matrixDirty = false;
    }
  }

  public update(
    wind: WindSample,
    camX: number,
    camZ: number,
    dt: number,
    heightScaleMultiplier = 1.0
  ): void {
    if (this.placements.length === 0) return;
    this.heightScaleMultiplier = heightScaleMultiplier;

    const minInterval =
      this.qualityTier === 'low'
        ? 0.24
        : this.qualityTier === 'medium'
          ? 0.14
          : this.qualityTier === 'high'
            ? 0.08
            : 0.055;
    this.swayAccum += dt;
    if (!this.matrixDirty && this.swayAccum < minInterval) return;
    this.swayAccum = 0;

    const camMovedSq = Number.isFinite(this.lastCamX)
      ? (camX - this.lastCamX) * (camX - this.lastCamX) +
        (camZ - this.lastCamZ) * (camZ - this.lastCamZ)
      : Number.POSITIVE_INFINITY;
    if (
      !this.matrixDirty &&
      wind.speed < 1.5 &&
      camMovedSq < 3.24 &&
      Math.abs(heightScaleMultiplier - this.lastHeightScale) < 0.02
    ) {
      return;
    }

    const needColorRefresh = this.matrixDirty || this.boundsDirty || camMovedSq > 0.25;
    this.lastCamX = camX;
    this.lastCamZ = camZ;
    this.lastHeightScale = heightScaleMultiplier;
    this.matrixDirty = false;

    this.writeAllMatrices(wind.x, wind.z, wind.elapsedSeconds, camX, camZ, needColorRefresh);
    this.flushThinBuffers(needColorRefresh);
  }

  private writeAllMatrices(
    windX: number,
    windZ: number,
    time: number,
    camX: number,
    camZ: number,
    updateColors = true
  ): void {
    // Cover the full battlefield valley & distant hills across all quality tiers
    const baseFar =
      this.qualityTier === 'low'
        ? 210
        : this.qualityTier === 'medium'
          ? 260
          : this.qualityTier === 'ultra'
            ? 360
            : 310;
    const farDist = baseFar * this.lodDistanceScale;
    const farDistSq = farDist * farDist;
    const midDist = farDist * 0.72;
    const midDistSq = midDist * midDist;

    const heroRadius =
      this.qualityTier === 'low'
        ? 18
        : this.qualityTier === 'medium'
          ? 26
          : this.qualityTier === 'ultra'
            ? 40
            : 34;
    const heroDistSq = (heroRadius * this.lodDistanceScale) ** 2;
    const nearDistSq = 72 * 72 * this.lodDistanceScale * this.lodDistanceScale;

    const maxHeroTotal =
      this.qualityTier === 'low' ? 220 : this.qualityTier === 'medium' ? 520 : this.qualityTier === 'ultra' ? 1400 : 960;
    let heroAssigned = 0;

    for (const b of this.heroBatches) b.indices.length = 0;
    this.lod1Batch.indices.length = 0;

    const windSpeed = Math.hypot(windX, windZ);
    const invWind = windSpeed > 0.001 ? 1 / windSpeed : 0;
    const wDirX = windSpeed > 0.001 ? windX * invWind : 1;
    const wDirZ = windSpeed > 0.001 ? windZ * invWind : 0.3;
    const steadyLean = Math.min(0.32, windSpeed * 0.025);

    const isInit = camZ === 1000;

    for (let i = 0; i < this.placements.length; i++) {
      const p = this.placements[i];
      if (!p.active) continue;

      const dx = p.x - camX;
      const dz = p.z - camZ;
      const distSq = dx * dx + dz * dz;

      const lodFactor = isInit ? 1 : computeGrassLodFactor(distSq, midDistSq, farDistSq, i);
      if (lodFactor <= 0.001) continue;

      const swayAmp = distSq < nearDistSq ? 0.095 + windSpeed * 0.014 : 0.04;
      const gust = Math.sin(time * (2.2 + windSpeed * 0.14) + p.phase + p.x * 0.085) * swayAmp;
      const shearX = (wDirX * steadyLean + gust) * p.scaleY;
      const shearZ = (wDirZ * steadyLean + gust * 0.45) * p.scaleY;

      const useHero = distSq <= heroDistSq && heroAssigned < maxHeroTotal;
      const lod1Sx = p.scaleX * (0.86 + 0.14 * lodFactor);
      const lod1Sy = p.scaleY * this.heightScaleMultiplier * lodFactor;
      const lod1Sz = p.scaleZ * (0.86 + 0.14 * lodFactor);

      const c = this.cosRotY[i];
      const s = this.sinRotY[i];

      if (useHero) {
        // Hero LOD0 renders at true 1:1 botanical proportions (~1cm blade width, 0.18-0.34m height)
        const heroSx = Math.max(0.95, Math.min(1.35, p.scaleX * 0.95)) * (0.9 + 0.1 * lodFactor);
        const heroSy = lod1Sy * 1.04;
        const heroSz = Math.max(0.95, Math.min(1.35, p.scaleZ * 0.95)) * (0.9 + 0.1 * lodFactor);
        const batch = this.heroBatches[i % this.heroBatches.length];
        const outIdx = batch.indices.length;
        const mOff = outIdx * 16;
        if (mOff + 16 <= batch.matrixBuffer.length) {
          batch.indices.push(i);
          const buf = batch.matrixBuffer;
          buf[mOff] = heroSx * c;
          buf[mOff + 1] = 0;
          buf[mOff + 2] = -heroSx * s;
          buf[mOff + 3] = 0;
          buf[mOff + 4] = shearX;
          buf[mOff + 5] = heroSy;
          buf[mOff + 6] = shearZ;
          buf[mOff + 7] = 0;
          buf[mOff + 8] = heroSz * s;
          buf[mOff + 9] = 0;
          buf[mOff + 10] = heroSz * c;
          buf[mOff + 11] = 0;
          buf[mOff + 12] = p.x;
          buf[mOff + 13] = p.y - 0.025;
          buf[mOff + 14] = p.z;
          buf[mOff + 15] = 1;
          if (updateColors) {
            this.writeInstanceColor(batch.colorBuffer, outIdx, p);
          }
          heroAssigned++;
        }
      }

      const lod1Idx = this.lod1Batch.indices.length;
      const mOff = lod1Idx * 16;
      if (mOff + 16 <= this.lod1Batch.matrixBuffer.length) {
        this.lod1Batch.indices.push(i);
        const buf = this.lod1Batch.matrixBuffer;
        buf[mOff] = lod1Sx * c;
        buf[mOff + 1] = 0;
        buf[mOff + 2] = -lod1Sx * s;
        buf[mOff + 3] = 0;
        buf[mOff + 4] = shearX;
        buf[mOff + 5] = lod1Sy;
        buf[mOff + 6] = shearZ;
        buf[mOff + 7] = 0;
        buf[mOff + 8] = lod1Sz * s;
        buf[mOff + 9] = 0;
        buf[mOff + 10] = lod1Sz * c;
        buf[mOff + 11] = 0;
        buf[mOff + 12] = p.x;
        buf[mOff + 13] = p.y - 0.03;
        buf[mOff + 14] = p.z;
        buf[mOff + 15] = 1;
        if (updateColors) {
          this.writeInstanceColor(this.lod1Batch.colorBuffer, lod1Idx, p);
        }
      }
    }
  }

  public applyQualityConfig(config: WorldConfig): void {
    this.qualityTier = config.qualityTier;
    this.lodDistanceScale = config.lodDistanceScale ?? 1.0;
    this.matrixDirty = true;
    this.boundsDirty = true;
  }

  public dispose(): void {
    for (const b of this.heroBatches) {
      b.mesh.dispose();
    }
    this.heroBatches = [];
    this.lod1Batch.mesh.dispose();
    this.placements = [];
  }
}

