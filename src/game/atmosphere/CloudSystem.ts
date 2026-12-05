import {
  Color3,
  DynamicTexture,
  Effect,
  Engine,
  Mesh,
  MeshBuilder,
  Scene,
  ShaderMaterial,
  Texture,
  Vector2,
  Vector3,
} from '@babylonjs/core';
import type { CloudsFogStudioConfig } from '../world/StudioConfig';
import type { WorldQualityTier } from '../world/WorldConfig';
import type { RgbTuple, WorldWeatherState } from '../world/WorldState';
import type { SunProfile } from './SunSystem';

export interface CloudLayerConfig {
  name: string;
  diameter: number;
  yOffset: number;
  uvScale: number;
  speedMultiplier: number;
  heightFraction: number; // 0 = low stratus, 1 = high cirrus
}

export const CLOUD_LAYER_SPECS: readonly CloudLayerConfig[] = [
  {
    name: 'cloud-layer-cirrus',
    diameter: 545,
    yOffset: -18,
    uvScale: 2.4,
    speedMultiplier: 0.45,
    heightFraction: 1.0,
  },
  {
    name: 'cloud-layer-cumulus',
    diameter: 505,
    yOffset: -24,
    uvScale: 1.65,
    speedMultiplier: 0.9,
    heightFraction: 0.55,
  },
  {
    name: 'cloud-layer-stratus',
    diameter: 465,
    yOffset: -30,
    uvScale: 1.15,
    speedMultiplier: 1.35,
    heightFraction: 0.15,
  },
];

export interface CloudVisualParams {
  coverage: number;
  density: number;
  brightColor: RgbTuple;
  shadowColor: RgbTuple;
  baseSpeed: number;
  activeLayerCount: number;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

export function computeCloudVisualParams(
  weather: WorldWeatherState,
  sunProfile: SunProfile,
  qualityTier: WorldQualityTier,
  cloudDriftScale: number,
  lightningFlash = 0,
  cloudsFog?: Partial<CloudsFogStudioConfig>
): CloudVisualParams {
  const coverage = clamp01(
    cloudsFog?.cloudCoverageOverride !== undefined && cloudsFog.cloudCoverageOverride !== null
      ? cloudsFog.cloudCoverageOverride
      : weather.cloudCoverage
  );
  const density = clamp01(
    cloudsFog?.cloudDensityOverride !== undefined && cloudsFog.cloudDensityOverride !== null
      ? cloudsFog.cloudDensityOverride
      : weather.cloudDensity
  );

  // Sunlit cloud tops pick up sun/horizon warmth; dense storm clouds shift to cool slate
  const stormFactor = clamp01((density - 0.55) * 1.4 + weather.precipitationIntensity * 0.45);
  const warmMix = sunProfile.warmthFactor * (1 - stormFactor * 0.75);

  const brightColor: RgbTuple = [
    clamp01(0.92 * (1 - stormFactor * 0.42) + sunProfile.sunColor[0] * warmMix * 0.18 + lightningFlash * 0.3),
    clamp01(0.94 * (1 - stormFactor * 0.44) + sunProfile.sunColor[1] * warmMix * 0.12 + lightningFlash * 0.34),
    clamp01(0.98 * (1 - stormFactor * 0.36) + lightningFlash * 0.45),
  ];

  const shadowColor: RgbTuple = [
    clamp01(weather.skyTopColor[0] * 0.55 + 0.24 - stormFactor * 0.18 + lightningFlash * 0.18),
    clamp01(weather.skyTopColor[1] * 0.55 + 0.27 - stormFactor * 0.18 + lightningFlash * 0.22),
    clamp01(weather.skyTopColor[2] * 0.58 + 0.34 - stormFactor * 0.14 + lightningFlash * 0.3),
  ];

  const speedScale = cloudsFog?.cloudSpeedScale ?? 1.0;
  const baseSpeed = (0.0028 + weather.windSpeed * 0.0012) * cloudDriftScale * speedScale;
  const activeLayerCount = qualityTier === 'low' ? 0 : qualityTier === 'medium' ? 2 : 3;

  return {
    coverage,
    density,
    brightColor,
    shadowColor,
    baseSpeed,
    activeLayerCount,
  };
}

let cloudShaderRegistered = false;
function ensureCloudShaders(): void {
  if (cloudShaderRegistered) return;
  cloudShaderRegistered = true;

  Effect.ShadersStore['proceduralCloudVertexShader'] = `
    precision highp float;
    attribute vec3 position;
    attribute vec2 uv;
    uniform mat4 worldViewProjection;
    uniform mat4 world;
    varying vec2 vUv;
    varying vec3 vLocalDir;

    void main(void) {
      vec4 wp = world * vec4(position, 1.0);
      gl_Position = worldViewProjection * vec4(position, 1.0);
      vUv = uv;
      vLocalDir = normalize(position);
    }
  `;

  Effect.ShadersStore['proceduralCloudFragmentShader'] = `
    precision highp float;
    varying vec2 vUv;
    varying vec3 vLocalDir;

    uniform sampler2D uNoiseTex;
    uniform vec2 uScroll;
    uniform float uUvScale;
    uniform float uCoverage;
    uniform float uDensity;
    uniform float uLayerHeight;
    uniform vec3 uBrightColor;
    uniform vec3 uShadowColor;
    uniform vec3 uSunSkyDir;

    void main(void) {
      // Spherical projection avoids polar pinching distortion on dome caps
      vec3 dir = normalize(vLocalDir);
      float elev = max(0.0, dir.y);
      vec2 projUv = (dir.xz / (elev + 0.36)) * (0.28 * uUvScale) + uScroll;

      float n1 = texture2D(uNoiseTex, projUv).r;
      float n2 = texture2D(uNoiseTex, projUv * 2.17 + vec2(0.31, 0.67)).g;
      float n3 = texture2D(uNoiseTex, projUv * 4.35 - uScroll * 0.6).b;

      // Blend cirrus wisps vs puffy cumulus vs broad stratus
      float shape = mix(
        n1 * 0.58 + n2 * 0.28 + n3 * 0.14,
        n1 * 0.42 + n2 * 0.38 + n3 * 0.20,
        uLayerHeight
      );

      float threshold = mix(0.84, 0.20, uCoverage);
      float softness = mix(0.18, 0.08, uDensity);
      float cloudMask = smoothstep(threshold - softness, threshold + softness, shape);

      // Smooth horizon fade to eliminate hard dome edges while keeping horizon clouds visible
      float horizonFade = smoothstep(0.0, 0.13, elev);
      float alpha = cloudMask * horizonFade * mix(0.38, 0.9, uDensity) * (0.6 + 0.4 * uCoverage);

      if (alpha < 0.006) {
        discard;
      }

      // Forward silver-lining near sun + self-shadowing from thickness
      float sunAlign = max(0.0, dot(dir, normalize(uSunSkyDir)));
      float silverLining = pow(sunAlign, 6.0) * (1.0 - uDensity * 0.55) * 0.45;
      float shadeMix = smoothstep(0.15, 0.85, n2 * 0.65 + (1.0 - cloudMask) * 0.35 + silverLining);
      vec3 color = mix(uShadowColor, uBrightColor, shadeMix) + vec3(silverLining * 0.35);

      gl_FragColor = vec4(color, alpha);
    }
  `;
}

function createSeamlessCloudNoiseTexture(scene: Scene): DynamicTexture {
  const size = 256;
  const tex = new DynamicTexture('cloud-noise-atlas', { width: size, height: size }, scene, true);
  tex.wrapU = Texture.WRAP_ADDRESSMODE;
  tex.wrapV = Texture.WRAP_ADDRESSMODE;

  const ctx = tex.getContext();
  const img = ctx.getImageData(0, 0, size, size);
  const data = img.data;

  // Deterministic tileable value noise via periodic sin/cos lattice hash
  const hash = (ix: number, iy: number, period: number, seed: number) => {
    const px = ((ix % period) + period) % period;
    const py = ((iy % period) + period) % period;
    const n = Math.sin(px * 127.1 + py * 311.7 + seed * 74.7) * 43758.5453;
    return n - Math.floor(n);
  };

  const sampleTileable = (u: number, v: number, freq: number, seed: number) => {
    const x = u * freq;
    const y = v * freq;
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);

    const a = hash(ix, iy, freq, seed);
    const b = hash(ix + 1, iy, freq, seed);
    const c = hash(ix, iy + 1, freq, seed);
    const d = hash(ix + 1, iy + 1, freq, seed);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  };

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const r =
        sampleTileable(u, v, 4, 1) * 0.62 +
        sampleTileable(u, v, 8, 2) * 0.28 +
        sampleTileable(u, v, 16, 3) * 0.1;
      const g =
        sampleTileable(u, v, 6, 7) * 0.55 +
        sampleTileable(u, v, 12, 8) * 0.32 +
        sampleTileable(u, v, 24, 9) * 0.13;
      const b =
        sampleTileable(u, v, 10, 14) * 0.5 +
        sampleTileable(u, v, 20, 15) * 0.5;

      const idx = (y * size + x) * 4;
      data[idx] = Math.round(r * 255);
      data[idx + 1] = Math.round(g * 255);
      data[idx + 2] = Math.round(b * 255);
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  tex.update();
  return tex;
}

interface CloudLayerInstance {
  spec: CloudLayerConfig;
  mesh: Mesh;
  mat: ShaderMaterial;
  scroll: Vector2;
}

export class CloudSystem {
  private noiseTex: DynamicTexture;
  private layers: CloudLayerInstance[] = [];
  private qualityTier: WorldQualityTier;
  private cloudDriftScale: number;

  constructor(scene: Scene, qualityTier: WorldQualityTier, cloudDriftScale = 1.0) {
    ensureCloudShaders();
    this.qualityTier = qualityTier;
    this.cloudDriftScale = cloudDriftScale;
    this.noiseTex = createSeamlessCloudNoiseTexture(scene);

    for (let i = 0; i < CLOUD_LAYER_SPECS.length; i++) {
      const spec = CLOUD_LAYER_SPECS[i];
      const mesh = MeshBuilder.CreateSphere(
        spec.name,
        {
          diameter: spec.diameter,
          segments: qualityTier === 'low' ? 16 : 24,
          slice: 0.58,
          sideOrientation: Mesh.BACKSIDE,
        },
        scene
      );
      mesh.position.y = spec.yOffset;
      mesh.isPickable = false;
      mesh.infiniteDistance = true;
      mesh.renderingGroupId = 0;

      const mat = new ShaderMaterial(
        `${spec.name}-mat`,
        scene,
        { vertex: 'proceduralCloud', fragment: 'proceduralCloud' },
        {
          attributes: ['position', 'uv'],
          uniforms: [
            'worldViewProjection',
            'world',
            'uScroll',
            'uUvScale',
            'uCoverage',
            'uDensity',
            'uLayerHeight',
            'uBrightColor',
            'uShadowColor',
            'uSunSkyDir',
          ],
          samplers: ['uNoiseTex'],
          needAlphaBlending: true,
        }
      );
      mat.backFaceCulling = false;
      mat.alphaMode = Engine.ALPHA_COMBINE;
      mat.disableDepthWrite = true;
      mat.setTexture('uNoiseTex', this.noiseTex);
      mat.setFloat('uUvScale', spec.uvScale);
      mat.setFloat('uLayerHeight', spec.heightFraction);
      mat.setVector2('uScroll', new Vector2(i * 0.27, i * 0.19));

      mesh.material = mat;
      this.layers.push({
        spec,
        mesh,
        mat,
        scroll: new Vector2(i * 0.27, i * 0.19),
      });
    }

    this.applyQualityTier(qualityTier, cloudDriftScale);
  }

  private volumetricActive = false;

  public setVolumetricActive(active: boolean): void {
    this.volumetricActive = active;
    this.applyQualityTier(this.qualityTier, this.cloudDriftScale);
  }

  public applyQualityTier(qualityTier: WorldQualityTier, cloudDriftScale: number): void {
    this.qualityTier = qualityTier;
    this.cloudDriftScale = cloudDriftScale;
    for (let i = 0; i < this.layers.length; i++) {
      if (this.volumetricActive || qualityTier === 'low') {
        this.layers[i].mesh.setEnabled(false);
      } else if (qualityTier === 'medium') {
        this.layers[i].mesh.setEnabled(i <= 1);
      } else {
        this.layers[i].mesh.setEnabled(true);
      }
    }
  }

  public update(
    weather: WorldWeatherState,
    sunProfile: SunProfile,
    windX: number,
    windZ: number,
    dt: number,
    lightningFlash = 0,
    cloudsFog?: Partial<CloudsFogStudioConfig>
  ): void {
    const params = computeCloudVisualParams(
      weather,
      sunProfile,
      this.qualityTier,
      this.cloudDriftScale,
      lightningFlash,
      cloudsFog
    );

    let dirX: number;
    let dirZ: number;
    if (
      cloudsFog?.cloudDirectionDegOverride !== undefined &&
      cloudsFog.cloudDirectionDegOverride !== null
    ) {
      const rad = (cloudsFog.cloudDirectionDegOverride * Math.PI) / 180;
      dirX = Math.cos(rad);
      dirZ = Math.sin(rad);
    } else {
      const windMag = Math.hypot(windX, windZ);
      dirX = windMag > 0.05 ? windX / windMag : weather.windDirection.x;
      dirZ = windMag > 0.05 ? windZ / windMag : weather.windDirection.z;
    }

    const heightOffset = cloudsFog?.cloudHeightOffset ?? 0;
    const bright = new Color3(params.brightColor[0], params.brightColor[1], params.brightColor[2]);
    const shadow = new Color3(params.shadowColor[0], params.shadowColor[1], params.shadowColor[2]);
    const sunSky = new Vector3(
      sunProfile.skyDirection[0],
      sunProfile.skyDirection[1],
      sunProfile.skyDirection[2]
    );

    for (let i = 0; i < this.layers.length; i++) {
      const layer = this.layers[i];
      if (!layer.mesh.isEnabled()) continue;

      layer.mesh.position.y = layer.spec.yOffset + heightOffset;

      const step = params.baseSpeed * layer.spec.speedMultiplier * dt;
      layer.scroll.x = (layer.scroll.x + dirX * step) % 10;
      layer.scroll.y = (layer.scroll.y + dirZ * step) % 10;

      // Each layer has slightly offset coverage/density so storms thicken lowest deck first
      const layerCoverage = clamp01(
        params.coverage * (i === 0 ? 1.05 : i === 1 ? 0.92 : Math.max(0.1, params.density * 0.95))
      );
      const layerDensity = clamp01(params.density * (0.7 + (1 - layer.spec.heightFraction) * 0.45));

      layer.mat.setVector2('uScroll', layer.scroll);
      layer.mat.setFloat('uCoverage', layerCoverage);
      layer.mat.setFloat('uDensity', layerDensity);
      layer.mat.setColor3('uBrightColor', bright);
      layer.mat.setColor3('uShadowColor', shadow);
      layer.mat.setVector3('uSunSkyDir', sunSky);
    }
  }

  public getCloudMeshes(): Mesh[] {
    return this.layers.map((l) => l.mesh);
  }

  public dispose(): void {
    for (const layer of this.layers) {
      layer.mesh.dispose();
      layer.mat.dispose();
    }
    this.layers = [];
    this.noiseTex.dispose();
  }
}
