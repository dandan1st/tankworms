import { DynamicTexture, Scene, Texture } from '@babylonjs/core';
import type { TankLivery } from './types';

// Exact local generated PBR assets from Phase 1
export const ASSET_TEXTURES = {
  grass: '/src/assets/images/tex_terrain_grass_1796050805991.jpg',
  sand: '/src/assets/images/tex_terrain_sand_1796050807543.jpg',
  snow: '/src/assets/images/tex_terrain_snow_1796050806648.jpg',
  armor: '/src/assets/images/tex_armor_metal_1796050807520.jpg',
  concrete: '/src/assets/images/tex_concrete_bunker_1796050808173.jpg',
} as const;

export function createLoadedTexture(
  url: string,
  scene: Scene,
  uScale = 1,
  vScale = 1,
  anisotropy = 8
): Texture {
  const tex = new Texture(url, scene, false, true, Texture.TRILINEAR_SAMPLINGMODE);
  tex.wrapU = Texture.WRAP_ADDRESSMODE;
  tex.wrapV = Texture.WRAP_ADDRESSMODE;
  tex.uScale = uScale;
  tex.vScale = vScale;
  tex.anisotropicFilteringLevel = anisotropy;
  return tex;
}

export function createTankLiveryTexture(
  livery: TankLivery,
  scene: Scene,
  anisotropy = 8
): DynamicTexture {
  const size = 512;
  const dt = new DynamicTexture(
    `livery-${livery.id}-${Date.now()}`,
    size,
    scene,
    true,
    Texture.TRILINEAR_SAMPLINGMODE
  );
  const ctx = dt.getContext();

  // Base hull paint
  ctx.fillStyle = livery.primaryHex;
  ctx.fillRect(0, 0, size, size);

  if (livery.pattern === 'digital') {
    ctx.fillStyle = livery.secondaryHex;
    for (let i = 0; i < 65; i++) {
      const bx = ((i * 73) % 16) * 32;
      const by = ((i * 137) % 16) * 32;
      const bw = 32 * (1 + (i % 3));
      const bh = 32 * (1 + ((i >> 1) % 2));
      ctx.fillRect(bx, by, bw, bh);
    }
    ctx.fillStyle = livery.accentHex;
    ctx.globalAlpha = 0.28;
    for (let i = 0; i < 14; i++) {
      ctx.fillRect(((i * 97) % 16) * 32, ((i * 53) % 16) * 32, 32, 32);
    }
    ctx.globalAlpha = 1;
  } else if (livery.pattern === 'stripes') {
    ctx.fillStyle = livery.secondaryHex;
    for (let x = -size; x < size * 2; x += 68) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 34, 0);
      ctx.lineTo(x - 140, size);
      ctx.lineTo(x - 174, size);
      ctx.closePath();
      ctx.fill();
    }
  } else if (livery.pattern === 'arctic') {
    ctx.fillStyle = livery.secondaryHex;
    for (let i = 0; i < 36; i++) {
      const px = (i * 89) % size;
      const py = (i * 151) % size;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px + 54, py + 18);
      ctx.lineTo(px + 26, py + 58);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Tactical accent stripe + panel seams + rivets for crisp metallic armor read
  ctx.fillStyle = livery.accentHex;
  ctx.fillRect(0, size * 0.47, size, 12);

  ctx.strokeStyle = 'rgba(0,0,0,0.34)';
  ctx.lineWidth = 3;
  for (let p = 64; p < size; p += 128) {
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();
  }

  // Subtle grime & metallic wear speckles
  for (let i = 0; i < 420; i++) {
    const gx = (i * 193) % size;
    const gy = (i * 317) % size;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.09)';
    ctx.fillRect(gx, gy, 3, 2);
  }

  dt.update();
  dt.wrapU = Texture.WRAP_ADDRESSMODE;
  dt.wrapV = Texture.WRAP_ADDRESSMODE;
  dt.anisotropicFilteringLevel = anisotropy;
  return dt;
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
