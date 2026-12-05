import {
  DefaultRenderingPipeline,
  DepthOfFieldEffectBlurLevel,
  DirectionalLight,
  Engine,
  GlowLayer,
  MirrorTexture,
  MotionBlurPostProcess,
  PBRMaterial,
  Plane,
  Scene,
  ShaderMaterial,
  SSAO2RenderingPipeline,
  SSRRenderingPipeline,
  UniversalCamera,
} from '@babylonjs/core';
import { EdgeDetectionPostProcess } from '@babylonjs/post-processes/edgeDetection/edgeDetectionPostProcess';
import type { GraphicsSettings } from './types';

export interface WebGL2Capabilities {
  webGLVersion: number;
  isSoftwareRenderer: boolean;
  rendererName: string;
  maxTextureSize: number;
  maxDrawBuffers: number;
  drawBuffersSupported: boolean;
  texelFetchSupported: boolean;
  halfFloatRenderSupported: boolean;
  halfFloatFilterSupported: boolean;
  floatRenderSupported: boolean;
  floatFilterSupported: boolean;
  maxMSAASamples: number;
  maxAnisotropy?: number;
  devicePixelRatio?: number;
}

export interface WebGL2RenderConfig {
  devicePixelRatio: number;
  hardwareScalingLevel: number;
  shadowMapSize: 512 | 1024 | 2048 | 4096;
  shadows: boolean;
  hdrPostProcess: boolean;
  bloom: boolean;
  fxaa: boolean;
  msaaSamples: 1 | 2 | 4;
  sharpen: boolean;
  ssao: boolean;
  ssaoRatio: 0.5 | 0.75 | 1.0;
  motionBlur: boolean;
  ssr: boolean;
  edgeDetection: boolean;
  planarWaterReflection: boolean;
  waterReflectionSize: 256 | 512 | 1024;
  resolvedSettings: GraphicsSettings;
}

export interface WebGL2PipelineHandles {
  defaultPipeline: DefaultRenderingPipeline | null;
  ssaoPipeline: SSAO2RenderingPipeline | null;
  ssrPipeline: SSRRenderingPipeline | null;
  motionBlur: MotionBlurPostProcess | null;
  edgeDetection?: EdgeDetectionPostProcess | null;
  mirrorTexture: MirrorTexture | null;
  glowLayer?: GlowLayer | null;
  appliedHdr?: boolean;
  appliedSsaoRatio?: number;
  appliedMirrorSize?: number;
  appliedHardwareScaling?: number;
}

export class WebGL2UnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WebGL2UnavailableError';
  }
}

export function isEmbeddedPreview(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top || window.frameElement !== null;
  } catch {
    return true;
  }
}

export function isSoftwareRendererName(rendererName: string): boolean {
  if (!rendererName) return false;
  return /SwiftShader|llvmpipe|softpipe|swrast|Basic Render Driver|Google SwiftShader|\bSoftware\b/i.test(
    rendererName
  );
}

export function detectSoftwareWebGL2(): {
  supported: boolean;
  isSoftwareRenderer: boolean;
  isEmbedded: boolean;
  rendererName: string;
} {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2', {
      stencil: true,
      powerPreference: 'high-performance',
    });
    if (!gl || !(gl instanceof WebGL2RenderingContext)) {
      return {
        supported: false,
        isSoftwareRenderer: false,
        isEmbedded: isEmbeddedPreview(),
        rendererName: 'unavailable',
      };
    }

    let rendererName = 'WebGL2 Hardware Renderer';
    try {
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      if (dbg) {
        const unmasked = gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL);
        if (unmasked) {
          rendererName = String(unmasked);
        }
      }
    } catch {
      // Ignore masked renderer strings
    }

    try {
      const loseCtx = gl.getExtension('WEBGL_lose_context');
      if (loseCtx) {
        loseCtx.loseContext();
      }
    } catch {
      // Ignore cleanup errors
    }

    const isEmbedded = isEmbeddedPreview();
    const isSw = isSoftwareRendererName(rendererName);

    return {
      supported: true,
      isSoftwareRenderer: isSw,
      isEmbedded,
      rendererName: isEmbedded ? `${rendererName} (Embedded Preview)` : rendererName,
    };
  } catch {
    return {
      supported: false,
      isSoftwareRenderer: false,
      isEmbedded: isEmbeddedPreview(),
      rendererName: 'unavailable',
    };
  }
}

/**
 * Initializes Babylon.js Engine exclusively with WebGL2.
 * Throws WebGL2UnavailableError if the browser or GPU driver lacks WebGL2 support.
 */
export function createWebGL2Engine(
  canvas: HTMLCanvasElement,
  isSoftwareRenderer?: boolean
): Engine {
  const probe = detectSoftwareWebGL2();
  if (!probe.supported) {
    throw new WebGL2UnavailableError(
      'WebGL2 is required to run Iron Trajectory, but your browser or graphics driver does not support WebGL2.'
    );
  }
  const isSw = isSoftwareRenderer ?? probe.isSoftwareRenderer;

  if (!canvas.width || canvas.width === 0 || !canvas.height || canvas.height === 0) {
    const w = canvas.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 800) || 800;
    const h = canvas.clientHeight || (typeof window !== 'undefined' ? window.innerHeight : 600) || 600;
    canvas.width = Math.max(100, w);
    canvas.height = Math.max(100, h);
  }

  const engine = new Engine(
    canvas,
    !isSw,
    {
      preserveDrawingBuffer: false,
      stencil: true,
      antialias: !isSw,
      powerPreference: 'high-performance',
      disableWebGL2Support: false,
      failIfMajorPerformanceCaveat: false,
    },
    !isSw
  );

  if (engine.webGLVersion < 2) {
    engine.dispose();
    throw new WebGL2UnavailableError(
      `WebGL2 is required, but context initialized as WebGL ${engine.webGLVersion}.`
    );
  }

  return engine;
}

export function inspectWebGL2Capabilities(
  engine: Engine,
  isSoftwareRenderer: boolean,
  rendererName = 'WebGL2'
): WebGL2Capabilities {
  const caps = engine.getCaps();
  const dpr =
    typeof window !== 'undefined' && typeof window.devicePixelRatio === 'number'
      ? Math.min(2, Math.max(1, window.devicePixelRatio))
      : 1;
  return {
    webGLVersion: engine.webGLVersion,
    isSoftwareRenderer,
    rendererName,
    maxTextureSize: caps.maxTextureSize || 4096,
    maxDrawBuffers: caps.maxDrawBuffers || 4,
    drawBuffersSupported: Boolean(caps.drawBuffersExtension),
    texelFetchSupported: Boolean(caps.texelFetch),
    halfFloatRenderSupported: Boolean(caps.textureHalfFloatRender),
    halfFloatFilterSupported: Boolean(caps.textureHalfFloatLinearFiltering),
    floatRenderSupported: Boolean(caps.textureFloatRender),
    floatFilterSupported: Boolean(caps.textureFloatLinearFiltering),
    maxMSAASamples: caps.maxMSAASamples || 1,
    maxAnisotropy: caps.maxAnisotropy || 8,
    devicePixelRatio: dpr,
  };
}

function clampShadowMapSize(
  requestedSize: number,
  maxTextureSize: number
): 512 | 1024 | 2048 | 4096 {
  const limit = Math.min(requestedSize, maxTextureSize);
  if (limit >= 4096) return 4096;
  if (limit >= 2048) return 2048;
  if (limit >= 1024) return 1024;
  return 512;
}

function clampWaterReflectionSize(
  requestedSize: number,
  maxTextureSize: number
): 256 | 512 | 1024 {
  const limit = Math.min(requestedSize, maxTextureSize);
  if (limit >= 1024) return 1024;
  if (limit >= 512) return 512;
  return 256;
}

function clampMsaaSamples(requestedSamples: number, maxSupported: number): 1 | 2 | 4 {
  const limit = Math.min(requestedSamples, Math.max(1, maxSupported));
  if (limit >= 4) return 4;
  if (limit >= 2) return 2;
  return 1;
}

export function resolveWebGL2RenderConfig(
  requested: GraphicsSettings,
  caps: WebGL2Capabilities
): WebGL2RenderConfig {
  const isSw = caps.isSoftwareRenderer;
  const effectiveDpr = isSw ? 1 : Math.min(2, Math.max(1, caps.devicePixelRatio ?? 1));
  const clampedRenderScale = isSw
    ? 1
    : Math.max(0.5, Math.min(1.0, Number.isFinite(requested.renderScale) ? requested.renderScale : 1));
  const hardwareScalingLevel = isSw ? 1.5 : 1 / (effectiveDpr * clampedRenderScale);

  const shadowMapSize = isSw
    ? 512
    : clampShadowMapSize(requested.shadowMapSize, caps.maxTextureSize);

  const canPostProcess = !isSw;
  const canMrt = !isSw && caps.drawBuffersSupported && caps.maxDrawBuffers >= 2;
  const canSsr = canMrt && caps.texelFetchSupported;
  const hdrPostProcess =
    canPostProcess &&
    ((caps.halfFloatRenderSupported && caps.halfFloatFilterSupported) ||
      (caps.floatRenderSupported && caps.floatFilterSupported));

  const shadows = requested.shadows;
  const bloom = canPostProcess && requested.bloom;
  const fxaa = canPostProcess && requested.fxaa;
  const sharpen = canPostProcess && requested.sharpen;
  const msaaSamples = canPostProcess
    ? clampMsaaSamples(requested.msaaSamples, caps.maxMSAASamples)
    : 1;
  const ssao = canMrt && requested.ssao;
  const ssaoRatio: 0.5 | 0.75 | 1.0 =
    requested.ssaoRatio >= 1.0 ? 1.0 : requested.ssaoRatio >= 0.75 ? 0.75 : 0.5;
  const motionBlur = canMrt && requested.motionBlur;
  const planarWaterReflection = canPostProcess && requested.planarWaterReflections;
  const ssr = canSsr && requested.ssr;
  const edgeDetection = canMrt && Boolean(requested.edgeDetection);
  const waterReflectionSize = isSw
    ? 256
    : clampWaterReflectionSize(requested.waterReflectionSize, caps.maxTextureSize);

  return {
    devicePixelRatio: effectiveDpr,
    hardwareScalingLevel,
    shadowMapSize,
    shadows,
    hdrPostProcess,
    bloom,
    fxaa,
    msaaSamples,
    sharpen,
    ssao,
    ssaoRatio,
    motionBlur,
    ssr,
    edgeDetection,
    planarWaterReflection,
    waterReflectionSize,
    resolvedSettings: {
      shadows,
      shadowMapSize,
      ssao,
      ssaoRatio,
      bloom,
      fxaa,
      msaaSamples,
      motionBlur,
      ssr,
      planarWaterReflections: planarWaterReflection,
      waterReflectionSize,
      renderScale: clampedRenderScale,
      sharpen,
      edgeDetection,
    },
  };
}

export function disposeWebGL2PostPipelines(handles: WebGL2PipelineHandles): void {
  handles.glowLayer?.dispose();
  handles.glowLayer = null;
  handles.defaultPipeline?.dispose();
  handles.defaultPipeline = null;
  handles.ssaoPipeline?.dispose();
  handles.ssaoPipeline = null;
  handles.ssrPipeline?.dispose();
  handles.ssrPipeline = null;
  handles.motionBlur?.dispose();
  handles.motionBlur = null;
  handles.edgeDetection?.dispose();
  handles.edgeDetection = null;
  handles.appliedHdr = undefined;
  handles.appliedSsaoRatio = undefined;
}

export function applyWebGL2RenderingPipeline(params: {
  scene: Scene;
  camera: UniversalCamera;
  engine: Engine;
  waterMat: PBRMaterial | ShaderMaterial | null;
  waterLevel: number;
  sunLight: DirectionalLight | null;
  requested: GraphicsSettings;
  caps: WebGL2Capabilities;
  handles: WebGL2PipelineHandles;
  refreshMirrorRenderList: () => void;
}): WebGL2RenderConfig {
  const {
    scene,
    camera,
    engine,
    waterMat,
    waterLevel,
    sunLight,
    requested,
    caps,
    handles,
    refreshMirrorRenderList,
  } = params;

  const config = resolveWebGL2RenderConfig(requested, caps);

  // Update hardware scaling only when needed to avoid redundant buffer reallocations
  if (
    handles.appliedHardwareScaling === undefined ||
    Math.abs(handles.appliedHardwareScaling - config.hardwareScalingLevel) > 1e-4
  ) {
    engine.setHardwareScalingLevel(config.hardwareScalingLevel);
    engine.resize();
    handles.appliedHardwareScaling = config.hardwareScalingLevel;
  }

  if (sunLight) {
    sunLight.shadowEnabled = config.shadows;
  }

  // Planar water reflections via MirrorTexture (independent of SSR!)
  if (waterMat) {
    if (config.planarWaterReflection) {
      if (!handles.mirrorTexture || handles.appliedMirrorSize !== config.waterReflectionSize) {
        handles.mirrorTexture?.dispose();
        handles.mirrorTexture = new MirrorTexture(
          'water-mirror',
          config.waterReflectionSize,
          scene,
          true
        );
        handles.mirrorTexture.level = 0.55;
        handles.appliedMirrorSize = config.waterReflectionSize;
      }
      handles.mirrorTexture.mirrorPlane = new Plane(0, -1, 0, waterLevel);
      handles.mirrorTexture.noPrePassRenderer = true;
      // Adaptive refresh: 2nd frame on Medium or 256px texture, every frame on 512px+ when performance is solid
      handles.mirrorTexture.refreshRate = config.waterReflectionSize <= 256 ? 2 : 1;
      if (waterMat instanceof PBRMaterial) {
        waterMat.reflectionTexture = handles.mirrorTexture;
      }
      refreshMirrorRenderList();
    } else {
      if (waterMat instanceof PBRMaterial) {
        waterMat.reflectionTexture = null;
      }
      if (handles.mirrorTexture) {
        handles.mirrorTexture.dispose();
        handles.mirrorTexture = null;
        handles.appliedMirrorSize = undefined;
      }
    }
  }

  if (caps.isSoftwareRenderer) {
    disposeWebGL2PostPipelines(handles);
    return config;
  }

  // 1. DefaultRenderingPipeline: update in-place when possible, rebuild only if HDR mode changed or missing
  if (handles.defaultPipeline && handles.appliedHdr !== config.hdrPostProcess) {
    handles.defaultPipeline.dispose();
    handles.defaultPipeline = null;
  }

  if (!handles.defaultPipeline) {
    try {
      const pipeline = new DefaultRenderingPipeline(
        'main-post',
        config.hdrPostProcess,
        scene,
        [camera]
      );
      pipeline.bloomThreshold = 0.9;
      pipeline.bloomWeight = 0.22;
      pipeline.bloomKernel = config.msaaSamples >= 4 ? 32 : 24;
      pipeline.bloomScale = 0.5;
      pipeline.imageProcessingEnabled = true;
      pipeline.imageProcessing.toneMappingEnabled = true;
      pipeline.imageProcessing.toneMappingType = 1; // ACES
      pipeline.imageProcessing.exposure = 1.04;
      pipeline.imageProcessing.contrast = 1.1;
      pipeline.imageProcessing.vignetteEnabled = true;
      pipeline.imageProcessing.vignetteWeight = 1.0;

      // Subtle optical Depth of Field (focusDistance updated dynamically in BattlefieldController)
      if (config.hdrPostProcess) {
        pipeline.depthOfFieldEnabled = true;
        pipeline.depthOfFieldBlurLevel = DepthOfFieldEffectBlurLevel.Low;
        if (pipeline.depthOfField) {
          pipeline.depthOfField.focalLength = 52;
          pipeline.depthOfField.fStop = 5.6;
          pipeline.depthOfField.focusDistance = 42000;
        }
      }
      handles.defaultPipeline = pipeline;
      handles.appliedHdr = config.hdrPostProcess;
    } catch {
      handles.defaultPipeline = null;
      handles.appliedHdr = undefined;
    }
  }

  if (handles.defaultPipeline) {
    const p = handles.defaultPipeline;
    p.samples = config.msaaSamples;
    p.fxaaEnabled = config.fxaa;
    p.bloomEnabled = config.bloom;
    p.depthOfFieldEnabled = config.hdrPostProcess && !caps.isSoftwareRenderer;
    p.sharpenEnabled = config.sharpen;
    if (config.sharpen && p.sharpen) {
      p.sharpen.edgeAmount = 0.22;
      p.sharpen.colorAmount = 1.0;
    }
  }

  // 2. Ambient Occlusion (SSAO2) - incremental lifecycle & clean optimized bilateral filter
  if (config.ssao && SSAO2RenderingPipeline.IsSupported) {
    if (handles.ssaoPipeline && handles.appliedSsaoRatio !== config.ssaoRatio) {
      handles.ssaoPipeline.dispose();
      handles.ssaoPipeline = null;
    }
    if (!handles.ssaoPipeline) {
      try {
        const ssao = new SSAO2RenderingPipeline(
          'ssao2',
          scene,
          {
            ssaoRatio: config.ssaoRatio,
            blurRatio: config.ssaoRatio >= 1.0 ? 1.0 : 0.5,
          },
          [camera]
        );
        ssao.radius = 1.45;
        ssao.totalStrength = 0.88;
        ssao.samples = config.ssaoRatio >= 1.0 ? 16 : config.ssaoRatio >= 0.75 ? 12 : 8;
        ssao.maxZ = 220;
        ssao.minZAspect = 0.2;
        ssao.expensiveBlur = config.ssaoRatio >= 1.0;
        ssao.bilateralSamples = config.ssaoRatio >= 1.0 ? 8 : config.ssaoRatio >= 0.75 ? 6 : 4;
        ssao.bilateralSoften = 0.25;
        ssao.bilateralTolerance = 0.08;
        handles.ssaoPipeline = ssao;
        handles.appliedSsaoRatio = config.ssaoRatio;
      } catch {
        handles.ssaoPipeline = null;
        handles.appliedSsaoRatio = undefined;
      }
    }
    if (handles.ssaoPipeline && handles.ssaoPipeline.textureSamples !== config.msaaSamples) {
      handles.ssaoPipeline.textureSamples = config.msaaSamples;
    }
  } else if (handles.ssaoPipeline) {
    handles.ssaoPipeline.dispose();
    handles.ssaoPipeline = null;
    handles.appliedSsaoRatio = undefined;
  }

  // 3. Motion Blur - off by default on High/Ultra, explicit toggle only
  if (config.motionBlur) {
    if (!handles.motionBlur) {
      try {
        const mb = new MotionBlurPostProcess('motion-blur', scene, 1.0, camera);
        mb.isObjectBased = true;
        mb.motionStrength = 0.4;
        mb.motionBlurSamples = 16;
        handles.motionBlur = mb;
      } catch {
        handles.motionBlur = null;
      }
    }
  } else if (handles.motionBlur) {
    handles.motionBlur.dispose();
    handles.motionBlur = null;
  }

  // 4. Screen-Space Reflections (SSR) - independent from planar water mirror
  if (config.ssr) {
    if (!handles.ssrPipeline) {
      try {
        const ssr = new SSRRenderingPipeline('ssr-rt', scene, [camera], false);
        ssr.reflectionSpecularFalloffExponent = 2.0;
        ssr.strength = 0.45;
        ssr.step = 2.0;
        ssr.maxSteps = 48;
        ssr.blurDispersionStrength = 0.015;
        handles.ssrPipeline = ssr;
      } catch {
        handles.ssrPipeline = null;
      }
    }
    if (handles.ssrPipeline && handles.ssrPipeline.samples !== config.msaaSamples) {
      handles.ssrPipeline.samples = config.msaaSamples;
    }
  } else if (handles.ssrPipeline) {
    handles.ssrPipeline.dispose();
    handles.ssrPipeline = null;
  }

  // 5. Optional Edge Detection Post-Process from @babylonjs/post-processes (opt-in only)
  if (config.edgeDetection && EdgeDetectionPostProcess.IsSupported) {
    if (!handles.edgeDetection) {
      try {
        const edge = new EdgeDetectionPostProcess('edge-outline', scene, 1.0, camera);
        edge.edgeIntensity = 0.16;
        edge.edgeWidth = 0.2;
        edge.renderMode = 0;
        handles.edgeDetection = edge;
      } catch {
        handles.edgeDetection = null;
      }
    }
  } else if (handles.edgeDetection) {
    handles.edgeDetection.dispose();
    handles.edgeDetection = null;
  }

  // 6. Single Shared GlowLayer for incandescent fireballs, embers, sparks, and muzzle flashes
  const shouldGlow = config.bloom && !caps.isSoftwareRenderer;
  if (shouldGlow) {
    if (!handles.glowLayer) {
      try {
        const glow = new GlowLayer('main-glow', scene, {
          mainTextureFixedSize: config.msaaSamples >= 4 ? 512 : 256,
          blurKernelSize: config.msaaSamples >= 4 ? 36 : 24,
        });
        glow.intensity = 0.42;
        handles.glowLayer = glow;
      } catch {
        handles.glowLayer = null;
      }
    }
    if (handles.glowLayer) {
      handles.glowLayer.isEnabled = true;
      handles.glowLayer.intensity = config.msaaSamples >= 4 ? 0.44 : 0.36;
    }
  } else if (handles.glowLayer) {
    handles.glowLayer.dispose();
    handles.glowLayer = null;
  }

  // Ensure resolvedSettings accurately reflects actual active handles
  const actualMsaa = (
    handles.defaultPipeline ? Math.min(4, Math.max(1, handles.defaultPipeline.samples)) : 1
  ) as 1 | 2 | 4;
  config.msaaSamples = actualMsaa;
  config.resolvedSettings = {
    ...config.resolvedSettings,
    msaaSamples: actualMsaa,
    fxaa: Boolean(handles.defaultPipeline?.fxaaEnabled),
    bloom: Boolean(handles.defaultPipeline?.bloomEnabled),
    sharpen: Boolean(handles.defaultPipeline?.sharpenEnabled),
    ssao: Boolean(handles.ssaoPipeline),
    motionBlur: Boolean(handles.motionBlur),
    ssr: Boolean(handles.ssrPipeline),
    edgeDetection: Boolean(handles.edgeDetection),
    planarWaterReflections: Boolean(waterMat ? handles.mirrorTexture : config.planarWaterReflection),
  };

  return config;
}
