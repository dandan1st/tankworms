import type {
  GpuAdapterMetadata,
  GpuCapabilities,
  GpuDeviceLimits,
  GraphicsBackend,
  WebGPUTextureFormatId,
} from './types';

export const WEBGPU_BASELINE_LIMITS: GpuDeviceLimits = {
  maxColorAttachmentBytesPerSample: 32,
  maxColorAttachments: 8,
  maxTextureDimension2D: 8192,
  maxTextureArrayLayers: 256,
  maxSampledTexturesPerShaderStage: 16,
  maxSamplersPerShaderStage: 16,
  maxUniformBuffersPerShaderStage: 12,
  maxStorageBuffersPerShaderStage: 8,
  maxBindGroups: 4,
  maxStorageBufferBindingSize: 134217728,
  maxUniformBufferBindingSize: 65536,
};

const CORE_COLOR_FORMATS: WebGPUTextureFormatId[] = [
  'r8unorm',
  'r8uint',
  'r8sint',
  'rg8unorm',
  'rg8uint',
  'rg8sint',
  'r16uint',
  'r16sint',
  'r16float',
  'rgba8unorm',
  'rgba8unorm-srgb',
  'rgba8uint',
  'rgba8sint',
  'bgra8unorm',
  'bgra8unorm-srgb',
  'rgb10a2uint',
  'rgb10a2unorm',
  'rg16uint',
  'rg16sint',
  'rg16float',
  'r32uint',
  'r32sint',
  'r32float',
  'rg32uint',
  'rg32sint',
  'rg32float',
  'rgba16uint',
  'rgba16sint',
  'rgba16float',
  'rgba32uint',
  'rgba32sint',
  'rgba32float',
];

const TIER1_COLOR_FORMATS: WebGPUTextureFormatId[] = [
  'r8snorm',
  'rg8snorm',
  'rgba8snorm',
  'r16unorm',
  'r16snorm',
  'rg16unorm',
  'rg16snorm',
  'rgba16unorm',
  'rgba16snorm',
];

const CORE_DEPTH_STENCIL_FORMATS: WebGPUTextureFormatId[] = [
  'stencil8',
  'depth16unorm',
  'depth24plus',
  'depth24plus-stencil8',
  'depth32float',
];

function buildFormatSets(enabledFeatures: ReadonlySet<string>): {
  color: Set<WebGPUTextureFormatId>;
  depthStencil: Set<WebGPUTextureFormatId>;
} {
  const color = new Set<WebGPUTextureFormatId>(CORE_COLOR_FORMATS);
  if (enabledFeatures.has('rg11b10ufloat-renderable')) {
    color.add('rg11b10ufloat');
  }
  if (enabledFeatures.has('texture-formats-tier1')) {
    for (const fmt of TIER1_COLOR_FORMATS) {
      color.add(fmt);
    }
  }

  const depthStencil = new Set<WebGPUTextureFormatId>(CORE_DEPTH_STENCIL_FORMATS);
  if (enabledFeatures.has('depth32float-stencil8')) {
    depthStencil.add('depth32float-stencil8');
  }

  return { color, depthStencil };
}

export interface CapabilityOverrides {
  backend?: GraphicsBackend;
  isSoftwareRenderer?: boolean;
  limits?: Partial<GpuDeviceLimits>;
  enabledFeatures?: Iterable<string>;
  supportedFeatures?: Iterable<string>;
  adapter?: Partial<GpuAdapterMetadata>;
  supportedSampleCounts?: readonly number[];
  supportFloatTexturesResolve?: boolean;
  detectedFromLiveDevice?: boolean;
}

/**
 * Creates a conservative WebGPU capability snapshot suitable for fallback or unit tests.
 * Never assumes elevated device limits or optional features unless explicitly provided.
 */
export function createDefaultWebGPUCapabilities(overrides: CapabilityOverrides = {}): GpuCapabilities {
  const backend: GraphicsBackend = overrides.backend ?? 'WebGPU';
  const enabledFeatures = new Set<string>(overrides.enabledFeatures ?? []);
  const supportedFeatures = new Set<string>(overrides.supportedFeatures ?? enabledFeatures);
  const limits: GpuDeviceLimits = {
    ...WEBGPU_BASELINE_LIMITS,
    ...(overrides.limits ?? {}),
  };

  const { color, depthStencil } = buildFormatSets(enabledFeatures);

  return {
    backend,
    isSoftwareRenderer: overrides.isSoftwareRenderer ?? false,
    adapter: {
      vendor: overrides.adapter?.vendor ?? 'unknown',
      architecture: overrides.adapter?.architecture ?? 'unknown',
      device: overrides.adapter?.device ?? 'unknown',
      description: overrides.adapter?.description ?? 'WebGPU Adapter',
      isFallbackAdapter: overrides.adapter?.isFallbackAdapter ?? false,
    },
    limits,
    enabledFeatures,
    supportedFeatures,
    supportedColorFormats: color,
    supportedDepthStencilFormats: depthStencil,
    supportedSampleCounts: overrides.supportedSampleCounts ?? (backend === 'WebGPU' ? [1, 4] : [1, 2, 4]),
    supportFloatTexturesResolve: overrides.supportFloatTexturesResolve ?? false,
    supportFloat32Filterable: enabledFeatures.has('float32-filterable'),
    supportFloat32Blendable: enabledFeatures.has('float32-blendable'),
    supportRg11b10ufloatRenderable: enabledFeatures.has('rg11b10ufloat-renderable'),
    supportDepth32FloatStencil8: enabledFeatures.has('depth32float-stencil8'),
    supportTextureFormatsTier1: enabledFeatures.has('texture-formats-tier1'),
    detectedFromLiveDevice: overrides.detectedFromLiveDevice ?? false,
  };
}

interface BabylonWebGPUEngineLike {
  _device?: {
    limits?: Partial<GpuDeviceLimits>;
    features?: Iterable<string>;
  };
  _adapter?: {
    limits?: Partial<GpuDeviceLimits>;
    features?: Iterable<string>;
    info?: Partial<GpuAdapterMetadata>;
    isFallbackAdapter?: boolean;
  };
  _adapterInfo?: Partial<GpuAdapterMetadata>;
  _deviceLimits?: Partial<GpuDeviceLimits>;
  _deviceEnabledExtensions?: string[];
  _caps?: {
    maxTexturesImageUnits?: number;
    maxTextureSize?: number;
    maxDrawBuffers?: number;
    maxUniformBuffersPerShaderStage?: number;
    maxMSAASamples?: number;
    supportFloatTexturesResolve?: boolean;
    texture2DArrayMaxLayerCount?: number;
  };
}

interface BabylonWebGL2EngineLike {
  _gl?: WebGL2RenderingContext | WebGLRenderingContext;
  _caps?: {
    maxTexturesImageUnits?: number;
    maxTextureSize?: number;
    maxDrawBuffers?: number;
    maxUniformBuffersPerShaderStage?: number;
    maxMSAASamples?: number;
    supportFloatTexturesResolve?: boolean;
    texture2DArrayMaxLayerCount?: number;
    textureFloat?: boolean;
    textureFloatLinearFiltering?: boolean;
    textureHalfFloat?: boolean;
    textureHalfFloatLinearFiltering?: boolean;
    colorBufferFloat?: boolean;
  };
}

function readLimit(
  primary: Partial<GpuDeviceLimits> | undefined,
  secondary: Partial<GpuDeviceLimits> | undefined,
  key: keyof GpuDeviceLimits,
  fallback: number
): number {
  const val = primary?.[key] ?? secondary?.[key];
  return typeof val === 'number' && Number.isFinite(val) && val >= 0 ? val : fallback;
}

/**
 * Inspects the active Babylon.js engine and underlying WebGPU adapter/device (or WebGL2 context)
 * to build an accurate, device-grounded capability snapshot.
 */
export function detectGpuCapabilities(
  engine: unknown,
  backend: GraphicsBackend,
  isSoftwareRenderer: boolean
): GpuCapabilities {
  if (!engine || typeof engine !== 'object') {
    return createDefaultWebGPUCapabilities({ backend, isSoftwareRenderer });
  }

  if (backend === 'WebGPU') {
    const wgpu = engine as BabylonWebGPUEngineLike;
    const deviceLimits = wgpu._device?.limits ?? wgpu._deviceLimits;
    const adapterLimits = wgpu._adapter?.limits;
    const caps = wgpu._caps;

    const enabledFeatures = new Set<string>();
    if (wgpu._device?.features) {
      for (const f of wgpu._device.features) enabledFeatures.add(String(f));
    }
    if (Array.isArray(wgpu._deviceEnabledExtensions)) {
      for (const f of wgpu._deviceEnabledExtensions) enabledFeatures.add(String(f));
    }

    const supportedFeatures = new Set<string>(enabledFeatures);
    if (wgpu._adapter?.features) {
      for (const f of wgpu._adapter.features) supportedFeatures.add(String(f));
    }

    const limits: GpuDeviceLimits = {
      maxColorAttachmentBytesPerSample: readLimit(
        deviceLimits,
        undefined,
        'maxColorAttachmentBytesPerSample',
        WEBGPU_BASELINE_LIMITS.maxColorAttachmentBytesPerSample
      ),
      maxColorAttachments: readLimit(
        deviceLimits,
        undefined,
        'maxColorAttachments',
        caps?.maxDrawBuffers ?? WEBGPU_BASELINE_LIMITS.maxColorAttachments
      ),
      maxTextureDimension2D: readLimit(
        deviceLimits,
        adapterLimits,
        'maxTextureDimension2D',
        caps?.maxTextureSize ?? WEBGPU_BASELINE_LIMITS.maxTextureDimension2D
      ),
      maxTextureArrayLayers: readLimit(
        deviceLimits,
        adapterLimits,
        'maxTextureArrayLayers',
        caps?.texture2DArrayMaxLayerCount ?? WEBGPU_BASELINE_LIMITS.maxTextureArrayLayers
      ),
      maxSampledTexturesPerShaderStage: readLimit(
        deviceLimits,
        adapterLimits,
        'maxSampledTexturesPerShaderStage',
        caps?.maxTexturesImageUnits ?? WEBGPU_BASELINE_LIMITS.maxSampledTexturesPerShaderStage
      ),
      maxSamplersPerShaderStage: readLimit(
        deviceLimits,
        adapterLimits,
        'maxSamplersPerShaderStage',
        WEBGPU_BASELINE_LIMITS.maxSamplersPerShaderStage
      ),
      maxUniformBuffersPerShaderStage: readLimit(
        deviceLimits,
        adapterLimits,
        'maxUniformBuffersPerShaderStage',
        caps?.maxUniformBuffersPerShaderStage ?? WEBGPU_BASELINE_LIMITS.maxUniformBuffersPerShaderStage
      ),
      maxStorageBuffersPerShaderStage: readLimit(
        deviceLimits,
        adapterLimits,
        'maxStorageBuffersPerShaderStage',
        WEBGPU_BASELINE_LIMITS.maxStorageBuffersPerShaderStage
      ),
      maxBindGroups: readLimit(
        deviceLimits,
        adapterLimits,
        'maxBindGroups',
        WEBGPU_BASELINE_LIMITS.maxBindGroups
      ),
      maxStorageBufferBindingSize: readLimit(
        deviceLimits,
        adapterLimits,
        'maxStorageBufferBindingSize',
        WEBGPU_BASELINE_LIMITS.maxStorageBufferBindingSize
      ),
      maxUniformBufferBindingSize: readLimit(
        deviceLimits,
        adapterLimits,
        'maxUniformBufferBindingSize',
        WEBGPU_BASELINE_LIMITS.maxUniformBufferBindingSize
      ),
    };

    const rawInfo = wgpu._adapter?.info ?? wgpu._adapterInfo ?? {};
    const maxMsaa = caps?.maxMSAASamples ?? 4;
    const sampleCounts = maxMsaa >= 4 ? [1, 4] : [1];

    return createDefaultWebGPUCapabilities({
      backend: 'WebGPU',
      isSoftwareRenderer,
      limits,
      enabledFeatures,
      supportedFeatures,
      adapter: {
        vendor: rawInfo.vendor || 'unknown',
        architecture: rawInfo.architecture || 'unknown',
        device: rawInfo.device || 'unknown',
        description: rawInfo.description || 'WebGPU Device',
        isFallbackAdapter: Boolean(wgpu._adapter?.isFallbackAdapter),
      },
      supportedSampleCounts: sampleCounts,
      supportFloatTexturesResolve: Boolean(caps?.supportFloatTexturesResolve),
      detectedFromLiveDevice: Boolean(wgpu._device || wgpu._deviceLimits),
    });
  }

  // WebGL2 capability introspection
  const glEngine = engine as BabylonWebGL2EngineLike;
  const caps = glEngine._caps;
  const maxDrawBuffers = Math.max(1, caps?.maxDrawBuffers ?? 8);
  const maxMsaa = caps?.maxMSAASamples ?? 4;
  const sampleCounts = maxMsaa >= 4 ? [1, 2, 4] : maxMsaa >= 2 ? [1, 2] : [1];

  const enabledFeatures = new Set<string>();
  if (caps?.textureFloatLinearFiltering) {
    enabledFeatures.add('float32-filterable');
  }
  if (caps?.colorBufferFloat) {
    enabledFeatures.add('float32-blendable');
  }

  let adapterDesc = 'WebGL2 Renderer';
  try {
    const gl = glEngine._gl;
    if (gl) {
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      if (dbg) {
        adapterDesc = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL));
      }
    }
  } catch {
    // Ignore debug extension unavailability
  }

  return createDefaultWebGPUCapabilities({
    backend: 'WebGL2',
    isSoftwareRenderer,
    limits: {
      // WebGL2 does not enforce a 32-byte per-sample color attachment cap,
      // though keeping a generous realistic ceiling guards pathological MRT setups.
      maxColorAttachmentBytesPerSample: maxDrawBuffers * 16,
      maxColorAttachments: maxDrawBuffers,
      maxTextureDimension2D: caps?.maxTextureSize ?? 4096,
      maxTextureArrayLayers: caps?.texture2DArrayMaxLayerCount ?? 256,
      maxSampledTexturesPerShaderStage: caps?.maxTexturesImageUnits ?? 16,
      maxUniformBuffersPerShaderStage: caps?.maxUniformBuffersPerShaderStage ?? 12,
    },
    enabledFeatures,
    supportedFeatures: enabledFeatures,
    adapter: {
      vendor: 'WebGL2',
      architecture: isSoftwareRenderer ? 'software' : 'hardware',
      device: adapterDesc,
      description: adapterDesc,
      isFallbackAdapter: isSoftwareRenderer,
    },
    supportedSampleCounts: sampleCounts,
    supportFloatTexturesResolve: Boolean(caps?.supportFloatTexturesResolve),
    detectedFromLiveDevice: Boolean(caps),
  });
}
