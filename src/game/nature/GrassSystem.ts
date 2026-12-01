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
 * Builds a single 7-blade arched grass clump geometry (~42 triangles) with vertex-color
 * root-to-tip shading so ThinInstances blend naturally into the terrain.
 */
function buildGrassClumpMesh(scene: Scene, materials: NatureMaterials): Mesh {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const bladeCount = 7;
  let vertOffset = 0;

  for (let b = 0; b < bladeCount; b++) {
    const r = seededRandom(77, b * 13 + 1);
    const angle = (b / bladeCount) * Math.PI * 2 + r * 0.5;
    const ox = Math.cos(angle) * (b === 0 ? 0 : 0.14 + r * 0.1);
    const oz = Math.sin(angle) * (b === 0 ? 0 : 0.14 + r * 0.1);

    const bladeW = 0.08 + r * 0.04;
    const bladeH = 0.56 + r * 0.34;
    const lean = 0.16 + r * 0.18;

    const dx = -Math.sin(angle) * bladeW;
    const dz = Math.cos(angle) * bladeW;
    const lx = Math.cos(angle) * lean;
    const lz = Math.sin(angle) * lean;

    // Root left, root right, mid left, mid right, tip
    positions.push(
      ox - dx, 0, oz - dz,
      ox + dx, 0, oz + dz,
      ox - dx * 0.65 + lx * 0.45, bladeH * 0.55, oz - dz * 0.65 + lz * 0.45,
      ox + dx * 0.65 + lx * 0.45, bladeH * 0.55, oz + dz * 0.65 + lz * 0.45,
      ox + lx, bladeH, oz + lz
    );

    for (let k = 0; k < 5; k++) {
      normals.push(0, 1, 0);
    }

    // Darken base for ambient contact grounding, brighten tip
    colors.push(
      0.48, 0.5, 0.45, 1,
      0.48, 0.5, 0.45, 1,
      0.82, 0.85, 0.78, 1,
      0.82, 0.85, 0.78, 1,
      1.0, 1.0, 0.96, 1
    );

    indices.push(
      vertOffset + 0, vertOffset + 1, vertOffset + 2,
      vertOffset + 1, vertOffset + 3, vertOffset + 2,
      vertOffset + 2, vertOffset + 3, vertOffset + 4
    );
    vertOffset += 5;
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
      const v = 0.84 + p.tint * 0.32;
      const o = i * 4;
      this.colorBuffer[o] = Math.min(1, palette.grassTip[0] * v);
      this.colorBuffer[o + 1] = Math.min(1, palette.grassTip[1] * v);
      this.colorBuffer[o + 2] = Math.min(1, palette.grassTip[2] * v);
      this.colorBuffer[o + 3] = 1;
    }
    this.mesh.thinInstanceSetBuffer('color', this.colorBuffer, 4, true);
  }

  public carveRadius(cx: number, cz: number, radius: number, sampleHeight: (x: number, z: number) => number): void {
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
      this.writeAllMatrices(0, 0, 0, 0, 1000);
      this.mesh.thinInstanceBufferUpdated('matrix');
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
    const minInterval = this.qualityTier === 'low' ? 0.09 : 0.032;
    this.swayAccum += dt;
    if (this.swayAccum < minInterval) return;
    this.swayAccum = 0;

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
    const baseFar = this.qualityTier === 'low' ? 115 : this.qualityTier === 'ultra' ? 210 : 155;
    const farDist = baseFar * this.lodDistanceScale;
    const farDistSq = farDist * farDist;
    const nearDistSq = 78 * 78 * this.lodDistanceScale * this.lodDistanceScale;
    const windSpeed = Math.hypot(windX, windZ);
    const windBend = Math.min(0.42, windSpeed * 0.028);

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

      // Distance-based LOD culling
      if (distSq > farDistSq && camZ !== 1000) {
        this.scaleScratch.set(0, 0, 0);
        this.posScratch.set(p.x, p.y, p.z);
        this.rotScratch.set(0, 0, 0, 1);
        Matrix.ComposeToRef(this.scaleScratch, this.rotScratch, this.posScratch, this.matScratch);
        this.matScratch.copyToArray(this.matrixBuffer, i * 16);
        continue;
      }

      const swayAmp = distSq < nearDistSq ? 0.08 + windSpeed * 0.012 : 0.03;
      const gust = Math.sin(time * (2.2 + windSpeed * 0.14) + p.phase) * swayAmp;
      const tiltZ = -(windBend * 0.75 + gust);
      const tiltX = (windZ * 0.015) + Math.cos(time * 1.9 + p.phase) * swayAmp * 0.4;

      this.scaleScratch.set(p.scaleX, p.scaleY * this.heightScaleMultiplier, p.scaleZ);
      this.posScratch.set(p.x, p.y - 0.03, p.z);
      Quaternion.RotationYawPitchRollToRef(p.rotY, tiltX, tiltZ, this.rotScratch);
      Matrix.ComposeToRef(this.scaleScratch, this.rotScratch, this.posScratch, this.matScratch);
      this.matScratch.copyToArray(this.matrixBuffer, i * 16);
    }
  }

  public applyQualityConfig(config: WorldConfig): void {
    this.qualityTier = config.qualityTier;
    this.lodDistanceScale = config.lodDistanceScale ?? 1.0;
  }

  public dispose(): void {
    this.mesh.dispose();
    this.placements = [];
  }
}
