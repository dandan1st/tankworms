import {
  Color3,
  DynamicTexture,
  Mesh,
  MeshBuilder,
  Scene,
  StandardMaterial,
  Vector3,
} from '@babylonjs/core';
import type { WeatherType } from './types';
import type { WorldWeatherState } from './world/WorldState';

export type BiomeType = 'grass' | 'sand' | 'snow' | 'coastal';

export interface ProceduralSkyHandles {
  skyDome: Mesh;
  skyMat: StandardMaterial;
  cloudLayers: Mesh[];
  updateSky: (sunDir: Vector3, weather: WeatherType, time?: number) => void;
  applyWorldWeather: (
    weather: WorldWeatherState,
    sunDir: Vector3,
    redrawTexture?: boolean,
    cloudDriftScale?: number
  ) => void;
  dispose: () => void;
}

export function createProceduralSky(
  scene: Scene,
  biome: BiomeType,
  initialWeather: WeatherType,
  skyTopHex: [number, number, number],
  skyHorizonHex: [number, number, number],
  fogHex: [number, number, number]
): ProceduralSkyHandles {
  // 1. Sky Dome Mesh
  const skyDome = MeshBuilder.CreateSphere(
    'procedural-sky-dome',
    { diameter: 600, segments: 32, sideOrientation: Mesh.BACKSIDE },
    scene
  );
  skyDome.isPickable = false;
  skyDome.infiniteDistance = true;

  // 2. Advanced Procedural Sky Dynamic Texture (512x256)
  const skyTex = new DynamicTexture('sky-procedural-tex', { width: 512, height: 256 }, scene, false);
  const ctx = skyTex.getContext();

  const rgb = (c: [number, number, number]) =>
    `rgb(${Math.round(c[0] * 255)}, ${Math.round(c[1] * 255)}, ${Math.round(c[2] * 255)})`;

  const drawGradientAndSun = (
    top: [number, number, number],
    horizon: [number, number, number],
    ground: [number, number, number],
    sunDir: Vector3,
    sunVisibility: number,
    warmHaze: boolean
  ) => {
    const width = 512;
    const height = 256;

    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0.0, rgb(top));
    grad.addColorStop(0.5, rgb(horizon));
    grad.addColorStop(0.72, rgb(horizon));
    grad.addColorStop(1.0, rgb(ground));

    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    if (sunVisibility > 0.04) {
      const sunAzimuth = Math.atan2(sunDir.x, sunDir.z);
      const sunElevation = Math.asin(Math.max(-1, Math.min(1, sunDir.y)));
      const uSun = (sunAzimuth / (Math.PI * 2) + 0.5) * width;
      const vSun = (0.5 - sunElevation / Math.PI) * height;

      const radial = ctx.createRadialGradient(uSun, vSun, 4, uSun, vSun, 80);
      const coreAlpha = Math.min(0.95, 0.9 * sunVisibility);
      const haloAlpha = Math.min(0.45, 0.32 * sunVisibility);
      const sunCoreColor = warmHaze
        ? `rgba(255, 200, 120, ${coreAlpha.toFixed(3)})`
        : `rgba(255, 245, 210, ${coreAlpha.toFixed(3)})`;
      const sunHaloColor = warmHaze
        ? `rgba(240, 150, 60, ${haloAlpha.toFixed(3)})`
        : `rgba(255, 220, 140, ${haloAlpha.toFixed(3)})`;

      radial.addColorStop(0, sunCoreColor);
      radial.addColorStop(0.2, sunHaloColor);
      radial.addColorStop(1, 'rgba(0,0,0,0)');

      ctx.fillStyle = radial;
      ctx.fillRect(0, 0, width, height);
    }

    skyTex.update();
  };

  const renderSkyTexture = (weather: WeatherType, sunDir: Vector3) => {
    let top = skyTopHex;
    let horizon = skyHorizonHex;
    let ground = fogHex;

    if (weather === 'sandstorm') {
      top = [0.42, 0.32, 0.2];
      horizon = [0.82, 0.65, 0.42];
      ground = [0.75, 0.58, 0.38];
    } else if (weather === 'blizzard') {
      top = [0.15, 0.22, 0.35];
      horizon = [0.65, 0.72, 0.82];
      ground = [0.6, 0.68, 0.78];
    } else if (weather === 'rain') {
      top = [0.18, 0.25, 0.36];
      horizon = [0.48, 0.55, 0.64];
      ground = [0.45, 0.52, 0.6];
    } else if (biome === 'snow') {
      top = [0.14, 0.26, 0.45];
      horizon = [0.72, 0.82, 0.92];
      ground = [0.68, 0.78, 0.88];
    } else if (biome === 'sand') {
      top = [0.22, 0.38, 0.62];
      horizon = [0.88, 0.74, 0.52];
      ground = [0.8, 0.66, 0.46];
    }

    const sunVis = weather === 'rain' || weather === 'blizzard' ? 0 : 1;
    drawGradientAndSun(top, horizon, ground, sunDir, sunVis, weather === 'sandstorm');
  };

  renderSkyTexture(initialWeather, new Vector3(-0.5, -0.7, 0.4));

  const skyMat = new StandardMaterial('procedural-sky-mat', scene);
  skyMat.emissiveTexture = skyTex;
  skyMat.disableLighting = true;
  skyMat.backFaceCulling = false;
  skyDome.material = skyMat;

  // 3. Procedural Multi-Layer Cloud System
  const cloudTexSize = 512;
  const cloudTex = new DynamicTexture('procedural-cloud-tex', { width: cloudTexSize, height: cloudTexSize }, scene, true);
  const cCtx = cloudTex.getContext();
  cCtx.fillStyle = 'rgba(0,0,0,0)';
  cCtx.fillRect(0, 0, cloudTexSize, cloudTexSize);

  for (let i = 0; i < 90; i++) {
    const cx = ((i * 127) % cloudTexSize) + Math.sin(i * 13) * 35;
    const cy = ((i * 83) % cloudTexSize) + Math.cos(i * 17) * 35;
    const r = 40 + (i % 5) * 22;
    const alpha = initialWeather === 'rain' || initialWeather === 'blizzard' ? 0.08 : 0.045;

    const radial = cCtx.createRadialGradient(cx, cy, 2, cx, cy, r);
    radial.addColorStop(0, `rgba(255, 255, 255, ${alpha * 1.8})`);
    radial.addColorStop(0.5, `rgba(240, 245, 255, ${alpha})`);
    radial.addColorStop(1, 'rgba(255, 255, 255, 0)');

    cCtx.fillStyle = radial;
    cCtx.beginPath();
    cCtx.arc(cx, cy, r, 0, Math.PI * 2);
    cCtx.fill();
  }
  cloudTex.update();

  const cloudMat = new StandardMaterial('cloud-mat', scene);
  cloudMat.diffuseTexture = cloudTex;
  cloudMat.emissiveTexture = cloudTex;
  cloudMat.emissiveColor = new Color3(1, 1, 1);
  cloudMat.disableLighting = true;
  cloudMat.backFaceCulling = false;
  cloudMat.opacityTexture = cloudTex;

  const cloudDome1 = MeshBuilder.CreateSphere('cloud-dome-1', { diameter: 520, segments: 24, slice: 0.6 }, scene);
  cloudDome1.material = cloudMat;
  cloudDome1.isPickable = false;
  cloudDome1.position.y = -20;

  const cloudDome2 = MeshBuilder.CreateSphere('cloud-dome-2', { diameter: 480, segments: 24, slice: 0.58 }, scene);
  cloudDome2.material = cloudMat;
  cloudDome2.isPickable = false;
  cloudDome2.position.y = -10;
  cloudDome2.rotation.y = 1.2;

  const cloudLayers = [cloudDome1, cloudDome2];

  let cloudOffset = 0;
  let driftVelocity = 0.0004;
  const observer = scene.onBeforeRenderObservable.add(() => {
    cloudOffset += driftVelocity;
    cloudDome1.rotation.y = cloudOffset;
    cloudDome2.rotation.y = -cloudOffset * 0.75 + 1.2;
  });

  return {
    skyDome,
    skyMat,
    cloudLayers,
    updateSky: (sunDir: Vector3, weather: WeatherType) => {
      renderSkyTexture(weather, sunDir);
    },
    applyWorldWeather: (
      weather: WorldWeatherState,
      sunDir: Vector3,
      redrawTexture = true,
      cloudDriftScale = 1
    ) => {
      driftVelocity = (0.00025 + weather.windSpeed * 0.000045) * cloudDriftScale;

      const cloudAlpha = Math.max(
        0.18,
        Math.min(1.0, 0.35 + weather.cloudCoverage * 0.45 + weather.cloudDensity * 0.25)
      );
      cloudMat.alpha = cloudAlpha;
      cloudMat.emissiveColor = new Color3(
        0.45 + weather.skyHorizonColor[0] * 0.55,
        0.45 + weather.skyHorizonColor[1] * 0.55,
        0.45 + weather.skyHorizonColor[2] * 0.55
      );

      if (redrawTexture) {
        const sunVisibility = Math.max(
          0,
          (1 - weather.cloudCoverage * 0.85) * (1 - weather.precipitationIntensity * 0.75) * weather.sunlightIntensity
        );
        drawGradientAndSun(
          weather.skyTopColor,
          weather.skyHorizonColor,
          weather.fogColor,
          sunDir,
          sunVisibility,
          weather.precipitationType === 'sand' || weather.preset === 'scorched'
        );
      }
    },
    dispose: () => {
      scene.onBeforeRenderObservable.remove(observer);
      skyTex.dispose();
      cloudTex.dispose();
      skyDome.dispose();
      skyMat.dispose();
      cloudDome1.dispose();
      cloudDome2.dispose();
      cloudMat.dispose();
    },
  };
}
