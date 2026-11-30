import test from 'node:test';
import assert from 'node:assert/strict';
import {
  inspectWebGL2Capabilities,
  resolveWebGL2RenderConfig,
  type WebGL2Capabilities,
} from './webgl2Pipeline';
import type { GraphicsSettings } from './types';

const ALL_ON: GraphicsSettings = {
  shadows: true,
  ssao: true,
  bloom: true,
  motionBlur: true,
  rayTracedReflections: true,
  renderScale: 1,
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
    ...overrides,
  };
}

test('webgl2Pipeline: preserves full high-fidelity graphics on capable WebGL2 hardware', () => {
  const cfg = resolveWebGL2RenderConfig(ALL_ON, makeCaps());
  assert.equal(cfg.shadows, true);
  assert.equal(cfg.shadowMapSize, 2048);
  assert.equal(cfg.hdrPostProcess, true);
  assert.equal(cfg.bloom, true);
  assert.equal(cfg.fxaa, true);
  assert.equal(cfg.ssao, true);
  assert.equal(cfg.motionBlur, true);
  assert.equal(cfg.ssr, true);
  assert.equal(cfg.planarWaterReflection, true);
  assert.equal(cfg.resolvedSettings.ssao, true);
  assert.equal(cfg.resolvedSettings.bloom, true);
  assert.equal(cfg.resolvedSettings.motionBlur, true);
  assert.equal(cfg.resolvedSettings.rayTracedReflections, true);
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

test('webgl2Pipeline: clamps shadow map to maxTextureSize and gates SSR by texelFetch', () => {
  const cfg = resolveWebGL2RenderConfig(
    ALL_ON,
    makeCaps({
      maxTextureSize: 1024,
      texelFetchSupported: false,
    })
  );
  assert.equal(cfg.shadowMapSize, 1024);
  assert.equal(cfg.ssr, false);
  assert.equal(cfg.planarWaterReflection, true);
  assert.equal(cfg.resolvedSettings.rayTracedReflections, true);
});

test('webgl2Pipeline: disables heavy multi-pass post-processing on CPU software WebGL2 while preserving shadows', () => {
  const cfg = resolveWebGL2RenderConfig(ALL_ON, makeCaps({ isSoftwareRenderer: true }));
  assert.equal(cfg.shadows, true);
  assert.equal(cfg.shadowMapSize, 512);
  assert.equal(cfg.ssao, false);
  assert.equal(cfg.bloom, false);
  assert.equal(cfg.motionBlur, false);
  assert.equal(cfg.ssr, false);
  assert.equal(cfg.planarWaterReflection, false);
  assert.equal(cfg.resolvedSettings.ssao, false);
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
});
