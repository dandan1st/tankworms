import {
  Color3,
  DynamicTexture,
  Mesh,
  MeshBuilder,
  PBRMaterial,
  Scene,
  Texture,
  VertexBuffer,
} from '@babylonjs/core';
import type { LevelConfig } from '../types';
import type { WorldConfig } from '../world/WorldConfig';
import type { RgbTuple, WorldWeatherState } from '../world/WorldState';
import type { SurfaceSimulationState } from './SurfaceStateManager';

export interface IceVisualParams {
  freezeProgress: number; // 0..1
  frostLevel: number; // 0..1
  albedoColor: RgbTuple;
  roughness: number;
  clearCoatIntensity: number;
  bumpLevel: number;
  enabled: boolean;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function lerp3(a: RgbTuple, b: RgbTuple, t: number): RgbTuple {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

export function computeIceVisualParams(
  weather: WorldWeatherState,
  surface: SurfaceSimulationState,
  iceThicknessScale = 1.0,
  iceCrackVisibility = 1.0
): IceVisualParams {
  const freeze = clamp01(surface.iceFreezeProgress);
  const frost = clamp01(surface.iceFrostLevel);
  const thickness = Math.max(0.2, Math.min(2.5, iceThicknessScale));
  const cracks = Math.max(0, Math.min(3.0, iceCrackVisibility));

  const clearIceColor: RgbTuple = [0.68, 0.84, 0.94];
  const frostedSnowColor: RgbTuple = [0.89, 0.94, 0.98];
  const albedoColor = lerp3(clearIceColor, frostedSnowColor, clamp01(frost * 0.78 * (0.75 + 0.25 * thickness)));

  const roughness = Math.max(0.08, Math.min(0.76, 0.14 + frost * 0.56 - weather.groundWetness * 0.06));
  const clearCoatIntensity = clamp01((1 - frost * 0.72) * 0.85 * freeze * Math.min(1.3, thickness));

  return {
    freezeProgress: freeze,
    frostLevel: frost,
    albedoColor,
    roughness,
    clearCoatIntensity,
    bumpLevel: (0.32 + freeze * 0.38) * cracks,
    enabled: freeze > 0.03,
  };
}

function createProceduralIceTextures(scene: Scene): {
  albedoTex: DynamicTexture;
  crackBumpTex: DynamicTexture;
} {
  const size = 256;
  const albedoTex = new DynamicTexture('ice-albedo-tex', size, scene, true);
  albedoTex.wrapU = Texture.WRAP_ADDRESSMODE;
  albedoTex.wrapV = Texture.WRAP_ADDRESSMODE;
  albedoTex.uScale = 10;
  albedoTex.vScale = 6;

  const crackBumpTex = new DynamicTexture('ice-crack-bump-tex', size, scene, false);
  crackBumpTex.wrapU = Texture.WRAP_ADDRESSMODE;
  crackBumpTex.wrapV = Texture.WRAP_ADDRESSMODE;
  crackBumpTex.uScale = 10;
  crackBumpTex.vScale = 6;

  const aCtx = albedoTex.getContext();
  aCtx.fillStyle = '#d8eaf6';
  aCtx.fillRect(0, 0, size, size);

  // Frost patches
  for (let i = 0; i < 120; i++) {
    const x = (i * 53 + (i % 5) * 11) % size;
    const y = (i * 89 + (i % 7) * 9) % size;
    const r = 6 + (i % 14);
    const grad = aCtx.createRadialGradient(x, y, 1, x, y, r);
    grad.addColorStop(0, 'rgba(248,252,255,0.45)');
    grad.addColorStop(1, 'rgba(210,232,248,0)');
    aCtx.fillStyle = grad;
    aCtx.beginPath();
    aCtx.arc(x, y, r, 0, Math.PI * 2);
    aCtx.fill();
  }

  // Subtle crystalline fracture veins
  aCtx.strokeStyle = 'rgba(255,255,255,0.52)';
  aCtx.lineWidth = 1.2;

  const bCtx = crackBumpTex.getContext();
  bCtx.fillStyle = 'rgb(128,128,255)';
  bCtx.fillRect(0, 0, size, size);
  bCtx.strokeStyle = 'rgb(96,158,235)';
  bCtx.lineWidth = 1.6;

  for (let i = 0; i < 34; i++) {
    let px = (i * 71) % size;
    let py = (i * 43) % size;
    aCtx.beginPath();
    bCtx.beginPath();
    aCtx.moveTo(px, py);
    bCtx.moveTo(px, py);
    for (let s = 0; s < 4; s++) {
      const ang = ((i * 29 + s * 67) % 360) * (Math.PI / 180);
      const len = 14 + ((i + s) % 18);
      px += Math.cos(ang) * len;
      py += Math.sin(ang) * len;
      aCtx.lineTo(px, py);
      bCtx.lineTo(px, py);
    }
    aCtx.stroke();
    bCtx.stroke();
  }

  albedoTex.update();
  crackBumpTex.update();
  return { albedoTex, crackBumpTex };
}

export class IceSystem {
  private iceMesh: Mesh;
  private iceMat: PBRMaterial;
  private albedoTex: DynamicTexture;
  private crackBumpTex: DynamicTexture;
  private level: LevelConfig;
  private isSoftwareRenderer: boolean;
  private baseVertexX: Float32Array;
  private baseVertexZ: Float32Array;
  private freezeThresholds: Float32Array;
  private lastAppliedFreeze = -1;
  private lastAppliedThickness = 1.0;
  private waterLevelOffset = 0;
  private latestParams: IceVisualParams | null = null;

  constructor(params: {
    scene: Scene;
    level: LevelConfig;
    config: WorldConfig;
    sampleHeight: (x: number, z: number) => number;
  }) {
    const { scene, level, config, sampleHeight } = params;
    this.level = level;
    this.isSoftwareRenderer = config.isSoftwareRenderer;

    const subdivisions = this.isSoftwareRenderer ? 20 : 28;
    const mesh = MeshBuilder.CreateGround(
      'ice-surface-plane',
      {
        width: level.width + 80,
        height: level.depth + 80,
        subdivisions,
        updatable: true,
      },
      scene
    );
    mesh.position.y = level.waterLevel + 0.035;
    mesh.isPickable = false;
    mesh.receiveShadows = true;

    const pos = mesh.getVerticesData(VertexBuffer.PositionKind)!;
    const vertCount = pos.length / 3;
    this.baseVertexX = new Float32Array(vertCount);
    this.baseVertexZ = new Float32Array(vertCount);
    this.freezeThresholds = new Float32Array(vertCount);
    const colors = new Float32Array(vertCount * 4);
    for (let i = 0; i < vertCount; i++) {
      this.baseVertexX[i] = pos[i * 3];
      this.baseVertexZ[i] = pos[i * 3 + 2];
      colors[i * 4] = 1;
      colors[i * 4 + 1] = 1;
      colors[i * 4 + 2] = 1;
      colors[i * 4 + 3] = 0;
    }
    mesh.setVerticesData(VertexBuffer.ColorKind, colors, true);

    const textures = createProceduralIceTextures(scene);
    this.albedoTex = textures.albedoTex;
    this.crackBumpTex = textures.crackBumpTex;

    const mat = new PBRMaterial('ice-pbr', scene);
    mat.albedoTexture = this.albedoTex;
    mat.bumpTexture = this.crackBumpTex;
    mat.albedoColor = new Color3(0.78, 0.88, 0.96);
    mat.metallic = 0.08;
    mat.roughness = 0.22;
    mat.alpha = 0.92;
    mat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    if (!this.isSoftwareRenderer) {
      mat.clearCoat.isEnabled = true;
      mat.clearCoat.intensity = 0.72;
      mat.clearCoat.roughness = 0.1;
    }

    mesh.material = mat;
    mesh.setEnabled(false);

    this.iceMesh = mesh;
    this.iceMat = mat;

    this.refreshDepthThresholds(sampleHeight);
  }

  public getIceMesh(): Mesh {
    return this.iceMesh;
  }

  public getLatestParams(): IceVisualParams | null {
    return this.latestParams;
  }

  public applyQualityConfig(config: WorldConfig): void {
    this.isSoftwareRenderer = config.isSoftwareRenderer;
    this.iceMat.clearCoat.isEnabled = !this.isSoftwareRenderer;
  }

  public refreshDepthThresholds(sampleHeight: (x: number, z: number) => number): void {
    const effLevel = this.level.waterLevel + this.waterLevelOffset;
    for (let i = 0; i < this.baseVertexX.length; i++) {
      const groundH = sampleHeight(this.baseVertexX[i], this.baseVertexZ[i]);
      const depth = Math.max(0, effLevel - groundH);
      // Shallow shorelines freeze first (threshold ~0.06); deepest mid-channels freeze last (~0.88)
      const jitter =
        (Math.sin(this.baseVertexX[i] * 0.27 + this.baseVertexZ[i] * 0.31) * 0.5 + 0.5) * 0.14;
      this.freezeThresholds[i] = Math.min(0.92, 0.04 + Math.min(1, depth / 2.8) * 0.74 + jitter);
    }
    this.lastAppliedFreeze = -1;
  }

  public update(
    weather: WorldWeatherState,
    surface: SurfaceSimulationState,
    options?: {
      waterLevelOffset?: number;
      iceThicknessScale?: number;
      iceCrackVisibility?: number;
      sampleHeight?: (x: number, z: number) => number;
    }
  ): IceVisualParams {
    const waterLevelOffset = options?.waterLevelOffset ?? 0;
    const iceThicknessScale = options?.iceThicknessScale ?? 1.0;
    const iceCrackVisibility = options?.iceCrackVisibility ?? 1.0;

    if (Math.abs(waterLevelOffset - this.waterLevelOffset) >= 0.005) {
      this.waterLevelOffset = waterLevelOffset;
      this.iceMesh.position.y = this.level.waterLevel + waterLevelOffset + 0.035;
      if (options?.sampleHeight) {
        this.refreshDepthThresholds(options.sampleHeight);
      }
    }

    const params = computeIceVisualParams(
      weather,
      surface,
      iceThicknessScale,
      iceCrackVisibility
    );
    this.latestParams = params;

    if (!params.enabled) {
      this.iceMesh.setEnabled(false);
      return params;
    }

    this.iceMesh.setEnabled(true);
    this.iceMat.albedoColor.set(
      params.albedoColor[0],
      params.albedoColor[1],
      params.albedoColor[2]
    );
    this.iceMat.roughness = params.roughness;
    this.crackBumpTex.level = params.bumpLevel;
    this.iceMat.alpha = Math.max(0.35, Math.min(0.98, 0.78 + 0.16 * iceThicknessScale));

    if (!this.isSoftwareRenderer) {
      this.iceMat.clearCoat.intensity = params.clearCoatIntensity;
    }

    if (
      this.lastAppliedFreeze < 0 ||
      Math.abs(params.freezeProgress - this.lastAppliedFreeze) >= 0.025 ||
      Math.abs(iceThicknessScale - this.lastAppliedThickness) >= 0.05
    ) {
      this.lastAppliedFreeze = params.freezeProgress;
      this.lastAppliedThickness = iceThicknessScale;
      const colors = this.iceMesh.getVerticesData(VertexBuffer.ColorKind);
      if (colors) {
        const fp = params.freezeProgress;
        for (let i = 0; i < this.freezeThresholds.length; i++) {
          const thresh = this.freezeThresholds[i];
          const localAlpha = clamp01(((fp - thresh * 0.65) / 0.32) * (0.65 + 0.35 * iceThicknessScale));
          const frostBoost = 0.84 + params.frostLevel * 0.16;
          colors[i * 4] = frostBoost;
          colors[i * 4 + 1] = frostBoost;
          colors[i * 4 + 2] = Math.min(1, frostBoost + 0.04);
          colors[i * 4 + 3] = localAlpha * 0.94;
        }
        this.iceMesh.updateVerticesData(VertexBuffer.ColorKind, colors);
      }
    }

    return params;
  }

  public dispose(): void {
    this.iceMesh.dispose();
    this.iceMat.dispose();
    this.albedoTex.dispose();
    this.crackBumpTex.dispose();
  }
}
