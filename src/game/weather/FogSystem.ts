import {
  Color3,
  Color4,
  DynamicTexture,
  Mesh,
  MeshBuilder,
  Scene,
  StandardMaterial,
  Texture,
} from '@babylonjs/core';
import type { SunProfile, TimeOfDayPreset } from '../atmosphere/SunSystem';
import type { CloudsFogStudioConfig } from '../world/StudioConfig';
import type { WorldConfig } from '../world/WorldConfig';
import type { RgbTuple, WorldWeatherState } from '../world/WorldState';
import type { WindSample } from './WindSystem';

export interface AtmosphericFogParams {
  fogColor: RgbTuple;
  fogDensity: number;
  mistAlpha: number;
  mistColor: RgbTuple;
  mistSpeedScale: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function lerp3(a: RgbTuple, b: RgbTuple, t: number): RgbTuple {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

export function computeAtmosphericFogParams(
  weather: WorldWeatherState,
  sunProfile: SunProfile | null,
  timeOfDay: TimeOfDayPreset,
  cloudsFog?: Partial<CloudsFogStudioConfig>
): AtmosphericFogParams {
  let fogColor: RgbTuple = cloudsFog?.fogColorOverride
    ? [...cloudsFog.fogColorOverride]
    : [...weather.fogColor];
  if (!cloudsFog?.fogColorOverride) {
    if (timeOfDay === 'sunrise' || timeOfDay === 'sunset') {
      const warmTarget: RgbTuple = timeOfDay === 'sunset' ? [0.88, 0.56, 0.36] : [0.88, 0.66, 0.45];
      fogColor = lerp3(fogColor, warmTarget, 0.28);
    } else if (sunProfile && sunProfile.warmthFactor > 0.4 && weather.precipitationType !== 'sand') {
      fogColor = lerp3(fogColor, weather.skyHorizonColor, 0.25);
    }
  }

  // Humidity & precipitation softly thicken atmospheric distance haze
  const humidityBoost = Math.max(0, weather.humidity - 0.5) * 0.0014;
  const precipBoost = weather.precipitationIntensity * 0.0018;
  const fogDensity =
    cloudsFog?.fogDensityOverride !== undefined && cloudsFog.fogDensityOverride !== null
      ? clamp(cloudsFog.fogDensityOverride, 0.0002, 0.04)
      : clamp(weather.fogDensity + humidityBoost + precipBoost, 0.0014, 0.011);

  // Ground-level mist intensity: active in humid/rainy/snowy weather or warm sandstorm dust
  const isSand = weather.precipitationType === 'sand';
  const mistFactor = isSand
    ? clamp(0.38 + weather.precipitationIntensity * 0.55, 0, 1)
    : clamp(
        (weather.humidity - 0.55) * 0.9 +
          weather.precipitationIntensity * 0.45 +
          (fogDensity - 0.0025) * 70,
        0,
        1
      );

  const mistScale = cloudsFog?.mistDensityScale ?? 1.0;
  const baseMist = Math.max(mistFactor, mistScale > 1.05 ? (mistScale - 1) * 0.45 : 0);
  const mistAlpha = clamp(baseMist * (isSand ? 0.16 : 0.12) * mistScale, 0, 0.42);
  const mistColor: RgbTuple = isSand
    ? [0.82, 0.67, 0.44]
    : weather.snowCoverage > 0.5
      ? [0.82, 0.88, 0.94]
      : [
          clamp(fogColor[0] * 0.9 + 0.1, 0, 1),
          clamp(fogColor[1] * 0.9 + 0.1, 0, 1),
          clamp(fogColor[2] * 0.9 + 0.12, 0, 1),
        ];

  return {
    fogColor,
    fogDensity,
    mistAlpha,
    mistColor,
    mistSpeedScale: 0.55 + weather.windSpeed * 0.14,
  };
}

interface MistPatch {
  mesh: Mesh;
  x: number;
  z: number;
  baseYOffset: number;
  phase: number;
  speedMul: number;
}

function createSoftMistTexture(scene: Scene): DynamicTexture {
  const size = 128;
  const tex = new DynamicTexture('ground-mist-tex', { width: size, height: size }, scene, true);
  tex.hasAlpha = true;
  tex.wrapU = Texture.CLAMP_ADDRESSMODE;
  tex.wrapV = Texture.CLAMP_ADDRESSMODE;
  const ctx = tex.getContext();
  ctx.clearRect(0, 0, size, size);

  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0, 'rgba(255, 255, 255, 0.72)');
  grad.addColorStop(0.45, 'rgba(245, 248, 255, 0.32)');
  grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  tex.update();
  return tex;
}

export class FogSystem {
  private scene: Scene;
  private mistTex: DynamicTexture;
  private mistMat: StandardMaterial;
  private mistPatches: MistPatch[] = [];
  private maxCount: number;
  private arenaHalfW = 105;
  private arenaHalfD = 50;
  private waterLevel = -2.6;
  private sampleHeight: ((x: number, z: number) => number) | null = null;
  private readonly fogColorScratch = new Color3();
  private readonly clearColorScratch = new Color4(0, 0, 0, 1);

  constructor(
    scene: Scene,
    config: WorldConfig,
    arenaWidth = 220,
    arenaDepth = 110,
    waterLevel = -2.6,
    sampleHeight?: (x: number, z: number) => number
  ) {
    this.scene = scene;
    this.maxCount = config.groundMistCount;
    this.arenaHalfW = arenaWidth * 0.48;
    this.arenaHalfD = arenaDepth * 0.44;
    this.waterLevel = waterLevel;
    this.sampleHeight = sampleHeight ?? null;

    this.mistTex = createSoftMistTexture(scene);
    this.mistMat = new StandardMaterial('ground-mist-mat', scene);
    this.mistMat.diffuseTexture = this.mistTex;
    this.mistMat.emissiveTexture = this.mistTex;
    this.mistMat.opacityTexture = this.mistTex;
    this.mistMat.disableLighting = true;
    this.mistMat.backFaceCulling = false;
    this.mistMat.disableDepthWrite = true;
    this.mistMat.alpha = 0.08;

    this.buildMistPool(this.maxCount);
  }

  private buildMistPool(count: number): void {
    for (const p of this.mistPatches) {
      p.mesh.dispose();
    }
    this.mistPatches = [];

    for (let i = 0; i < count; i++) {
      const rx = ((Math.sin(i * 19.37 + 3.1) * 0.5 + 0.5) * 2 - 1) * this.arenaHalfW;
      const rz = ((Math.sin(i * 41.73 + 7.4) * 0.5 + 0.5) * 2 - 1) * this.arenaHalfD;
      const size = 14 + (i % 4) * 4.5;

      const plane = MeshBuilder.CreatePlane(`mist-sheet-${i}`, { width: size, height: size * 0.65 }, this.scene);
      plane.rotation.x = Math.PI / 2;
      plane.rotation.z = (i * 0.9) % Math.PI;
      plane.material = this.mistMat;
      plane.isPickable = false;
      plane.receiveShadows = false;

      const patch: MistPatch = {
        mesh: plane,
        x: rx,
        z: rz,
        baseYOffset: 0.9 + (i % 3) * 0.75,
        phase: i * 1.37,
        speedMul: 0.7 + (i % 5) * 0.14,
      };
      this.positionPatch(patch);
      this.mistPatches.push(patch);
    }
  }

  private positionPatch(patch: MistPatch): void {
    const groundY = this.sampleHeight ? this.sampleHeight(patch.x, patch.z) : this.waterLevel;
    const baseY = Math.max(this.waterLevel + 0.55, groundY + patch.baseYOffset);
    patch.mesh.position.set(patch.x, baseY, patch.z);
  }

  public setLevelBounds(
    arenaWidth: number,
    arenaDepth: number,
    waterLevel: number,
    sampleHeight?: (x: number, z: number) => number
  ): void {
    this.arenaHalfW = arenaWidth * 0.48;
    this.arenaHalfD = arenaDepth * 0.44;
    this.waterLevel = waterLevel;
    this.sampleHeight = sampleHeight ?? null;
    for (const p of this.mistPatches) {
      this.positionPatch(p);
    }
  }

  public applyQualityConfig(config: WorldConfig): void {
    if (config.groundMistCount !== this.maxCount) {
      this.maxCount = config.groundMistCount;
      this.buildMistPool(this.maxCount);
    }
  }

  public update(
    weather: WorldWeatherState,
    wind: WindSample,
    sunProfile: SunProfile | null,
    timeOfDay: TimeOfDayPreset,
    dt: number,
    cloudsFog?: Partial<CloudsFogStudioConfig>
  ): void {
    const params = computeAtmosphericFogParams(weather, sunProfile, timeOfDay, cloudsFog);

    this.scene.fogMode = Scene.FOGMODE_EXP2;
    this.fogColorScratch.set(params.fogColor[0], params.fogColor[1], params.fogColor[2]);
    this.scene.fogColor = this.fogColorScratch;
    this.scene.fogDensity = params.fogDensity;

    this.clearColorScratch.set(params.fogColor[0], params.fogColor[1], params.fogColor[2], 1);
    this.scene.clearColor = this.clearColorScratch;

    const showMist = params.mistAlpha > 0.012 && this.mistPatches.length > 0;
    this.mistMat.alpha = params.mistAlpha;
    this.mistMat.emissiveColor = new Color3(
      params.mistColor[0],
      params.mistColor[1],
      params.mistColor[2]
    );

    const heightOffset = cloudsFog?.mistHeightOffset ?? 0;
    const driftX = (wind.x * 0.65 + wind.dirX * 1.4) * params.mistSpeedScale;
    const driftZ = (wind.z * 0.65 + wind.dirZ * 1.4) * params.mistSpeedScale;

    for (let i = 0; i < this.mistPatches.length; i++) {
      const p = this.mistPatches[i];
      p.mesh.setEnabled(showMist);
      if (!showMist) continue;

      p.x += driftX * p.speedMul * dt;
      p.z += driftZ * p.speedMul * dt;

      if (p.x > this.arenaHalfW) p.x = -this.arenaHalfW;
      else if (p.x < -this.arenaHalfW) p.x = this.arenaHalfW;

      if (p.z > this.arenaHalfD) p.z = -this.arenaHalfD;
      else if (p.z < -this.arenaHalfD) p.z = this.arenaHalfD;

      const groundY = this.sampleHeight ? this.sampleHeight(p.x, p.z) : this.waterLevel;
      const bob = Math.sin(wind.elapsedSeconds * 0.65 + p.phase) * 0.35;
      p.mesh.position.set(
        p.x,
        Math.max(this.waterLevel + 0.5 + heightOffset, groundY + p.baseYOffset + heightOffset + bob),
        p.z
      );
    }
  }

  public dispose(): void {
    for (const p of this.mistPatches) {
      p.mesh.dispose();
    }
    this.mistPatches = [];
    this.mistMat.dispose();
    this.mistTex.dispose();
    this.sampleHeight = null;
  }
}
