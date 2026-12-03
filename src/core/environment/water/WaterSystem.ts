import { BaseTexture, Color3, Mesh, Scene, Vector2, Vector3, VertexBuffer } from '@babylonjs/core';
import { createWaterMesh } from './WaterGeometry';
import { WaterMaterial } from './WaterMaterial';
import {
  computeWavesFromWind,
  DEFAULT_WATER_PARAMS,
  normalizeWaterPresetId,
  WATER_BODY_SCALES,
  WATER_PRESETS,
} from './WaterPresets';
import type {
  WaterBodyKind,
  WaterEnvironmentState,
  WaterGeometryConfig,
  WaterGeometryData,
  WaterParams,
  WaterPresetId,
  WaterQualityMode,
  WaterSampleResult,
} from './WaterTypes';

const RT = [1, 0.62, 0.41, 0.27, 0.17, 0.11, 0.07, 0.045] as const;
const OF = [0, 0.3, -0.5, 0.75, -0.25, 0.9, -0.9, 0.5] as const;
const DEG_TO_RAD = Math.PI / 180;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function rgbTupleToHex(rgb: readonly [number, number, number]): string {
  const r = Math.round(clamp(rgb[0], 0, 1) * 255)
    .toString(16)
    .padStart(2, '0');
  const g = Math.round(clamp(rgb[1], 0, 1) * 255)
    .toString(16)
    .padStart(2, '0');
  const b = Math.round(clamp(rgb[2], 0, 1) * 255)
    .toString(16)
    .padStart(2, '0');
  return `#${r}${g}${b}`;
}

/**
 * Pure helper to convert hex or [r,g,b] sRGB into linear space Color3 without heap churn.
 */
function hexToLinearInto(hex: string, out: Color3): Color3 {
  const parsed = Color3.FromHexString(hex);
  parsed.toLinearSpaceToRef(out);
  return out;
}

function rgbToLinearInto(rgb: readonly [number, number, number], out: Color3): Color3 {
  out.set(clamp(rgb[0], 0, 1), clamp(rgb[1], 0, 1), clamp(rgb[2], 0, 1));
  out.toLinearSpaceToRef(out);
  return out;
}

/**
 * Computes the 8-directional Gerstner wave buffer (32 floats: [wx, wz, k, a] * 8)
 * and total peak height sum `hAmp` for shader and CPU wave sampling.
 */
export function fillGerstnerWaves(
  params: Pick<WaterParams, 'waveHeight' | 'wavelength' | 'windDirectionDeg' | 'spreadDeg'>,
  bodyKind: WaterBodyKind,
  outWaves: number[]
): number {
  const scale = WATER_BODY_SCALES[bodyKind];
  const baseWl = Math.max(4, params.wavelength * scale.wavelengthScale);
  const baseH = Math.max(0.005, params.waveHeight * scale.heightScale);
  let heightSum = 0;

  for (let i = 0; i < 8; i++) {
    const q = RT[i];
    const k = (2 * Math.PI) / (baseWl * q);
    const a = baseH * Math.pow(q, 1.1);
    const ang = (params.windDirectionDeg + OF[i] * params.spreadDeg) * DEG_TO_RAD;
    outWaves[i * 4] = Math.cos(ang);
    outWaves[i * 4 + 1] = Math.sin(ang);
    outWaves[i * 4 + 2] = k;
    outWaves[i * 4 + 3] = a;
    heightSum += a;
  }

  return heightSum;
}

export interface CoreWaterSystemOptions {
  scene: Scene;
  geometry: WaterGeometryConfig;
  initialPreset?: WaterPresetId | string;
}

export class WaterSystem {
  private scene: Scene;
  private geometryConfig: WaterGeometryConfig;
  private mesh: Mesh;
  private geometryData: WaterGeometryData;
  private material: WaterMaterial;

  private params: WaterParams;
  private activePreset: WaterPresetId = 'open-sea';
  private waveTime = 0;
  private waveBuffer: number[] = new Array<number>(32).fill(0);
  private hAmp = 1.0;
  private effectiveWaterLevel: number;
  private disposed = false;

  // External weather/environment bindings
  private externalSunDir: Vector3 | null = null;
  private sunColorLinear = new Color3(1, 0.94, 0.84);
  private skyZenLinear = new Color3(0.15, 0.35, 0.65);
  private skyHorLinear = new Color3(0.65, 0.78, 0.9);
  private fogColLinear = new Color3(0.55, 0.68, 0.8);
  private deepColLinear = new Color3(0.01, 0.04, 0.07);
  private shallowColLinear = new Color3(0.03, 0.22, 0.27);
  private hasDirectLinearSky = false;

  // Scratch objects to ensure zero per-frame allocations
  private readonly sunDirScratch = new Vector3(0.2, 0.5, 0.8);
  private readonly windDirScratch = new Vector2(-0.96, -0.26);
  private readonly originXZScratch = new Vector2(0, 0);
  private mirrorReflectionBaseStrength = 0.38;

  constructor(options: CoreWaterSystemOptions) {
    this.scene = options.scene;
    this.geometryConfig = { ...options.geometry };
    this.effectiveWaterLevel = options.geometry.waterLevel;
    this.params = { ...DEFAULT_WATER_PARAMS };

    const { mesh, data } = createWaterMesh(this.scene, this.geometryConfig);
    this.mesh = mesh;
    this.geometryData = data;
    this.material = new WaterMaterial(this.scene);
    this.mesh.material = this.material.shaderMaterial;

    hexToLinearInto(this.params.deepColor, this.deepColLinear);
    hexToLinearInto(this.params.shallowColor, this.shallowColLinear);
    hexToLinearInto(this.params.sunColor, this.sunColorLinear);
    hexToLinearInto(this.params.skyZenithColor, this.skyZenLinear);
    hexToLinearInto(this.params.skyHorizonColor, this.skyHorLinear);

    if (options.initialPreset) {
      this.setPreset(options.initialPreset);
    } else {
      this.recomputeAutoWaves();
      this.syncUniforms();
    }
  }

  public getMesh(): Mesh {
    return this.mesh;
  }

  public getMaterial(): WaterMaterial {
    return this.material;
  }

  public getParams(): WaterParams {
    return { ...this.params };
  }

  public getActivePreset(): WaterPresetId {
    return this.activePreset;
  }

  public getBodyKind(): WaterGeometryConfig['kind'] {
    return this.geometryConfig.kind;
  }

  public getGeometryStats(): { vertexCount: number; triangleCount: number; cellSize: number } {
    return {
      vertexCount: this.geometryData.vertexCount,
      triangleCount: this.geometryData.triangleCount,
      cellSize: this.geometryData.cellSize,
    };
  }

  public getWaveUniformArray(): readonly number[] {
    return this.waveBuffer;
  }

  public getEffectiveWaterLevel(): number {
    return this.effectiveWaterLevel;
  }

  public setPreset(preset: WaterPresetId | string): void {
    const id = normalizeWaterPresetId(preset);
    this.activePreset = id;
    Object.assign(this.params, DEFAULT_WATER_PARAMS, WATER_PRESETS[id]);
    this.externalSunDir = null;
    this.hasDirectLinearSky = false;
    hexToLinearInto(this.params.deepColor, this.deepColLinear);
    hexToLinearInto(this.params.shallowColor, this.shallowColLinear);
    hexToLinearInto(this.params.sunColor, this.sunColorLinear);
    hexToLinearInto(this.params.skyZenithColor, this.skyZenLinear);
    hexToLinearInto(this.params.skyHorizonColor, this.skyHorLinear);
    this.fogColLinear.copyFrom(this.skyHorLinear);
    this.recomputeAutoWaves();
    this.syncUniforms();
  }

  public setWind(speed: number, direction: { x: number; z: number } | number): void {
    this.params.windSpeed = Math.max(0, speed);
    if (typeof direction === 'number') {
      this.params.windDirectionDeg = ((direction % 360) + 360) % 360;
    } else {
      const len = Math.hypot(direction.x, direction.z);
      if (len > 1e-5) {
        const rad = Math.atan2(direction.z / len, direction.x / len);
        this.params.windDirectionDeg = ((rad * 180) / Math.PI + 360) % 360;
      }
    }
    this.recomputeAutoWaves();
    this.syncUniforms();
  }

  public updateWeather(env: WaterEnvironmentState): void {
    // 1. Wind speed & direction -> wave height, wavelength, chop, foam, ripple
    this.params.windSpeed = Math.max(0, env.windSpeed);
    if (typeof env.windDirection === 'number') {
      this.params.windDirectionDeg = ((env.windDirection % 360) + 360) % 360;
    } else {
      const len = Math.hypot(env.windDirection.x, env.windDirection.z);
      if (len > 1e-5) {
        const rad = Math.atan2(env.windDirection.z / len, env.windDirection.x / len);
        this.params.windDirectionDeg = ((rad * 180) / Math.PI + 360) % 360;
      }
    }

    // 2. Rain & clouds
    this.params.rain = clamp(env.rainIntensity, 0, 1);
    this.params.cloudCover = clamp(env.cloudCover, 0, 1);

    // 3. Recompute wind-driven Gerstner wave spectrum + ice/wave scale modulation
    const derived = computeWavesFromWind(this.params.windSpeed, this.params.rain);
    const freezeDamp = 1 - clamp(env.iceFreezeProgress ?? 0, 0, 1) * 0.9;
    const waveScale = clamp(env.waveIntensityScale ?? 1.0, 0, 3.0);

    this.params.waveHeight = Number((derived.waveHeight * freezeDamp * waveScale).toFixed(3));
    this.params.wavelength = derived.wavelength;
    this.params.chop = Number((derived.chop * freezeDamp * Math.min(1.4, 0.35 + 0.65 * waveScale)).toFixed(3));
    this.params.foam = Number((derived.foam * freezeDamp).toFixed(3));
    this.params.ripple = Number((derived.ripple * freezeDamp * Math.min(1.6, 0.4 + 0.6 * waveScale)).toFixed(3));

    // 4. Sun direction, elevation, intensity, color
    if (env.sunDirection) {
      if (!this.externalSunDir) {
        this.externalSunDir = new Vector3();
      }
      this.externalSunDir.set(env.sunDirection[0], env.sunDirection[1], env.sunDirection[2]).normalize();
    } else {
      this.externalSunDir = null;
      if (typeof env.sunElevationDeg === 'number') this.params.sunElevationDeg = env.sunElevationDeg;
      if (typeof env.sunAzimuthDeg === 'number') this.params.sunAzimuthDeg = env.sunAzimuthDeg;
    }
    this.params.sunIntensity = Math.max(0, env.sunIntensity);

    rgbToLinearInto(env.sunColor, this.sunColorLinear);
    rgbToLinearInto(env.skyZenithColor, this.skyZenLinear);
    rgbToLinearInto(env.skyHorizonColor, this.skyHorLinear);
    this.hasDirectLinearSky = true;

    this.params.sunColor = rgbTupleToHex(env.sunColor);
    this.params.skyZenithColor = rgbTupleToHex(env.skyZenithColor);
    this.params.skyHorizonColor = rgbTupleToHex(env.skyHorizonColor);

    if (env.fogColor) {
      rgbToLinearInto(env.fogColor, this.fogColLinear);
    } else {
      this.fogColLinear.copyFrom(this.skyHorLinear);
    }

    // 5. Atmospheric haze / fog density & exposure
    if (typeof env.haze === 'number') {
      this.params.haze = clamp(env.haze, 0, 4);
    } else if (typeof env.fogDensity === 'number') {
      this.params.haze = clamp(env.fogDensity / 0.0022, 0.25, 3.5);
    }

    if (typeof env.exposure === 'number') {
      this.params.exposure = clamp(env.exposure, 0.3, 2.5);
    }
    if (typeof env.toneMapOutput === 'boolean') {
      this.params.toneMapOutput = env.toneMapOutput;
    }

    // 6. Biome, storm & editor-driven deep/shallow tinting
    this.applyBiomeAndMoodTint(env);

    // 7. Studio / editor surface overrides
    this.params.reflectionScale = clamp(env.reflectionScale ?? 1.0, 0, 1.5);
    this.params.opacity = clamp(env.opacityOverride ?? 1.0, 0.25, 1.0);
    if (typeof env.roughnessOverride === 'number') {
      this.params.roughnessBias = clamp((env.roughnessOverride - 0.14) / 0.71, -0.15, 0.85);
    } else {
      this.params.roughnessBias = 0;
    }

    const mirrorTex = this.material.getMirrorTexture();
    if (mirrorTex) {
      this.material.setMirrorTexture(mirrorTex, this.mirrorReflectionBaseStrength * this.params.reflectionScale);
    }
  }

  private applyBiomeAndMoodTint(env: WaterEnvironmentState): void {
    let deep: [number, number, number] = [0.02, 0.17, 0.24]; // #052b3d equivalent
    let shallow: [number, number, number] = [0.11, 0.5, 0.55]; // #1d7f8c equivalent

    if (env.biome === 'sand') {
      deep = [0.04, 0.24, 0.29];
      shallow = [0.16, 0.54, 0.52];
    } else if (env.biome === 'snow') {
      deep = [0.03, 0.14, 0.25];
      shallow = [0.14, 0.38, 0.5];
    } else if (env.biome === 'grass') {
      deep = [0.03, 0.19, 0.26];
      shallow = [0.13, 0.46, 0.49];
    }

    const stormShift = clamp(env.cloudCover * 0.45 + env.rainIntensity * 0.45, 0, 0.85);
    deep[0] = deep[0] * (1 - stormShift) + 0.04 * stormShift;
    deep[1] = deep[1] * (1 - stormShift) + 0.11 * stormShift;
    deep[2] = deep[2] * (1 - stormShift) + 0.16 * stormShift;

    shallow[0] = shallow[0] * (1 - stormShift) + 0.16 * stormShift;
    shallow[1] = shallow[1] * (1 - stormShift) + 0.32 * stormShift;
    shallow[2] = shallow[2] * (1 - stormShift) + 0.36 * stormShift;

    if (env.timeOfDay === 'sunset' || env.timeOfDay === 'sunrise') {
      deep[0] *= 0.88;
      shallow[0] = Math.min(1, shallow[0] * 1.12);
    }

    const turb = clamp(env.turbidity ?? 0, 0, 1);
    if (turb > 0.05 && env.biome !== 'snow') {
      const k = turb * 0.35;
      shallow[0] = shallow[0] * (1 - k) + 0.34 * k;
      shallow[1] = shallow[1] * (1 - k) + 0.34 * k;
      shallow[2] = shallow[2] * (1 - k) + 0.26 * k;
    }

    const tintScale = clamp(env.tintStrength ?? 1.0, 0.2, 1.5);
    deep[0] = clamp(deep[0] * tintScale, 0, 1);
    deep[1] = clamp(deep[1] * tintScale, 0, 1);
    deep[2] = clamp(deep[2] * tintScale, 0, 1);
    shallow[0] = clamp(shallow[0] * tintScale, 0, 1);
    shallow[1] = clamp(shallow[1] * tintScale, 0, 1);
    shallow[2] = clamp(shallow[2] * tintScale, 0, 1);

    rgbToLinearInto(deep, this.deepColLinear);
    rgbToLinearInto(shallow, this.shallowColLinear);
  }

  public setWaterLevel(
    waterLevel: number,
    sampleHeight?: (x: number, z: number) => number
  ): void {
    if (Math.abs(waterLevel - this.effectiveWaterLevel) < 0.004 && !sampleHeight) return;
    this.effectiveWaterLevel = waterLevel;
    this.mesh.position.y = waterLevel;
    this.refreshDepthMap(sampleHeight);
  }

  public refreshDepthMap(sampleHeight?: (x: number, z: number) => number): void {
    const uvs = this.mesh.getVerticesData(VertexBuffer.UVKind);
    if (!uvs) return;

    const pos = sampleHeight ? this.mesh.getVerticesData(VertexBuffer.PositionKind) : null;
    const count = this.geometryData.vertexCount;
    for (let i = 0; i < count; i++) {
      if (this.geometryData.isOpenSeaVertex[i] === 1) {
        uvs[i * 2] = 12.0;
        continue;
      }
      if (sampleHeight && pos) {
        const groundH = sampleHeight(pos[i * 3], pos[i * 3 + 2]);
        this.geometryData.baseGroundHeights[i] = groundH;
      }
      uvs[i * 2] = this.effectiveWaterLevel - this.geometryData.baseGroundHeights[i];
    }
    this.mesh.updateVerticesData(VertexBuffer.UVKind, uvs);
  }

  public setReflectionTexture(tex: BaseTexture | null, strength = 0.38): void {
    this.mirrorReflectionBaseStrength = strength;
    this.material.setMirrorTexture(tex, strength * this.params.reflectionScale);
  }

  public applyQuality(quality: WaterQualityMode, isSoftwareRenderer?: boolean): void {
    const nextSoftware = isSoftwareRenderer ?? this.geometryConfig.isSoftwareRenderer ?? false;
    if (
      this.geometryConfig.quality === quality &&
      this.geometryConfig.isSoftwareRenderer === nextSoftware
    ) {
      return;
    }

    this.geometryConfig = {
      ...this.geometryConfig,
      quality,
      isSoftwareRenderer: nextSoftware,
    };

    const oldMesh = this.mesh;
    const { mesh, data } = createWaterMesh(this.scene, {
      ...this.geometryConfig,
      waterLevel: this.effectiveWaterLevel,
    });
    mesh.material = this.material.shaderMaterial;
    this.mesh = mesh;
    this.geometryData = data;
    oldMesh.dispose();
    this.syncUniforms();
  }

  public sampleWave(x: number, z: number): WaterSampleResult {
    let h = 0;
    let dx = 0;
    let dz = 0;
    let nx = 0;
    let nz = 0;
    let ny = 1;
    const chop = this.params.chop * WATER_BODY_SCALES[this.geometryConfig.kind].chopScale;

    for (let i = 0; i < 8; i++) {
      const wx = this.waveBuffer[i * 4];
      const wz = this.waveBuffer[i * 4 + 1];
      const k = this.waveBuffer[i * 4 + 2];
      const a = this.waveBuffer[i * 4 + 3];
      const th =
        k * (wx * x + wz * z) -
        Math.sqrt(9.81 * k) * this.waveTime +
        1.2 * Math.sin((x * 0.021 - z * 0.016) * (1 + i * 0.4) + i);
      const s = Math.sin(th);
      const c = Math.cos(th);
      const Q = chop / Math.max(k * Math.max(a, 1e-4) * 8, 1e-4);

      h += a * s;
      dx += wx * Q * a * c;
      dz += wz * Q * a * c;
      nx -= wx * k * a * c;
      nz -= wz * k * a * c;
      ny -= Q * k * a * s;
    }

    return {
      x: x + dx,
      y: this.effectiveWaterLevel + h,
      z: z + dz,
      nx,
      ny,
      nz,
    };
  }

  public tickWaveTime(dt: number): void {
    if (this.disposed || this.params.pause) return;
    this.waveTime += Math.max(0, dt) * this.params.speed;
    this.material.shaderMaterial.setFloat('time', this.waveTime);
  }

  public update(dt: number): void {
    if (this.disposed) return;
    if (!this.params.pause && dt > 0) {
      this.waveTime += dt * this.params.speed;
    }
    this.syncUniforms();
  }

  private recomputeAutoWaves(): void {
    if (!this.params.autoWaves) return;
    const w = computeWavesFromWind(this.params.windSpeed, this.params.rain);
    this.params.waveHeight = w.waveHeight;
    this.params.wavelength = w.wavelength;
    this.params.chop = w.chop;
    this.params.foam = w.foam;
    this.params.ripple = w.ripple;
  }

  private syncUniforms(): void {
    const m = this.material.shaderMaterial;
    const kind = this.geometryConfig.kind;
    const scale = WATER_BODY_SCALES[kind];

    const hs = fillGerstnerWaves(this.params, kind, this.waveBuffer);
    this.hAmp = Math.max(0.02, hs * 0.4);

    if (this.externalSunDir) {
      this.sunDirScratch.copyFrom(this.externalSunDir);
    } else {
      const el = this.params.sunElevationDeg * DEG_TO_RAD;
      const az = this.params.sunAzimuthDeg * DEG_TO_RAD;
      this.sunDirScratch
        .set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el))
        .normalize();
    }

    if (!this.hasDirectLinearSky) {
      hexToLinearInto(this.params.sunColor, this.sunColorLinear);
      hexToLinearInto(this.params.skyZenithColor, this.skyZenLinear);
      hexToLinearInto(this.params.skyHorizonColor, this.skyHorLinear);
    }

    const windRad = this.params.windDirectionDeg * DEG_TO_RAD;
    this.windDirScratch.set(Math.cos(windRad), Math.sin(windRad));
    this.originXZScratch.set(this.geometryData.originXZ[0], this.geometryData.originXZ[1]);

    m.setVector3('sunDir', this.sunDirScratch);
    m.setColor3('sunColor', this.sunColorLinear);
    m.setColor3('skyZen', this.skyZenLinear);
    m.setColor3('skyHor', this.skyHorLinear);
    m.setColor3('fogCol', this.fogColLinear);
    m.setFloat('sunI', this.params.sunIntensity);
    m.setFloat('cloudCover', this.params.cloudCover);
    m.setFloat('rain', this.params.rain);
    m.setFloat('exposure', this.params.exposure);
    m.setFloat('toneOn', this.params.toneMapOutput ? 1 : 0);
    m.setFloat('time', this.waveTime);
    m.setArray4('waves', this.waveBuffer);
    m.setFloat('chop', this.params.chop * scale.chopScale);
    m.setFloat('ripple', this.params.ripple);
    m.setFloat('foamAmt', this.params.foam);
    m.setFloat('scatter', this.params.scatter);
    m.setFloat('fogD', 0.0012 * this.params.haze + 1e-5);
    m.setFloat('hAmp', this.hAmp);
    m.setVector2('windDir', this.windDirScratch);
    m.setColor3('deepCol', this.deepColLinear);
    m.setColor3('shallowCol', this.shallowColLinear);
    const innerRadius =
      kind === 'lake' || kind === 'river'
        ? 1000.0
        : Math.max(this.geometryConfig.width, this.geometryConfig.depth) * 0.56;
    m.setFloat('uShoreDampDepth', scale.shoreDampDepth);
    m.setFloat('uCellSize', this.geometryData.cellSize);
    m.setFloat('uInnerRadius', innerRadius);
    m.setVector2('uOriginXZ', this.originXZScratch);
    m.setFloat('uOpacity', this.params.opacity);
    m.setFloat('uReflectionScale', this.params.reflectionScale);
    m.setFloat('uRoughnessBias', this.params.roughnessBias);
    m.setFloat('uShoreFoam', this.params.shoreFoamStrength);
    m.setFloat('uUseSceneFogColor', this.hasDirectLinearSky ? 0.45 : 0.0);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.mesh.dispose();
    this.material.dispose();
  }
}
