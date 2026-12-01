import {
  Color3,
  DefaultRenderingPipeline,
  DirectionalLight,
  Effect,
  HemisphericLight,
  Mesh,
  MeshBuilder,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
} from '@babylonjs/core';
import type {
  AtmosphereStudioConfig,
  CloudsFogStudioConfig,
  LightingStudioConfig,
} from '../world/StudioConfig';
import type { WorldConfig } from '../world/WorldConfig';
import type { BiomeKind, RgbTuple, WorldWeatherState } from '../world/WorldState';
import { AtmosphericLighting } from './AtmosphericLighting';
import { CloudSystem, computeCloudVisualParams } from './CloudSystem';
import { SunSystem, type SunProfile, type TimeOfDayPreset } from './SunSystem';

let skyShaderRegistered = false;
function ensureSkyShaders(): void {
  if (skyShaderRegistered) return;
  skyShaderRegistered = true;

  Effect.ShadersStore['proceduralAtmosphereVertexShader'] = `
    precision highp float;
    attribute vec3 position;
    uniform mat4 worldViewProjection;
    varying vec3 vLocalDir;

    void main(void) {
      gl_Position = worldViewProjection * vec4(position, 1.0);
      vLocalDir = normalize(position);
    }
  `;

  Effect.ShadersStore['proceduralAtmosphereFragmentShader'] = `
    precision highp float;
    varying vec3 vLocalDir;

    uniform vec3 uTopColor;
    uniform vec3 uHorizonColor;
    uniform vec3 uGroundColor;
    uniform vec3 uSunSkyDir;
    uniform vec3 uSunColor;
    uniform vec3 uHaloColor;
    uniform float uSunVisibility;
    uniform float uWarmth;
    uniform float uHaze;
    uniform float uScattering;
    uniform float uLightningFlash;
    uniform float uInlineCloudWeight;
    uniform float uCloudCoverage;
    uniform float uCloudDensity;
    uniform vec2 uCloudScroll;
    uniform vec3 uCloudBright;
    uniform vec3 uCloudShadow;

    float hash21(vec2 p) {
      p = fract(p * vec2(123.34, 456.21));
      p += dot(p, p + 45.32);
      return fract(p.x * p.y);
    }

    float vnoise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      float a = hash21(i);
      float b = hash21(i + vec2(1.0, 0.0));
      float c = hash21(i + vec2(0.0, 1.0));
      float d = hash21(i + vec2(1.0, 1.0));
      return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
    }

    void main(void) {
      vec3 dir = normalize(vLocalDir);
      float y = dir.y;

      // Sky gradient: high zenith -> atmospheric mid-band -> dense horizon -> nadir ground blend
      float upFactor = clamp(y, 0.0, 1.0);
      float horizonWeight = pow(1.0 - upFactor, mix(2.35, 1.45, uHaze));
      vec3 skyColor = mix(uTopColor, uHorizonColor, horizonWeight);

      // Subtle below-horizon continuity into fog/ground color
      float downFactor = clamp(-y * 3.2, 0.0, 1.0);
      skyColor = mix(skyColor, uGroundColor, downFactor);

      // Directional Rayleigh/Mie horizon scattering toward the sun azimuth
      vec3 sunDir = normalize(uSunSkyDir);
      float sunDot = max(0.0, dot(dir, sunDir));
      float horizonScatterBand = exp(-abs(y) * 5.2) * pow(sunDot, 2.2) * (0.28 + uWarmth * 0.42) * uScattering;
      skyColor += uHaloColor * horizonScatterBand * (0.45 + 0.55 * uSunVisibility);

      // Solar halo + crisp sun disc (attenuated naturally by overcast/storm clouds)
      float mieHalo = pow(sunDot, 16.0) * 0.34 * uSunVisibility * uScattering;
      float solarCorona = pow(sunDot, 140.0) * 0.65 * uSunVisibility;
      float sunDisc = smoothstep(0.9986, 0.9996, sunDot) * 1.45 * uSunVisibility;

      skyColor += uHaloColor * mieHalo + uSunColor * (solarCorona + sunDisc);

      // Single-pass lightweight clouds for low quality / software WebGL2
      if (uInlineCloudWeight > 0.01 && y > 0.0) {
        vec2 cUv = (dir.xz / (y + 0.34)) * 1.35 + uCloudScroll;
        float n1 = vnoise(cUv * 2.2);
        float n2 = vnoise(cUv * 4.9 + vec2(2.7, 1.3));
        float shape = n1 * 0.65 + n2 * 0.35;
        float thresh = mix(0.84, 0.24, uCloudCoverage);
        float soft = mix(0.18, 0.09, uCloudDensity);
        float mask = smoothstep(thresh - soft, thresh + soft, shape);
        float horizonFade = smoothstep(0.0, 0.14, y);
        float alpha = mask * horizonFade * mix(0.35, 0.86, uCloudDensity) * uInlineCloudWeight;
        float shadeMix = smoothstep(0.2, 0.85, n2 * 0.65 + (1.0 - mask) * 0.35 + pow(sunDot, 6.0) * 0.22);
        vec3 cloudCol = mix(uCloudShadow, uCloudBright, shadeMix);
        skyColor = mix(skyColor, cloudCol, alpha);
      }

      // Brief sky illumination pulse during storm lightning
      skyColor += vec3(0.45, 0.55, 0.72) * uLightningFlash * (0.25 + 0.45 * (1.0 - upFactor));

      gl_FragColor = vec4(skyColor, 1.0);
    }
  `;
}

export interface SkyManagerBindings {
  scene: Scene;
  sunLight: DirectionalLight | null;
  hemiLight: HemisphericLight | null;
  defaultPipeline?: DefaultRenderingPipeline | null;
  baseSunDirection: readonly [number, number, number];
  baseSunIntensity: number;
  baseHemiIntensity: number;
  biome: BiomeKind;
  config: WorldConfig;
}

export function computeSkyPalette(
  weather: WorldWeatherState,
  timeOfDay: TimeOfDayPreset
): { top: RgbTuple; horizon: RgbTuple; ground: RgbTuple } {
  let top: RgbTuple = [...weather.skyTopColor];
  let horizon: RgbTuple = [...weather.skyHorizonColor];
  let ground: RgbTuple = [...weather.fogColor];

  if (timeOfDay === 'sunrise') {
    top = [top[0] * 0.8 + 0.08, top[1] * 0.78 + 0.08, top[2] * 0.85 + 0.1];
    horizon = [
      Math.min(1, horizon[0] * 0.65 + 0.34),
      Math.min(1, horizon[1] * 0.68 + 0.19),
      Math.min(1, horizon[2] * 0.72 + 0.1),
    ];
    ground = [
      Math.min(1, ground[0] * 0.75 + 0.2),
      Math.min(1, ground[1] * 0.75 + 0.14),
      Math.min(1, ground[2] * 0.75 + 0.1),
    ];
  } else if (timeOfDay === 'sunset') {
    top = [top[0] * 0.75 + 0.12, top[1] * 0.64 + 0.05, top[2] * 0.82 + 0.08];
    horizon = [
      Math.min(1, horizon[0] * 0.6 + 0.38),
      Math.min(1, horizon[1] * 0.55 + 0.16),
      Math.min(1, horizon[2] * 0.65 + 0.08),
    ];
    ground = [
      Math.min(1, ground[0] * 0.7 + 0.24),
      Math.min(1, ground[1] * 0.7 + 0.12),
      Math.min(1, ground[2] * 0.7 + 0.08),
    ];
  } else if (timeOfDay === 'overcast') {
    top = [
      top[0] * 0.45 + 0.16,
      top[1] * 0.45 + 0.19,
      top[2] * 0.45 + 0.24,
    ];
    horizon = [
      horizon[0] * 0.45 + 0.32,
      horizon[1] * 0.45 + 0.35,
      horizon[2] * 0.45 + 0.39,
    ];
  }

  return { top, horizon, ground };
}

export class SkyManager {
  private skyDome: Mesh;
  private skyMat: ShaderMaterial;
  private sunSystem: SunSystem;
  private cloudSystem: CloudSystem;
  private atmosphericLighting: AtmosphericLighting;
  private biome: BiomeKind;
  private config: WorldConfig;
  private readonly inlineScrollVec = new Vector2(0, 0);
  private latestSunProfile: SunProfile | null = null;

  constructor(bindings: SkyManagerBindings) {
    ensureSkyShaders();
    this.biome = bindings.biome;
    this.config = bindings.config;

    this.skyDome = MeshBuilder.CreateSphere(
      'procedural-sky-dome',
      {
        diameter: 610,
        segments: bindings.config.qualityTier === 'low' ? 20 : 32,
        sideOrientation: Mesh.BACKSIDE,
      },
      bindings.scene
    );
    this.skyDome.isPickable = false;
    this.skyDome.infiniteDistance = true;
    this.skyDome.renderingGroupId = 0;

    this.skyMat = new ShaderMaterial(
      'procedural-sky-shader-mat',
      bindings.scene,
      { vertex: 'proceduralAtmosphere', fragment: 'proceduralAtmosphere' },
      {
        attributes: ['position'],
          uniforms: [
            'worldViewProjection',
            'uTopColor',
            'uHorizonColor',
            'uGroundColor',
            'uSunSkyDir',
            'uSunColor',
            'uHaloColor',
            'uSunVisibility',
            'uWarmth',
            'uHaze',
            'uScattering',
            'uLightningFlash',
            'uInlineCloudWeight',
            'uCloudCoverage',
            'uCloudDensity',
            'uCloudScroll',
            'uCloudBright',
            'uCloudShadow',
          ],
          needAlphaBlending: false,
        }
      );
      this.skyMat.backFaceCulling = false;
      this.skyMat.disableDepthWrite = true;
      this.skyMat.setFloat('uScattering', 1.0);
      this.skyDome.material = this.skyMat;

      this.sunSystem = new SunSystem();
      this.sunSystem.attach(
        bindings.sunLight,
        bindings.baseSunDirection,
        bindings.baseSunIntensity
      );

      this.atmosphericLighting = new AtmosphericLighting();
      this.atmosphericLighting.attach({
        scene: bindings.scene,
        sunLight: bindings.sunLight,
        hemiLight: bindings.hemiLight,
        defaultPipeline: bindings.defaultPipeline,
        baseSunIntensity: bindings.baseSunIntensity,
        baseHemiIntensity: bindings.baseHemiIntensity,
      });

    this.cloudSystem = new CloudSystem(
      bindings.scene,
      bindings.config.qualityTier,
      bindings.config.cloudDriftScale
    );
  }

  public setLevelLighting(
    biome: BiomeKind,
    baseSunDirection: readonly [number, number, number],
    baseSunIntensity: number,
    baseHemiIntensity: number
  ): void {
    this.biome = biome;
    this.sunSystem.setBaseLevelSun(baseSunDirection, baseSunIntensity);
    this.atmosphericLighting.setBaseIntensities(baseSunIntensity, baseHemiIntensity);
  }

  public setPipeline(pipeline: DefaultRenderingPipeline | null): void {
    this.atmosphericLighting.setPipeline(pipeline);
  }

  public setTimeOfDay(preset: TimeOfDayPreset): void {
    this.sunSystem.setTimeOfDay(preset);
  }

  public getTimeOfDay(): TimeOfDayPreset {
    return this.sunSystem.getTimeOfDay();
  }

  public applyQualityConfig(config: WorldConfig): void {
    this.config = config;
    this.cloudSystem.applyQualityTier(config.qualityTier, config.cloudDriftScale);
  }

  public getSkyMesh(): Mesh {
    return this.skyDome;
  }

  public getCloudMeshes(): Mesh[] {
    return this.cloudSystem.getCloudMeshes();
  }

  public getLatestSunProfile(): SunProfile | null {
    return this.latestSunProfile;
  }

  public update(
    weather: WorldWeatherState,
    windX: number,
    windZ: number,
    dt: number,
    lightningFlash = 0,
    studio?: {
      atmosphere?: Partial<AtmosphereStudioConfig>;
      lighting?: Partial<LightingStudioConfig>;
      cloudsAndFog?: Partial<CloudsFogStudioConfig>;
      baseBloomEnabled?: boolean;
    }
  ): SunProfile {
    const tod = this.sunSystem.getTimeOfDay();
    const cf = studio?.cloudsAndFog;
    const skyWeather: WorldWeatherState = cf
      ? {
          ...weather,
          cloudCoverage:
            cf.cloudCoverageOverride !== undefined && cf.cloudCoverageOverride !== null
              ? cf.cloudCoverageOverride
              : weather.cloudCoverage,
          cloudDensity:
            cf.cloudDensityOverride !== undefined && cf.cloudDensityOverride !== null
              ? cf.cloudDensityOverride
              : weather.cloudDensity,
          fogColor: cf.fogColorOverride ? [...cf.fogColorOverride] : weather.fogColor,
        }
      : weather;

    const sunProfile = this.sunSystem.update(skyWeather, lightningFlash, dt, studio?.atmosphere);
    this.latestSunProfile = sunProfile;

    this.atmosphericLighting.apply(
      skyWeather,
      sunProfile,
      tod,
      this.biome,
      lightningFlash,
      studio?.atmosphere,
      studio?.lighting,
      studio?.baseBloomEnabled
    );

    const palette = computeSkyPalette(skyWeather, tod);
    const scattering = studio?.atmosphere?.atmosphericScattering ?? 1.0;
    const haze = Math.min(
      1,
      (skyWeather.humidity * 0.5 + skyWeather.fogDensity * 55 + skyWeather.precipitationIntensity * 0.35) *
        Math.min(1.5, 0.4 + scattering * 0.6)
    );

    this.skyMat.setColor3('uTopColor', new Color3(palette.top[0], palette.top[1], palette.top[2]));
    this.skyMat.setColor3(
      'uHorizonColor',
      new Color3(palette.horizon[0], palette.horizon[1], palette.horizon[2])
    );
    this.skyMat.setColor3(
      'uGroundColor',
      new Color3(palette.ground[0], palette.ground[1], palette.ground[2])
    );
    this.skyMat.setVector3(
      'uSunSkyDir',
      new Vector3(
        sunProfile.skyDirection[0],
        sunProfile.skyDirection[1],
        sunProfile.skyDirection[2]
      )
    );
    this.skyMat.setColor3(
      'uSunColor',
      new Color3(sunProfile.sunColor[0], sunProfile.sunColor[1], sunProfile.sunColor[2])
    );
    this.skyMat.setColor3(
      'uHaloColor',
      new Color3(sunProfile.haloColor[0], sunProfile.haloColor[1], sunProfile.haloColor[2])
    );
    this.skyMat.setFloat('uSunVisibility', sunProfile.sunVisibility);
    this.skyMat.setFloat('uWarmth', sunProfile.warmthFactor);
    this.skyMat.setFloat('uHaze', haze);
    this.skyMat.setFloat('uScattering', scattering);
    this.skyMat.setFloat('uLightningFlash', Math.max(0, Math.min(1, lightningFlash)));

    const useInlineClouds = this.config.qualityTier === 'low';
    this.skyMat.setFloat('uInlineCloudWeight', useInlineClouds ? 1.0 : 0.0);
    if (useInlineClouds) {
      const cp = computeCloudVisualParams(
        skyWeather,
        sunProfile,
        'medium',
        this.config.cloudDriftScale,
        lightningFlash,
        cf
      );
      let dirX: number;
      let dirZ: number;
      if (cf?.cloudDirectionDegOverride !== undefined && cf.cloudDirectionDegOverride !== null) {
        const rad = (cf.cloudDirectionDegOverride * Math.PI) / 180;
        dirX = Math.cos(rad);
        dirZ = Math.sin(rad);
      } else {
        const windMag = Math.hypot(windX, windZ);
        dirX = windMag > 0.05 ? windX / windMag : skyWeather.windDirection.x;
        dirZ = windMag > 0.05 ? windZ / windMag : skyWeather.windDirection.z;
      }
      this.inlineScrollVec.x = (this.inlineScrollVec.x + dirX * cp.baseSpeed * 2.2 * dt) % 20;
      this.inlineScrollVec.y = (this.inlineScrollVec.y + dirZ * cp.baseSpeed * 2.2 * dt) % 20;
      this.skyMat.setFloat('uCloudCoverage', cp.coverage);
      this.skyMat.setFloat('uCloudDensity', cp.density);
      this.skyMat.setVector2('uCloudScroll', this.inlineScrollVec);
      this.skyMat.setColor3(
        'uCloudBright',
        new Color3(cp.brightColor[0], cp.brightColor[1], cp.brightColor[2])
      );
      this.skyMat.setColor3(
        'uCloudShadow',
        new Color3(cp.shadowColor[0], cp.shadowColor[1], cp.shadowColor[2])
      );
    }

    this.cloudSystem.update(skyWeather, sunProfile, windX, windZ, dt, lightningFlash, cf);

    return sunProfile;
  }

  public dispose(): void {
    this.cloudSystem.dispose();
    this.sunSystem.dispose();
    this.atmosphericLighting.dispose();
    this.skyDome.dispose();
    this.skyMat.dispose();
  }
}
