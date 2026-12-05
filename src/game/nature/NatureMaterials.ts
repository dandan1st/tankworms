import { Color3, Material, PBRMaterial, Scene, Texture, Vector3, Vector4 } from '@babylonjs/core';
import { PBRCustomMaterial } from '@babylonjs/materials/custom/pbrCustomMaterial';
import type { VegetationReactionState } from '../environment/VegetationReactions';
import type { PBRMapBundle } from '../graphics/procedural/ProceduralPBRTextures';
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

function bindBundleToPBR(
  mat: PBRMaterial,
  bundle: PBRMapBundle,
  normalLevel: number,
  metallic: number
): void {
  mat.albedoTexture = bundle.albedoTex;
  mat.bumpTexture = bundle.normalTex;
  if (mat.bumpTexture) {
    mat.bumpTexture.level = normalLevel;
  }
  mat.metallicTexture = bundle.ormTex;
  mat.useRoughnessFromMetallicTextureGreen = true;
  mat.useMetallnessFromMetallicTextureBlue = true;
  mat.useAmbientOcclusionFromMetallicTextureRed = true;
  mat.useRoughnessFromMetallicTextureAlpha = false;
  mat.metallic = metallic;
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
      ? [0.46, 0.38, 0.29]
      : biome === 'snow'
        ? [0.3, 0.27, 0.25]
        : [0.36, 0.28, 0.21];

  let stone: RgbTuple =
    biome === 'sand'
      ? [0.78, 0.6, 0.42]
      : biome === 'snow'
        ? [0.58, 0.64, 0.72]
        : [0.52, 0.54, 0.52];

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
    barkRoughness: Math.max(0.46, 0.95 - wet * 0.38),
    foliageRoughness: Math.max(0.42, 0.88 - wet * 0.34),
    stoneRoughness: Math.max(0.38, 0.92 - wet * 0.42),
  };
}

/**
 * Builds a terrain PBRCustomMaterial (@babylonjs/materials) enhanced with multi-scale
 * world-space geological striations, soil/pebble variation, and wet shoreline darkening.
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
    mat.bumpTexture.level = 0.72;
  }
  mat.metallic = 0.04;
  mat.roughness = 0.88;

  const groundBundle = textureFactory.getGroundTurfPBRMaps();
  mat.metallicTexture = groundBundle.ormTex;
  mat.useRoughnessFromMetallicTextureGreen = true;
  mat.useMetallnessFromMetallicTextureBlue = true;
  mat.useAmbientOcclusionFromMetallicTextureRed = true;
  mat.useRoughnessFromMetallicTextureAlpha = false;
  mat.ambientTextureStrength = 0.85;

  const rockColor =
    biome === 'sand'
      ? new Color3(0.56, 0.41, 0.27)
      : biome === 'snow'
        ? new Color3(0.36, 0.42, 0.49)
        : new Color3(0.34, 0.33, 0.31);

  mat.AddUniform('uWaterLevel', 'float', waterLevel);
  mat.AddUniform('uCliffRockColor', 'vec3', rockColor);
  mat.AddUniform('uOccCameraPos', 'vec3', new Vector3(0, 20, -40));
  mat.AddUniform('uOccTarget0', 'vec4', new Vector4(0, 0, 0, 0));
  mat.AddUniform('uOccTarget1', 'vec4', new Vector4(0, 0, 0, 0));
  mat.AddUniform('uOccTarget2', 'vec4', new Vector4(0, 0, 0, 0));
  mat.AddUniform('uOccTarget3', 'vec4', new Vector4(0, 0, 0, 0));
  mat.AddUniform('uOccCutoutRadius', 'float', 11.5);
  mat.AddUniform('uContactObj0', 'vec4', new Vector4(0, -100, 0, 0));
  mat.AddUniform('uContactObj1', 'vec4', new Vector4(0, -100, 0, 0));
  mat.AddUniform('uContactObj2', 'vec4', new Vector4(0, -100, 0, 0));
  mat.AddUniform('uContactObj3', 'vec4', new Vector4(0, -100, 0, 0));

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
    float occBayer4x4(vec2 fragCoord) {
      vec2 p = mod(floor(fragCoord), 4.0);
      float x = p.x;
      float y = p.y;
      float idx = y * 4.0 + x;
      if (idx < 0.5) return 0.0625;
      if (idx < 1.5) return 0.5625;
      if (idx < 2.5) return 0.1875;
      if (idx < 3.5) return 0.6875;
      if (idx < 4.5) return 0.8125;
      if (idx < 5.5) return 0.3125;
      if (idx < 6.5) return 0.9375;
      if (idx < 7.5) return 0.4375;
      if (idx < 8.5) return 0.25;
      if (idx < 9.5) return 0.75;
      if (idx < 10.5) return 0.125;
      if (idx < 11.5) return 0.625;
      if (idx < 12.5) return 0.99;
      if (idx < 13.5) return 0.5;
      if (idx < 14.5) return 0.875;
      return 0.375;
    }
    float evalSightlineCutout(vec3 fragPos, vec3 camPos, vec4 targetInfo, float radiusScale) {
      if (targetInfo.w <= 0.01) return 0.0;
      vec3 seg = targetInfo.xyz - camPos;
      float segLenSq = dot(seg, seg);
      if (segLenSq < 9.0) return 0.0;
      float t = dot(fragPos - camPos, seg) / segLenSq;
      if (t <= 0.05 || t >= 0.94) return 0.0;
      vec3 closest = camPos + seg * t;
      float d = length(fragPos - closest);
      float r = radiusScale * mix(1.05, 0.55, t);
      if (d >= r) return 0.0;
      float edge = smoothstep(r, r * 0.28, d);
      return edge * targetInfo.w;
    }
    float evalContactShadow(vec3 fragPos, vec4 objInfo) {
      if (objInfo.w <= 0.01) return 0.0;
      float dy = objInfo.y - fragPos.y;
      if (dy < -1.2 || dy > 5.5) return 0.0;
      vec2 d = (fragPos.xz - objInfo.xz) / vec2(objInfo.w * 1.15, objInfo.w * 0.92);
      float dist = length(d);
      float radial = 1.0 - smoothstep(0.45, 1.35, dist);
      float heightFade = 1.0 - smoothstep(0.4, 4.8, max(0.0, dy));
      return radial * heightFade * 0.56;
    }
  `);

  mat.Fragment_Before_Lights(`
    float cutMask = 0.0;
    cutMask = max(cutMask, evalSightlineCutout(vPositionW, uOccCameraPos, uOccTarget0, uOccCutoutRadius));
    cutMask = max(cutMask, evalSightlineCutout(vPositionW, uOccCameraPos, uOccTarget1, uOccCutoutRadius));
    cutMask = max(cutMask, evalSightlineCutout(vPositionW, uOccCameraPos, uOccTarget2, uOccCutoutRadius));
    cutMask = max(cutMask, evalSightlineCutout(vPositionW, uOccCameraPos, uOccTarget3, uOccCutoutRadius));
    if (cutMask > 0.02) {
      if (cutMask * 0.86 > occBayer4x4(gl_FragCoord.xy)) {
        discard;
      }
      surfaceAlbedo = mix(surfaceAlbedo, vec3(0.42, 0.64, 0.82), smoothstep(0.05, 0.45, cutMask) * 0.24);
    }

    // Multi-scale noise-perturbed UV offset & mixed spatial frequencies to break terrain tiling
    float warpA = terrainMacroNoise(vPositionW.xz * 0.032);
    float warpB = terrainMacroNoise(vPositionW.xz * 0.032 + vec2(17.3, 9.1));
    vec2 warpedXZ = vPositionW.xz + vec2(warpA - 0.5, warpB - 0.5) * 4.2;
    float macro = terrainMacroNoise(warpedXZ * 0.068);
    float micro = terrainMacroNoise(warpedXZ * 0.34);
    float pebble = terrainMacroNoise(vPositionW.xz * 1.55);
    float macroMod = 0.83 + macro * 0.21 + micro * 0.09 + pebble * 0.06;
    surfaceAlbedo *= macroMod;

    // Triplanar-weighted sedimentary rock strata & crevices on steep slopes
    vec3 triW = abs(normalW);
    triW = triW / max(0.0001, triW.x + triW.y + triW.z);
    float sideNoiseX = terrainMacroNoise(vPositionW.yz * 0.35 + vec2(macro * 1.8));
    float sideNoiseZ = terrainMacroNoise(vPositionW.xy * 0.35 + vec2(macro * 1.8));
    float cliffDetail = sideNoiseX * triW.x + pebble * triW.y + sideNoiseZ * triW.z;

    float slopeMask = smoothstep(0.84, 0.54, clamp(normalW.y, 0.0, 1.0));
    float strata = 0.76 + 0.24 * sin(vPositionW.y * 2.6 + (vPositionW.x + vPositionW.z) * 0.16 + macro * 3.2);
    float fissure = smoothstep(0.32, 0.68, cliffDetail);
    surfaceAlbedo = mix(surfaceAlbedo, uCliffRockColor * strata * (0.82 + 0.24 * fissure), slopeMask * 0.72);

    // Subtle damp mineral band right along waterline
    float shoreBand = 1.0 - smoothstep(uWaterLevel - 0.25, uWaterLevel + 1.25, vPositionW.y);
    surfaceAlbedo *= mix(1.0, 0.66, shoreBand * 0.62);

    // Localized ground contact shadow beneath nearby heavy units
    float contactAO = 0.0;
    contactAO = max(contactAO, evalContactShadow(vPositionW, uContactObj0));
    contactAO = max(contactAO, evalContactShadow(vPositionW, uContactObj1));
    contactAO = max(contactAO, evalContactShadow(vPositionW, uContactObj2));
    contactAO = max(contactAO, evalContactShadow(vPositionW, uContactObj3));
    surfaceAlbedo *= (1.0 - contactAO);
  `);

  return mat;
}

export class NatureMaterials {
  public readonly barkMat: PBRMaterial;
  public readonly coniferMat: PBRMaterial;
  public readonly deciduousMat: PBRMaterial;
  public readonly coniferCardMat: PBRMaterial;
  public readonly deciduousCardMat: PBRMaterial;
  public readonly shrubMat: PBRMaterial;
  public readonly stoneMat: PBRMaterial;
  public readonly snowMat: PBRMaterial;
  public readonly grassMat: PBRMaterial;

  private ownsFactory: boolean;
  private textureFactory: ProceduralTextureFactory;
  private barkTex: Texture;
  private foliageTex: Texture;
  private foliageCardTex: Texture;
  private stoneTex: Texture;
  private grassTex: Texture;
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

    const barkBundle = this.textureFactory.getBarkPBRMaps();
    const foliageVolBundle = this.textureFactory.getFoliageVolumePBRMaps();
    const foliageCardBundle = this.textureFactory.getFoliageCardPBRMaps();
    const stoneBundle = this.textureFactory.getStonePBRMaps();
    const grassBundle = this.textureFactory.getHeroGrassPBRMaps();
    const snow = this.textureFactory.getSnowDetailTextures();

    this.barkTex = barkBundle.albedoTex;
    this.foliageTex = foliageVolBundle.albedoTex;
    this.foliageCardTex = foliageCardBundle.albedoTex;
    this.stoneTex = stoneBundle.albedoTex;
    this.grassTex = grassBundle.albedoTex;

    this.barkMat = new PBRMaterial('nature-bark-pbr', scene);
    bindBundleToPBR(this.barkMat, barkBundle, 0.88, 0.04);

    this.coniferMat = new PBRMaterial('nature-conifer-pbr', scene);
    bindBundleToPBR(this.coniferMat, foliageVolBundle, 0.45, 0.03);

    this.deciduousMat = new PBRMaterial('nature-deciduous-pbr', scene);
    bindBundleToPBR(this.deciduousMat, foliageVolBundle, 0.42, 0.03);

    this.coniferCardMat = new PBRMaterial('nature-conifer-card-pbr', scene);
    bindBundleToPBR(this.coniferCardMat, foliageCardBundle, 0.45, 0.02);
    this.coniferCardMat.transparencyMode = Material.MATERIAL_ALPHATEST;
    this.coniferCardMat.alphaCutOff = 0.38;
    this.coniferCardMat.backFaceCulling = false;
    this.coniferCardMat.useAlphaFromAlbedoTexture = true;

    this.deciduousCardMat = new PBRMaterial('nature-deciduous-card-pbr', scene);
    bindBundleToPBR(this.deciduousCardMat, foliageCardBundle, 0.45, 0.02);
    this.deciduousCardMat.transparencyMode = Material.MATERIAL_ALPHATEST;
    this.deciduousCardMat.alphaCutOff = 0.38;
    this.deciduousCardMat.backFaceCulling = false;
    this.deciduousCardMat.useAlphaFromAlbedoTexture = true;

    this.shrubMat = new PBRMaterial('nature-shrub-pbr', scene);
    bindBundleToPBR(this.shrubMat, foliageVolBundle, 0.4, 0.03);
    this.shrubMat.backFaceCulling = false;

    if (!isSoftwareRenderer) {
      for (const m of [
        this.coniferMat,
        this.deciduousMat,
        this.coniferCardMat,
        this.deciduousCardMat,
        this.shrubMat,
      ]) {
        m.subSurface.isTranslucencyEnabled = true;
        m.subSurface.translucencyIntensity = 0.28;
      }
    }

    this.stoneMat = new PBRMaterial('nature-stone-pbr', scene);
    bindBundleToPBR(this.stoneMat, stoneBundle, 0.88, 0.08);

    this.snowMat = new PBRMaterial('nature-snow-pbr', scene);
    this.snowMat.albedoTexture = snow.albedoTex;
    this.snowMat.bumpTexture = snow.bumpTex;
    this.snowMat.bumpTexture.level = 0.32;
    this.snowMat.albedoColor = new Color3(0.88, 0.93, 0.98);
    this.snowMat.roughness = 0.6;
    this.snowMat.metallic = 0.02;

    // Hero Grass PBRCustomMaterial: full 1024-2048px albedo + normal + ORM + SSS translucency + sheen + cuticle clearcoat + world noise anti-tiling
    const heroGrassMat = new PBRCustomMaterial('nature-grass-pbr', scene);
    bindBundleToPBR(heroGrassMat, grassBundle, 0.86, 0.01);
    heroGrassMat.albedoColor = new Color3(1.0, 1.0, 1.0);
    heroGrassMat.roughness = 0.64;
    heroGrassMat.ambientTextureStrength = 0.48;
    heroGrassMat.backFaceCulling = false;
    if (!isSoftwareRenderer) {
      heroGrassMat.subSurface.isTranslucencyEnabled = true;
      heroGrassMat.subSurface.translucencyIntensity = 0.44;
      heroGrassMat.subSurface.tintColor = new Color3(0.72, 0.92, 0.36);

      heroGrassMat.sheen.isEnabled = true;
      heroGrassMat.sheen.intensity = 0.34;
      heroGrassMat.sheen.roughness = 0.56;
      heroGrassMat.sheen.color = new Color3(0.86, 0.95, 0.76);

      heroGrassMat.clearCoat.isEnabled = true;
      heroGrassMat.clearCoat.intensity = 0.16;
      heroGrassMat.clearCoat.roughness = 0.24;
    }
    heroGrassMat.Fragment_Definitions(`
      float grassHash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float grassWorldNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        float a = grassHash(i);
        float b = grassHash(i + vec2(1.0, 0.0));
        float c = grassHash(i + vec2(0.0, 1.0));
        float d = grassHash(i + vec2(1.0, 1.0));
        return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
      }
    `);
    heroGrassMat.Fragment_Before_Lights(`
      // World-space multi-scale chlorophyll variation & moisture/dry mottling to eliminate clone look
      float macroField = grassWorldNoise(vPositionW.xz * 0.18);
      float microPatch = grassWorldNoise(vPositionW.xz * 1.45 + vec2(vPositionW.y * 0.6));
      vec3 dryTint = vec3(1.08, 0.96, 0.68);
      vec3 lushTint = vec3(0.88, 1.06, 0.84);
      surfaceAlbedo *= mix(lushTint, dryTint, smoothstep(0.32, 0.84, macroField) * 0.35);
      surfaceAlbedo *= 0.92 + microPatch * 0.16;
    `);
    this.grassMat = heroGrassMat;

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
    this.coniferCardMat.albedoColor.copyFrom(this.coniferMat.albedoColor);
    this.coniferCardMat.roughness = p.foliageRoughness;

    this.deciduousMat.albedoColor = new Color3(
      p.deciduousFoliage[0],
      p.deciduousFoliage[1],
      p.deciduousFoliage[2]
    );
    this.deciduousMat.roughness = p.foliageRoughness;
    this.deciduousCardMat.albedoColor.copyFrom(this.deciduousMat.albedoColor);
    this.deciduousCardMat.roughness = p.foliageRoughness;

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

    // Keep grassMat.albedoColor neutral white: GrassSystem supplies per-clump seasonal meadow colors via thinInstance color buffer (avoids squaring/darkening the albedo)
    this.grassMat.albedoColor = new Color3(1.0, 1.0, 1.0);
    this.grassMat.roughness = Math.max(0.36, 0.68 - wet * 0.32);
    if (!this.isSoftwareRenderer) {
      this.grassMat.clearCoat.isEnabled = true;
      this.grassMat.clearCoat.intensity = 0.14 + wet * 0.44;
      this.grassMat.clearCoat.roughness = Math.max(0.1, 0.25 - wet * 0.14);
      this.grassMat.sheen.isEnabled = true;
      this.grassMat.sheen.intensity = Math.max(0.16, 0.36 - wet * 0.18);
    }

    return p;
  }

  public applyQualityConfig(anisotropy: number, isSoftwareRenderer?: boolean): void {
    if (typeof isSoftwareRenderer === 'boolean') {
      this.isSoftwareRenderer = isSoftwareRenderer;
      for (const m of [
        this.coniferMat,
        this.deciduousMat,
        this.coniferCardMat,
        this.deciduousCardMat,
        this.shrubMat,
        this.grassMat,
      ]) {
        m.subSurface.isTranslucencyEnabled = !isSoftwareRenderer;
      }
      if (isSoftwareRenderer) {
        this.stoneMat.clearCoat.isEnabled = false;
        this.grassMat.clearCoat.isEnabled = false;
        this.grassMat.sheen.isEnabled = false;
      }
    }
    this.textureFactory.setAnisotropy(anisotropy);
    this.barkTex.anisotropicFilteringLevel = anisotropy;
    this.foliageTex.anisotropicFilteringLevel = anisotropy;
    this.foliageCardTex.anisotropicFilteringLevel = anisotropy;
    this.stoneTex.anisotropicFilteringLevel = anisotropy;
    this.grassTex.anisotropicFilteringLevel = anisotropy;
  }

  public dispose(): void {
    this.barkMat.dispose();
    this.coniferMat.dispose();
    this.deciduousMat.dispose();
    this.coniferCardMat.dispose();
    this.deciduousCardMat.dispose();
    this.shrubMat.dispose();
    this.stoneMat.dispose();
    this.snowMat.dispose();
    this.grassMat.dispose();
    if (this.ownsFactory) {
      this.textureFactory.dispose();
    }
  }
}
