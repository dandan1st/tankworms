import {
  Color3,
  DynamicTexture,
  Engine,
  PBRMaterial,
  Scene,
  ShaderMaterial,
} from '@babylonjs/core';
import { registerVFXShaders } from './VFXShaders';

export class VFXMaterials {
  private scene: Scene;

  public readonly firePuffTex: DynamicTexture;
  public readonly smokePuffTex: DynamicTexture;
  public readonly sparkStreakTex: DynamicTexture;
  public readonly dustPuffTex: DynamicTexture;
  public readonly emberDotTex: DynamicTexture;
  public readonly waterSprayTex: DynamicTexture;
  public readonly flashStarTex: DynamicTexture;

  private debrisMaterials = new Map<string, PBRMaterial>();
  private shockwaveRingMatIndex = 0;

  constructor(scene: Scene) {
    this.scene = scene;
    registerVFXShaders();

    this.firePuffTex = this.buildRadialNoiseSprite('vfx-fire-puff', 64, [
      [0.0, 'rgba(255, 250, 235, 1.0)'],
      [0.32, 'rgba(255, 215, 130, 0.88)'],
      [0.68, 'rgba(240, 120, 40, 0.38)'],
      [1.0, 'rgba(180, 50, 15, 0.0)'],
    ], 7);

    this.smokePuffTex = this.buildRadialNoiseSprite('vfx-smoke-puff', 64, [
      [0.0, 'rgba(255, 255, 255, 0.92)'],
      [0.45, 'rgba(235, 235, 238, 0.58)'],
      [0.78, 'rgba(210, 210, 215, 0.22)'],
      [1.0, 'rgba(180, 180, 185, 0.0)'],
    ], 11);

    this.dustPuffTex = this.buildRadialNoiseSprite('vfx-dust-puff', 64, [
      [0.0, 'rgba(255, 252, 244, 0.84)'],
      [0.45, 'rgba(245, 236, 220, 0.45)'],
      [0.8, 'rgba(230, 220, 204, 0.16)'],
      [1.0, 'rgba(220, 210, 195, 0.0)'],
    ], 9);

    this.sparkStreakTex = this.buildSparkStreakTexture('vfx-spark-streak', 64);
    this.emberDotTex = this.buildRadialNoiseSprite('vfx-ember-dot', 32, [
      [0.0, 'rgba(255, 255, 240, 1.0)'],
      [0.35, 'rgba(255, 190, 95, 0.92)'],
      [0.75, 'rgba(255, 85, 20, 0.35)'],
      [1.0, 'rgba(255, 40, 0, 0.0)'],
    ], 3);

    this.waterSprayTex = this.buildRadialNoiseSprite('vfx-water-spray', 64, [
      [0.0, 'rgba(255, 255, 255, 0.9)'],
      [0.45, 'rgba(225, 244, 255, 0.52)'],
      [0.8, 'rgba(190, 228, 252, 0.18)'],
      [1.0, 'rgba(170, 218, 248, 0.0)'],
    ], 8);

    this.flashStarTex = this.buildFlashStarTexture('vfx-flash-star', 64);
  }

  private buildRadialNoiseSprite(
    name: string,
    size: number,
    stops: Array<[number, string]>,
    lobes: number
  ): DynamicTexture {
    const tex = new DynamicTexture(name, size, this.scene, false);
    const ctx = tex.getContext();
    ctx.clearRect(0, 0, size, size);

    const half = size * 0.5;
    for (let i = 0; i < lobes; i++) {
      const ang = (i / lobes) * Math.PI * 2;
      const dist = i === 0 ? 0 : size * 0.14;
      const cx = half + Math.cos(ang) * dist;
      const cy = half + Math.sin(ang) * dist;
      const r = i === 0 ? size * 0.44 : size * 0.3;

      const grad = ctx.createRadialGradient(cx, cy, r * 0.06, cx, cy, r);
      for (const [offset, col] of stops) {
        grad.addColorStop(offset, col);
      }
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }

    tex.hasAlpha = true;
    tex.update();
    return tex;
  }

  private buildSparkStreakTexture(name: string, size: number): DynamicTexture {
    const tex = new DynamicTexture(name, size, this.scene, false);
    const ctx = tex.getContext();
    ctx.clearRect(0, 0, size, size);

    const half = size * 0.5;
    const grad = ctx.createRadialGradient(half, half, 1, half, half, half * 0.92);
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
    grad.addColorStop(0.28, 'rgba(255, 230, 150, 0.92)');
    grad.addColorStop(0.62, 'rgba(255, 130, 35, 0.45)');
    grad.addColorStop(1.0, 'rgba(255, 60, 0, 0.0)');

    ctx.save();
    ctx.translate(half, half);
    ctx.scale(1.0, 0.36);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, half * 0.92, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    tex.hasAlpha = true;
    tex.update();
    return tex;
  }

  private buildFlashStarTexture(name: string, size: number): DynamicTexture {
    const tex = new DynamicTexture(name, size, this.scene, false);
    const ctx = tex.getContext();
    ctx.clearRect(0, 0, size, size);
    const half = size * 0.5;

    const core = ctx.createRadialGradient(half, half, 1, half, half, half * 0.85);
    core.addColorStop(0, 'rgba(255, 255, 250, 1.0)');
    core.addColorStop(0.35, 'rgba(255, 210, 110, 0.72)');
    core.addColorStop(1, 'rgba(255, 120, 20, 0)');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(half, half, half * 0.85, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(255, 248, 220, 0.85)';
    for (let r = 0; r < 4; r++) {
      ctx.save();
      ctx.translate(half, half);
      ctx.rotate((r * Math.PI) / 4);
      ctx.scale(1.0, 0.11);
      ctx.beginPath();
      ctx.arc(0, 0, half * 0.92, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    tex.hasAlpha = true;
    tex.update();
    return tex;
  }

  public createFireballShaderMaterial(name: string): ShaderMaterial {
    const mat = new ShaderMaterial(
      name,
      this.scene,
      { vertex: 'vfxFireball', fragment: 'vfxFireball' },
      {
        attributes: ['position', 'normal', 'uv'],
        uniforms: [
          'worldViewProjection',
          'world',
          'cameraPosition',
          'uTime',
          'uProgress',
          'uSeed',
          'uCoreColor',
          'uMidColor',
          'uSmokeColor',
        ],
        needAlphaBlending: true,
      }
    );
    mat.alphaMode = Engine.ALPHA_COMBINE;
    mat.backFaceCulling = false;
    mat.disableDepthWrite = true;
    mat.setColor3('uCoreColor', new Color3(1.0, 0.96, 0.78));
    mat.setColor3('uMidColor', new Color3(1.0, 0.42, 0.08));
    mat.setColor3('uSmokeColor', new Color3(0.18, 0.14, 0.12));
    mat.setFloat('uTime', 0);
    mat.setFloat('uProgress', 0);
    mat.setFloat('uSeed', 1);
    return mat;
  }

  public createShockwaveShaderMaterial(name: string): ShaderMaterial {
    const idx = this.shockwaveRingMatIndex++;
    const mat = new ShaderMaterial(
      `${name}-${idx}`,
      this.scene,
      { vertex: 'vfxShockwave', fragment: 'vfxShockwave' },
      {
        attributes: ['position', 'uv'],
        uniforms: ['worldViewProjection', 'uProgress', 'uTime', 'uRingColor', 'uIntensity'],
        needAlphaBlending: true,
      }
    );
    mat.alphaMode = Engine.ALPHA_ADD;
    mat.backFaceCulling = false;
    mat.disableDepthWrite = true;
    mat.setColor3('uRingColor', new Color3(1.0, 0.72, 0.34));
    mat.setFloat('uProgress', 0);
    mat.setFloat('uTime', 0);
    mat.setFloat('uIntensity', 1.0);
    return mat;
  }

  public createHeatDistortionMaterial(name: string): ShaderMaterial {
    const mat = new ShaderMaterial(
      name,
      this.scene,
      { vertex: 'vfxHeatDistortion', fragment: 'vfxHeatDistortion' },
      {
        attributes: ['position', 'uv'],
        uniforms: ['worldViewProjection', 'uTime', 'uProgress'],
        needAlphaBlending: true,
      }
    );
    mat.alphaMode = Engine.ALPHA_ADD;
    mat.backFaceCulling = false;
    mat.disableDepthWrite = true;
    mat.setFloat('uTime', 0);
    mat.setFloat('uProgress', 0);
    return mat;
  }

  public createScorchDecalMaterial(name: string): ShaderMaterial {
    const mat = new ShaderMaterial(
      name,
      this.scene,
      { vertex: 'vfxScorchDecal', fragment: 'vfxScorchDecal' },
      {
        attributes: ['position', 'uv'],
        uniforms: ['worldViewProjection', 'uCooling', 'uOpacity', 'uSeed'],
        needAlphaBlending: true,
      }
    );
    mat.alphaMode = Engine.ALPHA_COMBINE;
    mat.backFaceCulling = false;
    mat.disableDepthWrite = true;
    mat.setFloat('uCooling', 1.0);
    mat.setFloat('uOpacity', 1.0);
    mat.setFloat('uSeed', 1.0);
    return mat;
  }

  public getDebrisMaterial(kind: 'rock' | 'concrete' | 'metal' | 'wood' | 'sandbag' | 'foliage' | 'dirt'): PBRMaterial {
    const existing = this.debrisMaterials.get(kind);
    if (existing) return existing;

    const mat = new PBRMaterial(`vfx-debris-mat-${kind}`, this.scene);
    if (kind === 'metal') {
      mat.albedoColor = new Color3(0.24, 0.24, 0.26);
      mat.metallic = 0.82;
      mat.roughness = 0.38;
    } else if (kind === 'concrete') {
      mat.albedoColor = new Color3(0.62, 0.61, 0.58);
      mat.metallic = 0.05;
      mat.roughness = 0.88;
    } else if (kind === 'wood') {
      mat.albedoColor = new Color3(0.46, 0.32, 0.18);
      mat.metallic = 0.02;
      mat.roughness = 0.82;
    } else if (kind === 'sandbag') {
      mat.albedoColor = new Color3(0.64, 0.56, 0.41);
      mat.metallic = 0.0;
      mat.roughness = 0.95;
    } else if (kind === 'foliage') {
      mat.albedoColor = new Color3(0.24, 0.4, 0.2);
      mat.metallic = 0.0;
      mat.roughness = 0.86;
    } else if (kind === 'dirt') {
      mat.albedoColor = new Color3(0.36, 0.28, 0.2);
      mat.metallic = 0.0;
      mat.roughness = 0.94;
    } else {
      mat.albedoColor = new Color3(0.42, 0.4, 0.38);
      mat.metallic = 0.06;
      mat.roughness = 0.9;
    }
    this.debrisMaterials.set(kind, mat);
    return mat;
  }

  public dispose(): void {
    this.firePuffTex.dispose();
    this.smokePuffTex.dispose();
    this.sparkStreakTex.dispose();
    this.dustPuffTex.dispose();
    this.emberDotTex.dispose();
    this.waterSprayTex.dispose();
    this.flashStarTex.dispose();
    this.debrisMaterials.forEach((m) => m.dispose());
    this.debrisMaterials.clear();
  }
}
