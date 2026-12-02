import {
  Color3,
  DynamicTexture,
  Matrix,
  Mesh,
  MeshBuilder,
  PBRMaterial,
  Quaternion,
  Scene,
  StandardMaterial,
  Texture,
  Vector3,
  VertexBuffer,
} from '@babylonjs/core';
import { createProceduralNormalMap } from '../textures';
import type { LevelConfig } from '../types';
import type { WindSample } from '../weather/WindSystem';
import type { WorldConfig, WorldQualityTier } from '../world/WorldConfig';
import type { BiomeKind, RgbTuple, WorldWeatherState } from '../world/WorldState';
import type { SurfaceSimulationState, WeatherReactionSettings } from './SurfaceStateManager';

export interface WaterVisualParams {
  shallowColor: RgbTuple;
  deepColor: RgbTuple;
  emissiveColor: RgbTuple;
  roughness: number;
  alpha: number;
  bumpLevel: number;
  reflectionLevel: number;
  waveAmplitude: number;
  waveSpeed: number;
  rainRippleRate: number;
}

interface RippleRingState {
  active: boolean;
  x: number;
  z: number;
  age: number;
  maxAge: number;
  startRadius: number;
  maxRadius: number;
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

export function computeWaterVisualParams(
  biome: BiomeKind,
  weather: WorldWeatherState,
  surface: SurfaceSimulationState,
  settings: WeatherReactionSettings,
  waveIntensityScale = 1.0
): WaterVisualParams {
  const windNorm = clamp01(weather.windSpeed / 16);
  const rain =
    weather.precipitationType === 'rain' || weather.precipitationType === 'hail'
      ? clamp01(weather.precipitationIntensity)
      : 0;
  const stormDark = clamp01(weather.cloudDensity * 0.55 + rain * 0.45);
  const freeze = clamp01(surface.iceFreezeProgress);

  let baseShallow: RgbTuple =
    biome === 'sand'
      ? [0.18, 0.54, 0.52]
      : biome === 'snow'
        ? [0.16, 0.38, 0.52]
        : biome === 'coastal'
          ? [0.12, 0.46, 0.52]
          : [0.14, 0.44, 0.48];

  let baseDeep: RgbTuple =
    biome === 'sand'
      ? [0.08, 0.34, 0.39]
      : biome === 'snow'
        ? [0.06, 0.2, 0.35]
        : biome === 'coastal'
          ? [0.05, 0.24, 0.38]
          : [0.06, 0.26, 0.36];

  // Darken and slate-shift water in stormy/overcast weather; brighten slightly in sun
  const stormSlate: RgbTuple = [0.08, 0.16, 0.23];
  baseShallow = lerp3(baseShallow, stormSlate, stormDark * 0.48);
  baseDeep = lerp3(baseDeep, [0.04, 0.1, 0.17], stormDark * 0.56);

  // Subtle silt/sand turbidity during sandstorms or heavy mud runoff
  const silt = clamp01(surface.sandDeposition * 0.45 + surface.mudLevel * 0.3);
  if (silt > 0.05 && biome !== 'snow') {
    baseShallow = lerp3(baseShallow, [0.34, 0.34, 0.26], silt * 0.38);
  }

  // Tint intensity control from editor
  const tintScale = Math.max(0.2, Math.min(1.5, settings.waterTintStrength));
  const shallowColor: RgbTuple = [
    clamp01(baseShallow[0] * tintScale),
    clamp01(baseShallow[1] * tintScale),
    clamp01(baseShallow[2] * tintScale),
  ];
  const deepColor: RgbTuple = [
    clamp01(baseDeep[0] * tintScale),
    clamp01(baseDeep[1] * tintScale),
    clamp01(baseDeep[2] * tintScale),
  ];

  // Auto roughness responds to wind chop + rain pocking + freeze damping
  const autoRoughness = clamp01(
    0.11 + windNorm * 0.26 + rain * 0.22 + freeze * 0.18
  );
  const roughness =
    typeof settings.waterRoughnessOverride === 'number'
      ? Math.max(0.02, Math.min(0.85, settings.waterRoughnessOverride))
      : autoRoughness;

  const autoAlpha = clamp01(0.82 + stormDark * 0.08 + freeze * 0.1);
  const alpha =
    typeof settings.waterTransparencyOverride === 'number'
      ? Math.max(0.25, Math.min(0.98, settings.waterTransparencyOverride))
      : autoAlpha;

  const reflectionLevel = clamp01(
    (0.68 - windNorm * 0.24 - rain * 0.22) * (1 - freeze * 0.72) * settings.waterReflectionScale
  );

  const emissiveScale = 0.22 + weather.sunlightIntensity * 0.25;
  const emissiveColor: RgbTuple = [
    deepColor[0] * emissiveScale,
    deepColor[1] * emissiveScale,
    deepColor[2] * emissiveScale,
  ];

  const waveScale = Math.max(0, Math.min(3.0, waveIntensityScale));
  return {
    shallowColor,
    deepColor,
    emissiveColor,
    roughness,
    alpha,
    bumpLevel: (0.4 + windNorm * 0.45 + rain * 0.35) * (1 - freeze * 0.78) * (0.4 + 0.6 * waveScale),
    reflectionLevel,
    waveAmplitude: (0.045 + windNorm * 0.13) * (1 - freeze * 0.9) * waveScale,
    waveSpeed: 1.0 + windNorm * 1.4,
    rainRippleRate: rain * (1 - freeze * 0.85),
  };
}

function createRippleRingTexture(scene: Scene): DynamicTexture {
  const size = 64;
  const tex = new DynamicTexture('water-ripple-ring-tex', size, scene, true);
  const ctx = tex.getContext();
  ctx.clearRect(0, 0, size, size);

  const grad = ctx.createRadialGradient(32, 32, 8, 32, 32, 30);
  grad.addColorStop(0, 'rgba(225,245,255,0)');
  grad.addColorStop(0.55, 'rgba(225,245,255,0.08)');
  grad.addColorStop(0.78, 'rgba(240,250,255,0.68)');
  grad.addColorStop(0.92, 'rgba(220,240,255,0.2)');
  grad.addColorStop(1, 'rgba(220,240,255,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(32, 32, 30, 0, Math.PI * 2);
  ctx.fill();

  tex.hasAlpha = true;
  tex.update();
  return tex;
}

export class WaterSystem {
  private scene: Scene;
  private waterMesh: Mesh;
  private waterMat: PBRMaterial;
  private primaryBumpTex: DynamicTexture;
  private rippleMesh: Mesh;
  private rippleMat: StandardMaterial;
  private rippleTex: DynamicTexture;
  private ripples: RippleRingState[] = [];
  private rippleMatrices: Float32Array;
  private rippleColors: Float32Array;

  private level: LevelConfig;
  private qualityTier: WorldQualityTier;
  private isSoftwareRenderer: boolean;
  private baseVertexX: Float32Array;
  private baseVertexZ: Float32Array;
  private vertexDepths: Float32Array;

  private waveTime = 0;
  private waveUpdateAccum = 0;
  private rippleSpawnAccum = 0;
  private latestParams: WaterVisualParams | null = null;
  private onImpactSpawned = 0;
  private waterLevelOffset = 0;

  private readonly scaleScratch = new Vector3();
  private readonly posScratch = new Vector3();
  private readonly rotScratch = new Quaternion();
  private readonly matScratch = new Matrix();

  constructor(params: {
    scene: Scene;
    level: LevelConfig;
    config: WorldConfig;
    sampleHeight: (x: number, z: number) => number;
  }) {
    const { scene, level, config, sampleHeight } = params;
    this.scene = scene;
    this.level = level;
    this.qualityTier = config.qualityTier;
    this.isSoftwareRenderer = config.isSoftwareRenderer;

    const subdivisions = this.isSoftwareRenderer
      ? 22
      : this.qualityTier === 'ultra'
        ? 42
        : this.qualityTier === 'low'
          ? 26
          : 34;
    const wMesh = MeshBuilder.CreateGround(
      'water-plane',
      {
        width: level.width + 80,
        height: level.depth + 80,
        subdivisions,
        updatable: true,
      },
      scene
    );
    wMesh.position.y = level.waterLevel;
    wMesh.isPickable = false;

    const pos = wMesh.getVerticesData(VertexBuffer.PositionKind)!;
    const vertCount = pos.length / 3;
    this.baseVertexX = new Float32Array(vertCount);
    this.baseVertexZ = new Float32Array(vertCount);
    this.vertexDepths = new Float32Array(vertCount);
    const colors = new Float32Array(vertCount * 4);
    for (let i = 0; i < vertCount; i++) {
      this.baseVertexX[i] = pos[i * 3];
      this.baseVertexZ[i] = pos[i * 3 + 2];
      colors[i * 4] = 1;
      colors[i * 4 + 1] = 1;
      colors[i * 4 + 2] = 1;
      colors[i * 4 + 3] = 1;
    }
    wMesh.setVerticesData(VertexBuffer.ColorKind, colors, true);

    const wMat = new PBRMaterial('water-pbr', scene);
    wMat.metallic = 0.24;
    wMat.roughness = 0.14;
    wMat.alpha = 0.86;
    if (!this.isSoftwareRenderer) {
      wMat.clearCoat.isEnabled = true;
      wMat.clearCoat.intensity = 0.95;
      wMat.clearCoat.roughness = 0.06;
    }

    this.primaryBumpTex = createProceduralNormalMap(scene, 77);
    this.primaryBumpTex.level = 0.55;
    this.primaryBumpTex.uScale = 18;
    this.primaryBumpTex.vScale = 12;
    wMat.bumpTexture = this.primaryBumpTex;

    wMesh.material = wMat;
    this.waterMesh = wMesh;
    this.waterMat = wMat;

    // Pooled ThinInstance rain & impact ripple rings
    const maxRipples = this.qualityTier === 'low' ? 16 : 44;
    this.rippleTex = createRippleRingTexture(scene);
    this.rippleMat = new StandardMaterial('water-ripple-mat', scene);
    this.rippleMat.diffuseTexture = this.rippleTex;
    this.rippleMat.emissiveColor = new Color3(0.75, 0.9, 1.0);
    this.rippleMat.opacityTexture = this.rippleTex;
    this.rippleMat.disableLighting = true;
    this.rippleMat.useAlphaFromDiffuseTexture = true;
    this.rippleMat.backFaceCulling = false;

    this.rippleMesh = MeshBuilder.CreatePlane('water-ripple-pool', { size: 1 }, scene);
    this.rippleMesh.material = this.rippleMat;
    this.rippleMesh.isPickable = false;

    this.rippleMatrices = new Float32Array(maxRipples * 16);
    this.rippleColors = new Float32Array(maxRipples * 4);
    for (let i = 0; i < maxRipples; i++) {
      this.ripples.push({
        active: false,
        x: 0,
        z: 0,
        age: 0,
        maxAge: 0.8,
        startRadius: 0.3,
        maxRadius: 2.2,
      });
    }
    this.syncRippleBuffers(true);
    this.refreshDepthMap(sampleHeight);
  }

  public getWaterMesh(): Mesh {
    return this.waterMesh;
  }

  public getWaterMaterial(): PBRMaterial {
    return this.waterMat;
  }

  public getLatestParams(): WaterVisualParams | null {
    return this.latestParams;
  }

  public applyQualityConfig(config: WorldConfig): void {
    this.qualityTier = config.qualityTier;
    this.isSoftwareRenderer = config.isSoftwareRenderer;
    this.waterMat.clearCoat.isEnabled = !this.isSoftwareRenderer;
  }

  public setWaterLevelOffset(
    offset: number,
    sampleHeight?: (x: number, z: number) => number
  ): void {
    const clamped = Math.max(-3.5, Math.min(3.5, offset));
    if (Math.abs(clamped - this.waterLevelOffset) < 0.005) return;
    this.waterLevelOffset = clamped;
    this.waterMesh.position.y = this.level.waterLevel + clamped;
    if (sampleHeight) {
      this.refreshDepthMap(sampleHeight);
    }
  }

  public getEffectiveWaterLevel(): number {
    return this.level.waterLevel + this.waterLevelOffset;
  }

  public refreshDepthMap(sampleHeight: (x: number, z: number) => number): void {
    const colors = this.waterMesh.getVerticesData(VertexBuffer.ColorKind);
    if (!colors) return;
    const effLevel = this.getEffectiveWaterLevel();

    for (let i = 0; i < this.baseVertexX.length; i++) {
      const groundH = sampleHeight(this.baseVertexX[i], this.baseVertexZ[i]);
      const depth = Math.max(0, effLevel - groundH);
      this.vertexDepths[i] = depth;
      // Depth gradient: 0 = shoreline foam/shallow, 1 = deep channel
      const depthFactor = Math.min(1, depth / 2.6);
      const foam = depth > 0 && depth < 0.28 ? (1 - depth / 0.28) * 0.35 : 0;
      colors[i * 4] = Math.min(1, 0.72 + (1 - depthFactor) * 0.25 + foam);
      colors[i * 4 + 1] = Math.min(1, 0.78 + (1 - depthFactor) * 0.2 + foam);
      colors[i * 4 + 2] = Math.min(1, 0.84 + (1 - depthFactor) * 0.14 + foam);
      colors[i * 4 + 3] = depth <= 0.01 ? 0.55 : Math.min(1, 0.72 + depthFactor * 0.28);
    }

    this.waterMesh.updateVerticesData(VertexBuffer.ColorKind, colors);
  }

  public triggerSplashRipple(x: number, z: number, radius = 6.5): void {
    for (let i = 0; i < this.ripples.length; i++) {
      const r = this.ripples[(this.onImpactSpawned + i) % this.ripples.length];
      if (!r.active || i === this.ripples.length - 1) {
        r.active = true;
        r.x = x;
        r.z = z;
        r.age = 0;
        r.maxAge = 1.25;
        r.startRadius = 1.1;
        r.maxRadius = Math.max(3.5, radius * 1.1);
        this.onImpactSpawned = (this.onImpactSpawned + 1) % this.ripples.length;
        break;
      }
    }
  }

  public update(params: {
    weather: WorldWeatherState;
    surface: SurfaceSimulationState;
    wind: WindSample;
    settings: WeatherReactionSettings;
    sampleHeight: (x: number, z: number) => number;
    dt: number;
    waterLevelOffset?: number;
    waveIntensityScale?: number;
    rainSplashScale?: number;
  }): WaterVisualParams {
    const {
      weather,
      surface,
      wind,
      settings,
      sampleHeight,
      dt,
      waterLevelOffset = 0,
      waveIntensityScale = 1.0,
      rainSplashScale = 1.0,
    } = params;
    this.setWaterLevelOffset(waterLevelOffset, sampleHeight);
    const vis = computeWaterVisualParams(
      this.level.biome,
      weather,
      surface,
      settings,
      waveIntensityScale
    );
    this.latestParams = vis;

    this.waveTime += dt * vis.waveSpeed;

    // Update PBR water appearance
    const midColor = lerp3(vis.shallowColor, vis.deepColor, 0.52);
    this.waterMat.albedoColor.set(midColor[0], midColor[1], midColor[2]);
    this.waterMat.emissiveColor.set(
      vis.emissiveColor[0],
      vis.emissiveColor[1],
      vis.emissiveColor[2]
    );
    this.waterMat.roughness = vis.roughness;
    this.waterMat.alpha = vis.alpha;

    if (this.waterMat.reflectionTexture && 'level' in this.waterMat.reflectionTexture) {
      (this.waterMat.reflectionTexture as { level: number }).level = vis.reflectionLevel;
    }

    // Layered directional bump scroll
    this.primaryBumpTex.level = vis.bumpLevel;
    this.primaryBumpTex.uOffset += dt * (0.014 + wind.x * 0.0028);
    this.primaryBumpTex.vOffset += dt * (0.01 + wind.z * 0.0024);

    // Subtle physical vertex swell on hardware WebGL2
    if (!this.isSoftwareRenderer && vis.waveAmplitude > 0.005) {
      this.waveUpdateAccum += dt;
      if (this.waveUpdateAccum >= 0.05) {
        this.waveUpdateAccum = 0;
        const pos = this.waterMesh.getVerticesData(VertexBuffer.PositionKind);
        if (pos) {
          const t = this.waveTime;
          const amp = vis.waveAmplitude;
          for (let i = 0; i < this.baseVertexX.length; i++) {
            const depthAtten = Math.min(1, this.vertexDepths[i] / 1.1);
            const wx = this.baseVertexX[i];
            const wz = this.baseVertexZ[i];
            const w1 = Math.sin(wx * 0.18 + t * 1.9 + wz * 0.07);
            const w2 = Math.cos(wz * 0.24 - t * 1.45 + wx * 0.05);
            pos[i * 3 + 1] = (w1 * 0.65 + w2 * 0.35) * amp * depthAtten;
          }
          this.waterMesh.updateVerticesData(VertexBuffer.PositionKind, pos);
        }
      }
    }

    // Rain-driven impact ripples over submerged water areas
    const effLevel = this.getEffectiveWaterLevel();
    const effectiveRippleRate = vis.rainRippleRate * Math.max(0, Math.min(3, rainSplashScale));
    if (effectiveRippleRate > 0.05) {
      this.rippleSpawnAccum += dt * (8 + effectiveRippleRate * 24);
      let attempts = 0;
      while (this.rippleSpawnAccum >= 1 && attempts < 5) {
        this.rippleSpawnAccum -= 1;
        attempts++;
        const rx = (Math.random() - 0.5) * this.level.width * 0.92;
        const rz = (Math.random() - 0.5) * this.level.depth * 0.92;
        if (sampleHeight(rx, rz) < effLevel - 0.12) {
          this.spawnRainRipple(rx, rz);
        }
      }
    }

    // Advance ripple animations
    let anyRippleActive = false;
    for (let i = 0; i < this.ripples.length; i++) {
      const r = this.ripples[i];
      if (!r.active) continue;
      r.age += dt;
      if (r.age >= r.maxAge) {
        r.active = false;
      } else {
        anyRippleActive = true;
      }
    }

    if (anyRippleActive || effectiveRippleRate > 0.02) {
      this.rippleMesh.setEnabled(true);
      this.syncRippleBuffers(false);
    } else if (this.rippleMesh.isEnabled()) {
      this.syncRippleBuffers(false);
      this.rippleMesh.setEnabled(false);
    }

    return vis;
  }

  private spawnRainRipple(x: number, z: number): void {
    for (let i = 0; i < this.ripples.length; i++) {
      const r = this.ripples[i];
      if (!r.active) {
        r.active = true;
        r.x = x;
        r.z = z;
        r.age = 0;
        r.maxAge = 0.55 + Math.random() * 0.3;
        r.startRadius = 0.35;
        r.maxRadius = 1.65 + Math.random() * 0.9;
        return;
      }
    }
  }

  private syncRippleBuffers(initial: boolean): void {
    const y = this.getEffectiveWaterLevel() + 0.04;
    Quaternion.RotationYawPitchRollToRef(0, Math.PI / 2, 0, this.rotScratch);

    for (let i = 0; i < this.ripples.length; i++) {
      const r = this.ripples[i];
      if (!r.active) {
        this.scaleScratch.set(0, 0, 0);
        this.posScratch.set(0, y - 5, 0);
        Matrix.ComposeToRef(this.scaleScratch, this.rotScratch, this.posScratch, this.matScratch);
        this.matScratch.copyToArray(this.rippleMatrices, i * 16);
        this.rippleColors[i * 4] = 1;
        this.rippleColors[i * 4 + 1] = 1;
        this.rippleColors[i * 4 + 2] = 1;
        this.rippleColors[i * 4 + 3] = 0;
        continue;
      }

      const u = clamp01(r.age / r.maxAge);
      const rad = r.startRadius + (r.maxRadius - r.startRadius) * u;
      this.scaleScratch.set(rad, rad, 1);
      this.posScratch.set(r.x, y, r.z);
      Matrix.ComposeToRef(this.scaleScratch, this.rotScratch, this.posScratch, this.matScratch);
      this.matScratch.copyToArray(this.rippleMatrices, i * 16);

      const alpha = (1 - u) * 0.72;
      this.rippleColors[i * 4] = 0.88;
      this.rippleColors[i * 4 + 1] = 0.95;
      this.rippleColors[i * 4 + 2] = 1.0;
      this.rippleColors[i * 4 + 3] = alpha;
    }

    if (initial) {
      this.rippleMesh.thinInstanceSetBuffer('matrix', this.rippleMatrices, 16, false);
      this.rippleMesh.thinInstanceSetBuffer('color', this.rippleColors, 4, false);
    } else {
      this.rippleMesh.thinInstanceBufferUpdated('matrix');
      this.rippleMesh.thinInstanceBufferUpdated('color');
    }
  }

  public dispose(): void {
    this.rippleMesh.dispose();
    this.rippleMat.dispose();
    this.rippleTex.dispose();
    this.waterMesh.dispose();
    this.waterMat.dispose();
    this.primaryBumpTex.dispose();
  }
}
