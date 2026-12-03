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
import { RoadProceduralTexture } from '@babylonjs/procedural-textures/road/roadProceduralTexture';
import { WoodProceduralTexture } from '@babylonjs/procedural-textures/wood/woodProceduralTexture';
import type { WorldQualityTier } from '../../types';
import type { BiomeKind } from '../../world/WorldState';

export function resolveProceduralTextureSize(
  qualityTier: WorldQualityTier,
  isSoftwareRenderer: boolean
): 256 | 512 {
  if (isSoftwareRenderer || qualityTier === 'low') return 256;
  return 512;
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
  private size: 256 | 512;
  private anisotropy: number;

  constructor(
    scene: Scene,
    qualityTier: WorldQualityTier = 'medium',
    isSoftwareRenderer = false,
    anisotropy = 4
  ) {
    this.scene = scene;
    this.size = resolveProceduralTextureSize(qualityTier, isSoftwareRenderer);
    this.anisotropy = anisotropy;
  }

  private getOrCreate<T extends Texture>(key: string, create: () => T): T {
    const existing = this.cache.get(key);
    if (existing) return existing as T;
    const tex = create();
    this.cache.set(key, tex);
    return tex;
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

      // Snow / glacial terrain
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

  public getBarkTextures(): { albedoTex: Texture; bumpTex: Texture } {
    const albedoTex = this.getOrCreate('nature-bark-albedo', () => {
      const w = new WoodProceduralTexture(
        'proc-bark-albedo',
        Math.min(256, this.size),
        this.scene,
        undefined,
        true
      );
      w.woodColor = new Color3(0.68, 0.62, 0.56);
      w.ampScale = 85;
      return configureCachedTexture(w, 2.2, 3.0, this.anisotropy);
    });

    const bumpTex = this.getOrCreate('nature-bark-bump', () => {
      const n = new NormalMapProceduralTexture(
        'proc-bark-bump',
        Math.min(256, this.size),
        this.scene,
        undefined,
        true
      );
      n.baseTexture = albedoTex;
      return configureCachedTexture(n, 2.2, 3.0, this.anisotropy);
    });

    return { albedoTex, bumpTex };
  }

  public getFoliageTextures(): { albedoTex: Texture; bumpTex: Texture } {
    const albedoTex = this.getOrCreate('nature-foliage-albedo', () => {
      const g = new GrassProceduralTexture(
        'proc-foliage-albedo',
        Math.min(256, this.size),
        this.scene,
        undefined,
        true
      );
      // Monochrome neutral base multiplied by PBRMaterial.albedoColor seasonal tints
      g.grassColors = [
        new Color3(0.76, 0.78, 0.74),
        new Color3(0.92, 0.94, 0.89),
        new Color3(0.64, 0.66, 0.62),
      ];
      g.groundColor = new Color3(0.45, 0.47, 0.43);
      return configureCachedTexture(g, 2.5, 2.5, this.anisotropy);
    });

    const bumpTex = this.getOrCreate('nature-foliage-bump', () => {
      const n = new NormalMapProceduralTexture(
        'proc-foliage-bump',
        Math.min(256, this.size),
        this.scene,
        undefined,
        true
      );
      n.baseTexture = albedoTex;
      return configureCachedTexture(n, 2.5, 2.5, this.anisotropy);
    });

    return { albedoTex, bumpTex };
  }

  public getStoneTextures(): { albedoTex: Texture; bumpTex: Texture } {
    const albedoTex = this.getOrCreate('nature-stone-albedo', () => {
      const c = new CloudProceduralTexture(
        'proc-stone-albedo',
        Math.min(256, this.size),
        this.scene,
        undefined,
        true
      );
      c.skyColor = new Color4(0.84, 0.84, 0.83, 1.0);
      c.cloudColor = new Color4(0.96, 0.95, 0.94, 1.0);
      c.amplitude = 0.48;
      c.numOctaves = 4;
      return configureCachedTexture(c, 1.0, 1.0, this.anisotropy);
    });

    const bumpTex = this.getOrCreate('nature-stone-bump', () => {
      const n = new NormalMapProceduralTexture(
        'proc-stone-bump',
        Math.min(256, this.size),
        this.scene,
        undefined,
        true
      );
      n.baseTexture = albedoTex;
      return configureCachedTexture(n, 1.0, 1.0, this.anisotropy);
    });

    return { albedoTex, bumpTex };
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
    return this.getOrCreate('cover-concrete-albedo', () => {
      const r = new RoadProceduralTexture(
        'proc-concrete-albedo',
        this.size,
        this.scene,
        undefined,
        true
      );
      r.roadColor = new Color3(0.64, 0.65, 0.63);
      return configureCachedTexture(r, 2, 2, this.anisotropy);
    });
  }

  public getArmorTexture(): Texture {
    return this.getOrCreate('tank-armor-bump', () => {
      const base = this.getOrCreate('tank-armor-grain', () => {
        const r = new RoadProceduralTexture(
          'proc-armor-grain',
          Math.min(256, this.size),
          this.scene,
          undefined,
          true
        );
        r.roadColor = new Color3(0.42, 0.44, 0.48);
        return configureCachedTexture(r, 2, 2, this.anisotropy);
      });
      const n = new NormalMapProceduralTexture(
        'proc-armor-nrm',
        Math.min(256, this.size),
        this.scene,
        undefined,
        true
      );
      n.baseTexture = base;
      return configureCachedTexture(n, 2, 2, this.anisotropy);
    });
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
    return this.getOrCreate('cover-crate-wood', () => {
      const w = new WoodProceduralTexture(
        'proc-crate-wood',
        Math.min(256, this.size),
        this.scene,
        undefined,
        true
      );
      w.woodColor = new Color3(0.46, 0.37, 0.25);
      w.ampScale = 55;
      return configureCachedTexture(w, 1.5, 1.5, this.anisotropy);
    });
  }

  public setAnisotropy(anisotropy: number): void {
    this.anisotropy = anisotropy;
    for (const tex of this.cache.values()) {
      tex.anisotropicFilteringLevel = anisotropy;
    }
  }

  public getCachedTextureCount(): number {
    return this.cache.size;
  }

  public dispose(): void {
    for (const tex of this.cache.values()) {
      tex.dispose();
    }
    this.cache.clear();
  }
}
