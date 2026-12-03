import test from 'node:test';
import assert from 'node:assert/strict';
import {
  inspectWebGL2Capabilities,
  isSoftwareRendererName,
  resolveWebGL2RenderConfig,
  type WebGL2Capabilities,
} from './webgl2Pipeline';
import {
  detectMatchingQualityTier,
  getEnvironmentQualityProfile,
  qualityProfileToGraphicsSettings,
} from './performance/EnvironmentQuality';
import { createWorldConfig } from './world/WorldConfig';
import { resolveProceduralTextureSize } from './graphics/procedural/ProceduralTextureFactory';
import type { GraphicsSettings } from './types';

const HIGH_PROFILE_GRAPHICS = qualityProfileToGraphicsSettings('high', false);
const ULTRA_PROFILE_GRAPHICS = qualityProfileToGraphicsSettings('ultra', false);
const MEDIUM_PROFILE_GRAPHICS = qualityProfileToGraphicsSettings('medium', false);

const ALL_ON: GraphicsSettings = {
  shadows: true,
  shadowMapSize: 2048,
  ssao: true,
  ssaoRatio: 1.0,
  bloom: true,
  fxaa: true,
  msaaSamples: 4,
  motionBlur: true,
  ssr: true,
  planarWaterReflections: true,
  waterReflectionSize: 512,
  renderScale: 1,
  sharpen: true,
};

function makeCaps(overrides: Partial<WebGL2Capabilities> = {}): WebGL2Capabilities {
  return {
    webGLVersion: 2,
    isSoftwareRenderer: false,
    rendererName: 'Mock Hardware WebGL2 GPU',
    maxTextureSize: 8192,
    maxDrawBuffers: 8,
    drawBuffersSupported: true,
    texelFetchSupported: true,
    halfFloatRenderSupported: true,
    halfFloatFilterSupported: true,
    floatRenderSupported: true,
    floatFilterSupported: true,
    maxMSAASamples: 4,
    devicePixelRatio: 1,
    ...overrides,
  };
}

test('webgl2Pipeline: High and Ultra profiles preserve sharp native 100% rendering without forced FXAA or motion blur', () => {
  const highCfg = resolveWebGL2RenderConfig(HIGH_PROFILE_GRAPHICS, makeCaps());
  assert.equal(highCfg.resolvedSettings.renderScale, 1.0);
  assert.equal(highCfg.fxaa, false);
  assert.equal(highCfg.motionBlur, false);
  assert.equal(highCfg.msaaSamples, 2);
  assert.equal(highCfg.ssao, true);
  assert.equal(highCfg.ssaoRatio, 0.75);
  assert.equal(highCfg.shadowMapSize, 2048);
  assert.equal(highCfg.ssr, true);
  assert.equal(highCfg.planarWaterReflection, true);

  const ultraCfg = resolveWebGL2RenderConfig(ULTRA_PROFILE_GRAPHICS, makeCaps());
  assert.equal(ultraCfg.resolvedSettings.renderScale, 1.0);
  assert.equal(ultraCfg.fxaa, false);
  assert.equal(ultraCfg.motionBlur, false);
  assert.equal(ultraCfg.msaaSamples, 4);
  assert.equal(ultraCfg.ssaoRatio, 1.0);
  assert.equal(ultraCfg.shadowMapSize, 2048);
  assert.equal(ultraCfg.waterReflectionSize, 512);
});

test('webgl2Pipeline: Medium profile keeps planar water reflections active with SSR disabled', () => {
  const cfg = resolveWebGL2RenderConfig(MEDIUM_PROFILE_GRAPHICS, makeCaps());
  assert.equal(cfg.planarWaterReflection, true);
  assert.equal(cfg.ssr, false);
  assert.equal(cfg.resolvedSettings.planarWaterReflections, true);
  assert.equal(cfg.resolvedSettings.ssr, false);
  assert.equal(cfg.shadowMapSize, 1024);
  assert.equal(cfg.msaaSamples, 2);
  assert.equal(cfg.ssaoRatio, 0.5);
  assert.equal(cfg.waterReflectionSize, 256);
});

test('webgl2Pipeline: hardwareScalingLevel preserves native DPR at 100% renderScale and scales proportionally', () => {
  const dpr1Full = resolveWebGL2RenderConfig(HIGH_PROFILE_GRAPHICS, makeCaps({ devicePixelRatio: 1 }));
  assert.equal(dpr1Full.hardwareScalingLevel, 1);

  const dpr2Full = resolveWebGL2RenderConfig(HIGH_PROFILE_GRAPHICS, makeCaps({ devicePixelRatio: 2 }));
  assert.equal(dpr2Full.hardwareScalingLevel, 0.5);

  const dpr2Scaled = resolveWebGL2RenderConfig(
    { ...HIGH_PROFILE_GRAPHICS, renderScale: 0.75 },
    makeCaps({ devicePixelRatio: 2 })
  );
  assert.ok(Math.abs(dpr2Scaled.hardwareScalingLevel - 1 / 1.5) < 1e-6);
});

test('webgl2Pipeline: separates planar water reflections from SSR cleanly', () => {
  const onlyPlanar = resolveWebGL2RenderConfig(
    { ...HIGH_PROFILE_GRAPHICS, ssr: false, planarWaterReflections: true },
    makeCaps()
  );
  assert.equal(onlyPlanar.planarWaterReflection, true);
  assert.equal(onlyPlanar.ssr, false);
  assert.equal(onlyPlanar.resolvedSettings.planarWaterReflections, true);
  assert.equal(onlyPlanar.resolvedSettings.ssr, false);

  const onlySsr = resolveWebGL2RenderConfig(
    { ...HIGH_PROFILE_GRAPHICS, ssr: true, planarWaterReflections: false },
    makeCaps()
  );
  assert.equal(onlySsr.planarWaterReflection, false);
  assert.equal(onlySsr.ssr, true);
  assert.equal(onlySsr.resolvedSettings.planarWaterReflections, false);
  assert.equal(onlySsr.resolvedSettings.ssr, true);
});

test('webgl2Pipeline: falls back to LDR post-processing if half-float/float render targets lack linear filtering', () => {
  const cfg = resolveWebGL2RenderConfig(
    ALL_ON,
    makeCaps({
      halfFloatRenderSupported: false,
      halfFloatFilterSupported: false,
      floatRenderSupported: false,
      floatFilterSupported: false,
    })
  );
  assert.equal(cfg.hdrPostProcess, false);
  assert.equal(cfg.bloom, true);
  assert.equal(cfg.ssao, true);
  assert.equal(cfg.ssr, true);
  assert.equal(cfg.planarWaterReflection, true);
});

test('webgl2Pipeline: clamps shadow map and MSAA samples to device caps and gates SSR by texelFetch', () => {
  const cfg = resolveWebGL2RenderConfig(
    { ...ALL_ON, shadowMapSize: 4096, msaaSamples: 4 },
    makeCaps({
      maxTextureSize: 1024,
      maxMSAASamples: 2,
      texelFetchSupported: false,
    })
  );
  assert.equal(cfg.shadowMapSize, 1024);
  assert.equal(cfg.msaaSamples, 2);
  assert.equal(cfg.ssr, false);
  assert.equal(cfg.planarWaterReflection, true);
  assert.equal(cfg.resolvedSettings.planarWaterReflections, true);
  assert.equal(cfg.resolvedSettings.ssr, false);
});

test('webgl2Pipeline: disables heavy multi-pass post-processing on CPU software WebGL2 while preserving shadows', () => {
  const cfg = resolveWebGL2RenderConfig(ALL_ON, makeCaps({ isSoftwareRenderer: true }));
  assert.equal(cfg.shadows, true);
  assert.equal(cfg.shadowMapSize, 512);
  assert.equal(cfg.ssao, false);
  assert.equal(cfg.bloom, false);
  assert.equal(cfg.fxaa, false);
  assert.equal(cfg.msaaSamples, 1);
  assert.equal(cfg.motionBlur, false);
  assert.equal(cfg.ssr, false);
  assert.equal(cfg.planarWaterReflection, false);
  assert.equal(cfg.resolvedSettings.ssao, false);
});

test('EnvironmentQuality & WorldConfig share unified single source of truth across all tiers', () => {
  for (const tier of ['low', 'medium', 'high', 'ultra'] as const) {
    const profile = getEnvironmentQualityProfile(tier, false);
    const worldCfg = createWorldConfig(false, { qualityTier: tier });
    const gSettings = qualityProfileToGraphicsSettings(tier, false);

    assert.equal(worldCfg.shadowMapSize, profile.shadowMapSize);
    assert.equal(worldCfg.shadowSoftness, profile.shadowSoftness);
    assert.equal(worldCfg.shadowDistance, profile.shadowDistance);
    assert.equal(worldCfg.waterReflectionSize, profile.waterReflectionSize);
    assert.equal(worldCfg.anisotropy, profile.anisotropy);
    assert.equal(worldCfg.maxWeatherParticles, profile.particleLimit);
    assert.equal(detectMatchingQualityTier(gSettings, false), tier);
  }

  const tweaked = { ...HIGH_PROFILE_GRAPHICS, bloom: false };
  assert.equal(detectMatchingQualityTier(tweaked, false), 'custom');
});

test('webgl2Pipeline: inspectWebGL2Capabilities extracts Babylon Engine WebGL2 caps accurately', () => {
  const mockEngine = {
    webGLVersion: 2,
    getCaps: () => ({
      maxTextureSize: 16384,
      maxDrawBuffers: 8,
      drawBuffersExtension: true,
      texelFetch: true,
      textureHalfFloatRender: true,
      textureHalfFloatLinearFiltering: true,
      textureFloatRender: false,
      textureFloatLinearFiltering: false,
      maxMSAASamples: 4,
      maxAnisotropy: 16,
    }),
  };

  const caps = inspectWebGL2Capabilities(mockEngine as never, false, 'ANGLE Metal Renderer');
  assert.equal(caps.webGLVersion, 2);
  assert.equal(caps.maxTextureSize, 16384);
  assert.equal(caps.maxDrawBuffers, 8);
  assert.equal(caps.drawBuffersSupported, true);
  assert.equal(caps.texelFetchSupported, true);
  assert.equal(caps.halfFloatRenderSupported, true);
  assert.equal(caps.floatRenderSupported, false);
  assert.equal(caps.maxMSAASamples, 4);
  assert.equal(caps.maxAnisotropy, 16);
});

test('webgl2Pipeline & ProceduralTextureFactory: texture size scaling and opt-in edgeDetection gating', () => {
  assert.equal(resolveProceduralTextureSize('low', false), 256);
  assert.equal(resolveProceduralTextureSize('high', true), 256);
  assert.equal(resolveProceduralTextureSize('medium', false), 512);
  assert.equal(resolveProceduralTextureSize('ultra', false), 512);

  // Off by default on High/Ultra
  const highDefault = resolveWebGL2RenderConfig(HIGH_PROFILE_GRAPHICS, makeCaps());
  assert.equal(highDefault.edgeDetection, false);

  // Respects explicit opt-in on hardware MRT
  const edgeOn = resolveWebGL2RenderConfig(
    { ...HIGH_PROFILE_GRAPHICS, edgeDetection: true },
    makeCaps()
  );
  assert.equal(edgeOn.edgeDetection, true);
  assert.equal(edgeOn.resolvedSettings.edgeDetection, true);

  // Disabled on software renderer or missing MRT
  const edgeSw = resolveWebGL2RenderConfig(
    { ...HIGH_PROFILE_GRAPHICS, edgeDetection: true },
    makeCaps({ isSoftwareRenderer: true })
  );
  assert.equal(edgeSw.edgeDetection, false);
});

test('webgl2Pipeline: isSoftwareRendererName accurately discriminates software vs hardware renderers', () => {
  // Software renderers
  assert.equal(isSoftwareRendererName('Google SwiftShader'), true);
  assert.equal(isSoftwareRendererName('SwiftShader Subzero'), true);
  assert.equal(isSoftwareRendererName('llvmpipe (LLVM 12.0.0, 256 bits)'), true);
  assert.equal(isSoftwareRendererName('softpipe'), true);
  assert.equal(isSoftwareRendererName('swrast'), true);
  assert.equal(isSoftwareRendererName('Microsoft Basic Render Driver'), true);
  assert.equal(isSoftwareRendererName('Software Rasterizer'), true);

  // Hardware GPUs
  assert.equal(isSoftwareRendererName('ANGLE (NVIDIA, NVIDIA GeForce RTX 3080 Direct3D11 vs_5_0 ps_5_0, D3D11)'), false);
  assert.equal(isSoftwareRendererName('Apple M2 Max'), false);
  assert.equal(isSoftwareRendererName('AMD Radeon RX 6700 XT (RADV NAVI22)'), false);
  assert.equal(isSoftwareRendererName('Intel(R) Iris(R) Xe Graphics (TGL GT2)'), false);
  assert.equal(isSoftwareRendererName('Mesa DRI Intel(R) HD Graphics 620 (KBL GT2)'), false);
  assert.equal(isSoftwareRendererName('WebGL2 Hardware Renderer'), false);
});

test('webgl2Pipeline: Embedded preview with hardware GPU preserves full hardware acceleration', () => {
  const hardwareCaps = makeCaps({
    isSoftwareRenderer: false,
    rendererName: 'ANGLE (NVIDIA RTX 4070) (Embedded Preview)',
    devicePixelRatio: 1,
  });

  const cfg = resolveWebGL2RenderConfig(MEDIUM_PROFILE_GRAPHICS, hardwareCaps);
  assert.equal(cfg.hardwareScalingLevel, 1.0);
  assert.equal(cfg.shadows, true);
  assert.equal(cfg.shadowMapSize, 1024);
  assert.equal(cfg.ssao, true);
  assert.equal(cfg.ssaoRatio, 0.5);
  assert.equal(cfg.planarWaterReflection, true);
  assert.equal(cfg.msaaSamples, 2);
});

