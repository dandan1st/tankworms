import type { GraphicsSettings } from '../types';
import {
  babylonTypeFormatToWebGPU,
  validateRenderPassAttachments,
} from './attachmentValidator';
import type {
  AttachmentValidationResult,
  DisabledFeatureInfo,
  GpuCapabilities,
  GraphicsFeatureId,
  GraphicsQualityPreset,
  RenderPassDescriptorSpec,
  RenderPassPlanRecord,
  RenderTargetAttachmentSpec,
  ResolvedPipelineOptions,
  ValidatedGraphicsPlan,
  WebGPUTextureFormatId,
} from './types';

export const GRAPHICS_PRESETS: Record<Exclude<GraphicsQualityPreset, 'custom'>, GraphicsSettings> = {
  ultra: {
    shadows: true,
    ssao: true,
    bloom: true,
    motionBlur: true,
    rayTracedReflections: true,
    renderScale: 1,
  },
  high: {
    shadows: true,
    ssao: true,
    bloom: true,
    motionBlur: false,
    rayTracedReflections: true,
    renderScale: 1,
  },
  medium: {
    shadows: true,
    ssao: true,
    bloom: true,
    motionBlur: false,
    rayTracedReflections: false,
    renderScale: 1,
  },
  low: {
    shadows: true,
    ssao: false,
    bloom: false,
    motionBlur: false,
    rayTracedReflections: false,
    renderScale: 0.75,
  },
};

export function inferGraphicsPreset(settings: GraphicsSettings): GraphicsQualityPreset {
  for (const [presetName, preset] of Object.entries(GRAPHICS_PRESETS) as Array<
    [Exclude<GraphicsQualityPreset, 'custom'>, GraphicsSettings]
  >) {
    if (
      preset.shadows === settings.shadows &&
      preset.ssao === settings.ssao &&
      preset.bloom === settings.bloom &&
      preset.motionBlur === settings.motionBlur &&
      preset.rayTracedReflections === settings.rayTracedReflections &&
      preset.renderScale === settings.renderScale
    ) {
      return presetName;
    }
  }
  return 'custom';
}

export interface PlanEvaluationOptions {
  /** Desired MSAA sample count for swapchain/post passes (default: 4 on WebGPU hardware, 1 on software). */
  desiredMsaaSamples?: number;
  /** Desired HDR post-processing format mode (default: true). */
  desiredHdr?: boolean;
  /** Additional MRT attachments (e.g. GeometryBuffer or custom PrePass slots) for strict validation/testing. */
  extraMrtAttachments?: readonly RenderTargetAttachmentSpec[];
}

interface InternalCandidateState {
  shadows: boolean;
  shadowMapSize: number;
  ssao: boolean;
  ssaoSamples: number;
  bloom: boolean;
  hdrPostProcess: boolean;
  hdrTextureType: 'half_float' | 'unsigned_byte';
  motionBlur: boolean;
  motionBlurObjectBased: boolean;
  ssr: boolean;
  planarWaterReflection: boolean;
  msaaSamples: number;
  renderScale: number;
  fxaa: boolean;
}

function buildPrePassColorAttachments(
  state: InternalCandidateState,
  capabilities: GpuCapabilities,
  extraAttachments: readonly RenderTargetAttachmentSpec[] = []
): RenderTargetAttachmentSpec[] {
  const needsPrePass = state.ssao || state.motionBlur || state.ssr || extraAttachments.length > 0;
  if (!needsPrePass) {
    return [];
  }

  // Matches Babylon PrePassRenderer._resetLayout() + _enableTextures():
  // - purpose 4: prePass_Color (rgba16float, 8B)
  // - purpose 6: prePass_Normal (rgba16float, 8B)
  // - purpose 5: prePass_Depth (r16float on WebGPU when !supportFloatTexturesResolve, else r32float)
  // - purpose 2: prePass_Velocity (rgba8unorm, 4B) when motionBlurObjectBased=true
  // - purpose 3: prePass_Reflectivity (rgba8unorm, 4B) when ssr=true
  const attachments: RenderTargetAttachmentSpec[] = [
    { name: 'prePass_Color', format: state.hdrPostProcess ? 'rgba16float' : 'rgba8unorm' },
  ];

  const needsNormal = state.ssao || state.ssr;
  const needsDepth =
    state.ssao || state.ssr || (state.motionBlur && !state.motionBlurObjectBased);
  const needsVelocity = state.motionBlur && state.motionBlurObjectBased;
  const needsReflectivity = state.ssr;

  if (needsNormal) {
    attachments.push({ name: 'prePass_Normal', format: 'rgba16float' });
  }
  if (needsDepth) {
    const depthColorFormat: WebGPUTextureFormatId = capabilities.supportFloatTexturesResolve
      ? 'r32float'
      : 'r16float';
    attachments.push({ name: 'prePass_Depth', format: depthColorFormat });
  }
  if (needsVelocity) {
    attachments.push({ name: 'prePass_Velocity', format: 'rgba8unorm' });
  }
  if (needsReflectivity) {
    attachments.push({ name: 'prePass_Reflectivity', format: 'rgba8unorm' });
  }

  for (const extra of extraAttachments) {
    attachments.push(extra);
  }

  return attachments;
}

function buildRenderPassSpecs(
  state: InternalCandidateState,
  capabilities: GpuCapabilities,
  extraMrtAttachments: readonly RenderTargetAttachmentSpec[] = []
): Array<{ spec: RenderPassDescriptorSpec; active: boolean; note?: string }> {
  const passes: Array<{ spec: RenderPassDescriptorSpec; active: boolean; note?: string }> = [];

  // 1. Main swapchain pass
  passes.push({
    active: true,
    spec: {
      passName: 'main-swapchain',
      sampleCount: state.msaaSamples,
      colorAttachments: [{ name: 'swapchain-backbuffer', format: 'bgra8unorm' }],
      depthStencilAttachment: {
        name: 'swapchain-depthStencil',
        format: 'depth24plus-stencil8',
        sampleCount: state.msaaSamples,
      },
    },
  });

  // 2. Directional sun shadow map pass
  passes.push({
    active: state.shadows,
    spec: {
      passName: 'shadow-map',
      sampleCount: 1,
      colorAttachments: state.shadows
        ? [
            {
              name: 'sun-shadow-target',
              format: 'rgba8unorm',
              width: state.shadowMapSize,
              height: state.shadowMapSize,
            },
          ]
        : [],
      depthStencilAttachment: {
        name: 'sun-shadow-depth',
        format: 'depth32float',
        sampleCount: 1,
      },
    },
    note: state.shadows ? `${state.shadowMapSize}x${state.shadowMapSize}` : 'Shadows disabled',
  });

  // 3. Planar water reflection MirrorTexture (noPrePassRenderer=true enforced!)
  passes.push({
    active: state.planarWaterReflection,
    spec: {
      passName: 'water-planar-mirror',
      sampleCount: 1,
      colorAttachments: [
        {
          name: 'water-mirror-color',
          format: 'rgba8unorm',
          width: 512,
          height: 512,
        },
      ],
      depthStencilAttachment: {
        name: 'water-mirror-depthStencil',
        format: 'depth24plus-stencil8',
        sampleCount: 1,
      },
    },
    note: 'noPrePassRenderer=true (isolated single-target pass)',
  });

  // 4. DefaultRenderingPipeline HDR/LDR post-process chain
  const postFormat: WebGPUTextureFormatId =
    state.hdrTextureType === 'half_float' ? 'rgba16float' : 'rgba8unorm';
  passes.push({
    active: state.hdrPostProcess || state.bloom || state.fxaa,
    spec: {
      passName: 'postprocess-chain',
      sampleCount: 1,
      colorAttachments: [
        {
          name: state.hdrTextureType === 'half_float' ? 'post-hdr-color' : 'post-ldr-color',
          format: postFormat,
        },
      ],
      depthStencilAttachment: null,
    },
    note: state.bloom ? 'ACES + Bloom + FXAA' : 'ACES + FXAA',
  });

  // 5. Scene PrePassRenderer MRT (SSAO2 + MotionBlur + SSR)
  const mrtAttachments = buildPrePassColorAttachments(state, capabilities, extraMrtAttachments);
  passes.push({
    active: mrtAttachments.length > 0,
    spec: {
      passName: 'scene-prepass-mrt',
      sampleCount: 1,
      colorAttachments: mrtAttachments,
      depthStencilAttachment: {
        name: 'prepass-depthStencil',
        format: 'depth24plus-stencil8',
        sampleCount: 1,
      },
    },
    note:
      mrtAttachments.length > 0
        ? `Targets: ${mrtAttachments.map((a) => a.name).join(', ')}`
        : 'PrePass inactive (single-pass forward rendering)',
  });

  return passes;
}

function validateCandidate(
  state: InternalCandidateState,
  capabilities: GpuCapabilities,
  extraMrtAttachments: readonly RenderTargetAttachmentSpec[] = []
): { allValid: boolean; records: RenderPassPlanRecord[] } {
  const passSpecs = buildRenderPassSpecs(state, capabilities, extraMrtAttachments);
  const records: RenderPassPlanRecord[] = [];
  let allValid = true;

  for (const item of passSpecs) {
    const validation = validateRenderPassAttachments(item.spec, capabilities);
    if (item.active && !validation.valid) {
      allValid = false;
    }
    records.push({
      passName: item.spec.passName,
      active: item.active,
      validation,
      note: item.note,
    });
  }

  return { allValid, records };
}

function recordDisable(
  disabledMap: Map<GraphicsFeatureId, string>,
  fallbackSteps: string[],
  feature: GraphicsFeatureId,
  reason: string,
  stepLabel: string
) {
  if (!disabledMap.has(feature)) {
    disabledMap.set(feature, reason);
  }
  fallbackSteps.push(stepLabel);
}

/**
 * Evaluates a requested GraphicsSettings configuration against real GPU capabilities
 * and applies deterministic, minimal fallbacks before any render target or pipeline
 * is created so invalid WebGPU passes (such as >32B color attachment layouts) cannot happen.
 */
export function resolveCompatibleGraphicsPlan(
  requested: GraphicsSettings,
  capabilities: GpuCapabilities,
  options: PlanEvaluationOptions = {}
): ValidatedGraphicsPlan {
  const preset = inferGraphicsPreset(requested);
  const disabledMap = new Map<GraphicsFeatureId, string>();
  const fallbackSteps: string[] = [];
  const extraMrt = options.extraMrtAttachments ?? [];

  const desiredMsaa =
    options.desiredMsaaSamples ?? (capabilities.isSoftwareRenderer ? 1 : capabilities.supportedSampleCounts.includes(4) ? 4 : 1);
  const desiredHdr = options.desiredHdr ?? !capabilities.isSoftwareRenderer;

  const state: InternalCandidateState = {
    shadows: requested.shadows,
    shadowMapSize: capabilities.isSoftwareRenderer ? 512 : 2048,
    ssao: requested.ssao,
    ssaoSamples: 16,
    bloom: requested.bloom,
    hdrPostProcess: !capabilities.isSoftwareRenderer && desiredHdr,
    hdrTextureType: !capabilities.isSoftwareRenderer && desiredHdr ? 'half_float' : 'unsigned_byte',
    motionBlur: requested.motionBlur,
    motionBlurObjectBased: true,
    ssr: requested.rayTracedReflections && capabilities.backend === 'WebGPU' && !capabilities.isSoftwareRenderer,
    planarWaterReflection: requested.rayTracedReflections && !capabilities.isSoftwareRenderer,
    msaaSamples: capabilities.supportedSampleCounts.includes(desiredMsaa) ? desiredMsaa : 1,
    renderScale: capabilities.isSoftwareRenderer ? 1 : requested.renderScale,
    fxaa: !capabilities.isSoftwareRenderer,
  };

  if (capabilities.isSoftwareRenderer) {
    if (requested.ssao) {
      state.ssao = false;
      recordDisable(
        disabledMap,
        fallbackSteps,
        'ssao',
        'Disabled on CPU software renderer to preserve interactive frame rate.',
        'Software renderer: disabled SSAO2'
      );
    }
    if (requested.bloom) {
      state.bloom = false;
      recordDisable(
        disabledMap,
        fallbackSteps,
        'bloom',
        'Disabled on CPU software renderer.',
        'Software renderer: disabled Bloom'
      );
    }
    if (requested.motionBlur) {
      state.motionBlur = false;
      recordDisable(
        disabledMap,
        fallbackSteps,
        'motionBlur',
        'Disabled on CPU software renderer.',
        'Software renderer: disabled Motion Blur'
      );
    }
    if (requested.rayTracedReflections) {
      state.ssr = false;
      state.planarWaterReflection = false;
      recordDisable(
        disabledMap,
        fallbackSteps,
        'ssr',
        'Disabled on CPU software renderer.',
        'Software renderer: disabled Reflections'
      );
    }
  }

  // WebGPU feature checks (never assume optional GPU capabilities exist)
  if (capabilities.backend === 'WebGPU') {
    if (state.shadows && capabilities.limits.maxTextureDimension2D < state.shadowMapSize) {
      const clamped = Math.min(state.shadowMapSize, capabilities.limits.maxTextureDimension2D);
      fallbackSteps.push(`Clamped shadowMapSize ${state.shadowMapSize} -> ${clamped} (maxTextureDimension2D)`);
      state.shadowMapSize = clamped;
    }

    // Clamp MSAA if sampleCount unsupported or main swapchain fails MSAA
    if (state.msaaSamples > 1) {
      const swapchainTest = validateRenderPassAttachments(
        {
          passName: 'main-swapchain',
          sampleCount: state.msaaSamples,
          colorAttachments: [{ name: 'swapchain-backbuffer', format: 'bgra8unorm' }],
          depthStencilAttachment: {
            name: 'swapchain-depthStencil',
            format: 'depth24plus-stencil8',
            sampleCount: state.msaaSamples,
          },
        },
        capabilities
      );
      if (!swapchainTest.valid) {
        const prev = state.msaaSamples;
        state.msaaSamples = 1;
        recordDisable(
          disabledMap,
          fallbackSteps,
          'msaa',
          swapchainTest.errors.join(' '),
          `Downgraded MSAA ${prev}x -> 1x (${swapchainTest.errors[0] ?? 'device limit'})`
        );
      }
    }
  }

  // Evaluate combined pass budget & apply deterministic fallback ladder on WebGPU without dropping to WebGL2
  let evaluation = validateCandidate(state, capabilities, extraMrt);
  let guardCounter = 0;

  while (!evaluation.allValid && guardCounter < 16) {
    guardCounter++;
    const failing = evaluation.records.filter((r) => r.active && !r.validation.valid);
    if (failing.length === 0) break;

    const mrtFailing = failing.find((r) => r.passName === 'scene-prepass-mrt');
    const postFailing = failing.find((r) => r.passName === 'postprocess-chain');
    const mirrorFailing = failing.find((r) => r.passName === 'water-planar-mirror');
    const shadowFailing = failing.find((r) => r.passName === 'shadow-map');
    const swapFailing = failing.find((r) => r.passName === 'main-swapchain');

    if (mrtFailing) {
      const reason = mrtFailing.validation.errors.join(' ');

      // Step 1: Optimize MotionBlur to reuse PrePass Depth instead of allocating prePass_Velocity (saves 4B & 1 MRT slot)
      if (state.motionBlur && state.motionBlurObjectBased && (state.ssao || state.ssr)) {
        state.motionBlurObjectBased = false;
        fallbackSteps.push(
          `MotionBlur switched to screen-depth reuse (saves 4B/sample prePass_Velocity) due to: ${reason}`
        );
        evaluation = validateCandidate(state, capabilities, extraMrt);
        continue;
      }

      // Step 2: Disable SSR (saves Reflectivity 4B + Normal/Depth dependency if alone), keeping MirrorTexture planar water!
      if (state.ssr) {
        state.ssr = false;
        recordDisable(
          disabledMap,
          fallbackSteps,
          'ssr',
          `SSR disabled to keep PrePass MRT within GPU limits (${reason}). Planar water reflections remain active.`,
          `Disabled SSR (${reason})`
        );
        evaluation = validateCandidate(state, capabilities, extraMrt);
        continue;
      }

      // Step 3: Disable MotionBlur (frees prePass_Velocity / PrePass slot)
      if (state.motionBlur) {
        state.motionBlur = false;
        recordDisable(
          disabledMap,
          fallbackSteps,
          'motionBlur',
          `MotionBlur disabled to stay within GPU attachment budget (${reason}).`,
          `Disabled MotionBlur (${reason})`
        );
        evaluation = validateCandidate(state, capabilities, extraMrt);
        continue;
      }

      // Step 4: Disable SSAO2 (frees prePass_Normal 8B + prePass_Depth 2B)
      if (state.ssao) {
        state.ssao = false;
        recordDisable(
          disabledMap,
          fallbackSteps,
          'ssao',
          `SSAO2 disabled because PrePass MRT exceeds GPU attachment limits (${reason}).`,
          `Disabled SSAO2 (${reason})`
        );
        evaluation = validateCandidate(state, capabilities, extraMrt);
        continue;
      }

      // Step 5: Downgrade prePass_Color precision from rgba16float (8B) to rgba8unorm (4B) if extra MRT exists
      if (state.hdrPostProcess) {
        state.hdrPostProcess = false;
        state.hdrTextureType = 'unsigned_byte';
        recordDisable(
          disabledMap,
          fallbackSteps,
          'hdr',
          `HDR downgraded to LDR (rgba8unorm) to reduce attachment bytes/sample (${reason}).`,
          `Downgraded PrePass/Post HDR -> LDR (${reason})`
        );
        evaluation = validateCandidate(state, capabilities, extraMrt);
        continue;
      }

      // Unrecoverable extra MRT attachments supplied externally
      break;
    }

    if (postFailing) {
      const reason = postFailing.validation.errors.join(' ');
      if (state.hdrTextureType === 'half_float') {
        state.hdrTextureType = 'unsigned_byte';
        state.hdrPostProcess = false;
        recordDisable(
          disabledMap,
          fallbackSteps,
          'hdr',
          `Post-processing downgraded from rgba16float (8B) to rgba8unorm (4B) (${reason}).`,
          `Downgraded PostProcess HDR -> LDR (${reason})`
        );
        evaluation = validateCandidate(state, capabilities, extraMrt);
        continue;
      }
      if (state.bloom) {
        state.bloom = false;
        recordDisable(
          disabledMap,
          fallbackSteps,
          'bloom',
          `Bloom disabled (${reason}).`,
          `Disabled Bloom (${reason})`
        );
        evaluation = validateCandidate(state, capabilities, extraMrt);
        continue;
      }
      if (state.fxaa) {
        state.fxaa = false;
        fallbackSteps.push(`Disabled FXAA post-process chain (${reason})`);
        evaluation = validateCandidate(state, capabilities, extraMrt);
        continue;
      }
      break;
    }

    if (mirrorFailing) {
      const reason = mirrorFailing.validation.errors.join(' ');
      state.planarWaterReflection = false;
      recordDisable(
        disabledMap,
        fallbackSteps,
        'planarWaterReflection',
        `Planar water reflection disabled (${reason}).`,
        `Disabled Planar Water Mirror (${reason})`
      );
      evaluation = validateCandidate(state, capabilities, extraMrt);
      continue;
    }

    if (shadowFailing) {
      const reason = shadowFailing.validation.errors.join(' ');
      state.shadows = false;
      recordDisable(
        disabledMap,
        fallbackSteps,
        'shadows',
        `Dynamic shadows disabled (${reason}).`,
        `Disabled Shadows (${reason})`
      );
      evaluation = validateCandidate(state, capabilities, extraMrt);
      continue;
    }

    if (swapFailing) {
      if (state.msaaSamples > 1) {
        const prev = state.msaaSamples;
        state.msaaSamples = 1;
        recordDisable(
          disabledMap,
          fallbackSteps,
          'msaa',
          swapFailing.validation.errors.join(' '),
          `Downgraded swapchain MSAA ${prev}x -> 1x`
        );
        evaluation = validateCandidate(state, capabilities, extraMrt);
        continue;
      }
      // Minimal swapchain cannot render on this device config
      break;
    }

    break;
  }

  const recoverable = evaluation.allValid;
  if (!recoverable) {
    fallbackSteps.push(
      'Unrecoverable render pass constraint: minimal device configuration still failed attachment validation.'
    );
  }

  const resolved: GraphicsSettings = {
    shadows: state.shadows,
    ssao: state.ssao,
    bloom: state.bloom,
    motionBlur: state.motionBlur,
    rayTracedReflections: state.ssr || state.planarWaterReflection,
    renderScale: state.renderScale,
  };

  const pipelineOptions: ResolvedPipelineOptions = { ...state };
  const disabledFeatures: DisabledFeatureInfo[] = Array.from(disabledMap.entries()).map(
    ([feature, reason]) => ({ feature, reason })
  );

  const signature = JSON.stringify({
    backend: capabilities.backend,
    sw: capabilities.isSoftwareRenderer,
    maxB: capabilities.limits.maxColorAttachmentBytesPerSample,
    maxA: capabilities.limits.maxColorAttachments,
    req: requested,
    res: resolved,
    ssr: state.ssr,
    planar: state.planarWaterReflection,
    mbObj: state.motionBlurObjectBased,
    hdrType: state.hdrTextureType,
    msaa: state.msaaSamples,
    recoverable,
  });

  return {
    recoverable,
    backend: capabilities.backend,
    preset,
    requested: { ...requested },
    resolved,
    pipelineOptions,
    passes: evaluation.records,
    disabledFeatures,
    fallbackSteps,
    signature,
  };
}

interface BabylonPrePassRendererLike {
  enabled?: boolean;
  mrtCount?: number;
  samples?: number;
  _mrtTypes?: number[];
  _mrtFormats?: number[];
  _mrtNames?: string[];
}

/**
 * Inspects a live Babylon PrePassRenderer instance after pipeline registration
 * and validates its exact MRT types/formats/samples against GPU device limits
 * before a frame is submitted to WebGPU.
 */
export function validateLivePrePassRenderer(
  prePassRenderer: unknown,
  capabilities: GpuCapabilities
): AttachmentValidationResult | null {
  if (!prePassRenderer || typeof prePassRenderer !== 'object') {
    return null;
  }
  const ppr = prePassRenderer as BabylonPrePassRendererLike;
  if (!ppr.enabled || !Array.isArray(ppr._mrtTypes) || !Array.isArray(ppr._mrtFormats)) {
    return null;
  }

  const attachments: RenderTargetAttachmentSpec[] = [];
  const count = ppr.mrtCount ?? ppr._mrtTypes.length;
  for (let i = 0; i < count; i++) {
    const type = ppr._mrtTypes[i] ?? 0;
    const format = ppr._mrtFormats[i] ?? 5;
    const name = ppr._mrtNames?.[i] ?? `prePass_slot_${i}`;
    attachments.push({
      name,
      format: babylonTypeFormatToWebGPU(type, format, false),
      slot: i,
    });
  }

  return validateRenderPassAttachments(
    {
      passName: 'live-scene-prepass-mrt',
      sampleCount: Math.max(1, ppr.samples ?? 1),
      colorAttachments: attachments,
      depthStencilAttachment: {
        name: 'prepass-depthStencil',
        format: 'depth24plus-stencil8',
        sampleCount: Math.max(1, ppr.samples ?? 1),
      },
    },
    capabilities
  );
}

/**
 * Stateful manager providing continuous validation and deduplicated warnings
 * across initialization, settings changes, and runtime post-checks.
 */
export class GraphicsCompatibilityManager {
  private capabilities: GpuCapabilities;
  private loggedWarningSignatures = new Set<string>();
  private lastPlan: ValidatedGraphicsPlan | null = null;

  constructor(capabilities: GpuCapabilities) {
    this.capabilities = capabilities;
  }

  public getCapabilities(): GpuCapabilities {
    return this.capabilities;
  }

  public updateCapabilities(capabilities: GpuCapabilities) {
    this.capabilities = capabilities;
    this.lastPlan = null;
  }

  public getLastPlan(): ValidatedGraphicsPlan | null {
    return this.lastPlan;
  }

  public evaluate(
    requested: GraphicsSettings,
    options: PlanEvaluationOptions = {}
  ): ValidatedGraphicsPlan {
    const plan = resolveCompatibleGraphicsPlan(requested, this.capabilities, options);
    this.lastPlan = plan;

    if (!plan.recoverable || plan.fallbackSteps.length > 0) {
      if (!this.loggedWarningSignatures.has(plan.signature)) {
        this.loggedWarningSignatures.add(plan.signature);
        if (!plan.recoverable) {
          console.error(
            `[WebGPU Compatibility Guard] Unrecoverable graphics configuration on ${plan.backend}:`,
            plan.fallbackSteps
          );
        } else if (plan.disabledFeatures.length > 0) {
          console.warn(
            `[WebGPU Compatibility Guard] Applied ${plan.fallbackSteps.length} compatibility adjustment(s) on ${plan.backend}:`,
            plan.disabledFeatures.map((d) => `${d.feature}: ${d.reason}`)
          );
        }
      }
    }

    return plan;
  }

  public logDeduplicatedRuntimeWarning(key: string, message: string, details?: unknown) {
    if (this.loggedWarningSignatures.has(key)) return;
    this.loggedWarningSignatures.add(key);
    if (details !== undefined) {
      console.warn(message, details);
    } else {
      console.warn(message);
    }
  }
}
