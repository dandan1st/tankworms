import type {
  AttachmentByteBreakdown,
  AttachmentValidationResult,
  GpuCapabilities,
  RenderPassDescriptorSpec,
  TextureFormatSpec,
  WebGPUTextureFormatId,
} from './types';

/**
 * Authoritative WebGPU texture format table following W3C WebGPU spec
 * Section "Color Formats" & "Depth/Stencil Formats" (renderTargetPixelByteCost &
 * renderTargetComponentAlignment).
 */
export const WEBGPU_TEXTURE_FORMAT_SPECS: Record<WebGPUTextureFormatId, TextureFormatSpec> = {
  r8unorm: {
    format: 'r8unorm',
    pixelByteCost: 1,
    componentAlignment: 1,
    colorRenderable: true,
    multisampleable: true,
    isInteger: false,
    isDepthStencil: false,
    hasDepth: false,
    hasStencil: false,
  },
  r8snorm: {
    format: 'r8snorm',
    pixelByteCost: 1,
    componentAlignment: 1,
    colorRenderable: true,
    multisampleable: true,
    isInteger: false,
    isDepthStencil: false,
    hasDepth: false,
    hasStencil: false,
    requiredFeature: 'texture-formats-tier1',
  },
  r8uint: {
    format: 'r8uint',
    pixelByteCost: 1,
    componentAlignment: 1,
    colorRenderable: true,
    multisampleable: false,
    isInteger: true,
    isDepthStencil: false,
    hasDepth: false,
    hasStencil: false,
  },
  r8sint: {
    format: 'r8sint',
    pixelByteCost: 1,
    componentAlignment: 1,
    colorRenderable: true,
    multisampleable: false,
    isInteger: true,
    isDepthStencil: false,
    hasDepth: false,
    hasStencil: false,
  },
  r16uint: {
    format: 'r16uint',
    pixelByteCost: 2,
    componentAlignment: 2,
    colorRenderable: true,
    multisampleable: false,
    isInteger: true,
    isDepthStencil: false,
    hasDepth: false,
    hasStencil: false,
  },
  r16sint: {
    format: 'r16sint',
    pixelByteCost: 2,
    componentAlignment: 2,
    colorRenderable: true,
    multisampleable: false,
    isInteger: true,
    isDepthStencil: false,
    hasDepth: false,
    hasStencil: false,
  },
  r16float: {
    format: 'r16float',
    pixelByteCost: 2,
    componentAlignment: 2,
    colorRenderable: true,
    multisampleable: true,
    isInteger: false,
    isDepthStencil: false,
    hasDepth: false,
    hasStencil: false,
  },
  r16unorm: {
    format: 'r16unorm',
    pixelByteCost: 2,
    componentAlignment: 2,
    colorRenderable: true,
    multisampleable: true,
    isInteger: false,
    isDepthStencil: false,
    hasDepth: false,
    hasStencil: false,
    requiredFeature: 'texture-formats-tier1',
  },
  r16snorm: {
    format: 'r16snorm',
    pixelByteCost: 2,
    componentAlignment: 2,
    colorRenderable: true,
    multisampleable: true,
    isInteger: false,
    isDepthStencil: false,
    hasDepth: false,
    hasStencil: false,
    requiredFeature: 'texture-formats-tier1',
  },
  rg8unorm: {
    format: 'rg8unorm',
    pixelByteCost: 2,
    componentAlignment: 1,
    colorRenderable: true,
    multisampleable: true,
    isInteger: false,
    isDepthStencil: false,
    hasDepth: false,
    hasStencil: false,
  },
  rg8snorm: {
    format: 'rg8snorm',
    pixelByteCost: 2,
    componentAlignment: 1,
    colorRenderable: true,
    multisampleable: true,
    isInteger: false,
    isDepthStencil: false,
    hasDepth: false,
    hasStencil: false,
    requiredFeature: 'texture-formats-tier1',
  },
  rg8uint: {
    format: 'rg8uint',
    pixelByteCost: 2,
    componentAlignment: 1,
    colorRenderable: true,
    multisampleable: false,
    isInteger: true,
    isDepthStencil: false,
    hasDepth: false,
    hasStencil: false,
  },
  rg8sint: {
    format: 'rg8sint',
    pixelByteCost: 2,
    componentAlignment: 1,
    colorRenderable: true,
    multisampleable: false,
    isInteger: true,
    isDepthStencil: false,
    hasDepth: false,
    hasStencil: false,
  },
  r32uint: {
    format: 'r32uint',
    pixelByteCost: 4,
    componentAlignment: 4,
    colorRenderable: true,
    multisampleable: false,
    isInteger: true,
    isDepthStencil: false,
    hasDepth: false,
    hasStencil: false,
  },
  r32sint: {
    format: 'r32sint',
    pixelByteCost: 4,
    componentAlignment: 4,
    colorRenderable: true,
    multisampleable: false,
    isInteger: true,
    isDepthStencil: false,
    hasDepth: false,
    hasStencil: false,
  },
  r32float: {
    format: 'r32float',
    pixelByteCost: 4,
    componentAlignment: 4,
    colorRenderable: true,
    multisampleable: false,
    isInteger: false,
    isDepthStencil: false,
    hasDepth: false,
    hasStencil: false,
  },
  rg16uint: {
    format: 'rg16uint',
    pixelByteCost: 4,
    componentAlignment: 2,
    colorRenderable: true,
    multisampleable: false,
    isInteger: true,
    isDepthStencil: false,
    hasDepth: false,
    hasStencil: false,
  },
  rg16sint: {
    format: 'rg16sint',
    pixelByteCost: 4,
    componentAlignment: 2,
    colorRenderable: true,
    multisampleable: false,
    isInteger: true,
    isDepthStencil: false,
    hasDepth: false,
    hasStencil: false,
  },
  rg16float: {
    format: 'rg16float',
    pixelByteCost: 4,
    componentAlignment: 2,
    colorRenderable: true,
    multisampleable: true,
    isInteger: false,
    isDepthStencil: false,
    hasDepth: false,
    hasStencil: false,
  },
  rg16unorm: {
    format: 'rg16unorm',
    pixelByteCost: 4,
    componentAlignment: 2,
    colorRenderable: true,
    multisampleable: true,
    isInteger: false,
    isDepthStencil: false,
    hasDepth: false,
    hasStencil: false,
    requiredFeature: 'texture-formats-tier1',
  },
  rg16snorm: {
    format: 'rg16snorm',
    pixelByteCost: 4,
    componentAlignment: 2,
    colorRenderable: true,
    multisampleable: true,
    isInteger: false,
    isDepthStencil: false,
    hasDepth: false,
    hasStencil: false,
    requiredFeature: 'texture-formats-tier1',
  },
  rgba8unorm: {
    format: 'rgba8unorm',
    pixelByteCost: 4,
    componentAlignment: 1,
    colorRenderable: true,
    multisampleable: true,
    isInteger: false,
    isDepthStencil: false,
    hasDepth: false,
    hasStencil: false,
  },
  'rgba8unorm-srgb': {
    format: 'rgba8unorm-srgb',
    pixelByteCost: 4,
    componentAlignment: 1,
    colorRenderable: true,
    multisampleable: true,
    isInteger: false,
    isDepthStencil: false,
    hasDepth: false,
    hasStencil: false,
  },
  rgba8snorm: {
    format: 'rgba8snorm',
    pixelByteCost: 4,
    componentAlignment: 1,
    colorRenderable: true,
    multisampleable: true,
    isInteger: false,
    isDepthStencil: false,
    hasDepth: false,
    hasStencil: false,
    requiredFeature: 'texture-formats-tier1',
  },
  rgba8uint: {
    format: 'rgba8uint',
    pixelByteCost: 4,
    componentAlignment: 1,
    colorRenderable: true,
    multisampleable: false,
    isInteger: true,
    isDepthStencil: false,
    hasDepth: false,
    hasStencil: false,
  },
  rgba8sint: {
    format: 'rgba8sint',
    pixelByteCost: 4,
    componentAlignment: 1,
    colorRenderable: true,
    multisampleable: false,
    isInteger: true,
    isDepthStencil: false,
    hasDepth: false,
    hasStencil: false,
  },
  bgra8unorm: {
    format: 'bgra8unorm',
    pixelByteCost: 4,
    componentAlignment: 1,
    colorRenderable: true,
    multisampleable: true,
    isInteger: false,
    isDepthStencil: false,
    hasDepth: false,
    hasStencil: false,
  },
  'bgra8unorm-srgb': {
    format: 'bgra8unorm-srgb',
    pixelByteCost: 4,
    componentAlignment: 1,
    colorRenderable: true,
    multisampleable: true,
    isInteger: false,
    isDepthStencil: false,
    hasDepth: false,
    hasStencil: false,
  },
  rgb9e5ufloat: {
    format: 'rgb9e5ufloat',
    pixelByteCost: 4,
    componentAlignment: 4,
    colorRenderable: false,
    multisampleable: false,
    isInteger: false,
    isDepthStencil: false,
    hasDepth: false,
    hasStencil: false,
  },
  rgb10a2uint: {
    format: 'rgb10a2uint',
    pixelByteCost: 4,
    componentAlignment: 4,
    colorRenderable: true,
    multisampleable: false,
    isInteger: true,
    isDepthStencil: false,
    hasDepth: false,
    hasStencil: false,
  },
  rgb10a2unorm: {
    format: 'rgb10a2unorm',
    pixelByteCost: 4,
    componentAlignment: 4,
    colorRenderable: true,
    multisampleable: true,
    isInteger: false,
    isDepthStencil: false,
    hasDepth: false,
    hasStencil: false,
  },
  rg11b10ufloat: {
    format: 'rg11b10ufloat',
    pixelByteCost: 4,
    componentAlignment: 4,
    colorRenderable: true,
    multisampleable: true,
    isInteger: false,
    isDepthStencil: false,
    hasDepth: false,
    hasStencil: false,
    requiredFeature: 'rg11b10ufloat-renderable',
  },
  rg32uint: {
    format: 'rg32uint',
    pixelByteCost: 8,
    componentAlignment: 4,
    colorRenderable: true,
    multisampleable: false,
    isInteger: true,
    isDepthStencil: false,
    hasDepth: false,
    hasStencil: false,
  },
  rg32sint: {
    format: 'rg32sint',
    pixelByteCost: 8,
    componentAlignment: 4,
    colorRenderable: true,
    multisampleable: false,
    isInteger: true,
    isDepthStencil: false,
    hasDepth: false,
    hasStencil: false,
  },
  rg32float: {
    format: 'rg32float',
    pixelByteCost: 8,
    componentAlignment: 4,
    colorRenderable: true,
    multisampleable: false,
    isInteger: false,
    isDepthStencil: false,
    hasDepth: false,
    hasStencil: false,
  },
  rgba16uint: {
    format: 'rgba16uint',
    pixelByteCost: 8,
    componentAlignment: 2,
    colorRenderable: true,
    multisampleable: false,
    isInteger: true,
    isDepthStencil: false,
    hasDepth: false,
    hasStencil: false,
  },
  rgba16sint: {
    format: 'rgba16sint',
    pixelByteCost: 8,
    componentAlignment: 2,
    colorRenderable: true,
    multisampleable: false,
    isInteger: true,
    isDepthStencil: false,
    hasDepth: false,
    hasStencil: false,
  },
  rgba16float: {
    format: 'rgba16float',
    pixelByteCost: 8,
    componentAlignment: 2,
    colorRenderable: true,
    multisampleable: true,
    isInteger: false,
    isDepthStencil: false,
    hasDepth: false,
    hasStencil: false,
  },
  rgba16unorm: {
    format: 'rgba16unorm',
    pixelByteCost: 8,
    componentAlignment: 2,
    colorRenderable: true,
    multisampleable: true,
    isInteger: false,
    isDepthStencil: false,
    hasDepth: false,
    hasStencil: false,
    requiredFeature: 'texture-formats-tier1',
  },
  rgba16snorm: {
    format: 'rgba16snorm',
    pixelByteCost: 8,
    componentAlignment: 2,
    colorRenderable: true,
    multisampleable: true,
    isInteger: false,
    isDepthStencil: false,
    hasDepth: false,
    hasStencil: false,
    requiredFeature: 'texture-formats-tier1',
  },
  rgba32uint: {
    format: 'rgba32uint',
    pixelByteCost: 16,
    componentAlignment: 4,
    colorRenderable: true,
    multisampleable: false,
    isInteger: true,
    isDepthStencil: false,
    hasDepth: false,
    hasStencil: false,
  },
  rgba32sint: {
    format: 'rgba32sint',
    pixelByteCost: 16,
    componentAlignment: 4,
    colorRenderable: true,
    multisampleable: false,
    isInteger: true,
    isDepthStencil: false,
    hasDepth: false,
    hasStencil: false,
  },
  rgba32float: {
    format: 'rgba32float',
    pixelByteCost: 16,
    componentAlignment: 4,
    colorRenderable: true,
    multisampleable: false,
    isInteger: false,
    isDepthStencil: false,
    hasDepth: false,
    hasStencil: false,
  },
  stencil8: {
    format: 'stencil8',
    pixelByteCost: 0,
    componentAlignment: 1,
    colorRenderable: false,
    multisampleable: true,
    isInteger: false,
    isDepthStencil: true,
    hasDepth: false,
    hasStencil: true,
  },
  depth16unorm: {
    format: 'depth16unorm',
    pixelByteCost: 0,
    componentAlignment: 1,
    colorRenderable: false,
    multisampleable: true,
    isInteger: false,
    isDepthStencil: true,
    hasDepth: true,
    hasStencil: false,
  },
  depth24plus: {
    format: 'depth24plus',
    pixelByteCost: 0,
    componentAlignment: 1,
    colorRenderable: false,
    multisampleable: true,
    isInteger: false,
    isDepthStencil: true,
    hasDepth: true,
    hasStencil: false,
  },
  'depth24plus-stencil8': {
    format: 'depth24plus-stencil8',
    pixelByteCost: 0,
    componentAlignment: 1,
    colorRenderable: false,
    multisampleable: true,
    isInteger: false,
    isDepthStencil: true,
    hasDepth: true,
    hasStencil: true,
  },
  depth32float: {
    format: 'depth32float',
    pixelByteCost: 0,
    componentAlignment: 1,
    colorRenderable: false,
    multisampleable: true,
    isInteger: false,
    isDepthStencil: true,
    hasDepth: true,
    hasStencil: false,
  },
  'depth32float-stencil8': {
    format: 'depth32float-stencil8',
    pixelByteCost: 0,
    componentAlignment: 1,
    colorRenderable: false,
    multisampleable: true,
    isInteger: false,
    isDepthStencil: true,
    hasDepth: true,
    hasStencil: true,
    requiredFeature: 'depth32float-stencil8',
  },
};

/**
 * Translates Babylon.js Constants.TEXTURETYPE_* and Constants.TEXTUREFORMAT_* pairs
 * into WebGPU GPUTextureFormat strings, matching WebGPUTextureHelper.GetWebGPUTextureFormat.
 */
export function babylonTypeFormatToWebGPU(
  type: number,
  format: number,
  useSRGBBuffer = false
): WebGPUTextureFormatId {
  // TEXTURETYPE_UNSIGNED_BYTE = 0
  if (type === 0) {
    switch (format) {
      case 6: // RED
        return 'r8unorm';
      case 7: // RG
        return 'rg8unorm';
      case 8: // RED_INTEGER
        return 'r8uint';
      case 9: // RG_INTEGER
        return 'rg8uint';
      case 11: // RGBA_INTEGER
        return 'rgba8uint';
      case 12: // BGRA
        return useSRGBBuffer ? 'bgra8unorm-srgb' : 'bgra8unorm';
      case 5: // RGBA
      default:
        return useSRGBBuffer ? 'rgba8unorm-srgb' : 'rgba8unorm';
    }
  }

  // TEXTURETYPE_FLOAT = 1
  if (type === 1) {
    switch (format) {
      case 6: // RED
        return 'r32float';
      case 7: // RG
        return 'rg32float';
      case 5: // RGBA
      default:
        return 'rgba32float';
    }
  }

  // TEXTURETYPE_HALF_FLOAT = 2
  if (type === 2) {
    switch (format) {
      case 6: // RED
        return 'r16float';
      case 7: // RG
        return 'rg16float';
      case 5: // RGBA
      default:
        return 'rgba16float';
    }
  }

  // TEXTURETYPE_BYTE = 3
  if (type === 3) {
    switch (format) {
      case 6:
        return 'r8snorm';
      case 7:
        return 'rg8snorm';
      case 8:
        return 'r8sint';
      case 9:
        return 'rg8sint';
      case 11:
        return 'rgba8sint';
      default:
        return 'rgba8snorm';
    }
  }

  // TEXTURETYPE_SHORT = 4
  if (type === 4) {
    switch (format) {
      case 8:
        return 'r16sint';
      case 9:
        return 'rg16sint';
      default:
        return 'rgba16sint';
    }
  }

  // TEXTURETYPE_UNSIGNED_SHORT = 5
  if (type === 5) {
    switch (format) {
      case 8:
        return 'r16uint';
      case 9:
        return 'rg16uint';
      default:
        return 'rgba16uint';
    }
  }

  // TEXTURETYPE_INT = 6
  if (type === 6) {
    switch (format) {
      case 8:
        return 'r32sint';
      case 9:
        return 'rg32sint';
      default:
        return 'rgba32sint';
    }
  }

  // TEXTURETYPE_UNSIGNED_INT = 7
  if (type === 7) {
    switch (format) {
      case 8:
        return 'r32uint';
      case 9:
        return 'rg32uint';
      default:
        return 'rgba32uint';
    }
  }

  // TEXTURETYPE_UNSIGNED_INT_2_10_10_10_REV = 11
  if (type === 11) {
    return format === 11 ? 'rgb10a2uint' : 'rgb10a2unorm';
  }

  // TEXTURETYPE_UNSIGNED_INT_10F_11F_11F_REV = 13
  if (type === 13) {
    return 'rg11b10ufloat';
  }

  // TEXTURETYPE_UNSIGNED_INT_5_9_9_9_REV = 14
  if (type === 14) {
    return 'rgb9e5ufloat';
  }

  // Depth/stencil constants
  if (format === 13) return 'depth24plus-stencil8';
  if (format === 14) return 'depth32float';
  if (format === 15) return 'depth24plus';
  if (format === 16) return 'depth16unorm';
  if (format === 17) return 'depth32float-stencil8';
  if (format === 19) return 'stencil8';

  return useSRGBBuffer ? 'rgba8unorm-srgb' : 'rgba8unorm';
}

export function getTextureFormatSpec(format: WebGPUTextureFormatId): TextureFormatSpec | null {
  return WEBGPU_TEXTURE_FORMAT_SPECS[format] ?? null;
}

function alignUp(value: number, alignment: number): number {
  if (alignment <= 1) return value;
  return Math.ceil(value / alignment) * alignment;
}

/**
 * Validates a render pass's color attachments (count, exact aligned byte budget per sample,
 * format support, MSAA sample count compatibility) and validates depth/stencil separately
 * without folding depth/stencil bytes into the color attachment budget.
 */
export function validateRenderPassAttachments(
  passSpec: RenderPassDescriptorSpec,
  capabilities: GpuCapabilities
): AttachmentValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const breakdown: AttachmentByteBreakdown[] = [];

  const sampleCount = passSpec.sampleCount;
  if (!capabilities.supportedSampleCounts.includes(sampleCount)) {
    errors.push(
      `Sample count ${sampleCount} is not supported on ${capabilities.backend} (supported: [${capabilities.supportedSampleCounts.join(', ')}]).`
    );
  }

  const colorCount = passSpec.colorAttachments.length;
  const maxAttachments = capabilities.limits.maxColorAttachments;
  if (colorCount > maxAttachments) {
    errors.push(
      `Color attachment count (${colorCount}) exceeds device maxColorAttachments (${maxAttachments}).`
    );
  }

  let runningBytes = 0;

  for (let i = 0; i < passSpec.colorAttachments.length; i++) {
    const attachment = passSpec.colorAttachments[i];
    const spec = getTextureFormatSpec(attachment.format);

    if (!spec) {
      errors.push(`Attachment "${attachment.name}" uses unknown texture format "${attachment.format}".`);
      continue;
    }

    if (spec.isDepthStencil) {
      errors.push(
        `Attachment "${attachment.name}" uses depth/stencil format "${attachment.format}" in a color attachment slot.`
      );
      continue;
    }

    if (!spec.colorRenderable) {
      errors.push(
        `Color attachment "${attachment.name}" format "${attachment.format}" is not color-renderable in WebGPU.`
      );
    }

    if (
      capabilities.backend === 'WebGPU' &&
      spec.requiredFeature &&
      !capabilities.enabledFeatures.has(spec.requiredFeature)
    ) {
      errors.push(
        `Color attachment "${attachment.name}" format "${attachment.format}" requires WebGPU feature "${spec.requiredFeature}", which is not enabled on the device.`
      );
    }

    if (capabilities.backend === 'WebGPU' && !capabilities.supportedColorFormats.has(attachment.format)) {
      errors.push(
        `Color attachment "${attachment.name}" format "${attachment.format}" is not supported by the current device.`
      );
    }

    if (sampleCount > 1 && !spec.multisampleable) {
      errors.push(
        `Color attachment "${attachment.name}" format "${attachment.format}" cannot be multisampled (sampleCount=${sampleCount}).`
      );
    }

    if (
      attachment.width !== undefined &&
      attachment.width > capabilities.limits.maxTextureDimension2D
    ) {
      errors.push(
        `Color attachment "${attachment.name}" width (${attachment.width}) exceeds maxTextureDimension2D (${capabilities.limits.maxTextureDimension2D}).`
      );
    }

    if (
      attachment.height !== undefined &&
      attachment.height > capabilities.limits.maxTextureDimension2D
    ) {
      errors.push(
        `Color attachment "${attachment.name}" height (${attachment.height}) exceeds maxTextureDimension2D (${capabilities.limits.maxTextureDimension2D}).`
      );
    }

    // WebGPU spec rule:
    // alignedTotal = align(total, componentAlignment) + pixelByteCost
    const alignedStart = alignUp(runningBytes, spec.componentAlignment);
    const paddingBytes = alignedStart - runningBytes;
    const alignedEnd = alignedStart + spec.pixelByteCost;
    runningBytes = alignedEnd;

    breakdown.push({
      name: attachment.name,
      format: attachment.format,
      pixelByteCost: spec.pixelByteCost,
      alignment: spec.componentAlignment,
      alignedOffsetStart: alignedStart,
      alignedOffsetEnd: alignedEnd,
      paddingBytes,
    });
  }

  const maxBytes = capabilities.limits.maxColorAttachmentBytesPerSample;
  if (runningBytes > maxBytes) {
    errors.push(
      `Total color attachment bytes per sample (${runningBytes}) exceeds maximum (${maxBytes}).`
    );
  } else if (capabilities.backend === 'WebGPU' && runningBytes >= maxBytes - 2 && colorCount > 1) {
    warnings.push(
      `Pass "${passSpec.passName}" uses ${runningBytes}/${maxBytes} color attachment bytes per sample (${colorCount}/${maxAttachments} slots).`
    );
  }

  // Validate depth/stencil attachment separately (never added to color byte total)
  let depthStencilValid = true;
  let depthStencilFormat: WebGPUTextureFormatId | null = null;
  const ds = passSpec.depthStencilAttachment;

  if (ds) {
    depthStencilFormat = ds.format;
    const dsSpec = getTextureFormatSpec(ds.format);
    if (!dsSpec || !dsSpec.isDepthStencil) {
      depthStencilValid = false;
      errors.push(`Depth/stencil attachment "${ds.name}" uses non-depth/stencil format "${ds.format}".`);
    } else {
      if (
        capabilities.backend === 'WebGPU' &&
        dsSpec.requiredFeature &&
        !capabilities.enabledFeatures.has(dsSpec.requiredFeature)
      ) {
        depthStencilValid = false;
        errors.push(
          `Depth/stencil format "${ds.format}" requires WebGPU feature "${dsSpec.requiredFeature}", which is not enabled.`
        );
      }
      if (
        capabilities.backend === 'WebGPU' &&
        !capabilities.supportedDepthStencilFormats.has(ds.format)
      ) {
        depthStencilValid = false;
        errors.push(`Depth/stencil format "${ds.format}" is not supported by the current device.`);
      }
      const dsSamples = ds.sampleCount ?? sampleCount;
      if (dsSamples !== sampleCount) {
        depthStencilValid = false;
        errors.push(
          `Depth/stencil sample count (${dsSamples}) must match color attachment sample count (${sampleCount}).`
        );
      }
      if (sampleCount > 1 && !dsSpec.multisampleable) {
        depthStencilValid = false;
        errors.push(
          `Depth/stencil format "${ds.format}" does not support sampleCount=${sampleCount}.`
        );
      }
    }
  } else if (colorCount === 0) {
    errors.push(`Render pass "${passSpec.passName}" has neither color attachments nor a depth/stencil attachment.`);
  }

  return {
    valid: errors.length === 0 && depthStencilValid,
    passName: passSpec.passName,
    sampleCount,
    colorAttachmentCount: colorCount,
    maxColorAttachments: maxAttachments,
    totalBytesPerSample: runningBytes,
    maxColorAttachmentBytesPerSample: maxBytes,
    breakdown,
    depthStencilValid,
    depthStencilFormat,
    errors,
    warnings,
  };
}

/**
 * Throws a descriptive error before an invalid render pass configuration is created.
 * Use in strict pre-creation guards or tests when hard rejection is desired.
 */
export function assertRenderPassBudgetSafe(
  passSpec: RenderPassDescriptorSpec,
  capabilities: GpuCapabilities
): AttachmentValidationResult {
  const result = validateRenderPassAttachments(passSpec, capabilities);
  if (!result.valid) {
    throw new Error(
      `[WebGPU Compatibility Guard] Rejected render pass "${passSpec.passName}": ${result.errors.join(' ')}`
    );
  }
  return result;
}
