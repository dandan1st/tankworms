import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertRenderPassBudgetSafe,
  babylonTypeFormatToWebGPU,
  validateRenderPassAttachments,
} from './attachmentValidator';
import {
  createDefaultWebGPUCapabilities,
  detectGpuCapabilities,
} from './gpuCapabilities';
import {
  GraphicsCompatibilityManager,
  resolveCompatibleGraphicsPlan,
  validateLivePrePassRenderer,
} from './graphicsCompatibility';
import { formatDiagnosticsSummaryLines } from './graphicsDiagnostics';
import type { GraphicsSettings } from '../types';

const ULTRA_SETTINGS: GraphicsSettings = {
  shadows: true,
  ssao: true,
  bloom: true,
  motionBlur: true,
  rayTracedReflections: true,
  renderScale: 1,
};

test('attachmentValidator: accepts valid configurations at and under 32 bytes per sample', () => {
  const caps = createDefaultWebGPUCapabilities();

  const swapchain = validateRenderPassAttachments(
    {
      passName: 'main-swapchain',
      sampleCount: 4,
      colorAttachments: [{ name: 'backbuffer', format: 'bgra8unorm' }],
      depthStencilAttachment: { name: 'ds', format: 'depth24plus-stencil8', sampleCount: 4 },
    },
    caps
  );
  assert.equal(swapchain.valid, true);
  assert.equal(swapchain.totalBytesPerSample, 4);

  // Babylon PrePass layout: Color(8) + Normal(8) + Depth(r16float=2) + Velocity(4) + Reflectivity(4) = 26B
  const prepass26 = validateRenderPassAttachments(
    {
      passName: 'prepass-ultra',
      sampleCount: 1,
      colorAttachments: [
        { name: 'prePass_Color', format: 'rgba16float' },
        { name: 'prePass_Normal', format: 'rgba16float' },
        { name: 'prePass_Depth', format: 'r16float' },
        { name: 'prePass_Velocity', format: 'rgba8unorm' },
        { name: 'prePass_Reflectivity', format: 'rgba8unorm' },
      ],
      depthStencilAttachment: { name: 'ds', format: 'depth24plus-stencil8', sampleCount: 1 },
    },
    caps
  );
  assert.equal(prepass26.valid, true);
  assert.equal(prepass26.totalBytesPerSample, 26);
  assert.equal(prepass26.colorAttachmentCount, 5);

  // Exact 32-byte boundary (4 x rgba16float = 32B) with depth attachment (must NOT add depth bytes)
  const exact32 = validateRenderPassAttachments(
    {
      passName: 'exact-32',
      sampleCount: 1,
      colorAttachments: [
        { name: 'c0', format: 'rgba16float' },
        { name: 'c1', format: 'rgba16float' },
        { name: 'c2', format: 'rgba16float' },
        { name: 'c3', format: 'rgba16float' },
      ],
      depthStencilAttachment: { name: 'ds', format: 'depth32float', sampleCount: 1 },
    },
    caps
  );
  assert.equal(exact32.valid, true);
  assert.equal(exact32.totalBytesPerSample, 32);
});

test('attachmentValidator: rejects 34-byte color attachment configurations before creation', () => {
  const caps = createDefaultWebGPUCapabilities();

  // Case A: Four 8B rgba16float targets + one 2B r16float target = 34 bytes/sample
  const pass34A = {
    passName: 'prepass-34a',
    sampleCount: 1,
    colorAttachments: [
      { name: 'prePass_Color', format: 'rgba16float' as const },
      { name: 'prePass_Normal', format: 'rgba16float' as const },
      { name: 'prePass_LocalPosition', format: 'rgba16float' as const },
      { name: 'prePass_Irradiance', format: 'rgba16float' as const },
      { name: 'prePass_Depth', format: 'r16float' as const },
    ],
  };
  const resA = validateRenderPassAttachments(pass34A, caps);
  assert.equal(resA.valid, false);
  assert.equal(resA.totalBytesPerSample, 34);
  assert.match(resA.errors[0], /34.*exceeds maximum \(32\)/i);
  assert.throws(() => assertRenderPassBudgetSafe(pass34A, caps), /34/);

  // Case B: Color(8) + Normal(8) + Velocity(4) + Reflectivity(4) + Position(8) + Depth(r16float=2) = 34B
  const resB = validateRenderPassAttachments(
    {
      passName: 'prepass-34b',
      sampleCount: 1,
      colorAttachments: [
        { name: 'prePass_Color', format: 'rgba16float' },
        { name: 'prePass_Normal', format: 'rgba16float' },
        { name: 'prePass_Velocity', format: 'rgba8unorm' },
        { name: 'prePass_Reflectivity', format: 'rgba8unorm' },
        { name: 'prePass_LocalPosition', format: 'rgba16float' },
        { name: 'prePass_Depth', format: 'r16float' },
      ],
    },
    caps
  );
  assert.equal(resB.valid, false);
  assert.equal(resB.totalBytesPerSample, 34);
});

test('attachmentValidator: enforces lower custom device byte budgets and maxColorAttachments', () => {
  const tightCaps = createDefaultWebGPUCapabilities({
    limits: {
      maxColorAttachmentBytesPerSample: 16,
      maxColorAttachments: 4,
    },
  });

  // 20B > 16B limit
  const overBytes = validateRenderPassAttachments(
    {
      passName: 'over-16b',
      sampleCount: 1,
      colorAttachments: [
        { name: 'a', format: 'rgba16float' },
        { name: 'b', format: 'rgba16float' },
        { name: 'c', format: 'rgba8unorm' },
      ],
    },
    tightCaps
  );
  assert.equal(overBytes.valid, false);
  assert.equal(overBytes.totalBytesPerSample, 20);
  assert.match(overBytes.errors[0], /20.*16/);

  // 5 attachments > 4 maxColorAttachments (even though bytes = 5 <= 16)
  const overSlots = validateRenderPassAttachments(
    {
      passName: 'over-slots',
      sampleCount: 1,
      colorAttachments: [
        { name: 't0', format: 'r8unorm' },
        { name: 't1', format: 'r8unorm' },
        { name: 't2', format: 'r8unorm' },
        { name: 't3', format: 'r8unorm' },
        { name: 't4', format: 'r8unorm' },
      ],
    },
    tightCaps
  );
  assert.equal(overSlots.valid, false);
  assert.match(overSlots.errors[0], /count \(5\) exceeds device maxColorAttachments \(4\)/i);
});

test('attachmentValidator: computes WebGPU component alignment padding accurately', () => {
  const caps = createDefaultWebGPUCapabilities();

  // r8unorm (cost 1, align 1 -> [0..1]) + r32float (cost 4, align 4 -> padded to [4..8]) => 8 bytes total
  const padded = validateRenderPassAttachments(
    {
      passName: 'alignment-check',
      sampleCount: 1,
      colorAttachments: [
        { name: 'mask', format: 'r8unorm' },
        { name: 'scalar', format: 'r32float' },
      ],
    },
    caps
  );
  assert.equal(padded.valid, true);
  assert.equal(padded.totalBytesPerSample, 8);
  assert.equal(padded.breakdown[1].paddingBytes, 3);
  assert.equal(padded.breakdown[1].alignedOffsetStart, 4);

  // r16float (cost 2, align 2 -> [0..2]) + rgba32float (cost 16, align 4 -> [4..20]) => 20 bytes total
  const padded16to32 = validateRenderPassAttachments(
    {
      passName: 'alignment-16-to-32',
      sampleCount: 1,
      colorAttachments: [
        { name: 'depth', format: 'r16float' },
        { name: 'vec4f32', format: 'rgba32float' },
      ],
    },
    caps
  );
  assert.equal(padded16to32.valid, true);
  assert.equal(padded16to32.totalBytesPerSample, 20);
  assert.equal(padded16to32.breakdown[1].paddingBytes, 2);
});

test('attachmentValidator: validates MSAA sample counts, non-multisampleable formats, and optional features', () => {
  const baselineCaps = createDefaultWebGPUCapabilities();

  // Integer format cannot use MSAA=4
  const intMsaa = validateRenderPassAttachments(
    {
      passName: 'int-msaa',
      sampleCount: 4,
      colorAttachments: [{ name: 'id', format: 'rgba8uint' }],
    },
    baselineCaps
  );
  assert.equal(intMsaa.valid, false);
  assert.match(intMsaa.errors[0], /cannot be multisampled/i);

  // r32float cannot use MSAA=4 in core WebGPU
  const r32Msaa = validateRenderPassAttachments(
    {
      passName: 'r32f-msaa',
      sampleCount: 4,
      colorAttachments: [{ name: 'depth', format: 'r32float' }],
    },
    baselineCaps
  );
  assert.equal(r32Msaa.valid, false);

  // MSAA=2 is invalid on WebGPU (only 1 or 4)
  const msaa2 = validateRenderPassAttachments(
    {
      passName: 'msaa-2',
      sampleCount: 2,
      colorAttachments: [{ name: 'color', format: 'bgra8unorm' }],
    },
    baselineCaps
  );
  assert.equal(msaa2.valid, false);

  // rg11b10ufloat requires 'rg11b10ufloat-renderable' feature
  const rg11Denied = validateRenderPassAttachments(
    {
      passName: 'rg11-no-ext',
      sampleCount: 1,
      colorAttachments: [{ name: 'hdr', format: 'rg11b10ufloat' }],
    },
    baselineCaps
  );
  assert.equal(rg11Denied.valid, false);

  const featureCaps = createDefaultWebGPUCapabilities({
    enabledFeatures: ['rg11b10ufloat-renderable', 'depth32float-stencil8'],
  });
  const rg11Allowed = validateRenderPassAttachments(
    {
      passName: 'rg11-with-ext',
      sampleCount: 4,
      colorAttachments: [{ name: 'hdr', format: 'rg11b10ufloat' }],
      depthStencilAttachment: { name: 'ds', format: 'depth32float-stencil8', sampleCount: 4 },
    },
    featureCaps
  );
  assert.equal(rg11Allowed.valid, true);
});

test('attachmentValidator: validates depth/stencil separately without adding to color bytes', () => {
  const baselineCaps = createDefaultWebGPUCapabilities();

  // depth32float-stencil8 rejected when feature absent
  const missingDsFeature = validateRenderPassAttachments(
    {
      passName: 'ds-feature-check',
      sampleCount: 1,
      colorAttachments: [{ name: 'c', format: 'rgba8unorm' }],
      depthStencilAttachment: { name: 'ds', format: 'depth32float-stencil8', sampleCount: 1 },
    },
    baselineCaps
  );
  assert.equal(missingDsFeature.valid, false);
  assert.equal(missingDsFeature.depthStencilValid, false);
  assert.equal(missingDsFeature.totalBytesPerSample, 4);

  // Sample count mismatch rejected
  const dsMismatch = validateRenderPassAttachments(
    {
      passName: 'ds-sample-mismatch',
      sampleCount: 4,
      colorAttachments: [{ name: 'c', format: 'rgba8unorm' }],
      depthStencilAttachment: { name: 'ds', format: 'depth24plus-stencil8', sampleCount: 1 },
    },
    baselineCaps
  );
  assert.equal(dsMismatch.valid, false);
  assert.equal(dsMismatch.depthStencilValid, false);
});

test('gpuCapabilities: inspects mocked WebGPUEngine limits and features safely', () => {
  const mockedEngine = {
    _device: {
      limits: {
        maxColorAttachmentBytesPerSample: 64,
        maxColorAttachments: 8,
        maxTextureDimension2D: 16384,
        maxBindGroups: 4,
      },
      features: new Set(['float32-filterable', 'rg11b10ufloat-renderable']),
    },
    _adapter: {
      info: {
        vendor: 'mock-gpu',
        architecture: 'rdna',
        device: 'Mock GPU 9000',
        description: 'Mock WebGPU Hardware Adapter',
      },
      isFallbackAdapter: false,
    },
    _caps: {
      maxMSAASamples: 4,
      supportFloatTexturesResolve: false,
    },
  };

  const caps = detectGpuCapabilities(mockedEngine, 'WebGPU', false);
  assert.equal(caps.backend, 'WebGPU');
  assert.equal(caps.detectedFromLiveDevice, true);
  assert.equal(caps.limits.maxColorAttachmentBytesPerSample, 64);
  assert.equal(caps.limits.maxTextureDimension2D, 16384);
  assert.equal(caps.supportFloat32Filterable, true);
  assert.equal(caps.supportRg11b10ufloatRenderable, true);
  assert.equal(caps.supportFloatTexturesResolve, false);
  assert.equal(caps.adapter.description, 'Mock WebGPU Hardware Adapter');
});

test('graphicsCompatibility: runs Ultra on standard 32B WebGPU without dropping to WebGL2', () => {
  const caps = createDefaultWebGPUCapabilities();
  const plan = resolveCompatibleGraphicsPlan(ULTRA_SETTINGS, caps);

  assert.equal(plan.recoverable, true);
  assert.equal(plan.backend, 'WebGPU');
  assert.equal(plan.preset, 'ultra');
  assert.equal(plan.resolved.shadows, true);
  assert.equal(plan.resolved.ssao, true);
  assert.equal(plan.resolved.bloom, true);
  assert.equal(plan.resolved.motionBlur, true);
  assert.equal(plan.resolved.rayTracedReflections, true);
  assert.equal(plan.disabledFeatures.length, 0);

  const mrt = plan.passes.find((p) => p.passName === 'scene-prepass-mrt');
  assert.ok(mrt && mrt.active && mrt.validation.valid);
  assert.equal(mrt.validation.totalBytesPerSample, 26);
  assert.equal(mrt.validation.colorAttachmentCount, 5);
});

test('graphicsCompatibility: resolves a 34-byte PrePass MRT collision automatically on WebGPU', () => {
  const caps = createDefaultWebGPUCapabilities();
  // Simulate an extra 8B rgba16float PrePass target pushing Ultra MRT from 26B -> 34B!
  const plan = resolveCompatibleGraphicsPlan(ULTRA_SETTINGS, caps, {
    extraMrtAttachments: [{ name: 'prePass_LocalPosition', format: 'rgba16float' }],
  });

  assert.equal(plan.recoverable, true);
  assert.equal(plan.backend, 'WebGPU');
  // MotionBlur switched to screen-depth reuse saves 4B (34B -> 30B <= 32B), keeping SSAO, MotionBlur & SSR alive!
  assert.equal(plan.pipelineOptions.motionBlurObjectBased, false);
  assert.equal(plan.resolved.ssao, true);
  assert.equal(plan.resolved.motionBlur, true);
  const mrt = plan.passes.find((p) => p.passName === 'scene-prepass-mrt');
  assert.ok(mrt && mrt.validation.valid);
  assert.ok(mrt.validation.totalBytesPerSample <= 32);
});

test('graphicsCompatibility: applies deterministic fallback ladder on tight WebGPU budgets', () => {
  // 16-byte device budget: Ultra PrePass (26B) cannot fit SSR + SSAO2 + MotionBlur; must scale back cleanly
  const tight16Caps = createDefaultWebGPUCapabilities({
    limits: { maxColorAttachmentBytesPerSample: 16, maxColorAttachments: 4 },
  });
  const plan16 = resolveCompatibleGraphicsPlan(ULTRA_SETTINGS, tight16Caps);
  assert.equal(plan16.recoverable, true);
  assert.equal(plan16.backend, 'WebGPU');
  assert.equal(plan16.pipelineOptions.ssr, false);
  // Planar water mirror remains valid because it runs in an isolated single-target 4B pass!
  assert.equal(plan16.pipelineOptions.planarWaterReflection, true);
  assert.equal(plan16.resolved.shadows, true);
  assert.equal(plan16.resolved.bloom, true);
  assert.ok(plan16.disabledFeatures.some((d) => d.feature === 'ssr'));
  assert.ok(plan16.passes.every((p) => !p.active || p.validation.valid));

  // Very tight 4-byte budget: downgrades HDR post-process rgba16float (8B) -> rgba8unorm (4B)
  const tight4Caps = createDefaultWebGPUCapabilities({
    limits: { maxColorAttachmentBytesPerSample: 4, maxColorAttachments: 4 },
  });
  const plan4 = resolveCompatibleGraphicsPlan(ULTRA_SETTINGS, tight4Caps);
  assert.equal(plan4.recoverable, true);
  assert.equal(plan4.pipelineOptions.hdrTextureType, 'unsigned_byte');
  assert.equal(plan4.pipelineOptions.shadows, true);
  assert.ok(plan4.passes.every((p) => !p.active || p.validation.valid));
});

test('graphicsCompatibility: rejects unrecoverable device configurations cleanly without throwing', () => {
  const brokenCaps = createDefaultWebGPUCapabilities({
    limits: { maxColorAttachmentBytesPerSample: 2, maxColorAttachments: 1 },
  });
  const plan = resolveCompatibleGraphicsPlan(ULTRA_SETTINGS, brokenCaps);

  assert.equal(plan.recoverable, false);
  assert.ok(plan.fallbackSteps.some((s) => /unrecoverable/i.test(s)));
});

test('graphicsCompatibility: validates live Babylon PrePassRenderer MRT tables and deduplicates logs', () => {
  const caps = createDefaultWebGPUCapabilities();

  // Simulate live Babylon PrePassRenderer configured with 5 slots = 34B (e.g., 4 x HALF_FLOAT RGBA + 1 x HALF_FLOAT RED)
  const live34 = {
    enabled: true,
    mrtCount: 5,
    samples: 1,
    _mrtTypes: [2, 2, 2, 2, 2], // all HALF_FLOAT
    _mrtFormats: [5, 5, 5, 5, 6], // 4 x RGBA (8B) + 1 x RED (2B) = 34B
    _mrtNames: ['prePass_Color', 'prePass_Normal', 'prePass_LocalPosition', 'prePass_Irradiance', 'prePass_Depth'],
  };

  assert.equal(babylonTypeFormatToWebGPU(2, 6), 'r16float');
  assert.equal(babylonTypeFormatToWebGPU(2, 5), 'rgba16float');

  const liveResult = validateLivePrePassRenderer(live34, caps);
  assert.ok(liveResult);
  assert.equal(liveResult.valid, false);
  assert.equal(liveResult.totalBytesPerSample, 34);

  // Deduplication check
  const manager = new GraphicsCompatibilityManager(caps);
  const warns: unknown[][] = [];
  const origWarn = console.warn;
  console.warn = (...args: unknown[]) => warns.push(args);
  try {
    manager.logDeduplicatedRuntimeWarning('dup-key', 'warning 1');
    manager.logDeduplicatedRuntimeWarning('dup-key', 'warning 1');
    assert.equal(warns.length, 1);
  } finally {
    console.warn = origWarn;
  }

  // Diagnostics summary formatter check
  const plan = manager.evaluate(ULTRA_SETTINGS);
  const lines = formatDiagnosticsSummaryLines(caps, plan);
  assert.ok(lines.some((l) => l.includes('scene-prepass-mrt')));
  assert.ok(lines.some((l) => l.includes('26/32B')));
});
