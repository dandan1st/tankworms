import {
  Color3,
  Constants,
  DynamicTexture,
  RawTexture,
  Scene,
  Texture,
} from '@babylonjs/core';
import type { TankLivery } from './types';

export interface TankLiveryPBRMaps {
  albedoTex: Texture;
  normalTex: Texture;
  ormTex: Texture; // R=AO, G=Roughness, B=Metallic
}

function fract(v: number): number {
  return v - Math.floor(v);
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

function hash2(ix: number, iy: number, seed: number): number {
  const h = Math.sin(ix * 127.1 + iy * 311.7 + seed * 53.3) * 43758.5453;
  return fract(h);
}

function noise2(u: number, v: number, freq: number, seed: number): number {
  const x = u * freq;
  const y = v * freq;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  return lerp(
    lerp(hash2(ix, iy, seed), hash2(ix + 1, iy, seed), sx),
    lerp(hash2(ix, iy + 1, seed), hash2(ix + 1, iy + 1, seed), sx),
    sy
  );
}

function fbm(u: number, v: number, freq: number, seed: number): number {
  return (
    noise2(u, v, freq, seed) * 0.55 +
    noise2(u, v, freq * 2, seed + 11) * 0.3 +
    noise2(u, v, freq * 4, seed + 29) * 0.15
  );
}

/**
 * Generates a paired Albedo + Normal + ORM (AO/Roughness/Metallic) texture set for
 * Rolled Homogeneous Tank Armor with camo pattern, beveled panel seams, rivets,
 * edge paint chipping revealing bare steel, grime streaks, and tactical stencil bands.
 */
export function createTankLiveryPBRMaps(
  livery: TankLivery,
  scene: Scene,
  anisotropy = 8
): TankLiveryPBRMaps {
  const size = 256;
  const c1 = Color3.FromHexString(livery.primaryHex);
  const c2 = Color3.FromHexString(livery.secondaryHex);
  const acc = Color3.FromHexString(livery.accentHex);

  let seed = 17;
  for (let i = 0; i < livery.id.length; i++) {
    seed += livery.id.charCodeAt(i) * (i + 3);
  }

  const n = size * size;
  const albedo = new Uint8Array(n * 4);
  const orm = new Uint8Array(n * 4);
  const height = new Float32Array(n);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = y * size + x;
      const p4 = idx * 4;

      // 1. Camouflage base color selection
      let r = c1.r;
      let g = c1.g;
      let b = c1.b;

      if (livery.pattern === 'digital') {
        const bx = Math.floor(u * 14);
        const by = Math.floor(v * 14);
        const h1 = hash2(bx, by, seed);
        const h2 = hash2(Math.floor(u * 7), Math.floor(v * 7), seed + 5);
        if (h1 > 0.56 || h2 > 0.72) {
          r = c2.r;
          g = c2.g;
          b = c2.b;
        } else if (h1 < 0.08) {
          r = lerp(c1.r, acc.r, 0.42);
          g = lerp(c1.g, acc.g, 0.42);
          b = lerp(c1.b, acc.b, 0.42);
        }
      } else if (livery.pattern === 'stripes') {
        const warp = fbm(u, v, 5, seed) * 0.14;
        const wave = Math.sin((u * 5.5 + v * 3.8 + warp * 4) * Math.PI);
        if (wave > 0.12) {
          const blend = smoothstep(0.08, 0.22, wave);
          r = lerp(c1.r, c2.r, blend);
          g = lerp(c1.g, c2.g, blend);
          b = lerp(c1.b, c2.b, blend);
        }
      } else if (livery.pattern === 'arctic') {
        const shard1 = fbm(u * 1.4 + v * 0.6, v * 1.3, 6, seed);
        const shard2 = fbm(u * 0.8 - v * 1.1, v * 1.5, 9, seed + 13);
        if (shard1 > 0.58) {
          r = c2.r;
          g = c2.g;
          b = c2.b;
        } else if (shard2 > 0.66) {
          r = lerp(c1.r, acc.r, 0.35);
          g = lerp(c1.g, acc.g, 0.35);
          b = lerp(c1.b, acc.b, 0.35);
        }
      } else {
        // 'solid' olive / military tone with authentic subtle brushed spray variation
        const spray = fbm(u, v, 5, seed);
        const toneShift = (spray - 0.5) * 0.16;
        r = lerp(c1.r, c2.r, clamp01(toneShift + 0.12));
        g = lerp(c1.g, c2.g, clamp01(toneShift + 0.12));
        b = lerp(c1.b, c2.b, clamp01(toneShift + 0.12));
      }

      // Tactical ID stripe & chevron accent band
      const bandDist = Math.abs(v - 0.48);
      if (bandDist < 0.028) {
        const bandEdge = 1 - smoothstep(0.02, 0.028, bandDist);
        const stencilBreak = fbm(u, v, 24, seed + 41) > 0.72 ? 0.35 : 0.92;
        r = lerp(r, acc.r, bandEdge * stencilBreak);
        g = lerp(g, acc.g, bandEdge * stencilBreak);
        b = lerp(b, acc.b, bandEdge * stencilBreak);
      }

      // 2. Armor Plate Panel Seams & Weld/Rivet Borders
      const pu = fract(u * 3);
      const pv = fract(v * 3);
      const edgeDist = Math.min(pu, 1 - pu, pv, 1 - pv);
      const seamGroove = 1 - smoothstep(0.008, 0.024, edgeDist);
      const edgeHighlight = smoothstep(0.02, 0.042, edgeDist) * (1 - smoothstep(0.042, 0.085, edgeDist));

      const ru = fract(u * 18) - 0.5;
      const rv = fract(v * 18) - 0.5;
      const onRivetBand =
        (Math.abs(pu - 0.065) < 0.028 ||
          Math.abs(pu - 0.935) < 0.028 ||
          Math.abs(pv - 0.065) < 0.028 ||
          Math.abs(pv - 0.935) < 0.028) &&
        edgeDist > 0.024;
      const rivet = onRivetBand ? 1 - smoothstep(0.18, 0.32, Math.hypot(ru, rv)) : 0;

      // 3. Rolled steel surface pitting, scratches, oil streaks, & chipped-paint bare metal edges
      const micro = fbm(u, v, 22, seed + 7);
      const scratchNoise = fbm(u * 3.5, v * 0.45, 16, seed + 71);
      const chipNoise = fbm(u, v, 14, seed + 99);
      const paintChip = clamp01(
        edgeHighlight * smoothstep(0.45, 0.78, chipNoise) * 1.45 +
          smoothstep(0.79, 0.88, scratchNoise) * 0.65
      );
      const oilStreak = smoothstep(0.62, 0.85, noise2(u * 3.2, v * 0.35, 12, seed + 53)) * 0.35;

      // Apply weathering to albedo
      const grime = seamGroove * 0.55 + oilStreak * 0.5 + (0.5 - micro) * 0.12;
      r = r * (1 - grime * 0.48);
      g = g * (1 - grime * 0.48);
      b = b * (1 - grime * 0.44);

      // Bare rolled steel visible where paint chipped away
      const bareSteel = 0.54 + micro * 0.14;
      r = lerp(r, bareSteel * 0.96, paintChip);
      g = lerp(g, bareSteel * 0.98, paintChip);
      b = lerp(b, bareSteel * 1.03, paintChip);

      // Slight metallic specular highlight on bolt/rivet crowns
      if (rivet > 0.05) {
        r = lerp(r, Math.min(1, r * 1.18 + 0.08), rivet * 0.7);
        g = lerp(g, Math.min(1, g * 1.18 + 0.08), rivet * 0.7);
        b = lerp(b, Math.min(1, b * 1.18 + 0.08), rivet * 0.7);
      }

      albedo[p4] = Math.round(clamp01(r) * 255);
      albedo[p4 + 1] = Math.round(clamp01(g) * 255);
      albedo[p4 + 2] = Math.round(clamp01(b) * 255);
      albedo[p4 + 3] = 255;

      // Heightfield for tangent-space normal map
      height[idx] =
        0.5 +
        (micro - 0.5) * 0.15 -
        seamGroove * 0.48 +
        rivet * 0.42 -
        paintChip * 0.12;

      // ORM: R=AO, G=Roughness, B=Metallic
      const ao = clamp01(1 - seamGroove * 0.68 - oilStreak * 0.25 + rivet * 0.14);
      const rough = clamp01(0.54 + (0.5 - micro) * 0.16 + oilStreak * 0.22 - paintChip * 0.3 - rivet * 0.18);
      const metallic = clamp01(0.22 + paintChip * 0.7 + rivet * 0.62);

      orm[p4] = Math.round(ao * 255);
      orm[p4 + 1] = Math.round(rough * 255);
      orm[p4 + 2] = Math.round(metallic * 255);
      orm[p4 + 3] = 255;
    }
  }

  // Sobel normal generation
  const normalData = new Uint8Array(n * 4);
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const tl = height[ym * size + xm];
      const t = height[ym * size + x];
      const tr = height[ym * size + xp];
      const l = height[y * size + xm];
      const r = height[y * size + xp];
      const bl = height[yp * size + xm];
      const b = height[yp * size + x];
      const br = height[yp * size + xp];

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * 2.2;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * 2.2;
      const nx = -dx;
      const ny = -dy;
      const nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);
      const idx = (y * size + x) * 4;
      normalData[idx] = Math.round(((nx * invLen) * 0.5 + 0.5) * 255);
      normalData[idx + 1] = Math.round(((ny * invLen) * 0.5 + 0.5) * 255);
      normalData[idx + 2] = Math.round(((nz * invLen) * 0.5 + 0.5) * 255);
      normalData[idx + 3] = 255;
    }
  }

  const makeTex = (suffix: string, data: Uint8Array, isColor: boolean): Texture => {
    const tex = new RawTexture(
      data,
      size,
      size,
      Constants.TEXTUREFORMAT_RGBA,
      scene,
      true,
      false,
      Texture.TRILINEAR_SAMPLINGMODE,
      Constants.TEXTURETYPE_UNSIGNED_BYTE
    );
    tex.name = `livery-${livery.id}-${suffix}`;
    tex.gammaSpace = isColor;
    tex.wrapU = Texture.WRAP_ADDRESSMODE;
    tex.wrapV = Texture.WRAP_ADDRESSMODE;
    tex.anisotropicFilteringLevel = anisotropy;
    return tex;
  };

  return {
    albedoTex: makeTex('albedo', albedo, true),
    normalTex: makeTex('normal', normalData, false),
    ormTex: makeTex('orm', orm, false),
  };
}

/**
 * Legacy helper retained for API compatibility: generates a rich detailed livery Texture.
 */
export function createTankLiveryTexture(
  livery: TankLivery,
  scene: Scene,
  anisotropy = 8
): Texture {
  const bundle = createTankLiveryPBRMaps(livery, scene, anisotropy);
  bundle.normalTex.dispose();
  bundle.ormTex.dispose();
  return bundle.albedoTex;
}

export function createProceduralNormalMap(
  scene: Scene,
  seed = 1,
  anisotropy = 8
): DynamicTexture {
  const size = 256;
  const dt = new DynamicTexture(
    `normal-${seed}`,
    size,
    scene,
    true,
    Texture.TRILINEAR_SAMPLINGMODE
  );
  const ctx = dt.getContext();
  const imgData = ctx.getImageData(0, 0, size, size);
  const data = imgData.data;

  const h = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n =
        Math.sin(x * 0.14 + seed) * Math.cos(y * 0.14 - seed) * 0.5 +
        Math.sin((x + y) * 0.33 + seed * 3) * 0.25 +
        Math.cos((x - y) * 0.61) * 0.25;
      h[y * size + x] = n;
    }
  }

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const ym = (y - 1 + size) % size;
      const yp = (y + 1) % size;

      const dx = (h[y * size + xp] - h[y * size + xm]) * 1.6;
      const dy = (h[yp * size + x] - h[ym * size + x]) * 1.6;
      const nx = -dx;
      const ny = -dy;
      const nz = 1.0;
      const len = Math.hypot(nx, ny, nz);

      const idx = (y * size + x) * 4;
      data[idx] = Math.round(((nx / len) * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round(((ny / len) * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round(((nz / len) * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(imgData, 0, 0);
  dt.update();
  dt.wrapU = Texture.WRAP_ADDRESSMODE;
  dt.wrapV = Texture.WRAP_ADDRESSMODE;
  dt.uScale = 14;
  dt.vScale = 7;
  dt.anisotropicFilteringLevel = anisotropy;
  return dt;
}
