import {
  DefaultRenderingPipeline,
  DirectionalLight,
  Engine,
  MirrorTexture,
  MotionBlurPostProcess,
  PBRMaterial,
  Plane,
  Scene,
  SSAO2RenderingPipeline,
  SSRRenderingPipeline,
  UniversalCamera,
} from '@babylonjs/core';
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
}

export interface WebGL2RenderConfig {
  hardwareScalingLevel: number;
  shadowMapSize: number;
  shadows: boolean;
  hdrPostProcess: boolean;
  bloom: boolean;
  fxaa: boolean;
  ssao: boolean;
  motionBlur: boolean;
  ssr: boolean;
  planarWaterReflection: boolean;
  resolvedSettings: GraphicsSettings;
}

export interface WebGL2PipelineHandles {
  defaultPipeline: DefaultRenderingPipeline | null;
  ssaoPipeline: SSAO2RenderingPipeline | null;
  ssrPipeline: SSRRenderingPipeline | null;
  motionBlur: MotionBlurPostProcess | null;
  mirrorTexture: MirrorTexture | null;
}

export class WebGL2UnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WebGL2UnavailableError';
  }
}

export function detectSoftwareWebGL2(): {
  supported: boolean;
  isSoftwareRenderer: boolean;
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
        rendererName: 'unavailable',
      };
    }

    let rendererName = 'WebGL2 Hardware Renderer';
    try {
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      if (dbg) {
        rendererName = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL));
      }
    } catch {
      // Ignore masked renderer strings
    }

    const loseCtx = gl.getExtension('WEBGL_lose_context');
    loseCtx?.loseContext();

    return {
      supported: true,
      isSoftwareRenderer: /SwiftShader|llvmpipe|Software/i.test(rendererName),
      rendererName,
    };
  } catch {
    return {
      supported: false,
      isSoftwareRenderer: false,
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
  isSoftwareRenderer: boolean
): Engine {
  const probe = detectSoftwareWebGL2();
  if (!probe.supported) {
    throw new WebGL2UnavailableError(
      'WebGL2 is required to run Iron Trajectory, but your browser or graphics driver does not support WebGL2.'
    );
  }

  const engine = new Engine(
    canvas,
    !isSoftwareRenderer,
    {
      preserveDrawingBuffer: false,
      stencil: true,
      antialias: !isSoftwareRenderer,
      powerPreference: 'high-performance',
      disableWebGL2Support: false,
      failIfMajorPerformanceCaveat: false,
    },
    !isSoftwareRenderer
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
  };
}

export function resolveWebGL2RenderConfig(
  requested: GraphicsSettings,
  caps: WebGL2Capabilities
): WebGL2RenderConfig {
  const isSw = caps.isSoftwareRenderer;
  const hardwareScalingLevel = isSw ? 1.5 : 1 / Math.max(0.5, Math.min(1.0, requested.renderScale));
  const shadowMapSize = isSw ? 512 : Math.min(2048, caps.maxTextureSize);

  const canPostProcess = !isSw;
  const canMrt = !isSw && caps.drawBuffersSupported && caps.maxDrawBuffers >= 2;
  const canSsr = canMrt && caps.texelFetchSupported;
  const hdrPostProcess =
    canPostProcess &&
    ((caps.halfFloatRenderSupported && caps.halfFloatFilterSupported) ||
      (caps.floatRenderSupported && caps.floatFilterSupported));

  const shadows = requested.shadows;
  const bloom = canPostProcess && requested.bloom;
  const fxaa = canPostProcess;
  const ssao = canMrt && requested.ssao;
  const motionBlur = canMrt && requested.motionBlur;
  const planarWaterReflection = canPostProcess && requested.rayTracedReflections;
  const ssr = canSsr && requested.rayTracedReflections;

  return {
    hardwareScalingLevel,
    shadowMapSize,
    shadows,
    hdrPostProcess,
    bloom,
    fxaa,
    ssao,
    motionBlur,
    ssr,
    planarWaterReflection,
    resolvedSettings: {
      shadows,
      ssao,
      bloom,
      motionBlur,
      rayTracedReflections: planarWaterReflection || ssr,
      renderScale: isSw ? 1 : requested.renderScale,
    },
  };
}

export function disposeWebGL2PostPipelines(handles: WebGL2PipelineHandles): void {
  handles.defaultPipeline?.dispose();
  handles.defaultPipeline = null;
  handles.ssaoPipeline?.dispose();
  handles.ssaoPipeline = null;
  handles.ssrPipeline?.dispose();
  handles.ssrPipeline = null;
  handles.motionBlur?.dispose();
  handles.motionBlur = null;
}

export function applyWebGL2RenderingPipeline(params: {
  scene: Scene;
  camera: UniversalCamera;
  engine: Engine;
  waterMat: PBRMaterial | null;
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

  engine.setHardwareScalingLevel(config.hardwareScalingLevel);

  if (sunLight) {
    sunLight.shadowEnabled = config.shadows;
  }

  // Dispose active post-processing pipelines cleanly before rebuilding
  disposeWebGL2PostPipelines(handles);

  // Planar water reflections via MirrorTexture (isolated from PrePass MRT)
  if (waterMat) {
    if (config.planarWaterReflection) {
      if (!handles.mirrorTexture) {
        handles.mirrorTexture = new MirrorTexture('water-mirror', 512, scene, true);
        handles.mirrorTexture.mirrorPlane = new Plane(0, -1, 0, waterLevel);
        handles.mirrorTexture.level = 0.55;
      }
      handles.mirrorTexture.noPrePassRenderer = true;
      waterMat.reflectionTexture = handles.mirrorTexture;
      refreshMirrorRenderList();
    } else {
      waterMat.reflectionTexture = null;
    }
  }

  if (caps.isSoftwareRenderer) {
    return config;
  }

  // 1. DefaultRenderingPipeline: ACES tone mapping, bloom, vignette & FXAA
  try {
    const pipeline = new DefaultRenderingPipeline(
      'main-post',
      config.hdrPostProcess,
      scene,
      [camera]
    );
    pipeline.samples = 1;
    pipeline.fxaaEnabled = config.fxaa;
    pipeline.bloomEnabled = config.bloom;
    pipeline.bloomThreshold = 0.78;
    pipeline.bloomWeight = 0.34;
    pipeline.bloomKernel = 48;
    pipeline.imageProcessingEnabled = true;
    pipeline.imageProcessing.toneMappingEnabled = true;
    pipeline.imageProcessing.toneMappingType = 1; // ACES
    pipeline.imageProcessing.exposure = 1.06;
    pipeline.imageProcessing.contrast = 1.12;
    pipeline.imageProcessing.vignetteEnabled = true;
    pipeline.imageProcessing.vignetteWeight = 1.15;
    handles.defaultPipeline = pipeline;
  } catch {
    handles.defaultPipeline = null;
  }

  // 2. Ambient Occlusion (SSAO2)
  if (config.ssao && SSAO2RenderingPipeline.IsSupported) {
    try {
      const ssao = new SSAO2RenderingPipeline('ssao2', scene, 0.5, [camera]);
      ssao.textureSamples = 1;
      ssao.radius = 2.4;
      ssao.totalStrength = 1.15;
      ssao.samples = 16;
      ssao.maxZ = 240;
      handles.ssaoPipeline = ssao;
    } catch {
      handles.ssaoPipeline = null;
    }
  }

  // 3. Motion Blur
  if (config.motionBlur) {
    try {
      const mb = new MotionBlurPostProcess('motion-blur', scene, 1.0, camera);
      mb.isObjectBased = true;
      mb.motionStrength = 0.45;
      mb.motionBlurSamples = 16;
      handles.motionBlur = mb;
    } catch {
      handles.motionBlur = null;
    }
  }

  // 4. Screen-Space Reflections (SSR) where supported on WebGL2
  if (config.ssr) {
    try {
      const ssr = new SSRRenderingPipeline('ssr-rt', scene, [camera], false);
      ssr.samples = 1;
      ssr.reflectionSpecularFalloffExponent = 2.0;
      ssr.strength = 0.45;
      ssr.step = 2.0;
      ssr.maxSteps = 48;
      handles.ssrPipeline = ssr;
    } catch {
      handles.ssrPipeline = null;
    }
  }

  return config;
}
