import {
  Color3,
  Color4,
  RenderTargetTexture,
  Scene,
  Texture,
} from '@babylonjs/core';
import { CloudProceduralTexture } from '@babylonjs/procedural-textures/cloud/cloudProceduralTexture';
import { GrassProceduralTexture } from '@babylonjs/procedural-textures/grass/grassProceduralTexture';
import { NormalMapProceduralTexture } from '@babylonjs/procedural-textures/normalMap/normalMapProceduralTexture';
import { PerlinNoiseProceduralTexture } from '@babylonjs/procedural-textures/perlinNoise/perlinNoiseProceduralTexture';
import type { WorldQualityTier } from '../../types';
import type { BiomeKind } from '../../world/WorldState';
import {
  createArmorSteelPBRMaps,
  createBarkPBRMaps,
  createBurlapPBRMaps,
  createConcretePBRMaps,
  createFoliageCardPBRMaps,
  createFoliageVolumePBRMaps,
  createGroundTurfPBRMaps,
  createHeroGrassAtlasPBRMaps,
  createStonePBRMaps,
  createTankTrackPBRMaps,
  createWoodCratePBRMaps,
  type PBRMapBundle,
} from './ProceduralPBRTextures';

export function resolveProceduralTextureSize(
  qualityTier: WorldQualityTier,
  isSoftwareRenderer: boolean
): 256 | 512 {
  if (isSoftwareRenderer || qualityTier === 'low') return 256;
  return 512;
}

export function resolveHeroTextureSize(
  qualityTier: WorldQualityTier,
  isSoftwareRenderer: boolean
): 512 | 1024 | 2048 {
  if (isSoftwareRenderer || qualityTier === 'low') return 512;
  if (qualityTier === 'ultra') return 2048;
  return 1024;
}

function configureCachedTexture<T extends Texture>(
  tex: T,
  uScale: number,
  vScale: number,
  anisotropy: number
): T {
  tex.wrapU = Texture.WRAP_ADDRESSMODE;
  tex.wrapV = Texture.WRAP_ADDRESSMODE;
  tex.uScale = uScale;
  tex.vScale = vScale;
  tex.anisotropicFilteringLevel = anisotropy;
  if ('refreshRate' in tex) {
    (tex as unknown as RenderTargetTexture).refreshRate =
      RenderTargetTexture.REFRESHRATE_RENDER_ONCE;
  }
  return tex;
}

export class ProceduralTextureFactory {
  private scene: Scene;
  private cache = new Map<string, Texture>();
  private bundleCache = new Map<string, PBRMapBundle>();
  private size: 256 | 512;
  private pbrMapSize: 128 | 256;
  private heroPbrMapSize: 512 | 1024 | 2048;
  private anisotropy: number;

  constructor(
    scene: Scene,
    qualityTier: WorldQualityTier = 'medium',
    isSoftwareRenderer = false,
    anisotropy = 4
  ) {
    this.scene = scene;
    this.size = resolveProceduralTextureSize(qualityTier, isSoftwareRenderer);
    this.pbrMapSize = this.size === 512 ? 256 : 128;
    this.heroPbrMapSize = resolveHeroTextureSize(qualityTier, isSoftwareRenderer);
    this.anisotropy = anisotropy;
  }

  private getOrCreate<T extends Texture>(key: string, create: () => T): T {
    const existing = this.cache.get(key);
    if (existing) return existing as T;
    const tex = create();
    this.cache.set(key, tex);
    return tex;
  }

  private getOrCreateBundle(key: string, create: () => PBRMapBundle): PBRMapBundle {
    const existing = this.bundleCache.get(key);
    if (existing) return existing;
    const bundle = create();
    this.bundleCache.set(key, bundle);
    return bundle;
  }

  public getTerrainTextures(
    biome: BiomeKind,
    uScale = 1.0,
    vScale = 1.0
  ): { albedoTex: Texture; bumpTex: Texture } {
    const albedoTex = this.getOrCreate(`terrain-albedo-${biome}`, () => {
      if (biome === 'grass' || biome === 'coastal') {
        const g = new GrassProceduralTexture(
          `proc-terrain-${biome}`,
          this.size,
          this.scene,
          undefined,
          true
        );
        if (biome === 'coastal') {
          g.grassColors = [
            new Color3(0.32, 0.48, 0.34),
            new Color3(0.42, 0.56, 0.38),
            new Color3(0.56, 0.62, 0.44),
          ];
          g.groundColor = new Color3(0.24, 0.28, 0.22);
        } else {
          g.grassColors = [
            new Color3(0.25, 0.49, 0.2),
            new Color3(0.36, 0.6, 0.24),
            new Color3(0.46, 0.66, 0.28),
          ];
          g.groundColor = new Color3(0.24, 0.21, 0.14);
        }
        return configureCachedTexture(g, uScale, vScale, this.anisotropy);
      }

      if (biome === 'sand') {
        const c = new CloudProceduralTexture(
          'proc-terrain-sand',
          this.size,
          this.scene,
          undefined,
          true
        );
        c.skyColor = new Color4(0.84, 0.69, 0.46, 1.0);
        c.cloudColor = new Color4(0.71, 0.54, 0.33, 1.0);
        c.amplitude = 0.7;
        c.numOctaves = 5;
        return configureCachedTexture(c, uScale, vScale, this.anisotropy);
      }

      const c = new CloudProceduralTexture(
        'proc-terrain-snow',
        this.size,
        this.scene,
        undefined,
        true
      );
      c.skyColor = new Color4(0.84, 0.9, 0.96, 1.0);
      c.cloudColor = new Color4(0.96, 0.98, 1.0, 1.0);
      c.amplitude = 0.58;
      c.numOctaves = 4;
      return configureCachedTexture(c, uScale, vScale, this.anisotropy);
    });

    const bumpTex = this.getOrCreate(`terrain-bump-${biome}`, () => {
      const n = new NormalMapProceduralTexture(
        `proc-terrain-nrm-${biome}`,
        Math.min(256, this.size),
        this.scene,
        undefined,
        true
      );
      n.baseTexture = albedoTex;
      return configureCachedTexture(n, uScale, vScale, this.anisotropy);
    });

    return { albedoTex, bumpTex };
  }

  public getBarkPBRMaps(): PBRMapBundle {
    return this.getOrCreateBundle('pbr-bark', () => {
      const b = createBarkPBRMaps(this.scene, this.pbrMapSize, this.anisotropy);
      b.albedoTex.uScale = 2.0;
      b.albedoTex.vScale = 3.0;
      b.normalTex.uScale = 2.0;
      b.normalTex.vScale = 3.0;
      b.ormTex.uScale = 2.0;
      b.ormTex.vScale = 3.0;
      return b;
    });
  }

  public getFoliageVolumePBRMaps(): PBRMapBundle {
    return this.getOrCreateBundle('pbr-foliage-vol', () => {
      const b = createFoliageVolumePBRMaps(this.scene, this.pbrMapSize, this.anisotropy);
      b.albedoTex.uScale = 2.5;
      b.albedoTex.vScale = 2.5;
      b.normalTex.uScale = 2.5;
      b.normalTex.vScale = 2.5;
      b.ormTex.uScale = 2.5;
      b.ormTex.vScale = 2.5;
      return b;
    });
  }

  public getFoliageCardPBRMaps(): PBRMapBundle {
    return this.getOrCreateBundle('pbr-foliage-card', () =>
      createFoliageCardPBRMaps(this.scene, this.pbrMapSize, this.anisotropy)
    );
  }

  public getStonePBRMaps(): PBRMapBundle {
    return this.getOrCreateBundle('pbr-stone', () =>
      createStonePBRMaps(this.scene, this.pbrMapSize, this.anisotropy)
    );
  }

  public getConcretePBRMaps(): PBRMapBundle {
    return this.getOrCreateBundle('pbr-concrete', () => {
      const b = createConcretePBRMaps(this.scene, this.pbrMapSize, this.anisotropy);
      b.albedoTex.uScale = 1.8;
      b.albedoTex.vScale = 1.8;
      b.normalTex.uScale = 1.8;
      b.normalTex.vScale = 1.8;
      b.ormTex.uScale = 1.8;
      b.ormTex.vScale = 1.8;
      return b;
    });
  }

  public getBurlapPBRMaps(): PBRMapBundle {
    return this.getOrCreateBundle('pbr-burlap', () => {
      const b = createBurlapPBRMaps(this.scene, this.pbrMapSize, this.anisotropy);
      b.albedoTex.uScale = 2.4;
      b.albedoTex.vScale = 2.4;
      b.normalTex.uScale = 2.4;
      b.normalTex.vScale = 2.4;
      b.ormTex.uScale = 2.4;
      b.ormTex.vScale = 2.4;
      return b;
    });
  }

  public getWoodCratePBRMaps(): PBRMapBundle {
    return this.getOrCreateBundle('pbr-wood-crate', () =>
      createWoodCratePBRMaps(this.scene, this.pbrMapSize, this.anisotropy)
    );
  }

  public getArmorSteelPBRMaps(): PBRMapBundle {
    return this.getOrCreateBundle('pbr-armor-steel', () => {
      const b = createArmorSteelPBRMaps(this.scene, this.pbrMapSize, this.anisotropy);
      b.albedoTex.uScale = 2.0;
      b.albedoTex.vScale = 2.0;
      b.normalTex.uScale = 2.0;
      b.normalTex.vScale = 2.0;
      b.ormTex.uScale = 2.0;
      b.ormTex.vScale = 2.0;
      return b;
    });
  }

  public getTankTrackPBRMaps(): PBRMapBundle {
    return this.getOrCreateBundle('pbr-tank-track', () => {
      const b = createTankTrackPBRMaps(this.scene, this.pbrMapSize, this.anisotropy);
      b.albedoTex.uScale = 4.0;
      b.albedoTex.vScale = 1.0;
      b.normalTex.uScale = 4.0;
      b.normalTex.vScale = 1.0;
      b.ormTex.uScale = 4.0;
      b.ormTex.vScale = 1.0;
      return b;
    });
  }

  public getHeroGrassPBRMaps(): PBRMapBundle {
    return this.getOrCreateBundle('pbr-hero-grass-atlas', () =>
      createHeroGrassAtlasPBRMaps(this.scene, this.heroPbrMapSize, this.anisotropy)
    );
  }

  public getGroundTurfPBRMaps(): PBRMapBundle {
    return this.getOrCreateBundle('pbr-ground-turf', () =>
      createGroundTurfPBRMaps(this.scene, this.heroPbrMapSize, this.anisotropy)
    );
  }

  public getBarkTextures(): { albedoTex: Texture; bumpTex: Texture } {
    const b = this.getBarkPBRMaps();
    return { albedoTex: b.albedoTex, bumpTex: b.normalTex };
  }

  public getFoliageTextures(): { albedoTex: Texture; bumpTex: Texture } {
    const b = this.getFoliageVolumePBRMaps();
    return { albedoTex: b.albedoTex, bumpTex: b.normalTex };
  }

  public getStoneTextures(): { albedoTex: Texture; bumpTex: Texture } {
    const b = this.getStonePBRMaps();
    return { albedoTex: b.albedoTex, bumpTex: b.normalTex };
  }

  public getSnowDetailTextures(): { albedoTex: Texture; bumpTex: Texture } {
    const albedoTex = this.getOrCreate('nature-snow-albedo', () => {
      const c = new CloudProceduralTexture(
        'proc-snow-albedo',
        Math.min(256, this.size),
        this.scene,
        undefined,
        true
      );
      c.skyColor = new Color4(0.88, 0.93, 0.98, 1.0);
      c.cloudColor = new Color4(0.99, 1.0, 1.0, 1.0);
      c.amplitude = 0.55;
      c.numOctaves = 4;
      return configureCachedTexture(c, 2.0, 2.0, this.anisotropy);
    });

    const bumpTex = this.getOrCreate('nature-snow-bump', () => {
      const n = new NormalMapProceduralTexture(
        'proc-snow-bump',
        Math.min(256, this.size),
        this.scene,
        undefined,
        true
      );
      n.baseTexture = albedoTex;
      return configureCachedTexture(n, 2.0, 2.0, this.anisotropy);
    });

    return { albedoTex, bumpTex };
  }

  public getConcreteTexture(): Texture {
    return this.getConcretePBRMaps().albedoTex;
  }

  public getArmorTexture(): Texture {
    return this.getArmorSteelPBRMaps().normalTex;
  }

  public getWaterNormalTexture(): Texture {
    return this.getOrCreate('water-normal-proc', () => {
      const heightNoise = this.getOrCreate('water-wave-height', () => {
        const p = new PerlinNoiseProceduralTexture(
          'proc-water-height',
          Math.min(256, this.size),
          this.scene,
          undefined,
          true
        );
        p.timeScale = 0.0;
        p.translationSpeed = 0.0;
        return configureCachedTexture(p, 16, 10, this.anisotropy);
      });
      const n = new NormalMapProceduralTexture(
        'proc-water-nrm',
        Math.min(256, this.size),
        this.scene,
        undefined,
        true
      );
      n.baseTexture = heightNoise;
      return configureCachedTexture(n, 16, 10, this.anisotropy);
    });
  }

  public getWoodCrateTexture(): Texture {
    return this.getWoodCratePBRMaps().albedoTex;
  }

  public setAnisotropy(anisotropy: number): void {
    this.anisotropy = anisotropy;
    for (const tex of this.cache.values()) {
      tex.anisotropicFilteringLevel = anisotropy;
    }
    for (const bundle of this.bundleCache.values()) {
      bundle.albedoTex.anisotropicFilteringLevel = anisotropy;
      bundle.normalTex.anisotropicFilteringLevel = anisotropy;
      bundle.ormTex.anisotropicFilteringLevel = anisotropy;
    }
  }

  public getCachedTextureCount(): number {
    return this.cache.size + this.bundleCache.size * 3;
  }

  public dispose(): void {
    for (const tex of this.cache.values()) {
      tex.dispose();
    }
    this.cache.clear();
    for (const bundle of this.bundleCache.values()) {
      bundle.albedoTex.dispose();
      bundle.normalTex.dispose();
      bundle.ormTex.dispose();
    }
    this.bundleCache.clear();
  }
}
