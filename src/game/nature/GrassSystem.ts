import {
  Matrix,
  Mesh,
  Quaternion,
  Scene,
  Vector3,
  VertexData,
} from '@babylonjs/core';
import type { LevelConfig } from '../types';
import type { WorldConfig } from '../world/WorldConfig';
import type { WindSample } from '../weather/WindSystem';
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

function seededRandom(seed: number, index: number): number {
  const x = Math.sin(seed * 12.9898 + index * 78.233) * 43758.5453;
  return x - Math.floor(x);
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

/**
 * Builds a lush 11-blade curved 3-segment grass clump (~55 triangles) with arched
 * blade profiles, varied widths/heights, outward-blended normals, and root-to-tip
 * vertex-color shading so ThinInstances integrate seamlessly into the terrain.
 */
function buildGrassClumpMesh(scene: Scene, materials: NatureMaterials): Mesh {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const bladeCount = 11;
  let vertOffset = 0;

  for (let b = 0; b < bladeCount; b++) {
    const r = seededRandom(77, b * 17 + 1);
    const r2 = seededRandom(93, b * 19 + 5);
    const angle = (b / bladeCount) * Math.PI * 2 + (r - 0.5) * 0.48;
    const radialOffset = b < 2 ? 0.04 + r * 0.05 : 0.12 + r * 0.16;
    const ox = Math.cos(angle) * radialOffset;
    const oz = Math.sin(angle) * radialOffset;

    const bladeW = 0.065 + r2 * 0.045;
    const bladeH = (b < 3 ? 0.68 : 0.48) + r * 0.42;
    const lean = 0.22 + r2 * 0.26;
    const curveDrop = 0.06 + r * 0.07;

    const dx = -Math.sin(angle) * bladeW;
    const dz = Math.cos(angle) * bladeW;
    const lx = Math.cos(angle) * lean;
    const lz = Math.sin(angle) * lean;

    // 4 vertical stations: root (0), lower-mid (0.36), upper-mid (0.72), tip (1.0)
    const p0x = ox - dx;
    const p0z = oz - dz;
    const p1x = ox + dx;
    const p1z = oz + dz;

    const m1x = ox + lx * 0.16;
    const m1z = oz + lz * 0.16;
    const m1y = bladeH * 0.36;
    const w1 = 0.84;

    const m2x = ox + lx * 0.54;
    const m2z = oz + lz * 0.54;
    const m2y = bladeH * 0.72 - curveDrop * 0.35;
    const w2 = 0.48;

    const tipX = ox + lx;
    const tipZ = oz + lz;
    const tipY = bladeH - curveDrop;

    positions.push(
      p0x, 0, p0z,
      p1x, 0, p1z,
      m1x - dx * w1, m1y, m1z - dz * w1,
      m1x + dx * w1, m1y, m1z + dz * w1,
      m2x - dx * w2, m2y, m2z - dz * w2,
      m2x + dx * w2, m2y, m2z + dz * w2,
      tipX, tipY, tipZ
    );

    // Outward-tilted smooth normals for natural backlit rim & skylight catch
    const nxBase = Math.cos(angle) * 0.32;
    const nzBase = Math.sin(angle) * 0.32;
    const nLen0 = Math.hypot(nxBase, 0.94, nzBase);
    const nLenTip = Math.hypot(nxBase * 1.4, 0.85, nzBase * 1.4);

    for (let k = 0; k < 4; k++) {
      normals.push(nxBase / nLen0, 0.94 / nLen0, nzBase / nLen0);
    }
    for (let k = 0; k < 3; k++) {
      normals.push((nxBase * 1.4) / nLenTip, 0.85 / nLenTip, (nzBase * 1.4) / nLenTip);
    }

    // Root ambient occlusion -> vibrant sunlit upper blade
    colors.push(
      0.42, 0.45, 0.4, 1,
      0.42, 0.45, 0.4, 1,
      0.66, 0.7, 0.62, 1,
      0.66, 0.7, 0.62, 1,
      0.88, 0.91, 0.84, 1,
      0.88, 0.91, 0.84, 1,
      1.0, 1.0, 0.95, 1
    );

    indices.push(
      vertOffset + 0, vertOffset + 1, vertOffset + 2,
      vertOffset + 1, vertOffset + 3, vertOffset + 2,
      vertOffset + 2, vertOffset + 3, vertOffset + 4,
      vertOffset + 3, vertOffset + 5, vertOffset + 4,
      vertOffset + 4, vertOffset + 5, vertOffset + 6
    );
    vertOffset += 7;
  }

  const vd = new VertexData();
  vd.positions = positions;
  vd.normals = normals;
  vd.colors = colors;
  vd.indices = indices;

  const mesh = new Mesh('procedural-grass-clump', scene);
  vd.applyToMesh(mesh, false);
  mesh.material = materials.grassMat;
  mesh.isPickable = false;
  mesh.receiveShadows = true;
  return mesh;
}

export class GrassSystem {
  private mesh: Mesh;
  private placements: GrassPlacement[] = [];
  private matrixBuffer: Float32Array;
  private colorBuffer: Float32Array;
  private swayAccum = 0;
  private heightScaleMultiplier = 1.0;
  private qualityTier: WorldConfig['qualityTier'];
  private lodDistanceScale = 1.0;
  private lastCamX = Number.NaN;
  private lastCamZ = Number.NaN;
  private lastHeightScale = 1.0;
  private matrixDirty = true;

  private readonly scaleScratch = new Vector3();
  private readonly posScratch = new Vector3();
  private readonly rotScratch = new Quaternion();
  private readonly matScratch = new Matrix();

  constructor(
    scene: Scene,
    _level: LevelConfig,
    config: WorldConfig,
    materials: NatureMaterials,
    placements: GrassPlacement[]
  ) {
    this.qualityTier = config.qualityTier;
    this.lodDistanceScale = config.lodDistanceScale ?? 1.0;
    this.placements = placements;
    this.mesh = buildGrassClumpMesh(scene, materials);

    const count = Math.max(1, placements.length);
    this.matrixBuffer = new Float32Array(count * 16);
    this.colorBuffer = new Float32Array(count * 4);

    if (placements.length === 0) {
      this.mesh.setEnabled(false);
    } else {
      this.writeAllMatrices(0, 0, 1000, 1000, 0);
      this.mesh.thinInstanceSetBuffer('matrix', this.matrixBuffer, 16, false);
      this.mesh.thinInstanceSetBuffer('color', this.colorBuffer, 4, true);
      this.mesh.thinInstanceRefreshBoundingInfo(false);
    }
  }

  public getActiveInstanceCount(): number {
    let count = 0;
    for (let i = 0; i < this.placements.length; i++) {
      if (this.placements[i].active) count++;
    }
    return count;
  }

  public updatePaletteColors(palette: SeasonalNaturePalette): void {
    if (this.placements.length === 0) return;
    for (let i = 0; i < this.placements.length; i++) {
      const p = this.placements[i];
      const v = 0.82 + p.tint * 0.34;
      const o = i * 4;
      this.colorBuffer[o] = Math.min(1, palette.grassTip[0] * v);
      this.colorBuffer[o + 1] = Math.min(1, palette.grassTip[1] * v);
      this.colorBuffer[o + 2] = Math.min(1, palette.grassTip[2] * v);
      this.colorBuffer[o + 3] = 1;
    }
    this.mesh.thinInstanceSetBuffer('color', this.colorBuffer, 4, true);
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
      this.writeAllMatrices(
        0,
        0,
        0,
        Number.isFinite(this.lastCamX) ? this.lastCamX : 0,
        Number.isFinite(this.lastCamZ) ? this.lastCamZ : 1000
      );
      this.mesh.thinInstanceBufferUpdated('matrix');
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
        ? 0.26
        : this.qualityTier === 'medium'
          ? 0.14
          : this.qualityTier === 'high'
            ? 0.065
            : 0.045;
    this.swayAccum += dt;
    if (!this.matrixDirty && this.swayAccum < minInterval) return;
    this.swayAccum = 0;

    // Skip full ThinInstance matrix buffer rewrite when wind is weak and camera hasn't moved noticeably
    const camMovedSq = Number.isFinite(this.lastCamX)
      ? (camX - this.lastCamX) * (camX - this.lastCamX) +
        (camZ - this.lastCamZ) * (camZ - this.lastCamZ)
      : Number.POSITIVE_INFINITY;
    if (
      !this.matrixDirty &&
      wind.speed < 2.2 &&
      camMovedSq < 3.24 &&
      Math.abs(heightScaleMultiplier - this.lastHeightScale) < 0.02
    ) {
      return;
    }

    this.lastCamX = camX;
    this.lastCamZ = camZ;
    this.lastHeightScale = heightScaleMultiplier;
    this.matrixDirty = false;

    this.writeAllMatrices(wind.x, wind.z, wind.elapsedSeconds, camX, camZ);
    this.mesh.thinInstanceBufferUpdated('matrix');
  }

  private writeAllMatrices(
    windX: number,
    windZ: number,
    time: number,
    camX: number,
    camZ: number
  ): void {
    const baseFar =
      this.qualityTier === 'low'
        ? 78
        : this.qualityTier === 'medium'
          ? 106
          : this.qualityTier === 'ultra'
            ? 175
            : 140;
    const farDist = baseFar * this.lodDistanceScale;
    const farDistSq = farDist * farDist;
    const midDist = farDist * 0.54;
    const midDistSq = midDist * midDist;
    const nearDistSq = 68 * 68 * this.lodDistanceScale * this.lodDistanceScale;
    const windSpeed = Math.hypot(windX, windZ);
    const windBend = Math.min(0.45, windSpeed * 0.03);

    for (let i = 0; i < this.placements.length; i++) {
      const p = this.placements[i];
      if (!p.active) {
        this.scaleScratch.set(0, 0, 0);
        this.posScratch.set(p.x, p.y - 10, p.z);
        this.rotScratch.set(0, 0, 0, 1);
        Matrix.ComposeToRef(this.scaleScratch, this.rotScratch, this.posScratch, this.matScratch);
        this.matScratch.copyToArray(this.matrixBuffer, i * 16);
        continue;
      }

      const dx = p.x - camX;
      const dz = p.z - camZ;
      const distSq = dx * dx + dz * dz;

      const lodFactor =
        camZ === 1000 ? 1 : computeGrassLodFactor(distSq, midDistSq, farDistSq, i);

      if (lodFactor <= 0.001) {
        this.scaleScratch.set(0, 0, 0);
        this.posScratch.set(p.x, p.y, p.z);
        this.rotScratch.set(0, 0, 0, 1);
        Matrix.ComposeToRef(this.scaleScratch, this.rotScratch, this.posScratch, this.matScratch);
        this.matScratch.copyToArray(this.matrixBuffer, i * 16);
        continue;
      }

      const swayAmp = distSq < nearDistSq ? 0.09 + windSpeed * 0.013 : 0.035;
      const gustWave = Math.sin(time * (2.3 + windSpeed * 0.15) + p.phase + p.x * 0.09) * swayAmp;
      const tiltZ = -(windBend * 0.78 + gustWave);
      const tiltX = windZ * 0.016 + Math.cos(time * 1.9 + p.phase) * swayAmp * 0.42;

      this.scaleScratch.set(
        p.scaleX * (0.85 + 0.15 * lodFactor),
        p.scaleY * this.heightScaleMultiplier * lodFactor,
        p.scaleZ * (0.85 + 0.15 * lodFactor)
      );
      this.posScratch.set(p.x, p.y - 0.04, p.z);
      Quaternion.RotationYawPitchRollToRef(p.rotY, tiltX, tiltZ, this.rotScratch);
      Matrix.ComposeToRef(this.scaleScratch, this.rotScratch, this.posScratch, this.matScratch);
      this.matScratch.copyToArray(this.matrixBuffer, i * 16);
    }
  }

  public applyQualityConfig(config: WorldConfig): void {
    this.qualityTier = config.qualityTier;
    this.lodDistanceScale = config.lodDistanceScale ?? 1.0;
    this.matrixDirty = true;
  }

  public dispose(): void {
    this.mesh.dispose();
    this.placements = [];
  }
}
