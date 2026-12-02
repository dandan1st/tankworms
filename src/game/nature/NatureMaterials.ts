import {
  Color3,
  DynamicTexture,
  PBRMaterial,
  Scene,
  Texture,
} from '@babylonjs/core';
import type { VegetationReactionState } from '../environment/VegetationReactions';
import type { BiomeKind, RgbTuple, WorldWeatherState } from '../world/WorldState';

export interface SeasonalNaturePalette {
  coniferFoliage: RgbTuple;
  deciduousFoliage: RgbTuple;
  shrubFoliage: RgbTuple;
  grassBase: RgbTuple;
  grassTip: RgbTuple;
  bark: RgbTuple;
  stone: RgbTuple;
  snowCap: RgbTuple;
  barkRoughness: number;
  foliageRoughness: number;
  stoneRoughness: number;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function lerp3(a: RgbTuple, b: RgbTuple, t: number): RgbTuple {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

/**
 * Pure seasonal & weather palette solver for procedural vegetation and stones.
 */
export function computeSeasonalNaturePalette(
  biome: BiomeKind,
  weather: WorldWeatherState,
  reaction?: VegetationReactionState
): SeasonalNaturePalette {
  const wet = clamp01(reaction ? reaction.foliageWetness : weather.groundWetness);
  const snow = clamp01(reaction ? reaction.branchSnowLoad : weather.snowCoverage);

  // Base biome tones
  let conifer: RgbTuple =
    biome === 'snow'
      ? [0.14, 0.27, 0.22]
      : biome === 'sand'
        ? [0.24, 0.34, 0.19]
        : [0.13, 0.29, 0.17];

  let deciduous: RgbTuple =
    biome === 'sand'
      ? [0.34, 0.42, 0.22]
      : biome === 'snow'
        ? [0.24, 0.34, 0.28]
        : [0.2, 0.43, 0.19];

  let shrub: RgbTuple =
    biome === 'sand'
      ? [0.42, 0.44, 0.26]
      : biome === 'snow'
        ? [0.21, 0.32, 0.26]
        : [0.22, 0.44, 0.21];

  let grassBase: RgbTuple =
    biome === 'sand'
      ? [0.45, 0.39, 0.24]
      : biome === 'snow'
        ? [0.34, 0.41, 0.38]
        : [0.17, 0.34, 0.15];

  let grassTip: RgbTuple =
    biome === 'sand'
      ? [0.68, 0.58, 0.35]
      : biome === 'snow'
        ? [0.56, 0.64, 0.68]
        : [0.34, 0.58, 0.24];

  let bark: RgbTuple =
    biome === 'sand'
      ? [0.4, 0.32, 0.24]
      : biome === 'snow'
        ? [0.24, 0.22, 0.21]
        : [0.3, 0.22, 0.16];

  let stone: RgbTuple =
    biome === 'sand'
      ? [0.74, 0.56, 0.39]
      : biome === 'snow'
        ? [0.54, 0.6, 0.68]
        : [0.48, 0.5, 0.48];

  // Seasonal shifts controlled by WorldWeatherState preset + temperature/snow
  if (weather.preset === 'spring') {
    deciduous = lerp3(deciduous, [0.28, 0.56, 0.24], 0.65);
    shrub = lerp3(shrub, [0.3, 0.54, 0.25], 0.55);
    grassTip = lerp3(grassTip, [0.44, 0.68, 0.28], 0.6);
  } else if (weather.preset === 'autumn') {
    deciduous = [0.68, 0.36, 0.14];
    shrub = [0.56, 0.38, 0.18];
    grassBase = [0.34, 0.31, 0.16];
    grassTip = [0.64, 0.5, 0.24];
    conifer = lerp3(conifer, [0.14, 0.25, 0.16], 0.4);
  } else if (weather.preset === 'scorched' || weather.preset === 'sandstorm') {
    deciduous = lerp3(deciduous, [0.44, 0.43, 0.24], 0.6);
    shrub = lerp3(shrub, [0.48, 0.44, 0.27], 0.5);
    grassBase = lerp3(grassBase, [0.46, 0.38, 0.22], 0.7);
    grassTip = lerp3(grassTip, [0.72, 0.58, 0.34], 0.7);
  } else if (weather.preset === 'winter' || weather.preset === 'snowy') {
    deciduous = lerp3(deciduous, [0.38, 0.36, 0.32], 0.55);
    shrub = lerp3(shrub, [0.28, 0.35, 0.33], 0.45);
  }

  // Continuous seasonal & drought blending when VegetationReactionState is active
  if (reaction) {
    if (reaction.springRegrowth > 0.05) {
      const sp = reaction.springRegrowth;
      deciduous = lerp3(deciduous, [0.28, 0.56, 0.24], sp * 0.55);
      shrub = lerp3(shrub, [0.3, 0.54, 0.25], sp * 0.45);
      grassTip = lerp3(grassTip, [0.44, 0.68, 0.28], sp * 0.5);
    }
    if (reaction.autumnProgress > 0.05) {
      const au = reaction.autumnProgress;
      deciduous = lerp3(deciduous, [0.68, 0.36, 0.14], au * 0.88);
      shrub = lerp3(shrub, [0.56, 0.38, 0.18], au * 0.78);
      grassBase = lerp3(grassBase, [0.34, 0.31, 0.16], au * 0.72);
      grassTip = lerp3(grassTip, [0.64, 0.5, 0.24], au * 0.75);
    }
    if (reaction.soilDryness > 0.1 && biome !== 'snow') {
      const dr = reaction.soilDryness;
      grassBase = lerp3(grassBase, [0.46, 0.38, 0.22], dr * 0.65);
      grassTip = lerp3(grassTip, [0.72, 0.58, 0.34], dr * 0.7);
      shrub = lerp3(shrub, [0.48, 0.44, 0.27], dr * 0.42);
    }
    if (reaction.winterDormancy > 0.05) {
      const wi = reaction.winterDormancy;
      deciduous = lerp3(deciduous, [0.38, 0.36, 0.32], wi * 0.52);
    }
  }

  // Snow frosting across vegetation & stones
  if (snow > 0.05) {
    conifer = lerp3(conifer, [0.36, 0.48, 0.48], snow * 0.42);
    deciduous = lerp3(deciduous, [0.58, 0.66, 0.72], snow * 0.52);
    shrub = lerp3(shrub, [0.56, 0.65, 0.71], snow * 0.58);
    grassBase = lerp3(grassBase, [0.55, 0.62, 0.68], snow * 0.48);
    grassTip = lerp3(grassTip, [0.84, 0.9, 0.96], snow * 0.76);
    stone = lerp3(stone, [0.78, 0.84, 0.9], snow * 0.55);
  }

  // Wetness darkens foliage, bark & stone slightly and lowers roughness for realistic rain sheen
  if (wet > 0.05) {
    const leafWet = 1 - wet * 0.16;
    conifer = [conifer[0] * leafWet, conifer[1] * leafWet, conifer[2] * leafWet];
    deciduous = [deciduous[0] * leafWet, deciduous[1] * leafWet, deciduous[2] * leafWet];
    const barkWet = 1 - wet * 0.26;
    bark = [bark[0] * barkWet, bark[1] * barkWet, bark[2] * barkWet];
    const stoneWet = 1 - wet * 0.2;
    stone = [stone[0] * stoneWet, stone[1] * stoneWet, stone[2] * stoneWet];
  }

  return {
    coniferFoliage: conifer,
    deciduousFoliage: deciduous,
    shrubFoliage: shrub,
    grassBase,
    grassTip,
    bark,
    stone,
    snowCap: [0.88, 0.93, 0.98],
    barkRoughness: Math.max(0.46, 0.92 - wet * 0.38),
    foliageRoughness: Math.max(0.42, 0.84 - wet * 0.34),
    stoneRoughness: Math.max(0.38, 0.88 - wet * 0.42),
  };
}

function createBarkTexture(scene: Scene, anisotropy = 8): DynamicTexture {
  const size = 256;
  const tex = new DynamicTexture(
    'nature-bark-tex',
    { width: size, height: size },
    scene,
    true,
    Texture.TRILINEAR_SAMPLINGMODE
  );
  tex.wrapU = Texture.WRAP_ADDRESSMODE;
  tex.wrapV = Texture.WRAP_ADDRESSMODE;
  tex.anisotropicFilteringLevel = anisotropy;
  const ctx = tex.getContext();
  ctx.fillStyle = '#c8c8c8';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 128; i++) {
    const x = (i * 23) % size;
    const w = 1 + (i % 3);
    ctx.fillStyle = i % 2 === 0 ? 'rgba(65, 58, 52, 0.38)' : 'rgba(235, 228, 218, 0.25)';
    ctx.fillRect(x, 0, w, size);
  }
  for (let i = 0; i < 180; i++) {
    const x = (i * 41) % size;
    const y = (i * 67) % size;
    ctx.fillStyle = 'rgba(40, 34, 28, 0.3)';
    ctx.fillRect(x, y, 2, 12 + (i % 16));
  }
  tex.update();
  return tex;
}

function createFoliageDetailTexture(scene: Scene, anisotropy = 8): DynamicTexture {
  const size = 256;
  const tex = new DynamicTexture(
    'nature-foliage-tex',
    { width: size, height: size },
    scene,
    true,
    Texture.TRILINEAR_SAMPLINGMODE
  );
  tex.wrapU = Texture.WRAP_ADDRESSMODE;
  tex.wrapV = Texture.WRAP_ADDRESSMODE;
  tex.anisotropicFilteringLevel = anisotropy;
  const ctx = tex.getContext();
  ctx.fillStyle = '#d4d4d4';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 420; i++) {
    const x = (i * 53 + (i % 7) * 9) % size;
    const y = (i * 89 + (i % 5) * 11) % size;
    const r = 3 + (i % 7);
    ctx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.22)' : 'rgba(30,45,25,0.22)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  tex.update();
  return tex;
}

function createStoneDetailTexture(scene: Scene, anisotropy = 8): DynamicTexture {
  const size = 256;
  const tex = new DynamicTexture(
    'nature-stone-tex',
    { width: size, height: size },
    scene,
    true,
    Texture.TRILINEAR_SAMPLINGMODE
  );
  tex.wrapU = Texture.WRAP_ADDRESSMODE;
  tex.wrapV = Texture.WRAP_ADDRESSMODE;
  tex.anisotropicFilteringLevel = anisotropy;
  const ctx = tex.getContext();
  ctx.fillStyle = '#cfcfcf';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 320; i++) {
    const x = (i * 37) % size;
    const y = (i * 79) % size;
    const w = 5 + (i % 18);
    const h = 2 + (i % 8);
    ctx.fillStyle = i % 2 === 0 ? 'rgba(60, 58, 55, 0.18)' : 'rgba(245, 242, 236, 0.16)';
    ctx.fillRect(x, y, w, h);
  }
  tex.update();
  return tex;
}

export class NatureMaterials {
  public readonly barkMat: PBRMaterial;
  public readonly coniferMat: PBRMaterial;
  public readonly deciduousMat: PBRMaterial;
  public readonly shrubMat: PBRMaterial;
  public readonly stoneMat: PBRMaterial;
  public readonly snowMat: PBRMaterial;
  public readonly grassMat: PBRMaterial;

  private barkTex: DynamicTexture;
  private foliageTex: DynamicTexture;
  private stoneTex: DynamicTexture;

  constructor(scene: Scene, biome: BiomeKind, weather: WorldWeatherState, anisotropy = 8) {
    this.barkTex = createBarkTexture(scene, anisotropy);
    this.foliageTex = createFoliageDetailTexture(scene, anisotropy);
    this.stoneTex = createStoneDetailTexture(scene, anisotropy);

    this.barkMat = new PBRMaterial('nature-bark-pbr', scene);
    this.barkMat.albedoTexture = this.barkTex;
    this.barkMat.metallic = 0.02;

    this.coniferMat = new PBRMaterial('nature-conifer-pbr', scene);
    this.coniferMat.albedoTexture = this.foliageTex;
    this.coniferMat.metallic = 0.02;

    this.deciduousMat = new PBRMaterial('nature-deciduous-pbr', scene);
    this.deciduousMat.albedoTexture = this.foliageTex;
    this.deciduousMat.metallic = 0.02;

    this.shrubMat = new PBRMaterial('nature-shrub-pbr', scene);
    this.shrubMat.albedoTexture = this.foliageTex;
    this.shrubMat.metallic = 0.02;

    this.stoneMat = new PBRMaterial('nature-stone-pbr', scene);
    this.stoneMat.albedoTexture = this.stoneTex;
    this.stoneMat.metallic = 0.06;

    this.snowMat = new PBRMaterial('nature-snow-pbr', scene);
    this.snowMat.albedoColor = new Color3(0.88, 0.93, 0.98);
    this.snowMat.roughness = 0.64;
    this.snowMat.metallic = 0.02;

    this.grassMat = new PBRMaterial('nature-grass-pbr', scene);
    this.grassMat.metallic = 0.01;
    this.grassMat.roughness = 0.88;
    this.grassMat.backFaceCulling = false;

    this.applyWeather(biome, weather);
  }

  public applyWeather(
    biome: BiomeKind,
    weather: WorldWeatherState,
    reaction?: VegetationReactionState
  ): SeasonalNaturePalette {
    const p = computeSeasonalNaturePalette(biome, weather, reaction);
    const wet = clamp01(reaction ? reaction.foliageWetness : weather.groundWetness);

    this.barkMat.albedoColor = new Color3(p.bark[0], p.bark[1], p.bark[2]);
    this.barkMat.roughness = p.barkRoughness;

    this.coniferMat.albedoColor = new Color3(
      p.coniferFoliage[0],
      p.coniferFoliage[1],
      p.coniferFoliage[2]
    );
    this.coniferMat.roughness = p.foliageRoughness;

    this.deciduousMat.albedoColor = new Color3(
      p.deciduousFoliage[0],
      p.deciduousFoliage[1],
      p.deciduousFoliage[2]
    );
    this.deciduousMat.roughness = p.foliageRoughness;

    this.shrubMat.albedoColor = new Color3(
      p.shrubFoliage[0],
      p.shrubFoliage[1],
      p.shrubFoliage[2]
    );
    this.shrubMat.roughness = p.foliageRoughness;

    this.stoneMat.albedoColor = new Color3(p.stone[0], p.stone[1], p.stone[2]);
    this.stoneMat.roughness = p.stoneRoughness;

    this.grassMat.albedoColor = new Color3(p.grassTip[0], p.grassTip[1], p.grassTip[2]);
    this.grassMat.roughness = Math.max(0.42, 0.9 - wet * 0.4);

    return p;
  }

  public applyQualityConfig(anisotropy: number): void {
    this.barkTex.anisotropicFilteringLevel = anisotropy;
    this.foliageTex.anisotropicFilteringLevel = anisotropy;
    this.stoneTex.anisotropicFilteringLevel = anisotropy;
  }

  public dispose(): void {
    this.barkMat.dispose();
    this.coniferMat.dispose();
    this.deciduousMat.dispose();
    this.shrubMat.dispose();
    this.stoneMat.dispose();
    this.snowMat.dispose();
    this.grassMat.dispose();
    this.barkTex.dispose();
    this.foliageTex.dispose();
    this.stoneTex.dispose();
  }
}
