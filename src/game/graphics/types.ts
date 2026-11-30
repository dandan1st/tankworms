import type { GraphicsSettings } from '../types';

export type GraphicsBackend = 'WebGPU' | 'WebGL2';

export type GraphicsQualityPreset = 'ultra' | 'high' | 'medium' | 'low' | 'custom';

export type GraphicsFeatureId =
  | 'shadows'
  | 'ssao'
  | 'bloom'
  | 'hdr'
  | 'motionBlur'
  | 'ssr'
  | 'planarWaterReflection'
  | 'msaa';

export type WebGPUOptionalFeature =
  | 'depth-clip-control'
  | 'depth32float-stencil8'
  | 'texture-compression-bc'
  | 'texture-compression-etc2'
  | 'texture-compression-astc'
  | 'timestamp-query'
  | 'indirect-first-instance'
  | 'shader-f16'
  | 'rg11b10ufloat-renderable'
  | 'bgra8unorm-storage'
  | 'float32-filterable'
  | 'float32-blendable'
  | 'clip-distances'
  | 'dual-source-blending'
  | 'texture-formats-tier1';

export type WebGPUTextureFormatId =
  | 'r8unorm'
  | 'r8snorm'
  | 'r8uint'
  | 'r8sint'
  | 'r16uint'
  | 'r16sint'
  | 'r16float'
  | 'r16unorm'
  | 'r16snorm'
  | 'rg8unorm'
  | 'rg8snorm'
  | 'rg8uint'
  | 'rg8sint'
  | 'r32uint'
  | 'r32sint'
  | 'r32float'
  | 'rg16uint'
  | 'rg16sint'
  | 'rg16float'
  | 'rg16unorm'
  | 'rg16snorm'
  | 'rgba8unorm'
  | 'rgba8unorm-srgb'
  | 'rgba8snorm'
  | 'rgba8uint'
  | 'rgba8sint'
  | 'bgra8unorm'
  | 'bgra8unorm-srgb'
  | 'rgb9e5ufloat'
  | 'rgb10a2uint'
  | 'rgb10a2unorm'
  | 'rg11b10ufloat'
  | 'rg32uint'
  | 'rg32sint'
  | 'rg32float'
  | 'rgba16uint'
  | 'rgba16sint'
  | 'rgba16float'
  | 'rgba16unorm'
  | 'rgba16snorm'
  | 'rgba32uint'
  | 'rgba32sint'
  | 'rgba32float'
  | 'stencil8'
  | 'depth16unorm'
  | 'depth24plus'
  | 'depth24plus-stencil8'
  | 'depth32float'
  | 'depth32float-stencil8';

export interface TextureFormatSpec {
  format: WebGPUTextureFormatId;
  /** Color attachment byte cost per sample (0 for depth/stencil-only formats). */
  pixelByteCost: number;
  /** Component alignment in bytes required by WebGPU color attachment layout rules. */
  componentAlignment: number;
  colorRenderable: boolean;
  multisampleable: boolean;
  isInteger: boolean;
  isDepthStencil: boolean;
  hasDepth: boolean;
  hasStencil: boolean;
  requiredFeature?: WebGPUOptionalFeature;
}

export interface GpuDeviceLimits {
  maxColorAttachmentBytesPerSample: number;
  maxColorAttachments: number;
  maxTextureDimension2D: number;
  maxTextureArrayLayers: number;
  maxSampledTexturesPerShaderStage: number;
  maxSamplersPerShaderStage: number;
  maxUniformBuffersPerShaderStage: number;
  maxStorageBuffersPerShaderStage: number;
  maxBindGroups: number;
  maxStorageBufferBindingSize: number;
  maxUniformBufferBindingSize: number;
}

export interface GpuAdapterMetadata {
  vendor: string;
  architecture: string;
  device: string;
  description: string;
  isFallbackAdapter: boolean;
}

export interface GpuCapabilities {
  backend: GraphicsBackend;
  isSoftwareRenderer: boolean;
  adapter: GpuAdapterMetadata;
  limits: GpuDeviceLimits;
  enabledFeatures: ReadonlySet<string>;
  supportedFeatures: ReadonlySet<string>;
  supportedColorFormats: ReadonlySet<WebGPUTextureFormatId>;
  supportedDepthStencilFormats: ReadonlySet<WebGPUTextureFormatId>;
  supportedSampleCounts: readonly number[];
  supportFloatTexturesResolve: boolean;
  supportFloat32Filterable: boolean;
  supportFloat32Blendable: boolean;
  supportRg11b10ufloatRenderable: boolean;
  supportDepth32FloatStencil8: boolean;
  supportTextureFormatsTier1: boolean;
  detectedFromLiveDevice: boolean;
}

export interface RenderTargetAttachmentSpec {
  name: string;
  format: WebGPUTextureFormatId;
  /** Optional explicit width/height for 2D dimension validation. */
  width?: number;
  height?: number;
  /** Optional MRT slot index if sparse or non-zero-based. */
  slot?: number;
}

export interface DepthStencilAttachmentSpec {
  name: string;
  format: WebGPUTextureFormatId;
  sampleCount?: number;
  depthReadOnly?: boolean;
  stencilReadOnly?: boolean;
}

export interface RenderPassDescriptorSpec {
  passName: string;
  sampleCount: number;
  colorAttachments: readonly RenderTargetAttachmentSpec[];
  depthStencilAttachment?: DepthStencilAttachmentSpec | null;
}

export interface AttachmentByteBreakdown {
  name: string;
  format: WebGPUTextureFormatId;
  pixelByteCost: number;
  alignment: number;
  alignedOffsetStart: number;
  alignedOffsetEnd: number;
  paddingBytes: number;
}

export interface AttachmentValidationResult {
  valid: boolean;
  passName: string;
  sampleCount: number;
  colorAttachmentCount: number;
  maxColorAttachments: number;
  totalBytesPerSample: number;
  maxColorAttachmentBytesPerSample: number;
  breakdown: AttachmentByteBreakdown[];
  depthStencilValid: boolean;
  depthStencilFormat: WebGPUTextureFormatId | null;
  errors: string[];
  warnings: string[];
}

export interface DisabledFeatureInfo {
  feature: GraphicsFeatureId;
  reason: string;
}

export interface RenderPassPlanRecord {
  passName: string;
  active: boolean;
  validation: AttachmentValidationResult;
  note?: string;
}

export interface ResolvedPipelineOptions {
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

export interface ValidatedGraphicsPlan {
  recoverable: boolean;
  backend: GraphicsBackend;
  preset: GraphicsQualityPreset;
  requested: GraphicsSettings;
  resolved: GraphicsSettings;
  pipelineOptions: ResolvedPipelineOptions;
  passes: RenderPassPlanRecord[];
  disabledFeatures: DisabledFeatureInfo[];
  fallbackSteps: string[];
  signature: string;
}

export interface GraphicsCompatibilitySummary {
  backend: GraphicsBackend;
  preset: GraphicsQualityPreset;
  maxColorAttachmentBytesPerSample: number;
  maxColorAttachments: number;
  activeMrtBytesPerSample: number;
  activeMrtCount: number;
  disabledFeatures: DisabledFeatureInfo[];
  fallbackSteps: string[];
}
