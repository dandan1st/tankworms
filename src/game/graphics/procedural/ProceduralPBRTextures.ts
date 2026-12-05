import { Constants, RawTexture, Scene, Texture } from '@babylonjs/core';

export interface PBRMapBundle {
  albedoTex: Texture;
  normalTex: Texture;
  ormTex: Texture; // R = AO, G = Roughness, B = Metallic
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

/**
 * Tileable 2D value noise with integer period `period` so every procedural map tiles seamlessly.
 */
function tileHash(ix: number, iy: number, period: number, seed: number): number {
  const wx = ((ix % period) + period) % period;
  const wy = ((iy % period) + period) % period;
  const h = Math.sin(wx * 127.1 + wy * 311.7 + seed * 74.7) * 43758.5453123;
  return fract(h);
}

function tileValueNoise(u: number, v: number, period: number, seed: number): number {
  const x = u * period;
  const y = v * period;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = tileHash(ix, iy, period, seed);
  const b = tileHash(ix + 1, iy, period, seed);
  const c = tileHash(ix, iy + 1, period, seed);
  const d = tileHash(ix + 1, iy + 1, period, seed);
  return lerp(lerp(a, b, sx), lerp(c, d, sx), sy);
}

function tileFbm(u: number, v: number, basePeriod: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let freq = basePeriod;
  for (let o = 0; o < octaves; o++) {
    sum += tileValueNoise(u, v, freq, seed + o * 19.3) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

function makeRawRGBA(
  name: string,
  size: number,
  data: Uint8Array,
  scene: Scene,
  anisotropy: number,
  isColor: boolean,
  hasAlpha = false
): Texture {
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
  tex.name = name;
  tex.gammaSpace = isColor;
  tex.hasAlpha = hasAlpha;
  tex.wrapU = Texture.WRAP_ADDRESSMODE;
  tex.wrapV = Texture.WRAP_ADDRESSMODE;
  tex.anisotropicFilteringLevel = anisotropy;
  return tex;
}

/**
 * Generates a tileable tangent-space normal map via 3x3 Sobel gradients on a scalar heightfield.
 */
function buildNormalFromHeight(
  height: Float32Array,
  size: number,
  strength: number
): Uint8Array {
  const out = new Uint8Array(size * size * 4);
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

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const nx = -dx;
      const ny = -dy;
      const nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);

      const idx = (y * size + x) * 4;
      out[idx] = Math.round(((nx * invLen) * 0.5 + 0.5) * 255);
      out[idx + 1] = Math.round(((ny * invLen) * 0.5 + 0.5) * 255);
      out[idx + 2] = Math.round(((nz * invLen) * 0.5 + 0.5) * 255);
      out[idx + 3] = 255;
    }
  }
  return out;
}

function finalizeBundle(
  prefix: string,
  size: number,
  albedo: Uint8Array,
  height: Float32Array,
  orm: Uint8Array,
  normalStrength: number,
  scene: Scene,
  anisotropy: number,
  hasAlpha = false
): PBRMapBundle {
  const normalData = buildNormalFromHeight(height, size, normalStrength);
  return {
    albedoTex: makeRawRGBA(`${prefix}-albedo`, size, albedo, scene, anisotropy, true, hasAlpha),
    normalTex: makeRawRGBA(`${prefix}-normal`, size, normalData, scene, anisotropy, false, false),
    ormTex: makeRawRGBA(`${prefix}-orm`, size, orm, scene, anisotropy, false, false),
  };
}

/**
 * 1. Rolled Homogeneous Armor & Parkersized Gunmetal (Albedo, Normal, ORM)
 */
export function createArmorSteelPBRMaps(
  scene: Scene,
  size: number,
  anisotropy: number
): PBRMapBundle {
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

      const pit = tileFbm(u, v, 16, 4, 11);
      const streak = tileValueNoise(u * 0.35, v * 4.5, 16, 23);
      const micro = tileValueNoise(u, v, 48, 37);

      // Panel seam grid (2x2 panels per tile)
      const pu = fract(u * 2);
      const pv = fract(v * 2);
      const edgeDist = Math.min(pu, 1 - pu, pv, 1 - pv);
      const seamGroove = 1 - smoothstep(0.008, 0.024, edgeDist);
      const edgeWear = smoothstep(0.015, 0.045, edgeDist) * (1 - smoothstep(0.045, 0.085, edgeDist));

      // Rivet heads placed along seam margins
      const ru = fract(u * 12) - 0.5;
      const rv = fract(v * 12) - 0.5;
      const nearMargin =
        (Math.abs(pu - 0.06) < 0.032 || Math.abs(pu - 0.94) < 0.032 ||
          Math.abs(pv - 0.06) < 0.032 || Math.abs(pv - 0.94) < 0.032) &&
        edgeDist > 0.028;
      const rivetDist = Math.hypot(ru, rv);
      const rivet = nearMargin ? 1 - smoothstep(0.16, 0.28, rivetDist) : 0;

      const h =
        0.52 +
        (pit - 0.5) * 0.18 +
        (streak - 0.5) * 0.09 +
        (micro - 0.5) * 0.06 -
        seamGroove * 0.45 +
        rivet * 0.38;
      height[idx] = h;

      const wearAmt = clamp01(edgeWear * (pit * 0.9 + 0.2) + (pit > 0.72 ? (pit - 0.72) * 1.4 : 0));
      const grime = seamGroove * 0.55 + Math.max(0, 0.45 - pit) * 0.35;

      const base = lerp(0.42, 0.56, pit * 0.6 + streak * 0.4) * (1 - grime * 0.45) + wearAmt * 0.22;
      albedo[p4] = Math.round(clamp01(base * 0.98) * 255);
      albedo[p4 + 1] = Math.round(clamp01(base * 1.0) * 255);
      albedo[p4 + 2] = Math.round(clamp01(base * 1.04) * 255);
      albedo[p4 + 3] = 255;

      const ao = clamp01(1 - seamGroove * 0.65 - (1 - pit) * 0.18 + rivet * 0.12);
      const roughness = clamp01(0.48 - wearAmt * 0.2 + grime * 0.28 + (micro - 0.5) * 0.12);
      const metallic = clamp01(0.74 + wearAmt * 0.2 - grime * 0.25);

      orm[p4] = Math.round(ao * 255);
      orm[p4 + 1] = Math.round(roughness * 255);
      orm[p4 + 2] = Math.round(metallic * 255);
      orm[p4 + 3] = 255;
    }
  }

  return finalizeBundle('pbr-armor-steel', size, albedo, height, orm, 2.1, scene, anisotropy);
}

/**
 * 2. Vulcanized Rubber & Forged Steel Tank Track Treads (Albedo, Normal, ORM)
 */
export function createTankTrackPBRMaps(
  scene: Scene,
  size: number,
  anisotropy: number
): PBRMapBundle {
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

      // 8 track shoes along U, dual rubber blocks + center steel guide + outer connectors across V
      const shoeU = fract(u * 8);
      const shoeGap = 1 - smoothstep(0.04, 0.1, Math.min(shoeU, 1 - shoeU));

      const padCenterLeft = Math.abs(v - 0.3) < 0.14;
      const padCenterRight = Math.abs(v - 0.7) < 0.14;
      const padEdgeU = Math.abs(shoeU - 0.5) < 0.34;
      const rubberPad = (padCenterLeft || padCenterRight) && padEdgeU ? 1 : 0;

      const centerTooth = Math.abs(v - 0.5) < 0.055 && Math.abs(shoeU - 0.5) < 0.2 ? 1 : 0;
      const outerClamp = (v < 0.11 || v > 0.89) && Math.abs(shoeU - 0.5) < 0.38 ? 1 : 0;

      const grit = tileFbm(u, v, 20, 3, 55);
      const h =
        0.35 -
        shoeGap * 0.3 +
        rubberPad * 0.35 +
        centerTooth * 0.45 +
        outerClamp * 0.25 +
        (grit - 0.5) * 0.1;
      height[idx] = h;

      // Rubber pads are dark charcoal; steel grousers are gunmetal; recesses carry dry soil dust
      const isSteel = centerTooth > 0 || outerClamp > 0;
      const isRecess = !rubberPad && !isSteel;

      let r = 0.13;
      let g = 0.13;
      let b = 0.14;
      if (isSteel) {
        const shine = 0.34 + grit * 0.16;
        r = shine * 0.96;
        g = shine * 0.98;
        b = shine * 1.04;
      } else if (isRecess) {
        r = lerp(0.18, 0.32, grit);
        g = lerp(0.16, 0.28, grit);
        b = lerp(0.14, 0.22, grit);
      } else {
        const wear = grit * 0.06;
        r += wear;
        g += wear;
        b += wear;
      }

      albedo[p4] = Math.round(clamp01(r) * 255);
      albedo[p4 + 1] = Math.round(clamp01(g) * 255);
      albedo[p4 + 2] = Math.round(clamp01(b) * 255);
      albedo[p4 + 3] = 255;

      const ao = clamp01(1 - shoeGap * 0.65 - (isRecess ? 0.35 : 0));
      const rough = isSteel ? 0.38 + grit * 0.18 : rubberPad ? 0.78 + grit * 0.12 : 0.92;
      const metal = isSteel ? 0.88 : 0.04;

      orm[p4] = Math.round(ao * 255);
      orm[p4 + 1] = Math.round(rough * 255);
      orm[p4 + 2] = Math.round(metal * 255);
      orm[p4 + 3] = 255;
    }
  }

  return finalizeBundle('pbr-tank-track', size, albedo, height, orm, 2.8, scene, anisotropy);
}

/**
 * 3. Cast Poured Military Concrete (formwork boards, tie holes, cracks, mineral staining)
 */
export function createConcretePBRMaps(
  scene: Scene,
  size: number,
  anisotropy: number
): PBRMapBundle {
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

      const macro = tileFbm(u, v, 6, 4, 101);
      const pores = tileFbm(u, v, 32, 3, 149);

      // Horizontal formwork board lines (4 courses)
      const boardV = fract(v * 4);
      const boardSeam = 1 - smoothstep(0.008, 0.025, Math.min(boardV, 1 - boardV));
      const woodImprint = tileValueNoise(u * 4, v * 0.3, 24, 173) * 0.08;

      // Formwork tie-rod holes centered on courses
      const tu = fract(u * 4) - 0.5;
      const tv = boardV - 0.5;
      const tieDist = Math.hypot(tu, tv);
      const tieHole = 1 - smoothstep(0.035, 0.065, tieDist);

      // Hairline fracture noise
      const crackNoise = Math.abs(tileFbm(u * 1.4, v * 1.4, 8, 3, 211) - 0.5);
      const crack = 1 - smoothstep(0.004, 0.02, crackNoise);

      const h =
        0.55 +
        (macro - 0.5) * 0.18 +
        (pores - 0.5) * 0.22 +
        woodImprint -
        boardSeam * 0.22 -
        tieHole * 0.5 -
        crack * 0.35;
      height[idx] = h;

      // Weathering & aggregate speckle
      const stain = smoothstep(0.58, 0.9, tileValueNoise(u, v * 0.5, 6, 251));
      const baseTone =
        (0.68 + (macro - 0.5) * 0.16 - (pores < 0.3 ? 0.08 : 0)) *
        (1 - boardSeam * 0.28) *
        (1 - tieHole * 0.55) *
        (1 - crack * 0.42);
      const r = clamp01(baseTone * (1 - stain * 0.18));
      const g = clamp01(baseTone * (1 - stain * 0.12));
      const b = clamp01(baseTone * (0.98 - stain * 0.22));

      albedo[p4] = Math.round(r * 255);
      albedo[p4 + 1] = Math.round(g * 255);
      albedo[p4 + 2] = Math.round(b * 255);
      albedo[p4 + 3] = 255;

      const ao = clamp01(1 - boardSeam * 0.35 - tieHole * 0.7 - crack * 0.55 - (1 - pores) * 0.15);
      const rough = clamp01(0.84 + (1 - pores) * 0.14 - stain * 0.08);
      orm[p4] = Math.round(ao * 255);
      orm[p4 + 1] = Math.round(rough * 255);
      orm[p4 + 2] = 5; // dielectric concrete
      orm[p4 + 3] = 255;
    }
  }

  return finalizeBundle('pbr-concrete', size, albedo, height, orm, 2.3, scene, anisotropy);
}

/**
 * 4. Woven Hessian Burlap Sandbag Fabric (Albedo, Normal, ORM)
 */
export function createBurlapPBRMaps(
  scene: Scene,
  size: number,
  anisotropy: number
): PBRMapBundle {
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

      // Cross-hatched coarse jute threads (28 threads per tile)
      const warpPhase = u * Math.PI * 2 * 26;
      const weftPhase = v * Math.PI * 2 * 26;
      const warp = Math.cos(warpPhase) * 0.5 + 0.5;
      const weft = Math.cos(weftPhase) * 0.5 + 0.5;
      const checker = (Math.floor(u * 26) + Math.floor(v * 26)) % 2 === 0;
      const weave = checker ? Math.max(warp * 0.9, weft * 0.45) : Math.max(weft * 0.9, warp * 0.45);

      const fiber = tileFbm(u, v, 12, 3, 307);
      const dirt = smoothstep(0.45, 0.85, tileFbm(u, v, 4, 3, 331));

      const h = 0.25 + weave * 0.58 + (fiber - 0.5) * 0.16;
      height[idx] = h;

      const shade = (0.64 + weave * 0.28 + (fiber - 0.5) * 0.14) * (1 - dirt * 0.22);
      albedo[p4] = Math.round(clamp01(shade * 1.06) * 255);
      albedo[p4 + 1] = Math.round(clamp01(shade * 0.92) * 255);
      albedo[p4 + 2] = Math.round(clamp01(shade * 0.7) * 255);
      albedo[p4 + 3] = 255;

      const ao = clamp01(0.48 + weave * 0.52 - dirt * 0.12);
      const rough = clamp01(0.88 + (1 - weave) * 0.1);
      orm[p4] = Math.round(ao * 255);
      orm[p4 + 1] = Math.round(rough * 255);
      orm[p4 + 2] = 4;
      orm[p4 + 3] = 255;
    }
  }

  return finalizeBundle('pbr-burlap', size, albedo, height, orm, 2.7, scene, anisotropy);
}

/**
 * 5. Military Ordnance Wood Planks (beveled plank gaps, organic timber grain, nail heads)
 */
export function createWoodCratePBRMaps(
  scene: Scene,
  size: number,
  anisotropy: number
): PBRMapBundle {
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

      const plankIdx = Math.floor(v * 5);
      const pv = fract(v * 5);
      const groove = 1 - smoothstep(0.015, 0.055, Math.min(pv, 1 - pv));

      // Stretched wood grain rings per plank
      const warp = tileFbm(u * 0.5, v * 2.0, 8, 3, 401 + plankIdx * 17);
      const ring = Math.sin((pv * 6 + warp * 4.5 + plankIdx * 1.7) * Math.PI) * 0.5 + 0.5;
      const grain = tileValueNoise(u * 0.25, v * 6.0, 32, 419);

      const plankTint = 0.88 + tileHash(plankIdx, 1, 8, 433) * 0.22;
      const h = 0.5 + ring * 0.14 + (grain - 0.5) * 0.1 - groove * 0.55;
      height[idx] = h;

      const base = (0.48 + ring * 0.18 + (grain - 0.5) * 0.1) * plankTint * (1 - groove * 0.65);
      albedo[p4] = Math.round(clamp01(base * 1.15) * 255);
      albedo[p4 + 1] = Math.round(clamp01(base * 0.88) * 255);
      albedo[p4 + 2] = Math.round(clamp01(base * 0.58) * 255);
      albedo[p4 + 3] = 255;

      const ao = clamp01(1 - groove * 0.72 - (1 - ring) * 0.14);
      const rough = clamp01(0.72 + groove * 0.22 + (1 - ring) * 0.1);
      orm[p4] = Math.round(ao * 255);
      orm[p4 + 1] = Math.round(rough * 255);
      orm[p4 + 2] = 5;
      orm[p4 + 3] = 255;
    }
  }

  return finalizeBundle('pbr-wood-crate', size, albedo, height, orm, 2.4, scene, anisotropy);
}

/**
 * 6. Deep Fissured Tree Bark (vertical furrows, scaly plates, lichen hints)
 */
export function createBarkPBRMaps(
  scene: Scene,
  size: number,
  anisotropy: number
): PBRMapBundle {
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

      // Vertical bark ridges distorted by low-freq lateral sway
      const sway = tileFbm(u, v, 4, 3, 503);
      const ridgeField = Math.abs(Math.sin((u * 9 + sway * 1.65) * Math.PI));
      const plateBreak = tileFbm(u * 1.5, v * 0.6, 10, 3, 521);
      const fine = tileFbm(u, v, 28, 3, 541);

      const fissure = smoothstep(0.12, 0.55, ridgeField) * (0.65 + 0.35 * plateBreak);
      const h = 0.2 + fissure * 0.62 + (fine - 0.5) * 0.18;
      height[idx] = h;

      // Pale neutral bark (tinted by NatureMaterials.barkMat.albedoColor per season/biome!)
      const lichen = smoothstep(0.74, 0.92, plateBreak * ridgeField);
      const tone = 0.44 + fissure * 0.42 + (fine - 0.5) * 0.14;
      const r = clamp01(lerp(tone * 1.04, 0.72, lichen * 0.45));
      const g = clamp01(lerp(tone * 0.96, 0.78, lichen * 0.45));
      const b = clamp01(lerp(tone * 0.86, 0.66, lichen * 0.45));

      albedo[p4] = Math.round(r * 255);
      albedo[p4 + 1] = Math.round(g * 255);
      albedo[p4 + 2] = Math.round(b * 255);
      albedo[p4 + 3] = 255;

      const ao = clamp01(0.32 + fissure * 0.68);
      const rough = clamp01(0.86 + (1 - fissure) * 0.12);
      orm[p4] = Math.round(ao * 255);
      orm[p4 + 1] = Math.round(rough * 255);
      orm[p4 + 2] = 4;
      orm[p4 + 3] = 255;
    }
  }

  return finalizeBundle('pbr-bark', size, albedo, height, orm, 3.2, scene, anisotropy);
}

/**
 * 7. Stratified Granite / Sandstone Rock (sharp fracture planes, strata bands, mineral grain)
 */
export function createStonePBRMaps(
  scene: Scene,
  size: number,
  anisotropy: number
): PBRMapBundle {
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

      const macro = tileFbm(u, v, 5, 4, 601);
      const strata = Math.sin((v * 7 + macro * 2.2) * Math.PI) * 0.5 + 0.5;
      const creviceNoise = Math.abs(tileFbm(u, v, 9, 4, 619) - 0.5) * 2;
      const crack = smoothstep(0.05, 0.25, creviceNoise);
      const grain = tileValueNoise(u, v, 42, 641);

      const h = 0.25 + crack * 0.42 + strata * 0.18 + (grain - 0.5) * 0.15;
      height[idx] = h;

      // Neutral high-detail grayscale rock (multiplied by biome stone albedoColor)
      const sparkle = grain > 0.84 ? 0.1 : 0;
      const tone = clamp01((0.52 + crack * 0.28 + strata * 0.12 + (grain - 0.5) * 0.14) + sparkle);
      albedo[p4] = Math.round(tone * 255);
      albedo[p4 + 1] = Math.round(tone * 0.99 * 255);
      albedo[p4 + 2] = Math.round(tone * 0.97 * 255);
      albedo[p4 + 3] = 255;

      const ao = clamp01(0.38 + crack * 0.62);
      const rough = clamp01(0.78 + (1 - crack) * 0.18 - sparkle * 1.8);
      orm[p4] = Math.round(ao * 255);
      orm[p4 + 1] = Math.round(rough * 255);
      orm[p4 + 2] = 12;
      orm[p4 + 3] = 255;
    }
  }

  return finalizeBundle('pbr-stone', size, albedo, height, orm, 2.9, scene, anisotropy);
}

/**
 * 8. Botanical Multi-Leaf Foliage Card (crisp serrated leaves + midrib veins + clean alpha cutout)
 */
export function createFoliageCardPBRMaps(
  scene: Scene,
  size: number,
  anisotropy: number
): PBRMapBundle {
  const n = size * size;
  const albedo = new Uint8Array(n * 4);
  const orm = new Uint8Array(n * 4);
  const height = new Float32Array(n);

  // 14 overlapping botanical leaves arranged into a dense organic sprig
  const leaves: Array<{ cx: number; cy: number; ang: number; len: number; wid: number; tint: number }> = [];
  for (let i = 0; i < 16; i++) {
    const r1 = fract(Math.sin(i * 91.7 + 13) * 43758.5);
    const r2 = fract(Math.sin(i * 47.3 + 29) * 23421.6);
    const r3 = fract(Math.sin(i * 63.1 + 7) * 19384.2);
    const ring = i < 5 ? 0.14 : i < 11 ? 0.25 : 0.34;
    const az = (i / 16) * Math.PI * 2 + r1 * 0.5;
    leaves.push({
      cx: 0.5 + Math.cos(az) * ring * (0.7 + r2 * 0.4),
      cy: 0.5 + Math.sin(az) * ring * (0.7 + r3 * 0.4),
      ang: az + (r2 - 0.5) * 0.9,
      len: 0.16 + r1 * 0.08,
      wid: 0.085 + r2 * 0.04,
      tint: 0.78 + r3 * 0.26,
    });
  }

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = y * size + x;
      const p4 = idx * 4;

      let bestCoverage = 0;
      let bestTone = 0.65;
      let bestHeight = 0.3;
      let bestAo = 0.5;

      for (let l = 0; l < leaves.length; l++) {
        const lf = leaves[l];
        const dx = u - lf.cx;
        const dy = v - lf.cy;
        const cosA = Math.cos(-lf.ang);
        const sinA = Math.sin(-lf.ang);
        const lx = dx * cosA - dy * sinA;
        const ly = dx * sinA + dy * cosA;

        // Almond/ovate leaf silhouette with pointed tip & slight serration
        const nx = lx / lf.len;
        const ny = ly / lf.wid;
        if (Math.abs(nx) > 1.05 || Math.abs(ny) > 1.15) continue;

        const taper = Math.max(0.05, 1 - nx * nx);
        const serrate = 1 + 0.08 * Math.sin(nx * 18);
        const dist = Math.hypot(nx, ny / (taper * serrate));
        if (dist <= 1.0) {
          const edge = 1 - smoothstep(0.84, 1.0, dist);
          // Central vein + angled lateral veins
          const midrib = 1 - smoothstep(0.0, 0.12, Math.abs(ny));
          const lateralVein = Math.pow(Math.abs(Math.sin((nx * 6 - Math.abs(ny) * 2.2) * Math.PI)), 6);
          const layerDepth = 0.55 + (l / leaves.length) * 0.45;

          if (layerDepth * edge > bestCoverage * 0.5) {
            bestCoverage = Math.max(bestCoverage, edge);
            const tipBright = smoothstep(-0.8, 0.9, nx) * 0.16;
            bestTone = clamp01(lf.tint * (0.76 + tipBright + midrib * 0.1 + lateralVein * 0.05));
            bestHeight = 0.35 + layerDepth * 0.4 + midrib * 0.14 - lateralVein * 0.06;
            bestAo = clamp01(0.5 + layerDepth * 0.46 - (1 - edge) * 0.15);
          }
        }
      }

      const micro = tileValueNoise(u, v, 36, 709);
      height[idx] = bestCoverage > 0.1 ? bestHeight + (micro - 0.5) * 0.06 : 0.15;

      const shade = clamp01(bestTone + (micro - 0.5) * 0.08);
      // Neutral slightly-warm-greenish white so NatureMaterials albedoColor tints cleanly across seasons
      albedo[p4] = Math.round(clamp01(shade * 0.96) * 255);
      albedo[p4 + 1] = Math.round(clamp01(shade * 1.0) * 255);
      albedo[p4 + 2] = Math.round(clamp01(shade * 0.9) * 255);
      albedo[p4 + 3] = bestCoverage > 0.36 ? 255 : 0;

      orm[p4] = Math.round(bestAo * 255);
      orm[p4 + 1] = Math.round(clamp01(0.58 + (micro - 0.5) * 0.14) * 255);
      orm[p4 + 2] = 4;
      orm[p4 + 3] = 255;
    }
  }

  return finalizeBundle('pbr-foliage-card', size, albedo, height, orm, 1.9, scene, anisotropy, true);
}

/**
 * 9. Continuous Opaque Leaf Volume Texture (for inner canopy boughs, no holes)
 */
export function createFoliageVolumePBRMaps(
  scene: Scene,
  size: number,
  anisotropy: number
): PBRMapBundle {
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

      const cl1 = tileFbm(u, v, 10, 3, 809);
      const cl2 = tileFbm(u + 0.17, v + 0.31, 22, 3, 827);
      const leafDot = tileValueNoise(u, v, 44, 853);

      const canopy = clamp01(cl1 * 0.5 + cl2 * 0.35 + leafDot * 0.15);
      height[idx] = 0.25 + canopy * 0.7;

      const shade = 0.42 + canopy * 0.56;
      albedo[p4] = Math.round(clamp01(shade * 0.95) * 255);
      albedo[p4 + 1] = Math.round(clamp01(shade * 1.0) * 255);
      albedo[p4 + 2] = Math.round(clamp01(shade * 0.9) * 255);
      albedo[p4 + 3] = 255;

      const ao = clamp01(0.32 + canopy * 0.68);
      const rough = clamp01(0.66 + (1 - canopy) * 0.24);
      orm[p4] = Math.round(ao * 255);
      orm[p4 + 1] = Math.round(rough * 255);
      orm[p4 + 2] = 4;
      orm[p4 + 3] = 255;
    }
  }

  return finalizeBundle('pbr-foliage-vol', size, albedo, height, orm, 2.2, scene, anisotropy);
}

// Fast integer bit-mix hash (zero Math.sin overhead so 1024-2048px maps generate cleanly in ~30-90ms)
function fastTileHash(ix: number, iy: number, period: number, seed: number): number {
  const wx = ((ix % period) + period) % period;
  const wy = ((iy % period) + period) % period;
  let h = (Math.imul(wx, 374761393) + Math.imul(wy, 668265263) + Math.imul(seed | 0, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function fastTileNoise(u: number, v: number, period: number, seed: number): number {
  const x = u * period;
  const y = v * period;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = fastTileHash(ix, iy, period, seed);
  const b = fastTileHash(ix + 1, iy, period, seed);
  const c = fastTileHash(ix, iy + 1, period, seed);
  const d = fastTileHash(ix + 1, iy + 1, period, seed);
  return (a + (b - a) * sx) + ((c + (d - c) * sx) - (a + (b - a) * sx)) * sy;
}

function fastTileFbm(u: number, v: number, basePeriod: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let freq = basePeriod;
  for (let o = 0; o < octaves; o++) {
    sum += fastTileNoise(u, v, freq, seed + o * 31) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

/**
 * Generates a high-resolution (1024-2048px) multi-band botanical hero grass atlas
 * containing Albedo, Height-derived Sobel Normal, and packed ORM (R=AO, G=Roughness, B=Metallic):
 * - u [0.00..0.50]: Living grass blade cuticle (parallel vascular veins, keel ridge, edge wear, tip bleach, mud splash)
 * - u [0.50..0.75]: Dried thatch, basal sheaths & golden seed spikelet glumes (fibrous chaff & fungal spots)
 * - u [0.75..1.00, v 0.50..1.00]: Siliceous culm stems & swollen internode rings + creeping stolons
 * - u [0.75..1.00, v 0.00..0.50]: Humus topsoil root crown & veined meadow clover leaf surface
 */
export function createHeroGrassAtlasPBRMaps(
  scene: Scene,
  size: number,
  anisotropy: number
): PBRMapBundle {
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

      const macro = fastTileFbm(u, v, 8, 4, 901);
      const fine = fastTileFbm(u, v, 32, 3, 937);

      let r = 0.55;
      let g = 0.72;
      let b = 0.34;
      let h = 0.5;
      let ao = 0.85;
      let rough = 0.55;
      let metal = 0.01;

      if (u < 0.5) {
        // Band A: Living grass blade (u normalized across blade width 0..1)
        const bu = u * 2.0; // 0=left margin, 0.5=midrib keel, 1=right margin
        const distCenter = Math.abs(bu - 0.5) * 2.0;
        const midrib = Math.exp(-distCenter * distCenter * 24.0);
        const parallelVein = Math.pow(Math.abs(Math.sin(bu * Math.PI * 15.0 + (macro - 0.5) * 0.45)), 2.5);
        const microCell = fastTileNoise(u * 4.0, v * 16.0, 24, 953);

        // Edge serration & dry margin wear + sun-bleached necrotic tips
        const marginWear = smoothstep(0.78, 0.99, distCenter) * (0.45 + 0.55 * fine);
        const tipBleach = smoothstep(0.74, 0.99, v) * (0.55 + 0.45 * macro);
        const rustFleck = smoothstep(0.78, 0.92, fastTileFbm(u * 1.4, v * 1.4, 16, 3, 977));
        // Root collar pale sheath + subtle soil/mud splash only near v < 0.14
        const rootFade = 1.0 - smoothstep(0.02, 0.16, v);
        const mudSplash = (1.0 - smoothstep(0.03, 0.15, v)) * smoothstep(0.58, 0.9, fine);

        h =
          0.42 +
          midrib * 0.24 +
          parallelVein * 0.14 +
          (microCell - 0.5) * 0.06 +
          mudSplash * 0.07 -
          marginWear * 0.08;

        // Crisp, bright chlorophyll base so per-instance meadow tinting preserves vibrant greens
        const veinBoost = 0.92 + parallelVein * 0.12 + midrib * 0.08;
        r = lerp(0.76, 0.95, veinBoost - 0.88) + marginWear * 0.16 + tipBleach * 0.22 + rustFleck * 0.15;
        g = 0.95 * veinBoost + tipBleach * 0.06 - rustFleck * 0.1 - rootFade * 0.03;
        b = 0.66 * veinBoost + rootFade * 0.1 + tipBleach * 0.05 - rustFleck * 0.12;

        // Subtle humus splash near root base
        r = lerp(r, 0.42, mudSplash * 0.42);
        g = lerp(g, 0.36, mudSplash * 0.42);
        b = lerp(b, 0.24, mudSplash * 0.42);

        ao = clamp01((0.64 + 0.36 * smoothstep(0.0, 0.26, v)) * (0.88 + parallelVein * 0.12) - mudSplash * 0.14);
        rough = clamp01(0.38 + (1.0 - midrib) * 0.12 + marginWear * 0.26 + tipBleach * 0.28 + mudSplash * 0.26 + (fine - 0.5) * 0.08);
      } else if (u < 0.75) {
        // Band B: Dried thatch litter, papery sheaths & golden seed spikelet chaff
        const su = (u - 0.5) * 4.0;
        const chaffGroove = Math.sin(su * Math.PI * 10.0 + macro * 1.4) * 0.5 + 0.5;
        const scaleOverlap = fract(v * 9.0 + (su - 0.5) * 0.35);
        const creaseAO = smoothstep(0.0, 0.18, scaleOverlap);
        const fungalSpot = smoothstep(0.74, 0.94, fastTileFbm(u * 2.0, v * 2.0, 14, 3, 1009));

        h = 0.35 + chaffGroove * 0.22 + scaleOverlap * 0.18 + (fine - 0.5) * 0.12;
        const straw = (0.64 + chaffGroove * 0.2 + (macro - 0.5) * 0.16) * (1.0 - fungalSpot * 0.38);
        r = clamp01(straw * 1.12);
        g = clamp01(straw * 0.94);
        b = clamp01(straw * 0.58);

        ao = clamp01(0.45 + creaseAO * 0.48 - fungalSpot * 0.18);
        rough = clamp01(0.72 + (1.0 - chaffGroove) * 0.18 + fungalSpot * 0.08);
      } else if (v >= 0.5) {
        // Band C: Siliceous flowering culm & jointed node rings / stolon runners
        const cu = (u - 0.75) * 4.0;
        const cv = (v - 0.5) * 2.0;
        const rib = Math.sin(cu * Math.PI * 14.0) * 0.5 + 0.5;
        const nodeDist = Math.abs(fract(cv * 3.0) - 0.5);
        const nodeRing = 1.0 - smoothstep(0.03, 0.11, nodeDist);

        h = 0.45 + rib * 0.16 + nodeRing * 0.28 + (fine - 0.5) * 0.08;
        const stemTone = 0.68 + rib * 0.16 + (macro - 0.5) * 0.12 - nodeRing * 0.16;
        r = clamp01(stemTone * 0.92 + nodeRing * 0.08);
        g = clamp01(stemTone * 0.98 - nodeRing * 0.06);
        b = clamp01(stemTone * 0.66 - nodeRing * 0.12);

        ao = clamp01(0.58 + rib * 0.35 - nodeRing * 0.22);
        rough = clamp01(0.42 + (1.0 - rib) * 0.16 + nodeRing * 0.28);
      } else {
        // Band D: Humus topsoil crown loam & clover leaflet sub-band
        const du = (u - 0.75) * 4.0;
        const dv = v * 2.0;
        if (du > 0.52) {
          // Clover leaflet cuticle (right half of Band D)
          const lDist = Math.hypot(du - 0.76, dv - 0.5);
          const chevron = Math.exp(-Math.pow((lDist - 0.18) * 14.0, 2.0));
          const vein = Math.pow(Math.abs(Math.sin((du - 0.5) * Math.PI * 12.0)), 3.0);
          h = 0.48 + vein * 0.12 + (fine - 0.5) * 0.06;
          r = clamp01(0.56 + chevron * 0.26 + (macro - 0.5) * 0.1);
          g = clamp01(0.78 + chevron * 0.16 + (macro - 0.5) * 0.08);
          b = clamp01(0.46 + chevron * 0.22);
          ao = clamp01(0.74 + vein * 0.22);
          rough = clamp01(0.44 + (fine - 0.5) * 0.12);
        } else {
          // Crumbly humus root crown soil & fibrous rootlets
          const clod = fastTileFbm(u * 2.0, v * 2.0, 18, 4, 1061);
          const rootlet = 1.0 - smoothstep(0.03, 0.12, Math.abs(fastTileFbm(u * 3.0, v * 3.0, 12, 3, 1087) - 0.5));
          h = 0.22 + clod * 0.52 + rootlet * 0.22;
          const loam = 0.24 + clod * 0.22 + rootlet * 0.14;
          r = clamp01(loam * 1.18);
          g = clamp01(loam * 0.94);
          b = clamp01(loam * 0.68);
          ao = clamp01(0.28 + clod * 0.64);
          rough = clamp01(0.84 + (1.0 - clod) * 0.14);
        }
      }

      height[idx] = h;
      albedo[p4] = Math.round(clamp01(r) * 255);
      albedo[p4 + 1] = Math.round(clamp01(g) * 255);
      albedo[p4 + 2] = Math.round(clamp01(b) * 255);
      albedo[p4 + 3] = 255;

      orm[p4] = Math.round(ao * 255);
      orm[p4 + 1] = Math.round(rough * 255);
      orm[p4 + 2] = Math.round(metal * 255);
      orm[p4 + 3] = 255;
    }
  }

  return finalizeBundle('pbr-hero-grass-atlas', size, albedo, height, orm, 2.4, scene, anisotropy);
}

/**
 * Generates a high-resolution (1024-2048px) Ground Turf / Soil / Pebble PBR map bundle
 * (Albedo, Height-derived Normal, packed ORM) for terrain micro-relief and crevice AO.
 */
export function createGroundTurfPBRMaps(
  scene: Scene,
  size: number,
  anisotropy: number
): PBRMapBundle {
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

      const macro = fastTileFbm(u, v, 6, 4, 1201);
      const clod = fastTileFbm(u, v, 20, 4, 1237);
      const pebble = fastTileNoise(u, v, 44, 1279);
      const rootMat = fastTileFbm(u * 1.4, v * 0.8, 14, 3, 1301);

      const pebblePop = pebble > 0.78 ? (pebble - 0.78) * 3.2 : 0;
      const h = 0.28 + macro * 0.25 + clod * 0.28 + pebblePop * 0.26 + rootMat * 0.12;
      height[idx] = h;

      // Rich organic soil/turf undertone (multiplied with biome terrain albedo & vertex colors)
      const dirtPatch = smoothstep(0.36, 0.72, macro);
      const tone = 0.62 + clod * 0.24 + pebblePop * 0.16;
      const r = clamp01(lerp(tone * 0.82, tone * 0.98, dirtPatch));
      const g = clamp01(lerp(tone * 0.96, tone * 0.86, dirtPatch));
      const b = clamp01(lerp(tone * 0.66, tone * 0.68, dirtPatch));

      albedo[p4] = Math.round(r * 255);
      albedo[p4 + 1] = Math.round(g * 255);
      albedo[p4 + 2] = Math.round(b * 255);
      albedo[p4 + 3] = 255;

      const ao = clamp01(0.38 + clod * 0.48 + pebblePop * 0.14);
      const rough = clamp01(0.76 + (1.0 - clod) * 0.18 - pebblePop * 0.22);
      orm[p4] = Math.round(ao * 255);
      orm[p4 + 1] = Math.round(rough * 255);
      orm[p4 + 2] = 6;
      orm[p4 + 3] = 255;
    }
  }

  return finalizeBundle('pbr-ground-turf', size, albedo, height, orm, 2.5, scene, anisotropy);
}

