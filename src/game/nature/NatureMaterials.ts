import { Color3, PBRMaterial, Scene, Texture } from '@babylonjs/core';
import { PBRCustomMaterial } from '@babylonjs/materials/custom/pbrCustomMaterial';
import type { VegetationReactionState } from '../environment/VegetationReactions';
import { ProceduralTextureFactory } from '../graphics/procedural/ProceduralTextureFactory';
import type { WorldQualityTier } from '../types';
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

  if (snow > 0.05) {
    conifer = lerp3(conifer, [0.36, 0.48, 0.48], snow * 0.42);
    deciduous = lerp3(deciduous, [0.58, 0.66, 0.72], snow * 0.52);
    shrub = lerp3(shrub, [0.56, 0.65, 0.71], snow * 0.58);
    grassBase = lerp3(grassBase, [0.55, 0.62, 0.68], snow * 0.48);
    grassTip = lerp3(grassTip, [0.84, 0.9, 0.96], snow * 0.76);
    stone = lerp3(stone, [0.78, 0.84, 0.9], snow * 0.55);
  }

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

/**
 * Builds a terrain PBRCustomMaterial (@babylonjs/materials) enhanced with procedural
 * world-space cliff striations, macro terrain color variation, and shoreline dampening,
 * while preserving vertex colors (scorch/wetness/snow), bump maps, clearCoat, and shadows.
 */
export function createTerrainPBRCustomMaterial(params: {
  scene: Scene;
  biome: BiomeKind;
  textureFactory: ProceduralTextureFactory;
  waterLevel: number;
  anisotropy?: number;
}): PBRMaterial {
  const { scene, biome, textureFactory, waterLevel, anisotropy = 8 } = params;
  const { albedoTex, bumpTex } = textureFactory.getTerrainTextures(biome, 1.0, 1.0);
  albedoTex.anisotropicFilteringLevel = anisotropy;
  bumpTex.anisotropicFilteringLevel = anisotropy;

  const mat = new PBRCustomMaterial('terrain-pbr-custom', scene);
  mat.albedoTexture = albedoTex;
  mat.bumpTexture = bumpTex;
  if (mat.bumpTexture) {
    mat.bumpTexture.level = 0.62;
  }
  mat.metallic = 0.04;
  mat.roughness = 0.88;

  const rockColor =
    biome === 'sand'
      ? new Color3(0.56, 0.41, 0.27)
      : biome === 'snow'
        ? new Color3(0.36, 0.42, 0.49)
        : new Color3(0.34, 0.33, 0.31);

  mat.AddUniform('uWaterLevel', 'float', waterLevel);
  mat.AddUniform('uCliffRockColor', 'vec3', rockColor);

  mat.Fragment_Definitions(`
    float terrainHash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
    }
    float terrainMacroNoise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      float a = terrainHash(i);
      float b = terrainHash(i + vec2(1.0, 0.0));
      float c = terrainHash(i + vec2(0.0, 1.0));
      float d = terrainHash(i + vec2(1.0, 1.0));
      return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
    }
  `);

  mat.Fragment_Before_Lights(`
    float macro = terrainMacroNoise(vPositionW.xz * 0.085);
    float micro = terrainMacroNoise(vPositionW.xz * 0.34);
    float macroMod = 0.90 + macro * 0.16 + micro * 0.06;
    surfaceAlbedo *= macroMod;

    // Geological strata striations on exposed cliff slopes
    float slopeMask = smoothstep(0.84, 0.56, clamp(normalW.y, 0.0, 1.0));
    float strata = 0.82 + 0.18 * sin(vPositionW.y * 2.4 + vPositionW.x * 0.22 + macro * 3.0);
    surfaceAlbedo = mix(surfaceAlbedo, uCliffRockColor * strata, slopeMask * 0.62);

    // Subtle damp mineral band right along waterline
    float shoreBand = 1.0 - smoothstep(uWaterLevel - 0.2, uWaterLevel + 1.15, vPositionW.y);
    surfaceAlbedo *= mix(1.0, 0.72, shoreBand * 0.55);
  `);

  return mat;
}

export class NatureMaterials {
  public readonly barkMat: PBRMaterial;
  public readonly coniferMat: PBRMaterial;
  public readonly deciduousMat: PBRMaterial;
  public readonly shrubMat: PBRMaterial;
  public readonly stoneMat: PBRMaterial;
  public readonly snowMat: PBRMaterial;
  public readonly grassMat: PBRMaterial;

  private ownsFactory: boolean;
  private textureFactory: ProceduralTextureFactory;
  private barkTex: Texture;
  private foliageTex: Texture;
  private stoneTex: Texture;
  private isSoftwareRenderer: boolean;

  constructor(
    scene: Scene,
    biome: BiomeKind,
    weather: WorldWeatherState,
    anisotropy = 4,
    textureFactory?: ProceduralTextureFactory,
    qualityTier: WorldQualityTier = 'medium',
    isSoftwareRenderer = false
  ) {
    this.isSoftwareRenderer = isSoftwareRenderer;
    this.ownsFactory = !textureFactory;
    this.textureFactory =
      textureFactory ??
      new ProceduralTextureFactory(scene, qualityTier, isSoftwareRenderer, anisotropy);

    const bark = this.textureFactory.getBarkTextures();
    const foliage = this.textureFactory.getFoliageTextures();
    const stone = this.textureFactory.getStoneTextures();
    const snow = this.textureFactory.getSnowDetailTextures();

    this.barkTex = bark.albedoTex;
    this.foliageTex = foliage.albedoTex;
    this.stoneTex = stone.albedoTex;

    this.barkMat = new PBRMaterial('nature-bark-pbr', scene);
    this.barkMat.albedoTexture = bark.albedoTex;
    this.barkMat.bumpTexture = bark.bumpTex;
    this.barkMat.bumpTexture.level = 0.7;
    this.barkMat.metallic = 0.02;

    this.coniferMat = new PBRMaterial('nature-conifer-pbr', scene);
    this.coniferMat.albedoTexture = foliage.albedoTex;
    this.coniferMat.bumpTexture = foliage.bumpTex;
    this.coniferMat.bumpTexture.level = 0.35;
    this.coniferMat.metallic = 0.02;

    this.deciduousMat = new PBRMaterial('nature-deciduous-pbr', scene);
    this.deciduousMat.albedoTexture = foliage.albedoTex;
    this.deciduousMat.bumpTexture = foliage.bumpTex;
    this.deciduousMat.bumpTexture.level = 0.32;
    this.deciduousMat.metallic = 0.02;

    this.shrubMat = new PBRMaterial('nature-shrub-pbr', scene);
    this.shrubMat.albedoTexture = foliage.albedoTex;
    this.shrubMat.bumpTexture = foliage.bumpTex;
    this.shrubMat.bumpTexture.level = 0.3;
    this.shrubMat.metallic = 0.02;

    if (!isSoftwareRenderer) {
      for (const m of [this.coniferMat, this.deciduousMat, this.shrubMat]) {
        m.subSurface.isTranslucencyEnabled = true;
        m.subSurface.translucencyIntensity = 0.24;
      }
    }

    this.stoneMat = new PBRMaterial('nature-stone-pbr', scene);
    this.stoneMat.albedoTexture = stone.albedoTex;
    this.stoneMat.bumpTexture = stone.bumpTex;
    this.stoneMat.bumpTexture.level = 0.72;
    this.stoneMat.metallic = 0.06;

    this.snowMat = new PBRMaterial('nature-snow-pbr', scene);
    this.snowMat.albedoTexture = snow.albedoTex;
    this.snowMat.bumpTexture = snow.bumpTex;
    this.snowMat.bumpTexture.level = 0.28;
    this.snowMat.albedoColor = new Color3(0.88, 0.93, 0.98);
    this.snowMat.roughness = 0.62;
    this.snowMat.metallic = 0.02;

    this.grassMat = new PBRMaterial('nature-grass-pbr', scene);
    this.grassMat.metallic = 0.01;
    this.grassMat.roughness = 0.86;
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
    if (!this.isSoftwareRenderer) {
      this.stoneMat.clearCoat.isEnabled = wet > 0.18;
      this.stoneMat.clearCoat.intensity = wet * 0.45;
      this.stoneMat.clearCoat.roughness = 0.18;
    }

    this.grassMat.albedoColor = new Color3(p.grassTip[0], p.grassTip[1], p.grassTip[2]);
    this.grassMat.roughness = Math.max(0.42, 0.88 - wet * 0.4);

    return p;
  }

  public applyQualityConfig(anisotropy: number, isSoftwareRenderer?: boolean): void {
    if (typeof isSoftwareRenderer === 'boolean') {
      this.isSoftwareRenderer = isSoftwareRenderer;
      for (const m of [this.coniferMat, this.deciduousMat, this.shrubMat]) {
        m.subSurface.isTranslucencyEnabled = !isSoftwareRenderer;
      }
      if (isSoftwareRenderer) {
        this.stoneMat.clearCoat.isEnabled = false;
      }
    }
    this.textureFactory.setAnisotropy(anisotropy);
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
    if (this.ownsFactory) {
      this.textureFactory.dispose();
    }
  }
}
