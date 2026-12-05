import { Constants, RawTexture3D, Scene } from '@babylonjs/core';

export interface CinematicSkyNoiseBuffers {
  shape: Uint8Array;
  shapeSize: number;
  detail: Uint8Array;
  detailSize: number;
}

export interface CinematicSkyNoiseTextures {
  shapeTex: RawTexture3D;
  detailTex: RawTexture3D;
  dispose: () => void;
}

let cachedNoiseBuffers: CinematicSkyNoiseBuffers | null = null;

function ih(x: number, y: number, z: number, s: number): number {
  let h =
    (Math.imul(x, 374761393) +
      Math.imul(y, 668265263) +
      Math.imul(z, 1274126177) +
      Math.imul(s, 2147483629)) |
    0;
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  h ^= h >>> 16;
  h = Math.imul(h, 2246822519);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

function makeLattice(n: number): Float32Array {
  const a = new Float32Array(n * n * n);
  for (let z = 0; z < n; z++) {
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        a[(z * n + y) * n + x] = ih(x, y, z, n);
      }
    }
  }
  return a;
}

function makeWorleyPoints(c: number): Float32Array {
  const a = new Float32Array(c * c * c * 3);
  for (let i = 0; i < a.length; i++) {
    a[i] = ih(i, c, 7, 13);
  }
  return a;
}

function sampleVNoise(a: Float32Array, n: number, u: number, v: number, w: number): number {
  const x = u * n;
  const y = v * n;
  const z = w * n;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const tx = x - ix;
  const ty = y - iy;
  const tz = z - iz;
  const fx = tx * tx * tx * (tx * (tx * 6 - 15) + 10);
  const fy = ty * ty * ty * (ty * (ty * 6 - 15) + 10);
  const fz = tz * tz * tz * (tz * (tz * 6 - 15) + 10);
  const m = n - 1;

  const ix0 = ix & m;
  const ix1 = (ix + 1) & m;
  const iy0 = iy & m;
  const iy1 = (iy + 1) & m;
  const iz0 = iz & m;
  const iz1 = (iz + 1) & m;

  const r00 = (iz0 * n + iy0) * n;
  const r10 = (iz0 * n + iy1) * n;
  const r01 = (iz1 * n + iy0) * n;
  const r11 = (iz1 * n + iy1) * n;

  const c000 = a[r00 + ix0];
  const c100 = a[r00 + ix1];
  const c010 = a[r10 + ix0];
  const c110 = a[r10 + ix1];
  const c001 = a[r01 + ix0];
  const c101 = a[r01 + ix1];
  const c011 = a[r11 + ix0];
  const c111 = a[r11 + ix1];

  const x00 = c000 + (c100 - c000) * fx;
  const x10 = c010 + (c110 - c010) * fx;
  const x01 = c001 + (c101 - c001) * fx;
  const x11 = c011 + (c111 - c011) * fx;

  const y0 = x00 + (x10 - x00) * fy;
  const y1 = x01 + (x11 - x01) * fy;
  return y0 + (y1 - y0) * fz;
}

function sampleWorley(p: Float32Array, c: number, u: number, v: number, w: number): number {
  const x = u * c;
  const y = v * c;
  const z = w * c;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const m = c - 1;
  let d = 9;

  for (let k = -1; k <= 1; k++) {
    const cz = iz + k;
    const zBase = (cz & m) * c;
    const dzBase = cz - z;
    for (let j = -1; j <= 1; j++) {
      const cy = iy + j;
      const yzBase = (zBase + (cy & m)) * c;
      const dyBase = cy - y;
      for (let i = -1; i <= 1; i++) {
        const cx = ix + i;
        const o = (yzBase + (cx & m)) * 3;
        const dx = cx + p[o] - x;
        const dy = dyBase + p[o + 1];
        const dz = dzBase + p[o + 2];
        const q = dx * dx + dy * dy + dz * dz;
        if (q < d) d = q;
      }
    }
  }
  const dist = Math.sqrt(d);
  return 1 - (dist > 1 ? 1 : dist);
}

function toByte(v: number): number {
  if (v <= 0) return 0;
  if (v >= 1) return 255;
  return (v * 255 + 0.5) | 0;
}

/**
 * Generates (and caches per-session) tileable 3D Perlin-Worley (64^3) and Worley detail (32^3)
 * textures matching the Babylon Cinematic Sky model.
 */
export function getOrBuildCinematicSkyNoiseBuffers(): CinematicSkyNoiseBuffers {
  if (cachedNoiseBuffers) {
    return cachedNoiseBuffers;
  }

  const L4 = makeLattice(4);
  const L8 = makeLattice(8);
  const L16 = makeLattice(16);
  const L32 = makeLattice(32);
  const W4 = makeWorleyPoints(4);
  const W8 = makeWorleyPoints(8);
  const W16 = makeWorleyPoints(16);

  const S = 64;
  const shape = new Uint8Array(S * S * S * 4);
  for (let z = 0; z < S; z++) {
    const w = z / S;
    for (let y = 0; y < S; y++) {
      const v = y / S;
      for (let x = 0; x < S; x++) {
        const u = x / S;
        const o = ((z * S + y) * S + x) * 4;
        const p =
          sampleVNoise(L4, 4, u, v, w) * 0.5 +
          sampleVNoise(L8, 8, u, v, w) * 0.25 +
          sampleVNoise(L16, 16, u, v, w) * 0.15 +
          sampleVNoise(L32, 32, u, v, w) * 0.1;
        const w4 = sampleWorley(W4, 4, u, v, w);
        const w8 = sampleWorley(W8, 8, u, v, w);
        const w16 = sampleWorley(W16, 16, u, v, w);
        shape[o] = toByte(w4 + p * (1 - w4));
        shape[o + 1] = toByte(w4);
        shape[o + 2] = toByte(w8);
        shape[o + 3] = toByte(w16);
      }
    }
  }

  const D = 32;
  const detail = new Uint8Array(D * D * D * 4);
  for (let z = 0; z < D; z++) {
    const w = z / D;
    for (let y = 0; y < D; y++) {
      const v = y / D;
      for (let x = 0; x < D; x++) {
        const u = x / D;
        const o = ((z * D + y) * D + x) * 4;
        detail[o] = toByte(sampleWorley(W4, 4, u, v, w));
        detail[o + 1] = toByte(sampleWorley(W8, 8, u, v, w));
        detail[o + 2] = toByte(sampleWorley(W16, 16, u, v, w));
        detail[o + 3] = toByte(
          sampleVNoise(L8, 8, u, v, w) * 0.6 + sampleVNoise(L16, 16, u, v, w) * 0.4
        );
      }
    }
  }

  cachedNoiseBuffers = {
    shape,
    shapeSize: S,
    detail,
    detailSize: D,
  };
  return cachedNoiseBuffers;
}

export function createCinematicSkyNoiseTextures(scene: Scene): CinematicSkyNoiseTextures | null {
  const engine = scene.getEngine() as unknown as {
    _gl?: unknown;
    getClassName?: () => string;
  };
  if (engine.getClassName?.() === 'NullEngine' || engine._gl === undefined) {
    return null;
  }

  const buffers = getOrBuildCinematicSkyNoiseBuffers();
  const mk3 = (data: Uint8Array, n: number, name: string) => {
    const tex = new RawTexture3D(
      data,
      n,
      n,
      n,
      Constants.TEXTUREFORMAT_RGBA,
      scene,
      true,
      false,
      Constants.TEXTURE_TRILINEAR_SAMPLINGMODE,
      Constants.TEXTURETYPE_UNSIGNED_BYTE
    );
    tex.name = name;
    tex.wrapU = Constants.TEXTURE_WRAP_ADDRESSMODE;
    tex.wrapV = Constants.TEXTURE_WRAP_ADDRESSMODE;
    tex.wrapR = Constants.TEXTURE_WRAP_ADDRESSMODE;
    return tex;
  };

  const shapeTex = mk3(buffers.shape, buffers.shapeSize, 'cinematic-sky-shape-3d');
  const detailTex = mk3(buffers.detail, buffers.detailSize, 'cinematic-sky-detail-3d');

  return {
    shapeTex,
    detailTex,
    dispose: () => {
      shapeTex.dispose();
      detailTex.dispose();
    },
  };
}
