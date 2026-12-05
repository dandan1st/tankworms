import {
  Constants,
  CubeMapToSphericalPolynomialTools,
  Mesh,
  RawCubeTexture,
  ReflectionProbe,
  RenderTargetTexture,
  Scene,
  Texture,
  Vector3,
} from '@babylonjs/core';
import type { RgbTuple } from '../world/WorldState';

export interface SkyIBLInput {
  top: RgbTuple;
  horizon: RgbTuple;
  ground: RgbTuple;
  sunDir: readonly [number, number, number];
  sunColor: RgbTuple;
  haloColor: RgbTuple;
  sunVisibility: number;
  lightningFlash: number;
  skyMeshes?: readonly Mesh[];
  signatureSuffix?: string;
}

const CUBE_SIZE = 32;

function clampByte(v: number): number {
  const n = Math.max(0, Math.min(1, v));
  const mapped = n / (1 + n * 0.18);
  return Math.round(Math.max(0, Math.min(1, mapped / 0.847)) * 255);
}

function faceUvToDir(face: number, u: number, v: number, out: Vector3): void {
  switch (face) {
    case 0: // +X
      out.set(1, -v, -u);
      break;
    case 1: // -X
      out.set(-1, -v, u);
      break;
    case 2: // +Y
      out.set(u, 1, v);
      break;
    case 3: // -Y
      out.set(u, -1, -v);
      break;
    case 4: // +Z
      out.set(u, -v, 1);
      break;
    default: // -Z
      out.set(-u, -v, -1);
      break;
  }
  out.normalize();
}

/**
 * Generates prefiltered image-based lighting by capturing the live procedural sky dome
 * with a Babylon ReflectionProbe (mipmapped cube render target) when hardware WebGL is active,
 * paired with a spherical-polynomial irradiance cubemap fallback for NullEngine/software paths.
 */
export class ProceduralSkyIBL {
  private scene: Scene;
  private texture: RawCubeTexture | null = null;
  private probe: ReflectionProbe | null = null;
  private faceData: Uint8Array[] = [];
  private lastSignature = '';
  private lastRefreshAtMs = 0;
  private readonly dirScratch = new Vector3();
  private readonly sunScratch = new Vector3();

  constructor(scene: Scene) {
    this.scene = scene;
    for (let f = 0; f < 6; f++) {
      this.faceData.push(new Uint8Array(CUBE_SIZE * CUBE_SIZE * 4));
    }
  }

  public isUsingReflectionProbe(): boolean {
    return this.probe !== null;
  }

  public update(input: SkyIBLInput): void {
    const engine = this.scene.getEngine() as unknown as {
      _gl?: unknown;
      getClassName?: () => string;
      getCaps?: () => { textureHalfFloatRender?: boolean; textureHalfFloatLinearFiltering?: boolean };
    };
    if (engine.getClassName?.() === 'NullEngine' || (engine._gl === undefined && !this.texture && !this.probe)) {
      return;
    }

    const sig = [
      Math.round(input.top[0] * 40),
      Math.round(input.top[1] * 40),
      Math.round(input.top[2] * 40),
      Math.round(input.horizon[0] * 40),
      Math.round(input.horizon[1] * 40),
      Math.round(input.horizon[2] * 40),
      Math.round(input.ground[0] * 30),
      Math.round(input.ground[1] * 30),
      Math.round(input.ground[2] * 30),
      Math.round(input.sunDir[0] * 25),
      Math.round(input.sunDir[1] * 25),
      Math.round(input.sunDir[2] * 25),
      Math.round(input.sunVisibility * 20),
      Math.round(input.lightningFlash * 10),
      input.signatureSuffix ?? '',
    ].join(':');

    if (sig === this.lastSignature && (this.probe || this.texture)) {
      return;
    }
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (this.lastRefreshAtMs > 0 && nowMs - this.lastRefreshAtMs < 240 && input.lightningFlash < 0.25) {
      return;
    }
    this.lastSignature = sig;
    this.lastRefreshAtMs = nowMs;

    this.sunScratch.set(input.sunDir[0], input.sunDir[1], input.sunDir[2]).normalize();
    const sunVis = Math.max(0, Math.min(1, input.sunVisibility));
    const flash = Math.max(0, Math.min(1, input.lightningFlash));

    for (let face = 0; face < 6; face++) {
      const buf = this.faceData[face];
      let ptr = 0;
      for (let py = 0; py < CUBE_SIZE; py++) {
        const v = ((py + 0.5) / CUBE_SIZE) * 2 - 1;
        for (let px = 0; px < CUBE_SIZE; px++) {
          const u = ((px + 0.5) / CUBE_SIZE) * 2 - 1;
          faceUvToDir(face, u, v, this.dirScratch);

          const y = this.dirScratch.y;
          const up = Math.max(0, Math.min(1, y));
          const horizonW = Math.pow(1 - up, 2.0);

          let r = input.top[0] * (1 - horizonW) + input.horizon[0] * horizonW;
          let g = input.top[1] * (1 - horizonW) + input.horizon[1] * horizonW;
          let b = input.top[2] * (1 - horizonW) + input.horizon[2] * horizonW;

          if (y < 0) {
            const down = Math.min(1, -y * 2.6);
            const nadirDim = 1 - Math.min(0.35, -y * 0.35);
            r = r * (1 - down) + input.ground[0] * nadirDim * down;
            g = g * (1 - down) + input.ground[1] * nadirDim * down;
            b = b * (1 - down) + input.ground[2] * nadirDim * down;
          }

          const sunDot = Math.max(0, Vector3.Dot(this.dirScratch, this.sunScratch));
          const halo = Math.pow(sunDot, 10) * 0.38 * sunVis;
          const sunCore = Math.pow(sunDot, 72) * 1.35 * sunVis;
          r += input.haloColor[0] * halo + input.sunColor[0] * sunCore;
          g += input.haloColor[1] * halo + input.sunColor[1] * sunCore;
          b += input.haloColor[2] * halo + input.sunColor[2] * sunCore;

          if (flash > 0.01) {
            r += 0.35 * flash;
            g += 0.45 * flash;
            b += 0.65 * flash;
          }

          buf[ptr++] = clampByte(r);
          buf[ptr++] = clampByte(g);
          buf[ptr++] = clampByte(b);
          buf[ptr++] = 255;
        }
      }
    }

    const poly = CubeMapToSphericalPolynomialTools.ConvertCubeMapToSphericalPolynomial({
      size: CUBE_SIZE,
      right: this.faceData[0],
      left: this.faceData[1],
      up: this.faceData[2],
      down: this.faceData[3],
      front: this.faceData[4],
      back: this.faceData[5],
      format: Constants.TEXTUREFORMAT_RGBA,
      type: Constants.TEXTURETYPE_UNSIGNED_BYTE,
      gammaSpace: true,
    });

    // Prefer capturing the live volumetric sky dome via Babylon ReflectionProbe (prefiltered mipmapped cubemap)
    if (input.skyMeshes && input.skyMeshes.length > 0) {
      if (!this.probe) {
        try {
          const caps = engine.getCaps?.();
          const useFloat = Boolean(
            caps?.textureHalfFloatRender && caps?.textureHalfFloatLinearFiltering
          );
          const probe = new ReflectionProbe(
            'procedural-sky-probe',
            128,
            this.scene,
            true,
            useFloat,
            useFloat
          );
          probe.position.set(0, 12, 0);
          probe.refreshRate = RenderTargetTexture.REFRESHRATE_RENDER_ONCE;
          probe.renderList = [...input.skyMeshes];
          this.probe = probe;
          this.scene.environmentTexture = probe.cubeTexture;
          this.scene.environmentIntensity = 0.88;
        } catch {
          this.probe = null;
        }
      }
      if (this.probe) {
        this.probe.renderList = [...input.skyMeshes];
        if (poly) {
          this.probe.cubeTexture.sphericalPolynomial = poly;
        }
        this.probe.cubeTexture.resetRefreshCounter();
        return;
      }
    }

    // Fallback RawCubeTexture when skyMeshes unavailable or probe skipped
    if (!this.texture) {
      this.texture = new RawCubeTexture(
        this.scene,
        this.faceData,
        CUBE_SIZE,
        Constants.TEXTUREFORMAT_RGBA,
        Constants.TEXTURETYPE_UNSIGNED_BYTE,
        true,
        false,
        Texture.TRILINEAR_SAMPLINGMODE
      );
      this.texture.name = 'procedural-sky-ibl';
      this.texture.gammaSpace = true;
      this.scene.environmentTexture = this.texture;
      this.scene.environmentIntensity = 0.84;
    } else {
      this.texture.update(
        this.faceData,
        Constants.TEXTUREFORMAT_RGBA,
        Constants.TEXTURETYPE_UNSIGNED_BYTE,
        false
      );
    }

    if (poly) {
      this.texture.sphericalPolynomial = poly;
    }
  }

  public dispose(): void {
    if (this.probe) {
      if (this.scene.environmentTexture === this.probe.cubeTexture) {
        this.scene.environmentTexture = null;
      }
      this.probe.dispose();
      this.probe = null;
    }
    if (this.texture) {
      if (this.scene.environmentTexture === this.texture) {
        this.scene.environmentTexture = null;
      }
      this.texture.dispose();
      this.texture = null;
    }
  }
}
