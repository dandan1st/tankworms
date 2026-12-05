import {
  CascadedShadowGenerator,
  Color3,
  DirectionalLight,
  DynamicTexture,
  Engine,
  HemisphericLight,
  Matrix,
  Mesh,
  MeshBuilder,
  PBRMaterial,
  Plane,
  PointLight,
  Quaternion,
  Scene,
  SceneInstrumentation,
  ShadowGenerator,
  StandardMaterial,
  Texture,
  TransformNode,
  UniversalCamera,
  Vector3,
  VertexBuffer,
  VertexData,
} from '@babylonjs/core';
import { soundEngine } from './audio';
import {
  calculateBlastDamage,
  carveCraterInHeightmap,
  computeMuzzleOrigin,
  computeMuzzleVelocity,
  computeTerrainRegionBounds,
  sampleBallisticArc,
  sampleHeightFromGrid,
  sampleTerrainNormal,
  spawnClusterSubmunitions,
  stepProjectile,
  updateTerrainRegionPositionsAndNormals,
  type ProjectileState,
} from './ballistics';
import { generateLevelCover, generateLevelHeightmap, getLevelById } from './levels';
import {
  buildStrikeJet,
  buildTankRig,
  updateTankLivery,
  type CoverRig,
  type TankRig,
} from './meshBuilders';
import { buildCoverRigCustom } from './proceduralAssets';
import {
  checkWinnerTeam,
  computeAIFiringSolution,
  createTankSquads,
  createWeatherForLevel,
  getNextAliveTankId,
} from './rules';
import { AssetLoader } from './graphics/loaders/AssetLoader';
import { ProceduralTextureFactory } from './graphics/procedural/ProceduralTextureFactory';
import { BattlefieldCameraController } from './camera/BattlefieldCameraController';
import { TerrainVisibilityController } from './camera/TerrainVisibilityController';
import { createTerrainPBRCustomMaterial } from './nature/NatureMaterials';
import { BabylonUIManager } from './ui/BabylonUIManager';
import { HavokManager } from './physics/HavokManager';
import { DebrisPhysics } from './physics/DebrisPhysics';
import { DestructionPhysics } from './physics/DestructionPhysics';
import { VFXMaterials } from './vfx/VFXMaterials';
import { VFXManager } from './vfx/VFXManager';
import { resolveCoverImpactSurface, type ImpactSurfaceKind } from './vfx/ImpactVFX';
import type { TimeOfDayPreset } from './atmosphere/SunSystem';
import type {
  WeatherOverrideParams,
  WeatherReactionSettings,
} from './environment/SurfaceStateManager';
import { WorldController } from './world/WorldController';
import type { WeatherPresetId } from './world/WorldState';
import type {
  EnvironmentStudioConfig,
  EnvironmentDiagnostics,
  StudioSectionKey,
  FullStudioPresetPayload,
} from './world/StudioConfig';
import type { WorldQualityTier } from './world/WorldConfig';
import {
  detectMatchingQualityTier,
  getEnvironmentQualityProfile,
  qualityProfileToGraphicsSettings,
} from './performance/EnvironmentQuality';
import {
  applyWebGL2RenderingPipeline,
  createWebGL2Engine,
  detectSoftwareWebGL2,
  disposeWebGL2PostPipelines,
  inspectWebGL2Capabilities,
  isEmbeddedPreview,
  WebGL2UnavailableError,
  type WebGL2Capabilities,
  type WebGL2PipelineHandles,
} from './webgl2Pipeline';
import {
  AMMO_SPECS,
  type AmmoType,
  type CameraMode,
  type CoverObject,
  type GamePhase,
  type GraphicsSettings,
  type HudSnapshot,
  type LevelConfig,
  type MatchStats,
  type RenderPipelineDiagnostics,
  type SmokeZone,
  type TankLivery,
  type TankState,
  type TankUpgrades,
  type WeatherState,
} from './types';

interface AirstrikeSequence {
  active: boolean;
  ownerId: string;
  targetX: number;
  targetZ: number;
  jetX: number;
  bombsDropped: number;
  timer: number;
}

export class BattlefieldController {
  private canvas: HTMLCanvasElement;
  private engine: Engine | null = null;
  private scene: Scene | null = null;
  private camera: UniversalCamera | null = null;
  private sunLight: DirectionalLight | null = null;
  private hemiLight: HemisphericLight | null = null;
  private shadowGenerator: CascadedShadowGenerator | null = null;
  private sceneInstrumentation: SceneInstrumentation | null = null;
  private currentShadowMapSize = 1024;
  private currentShadowSoftness: number | null = null;
  private currentShadowDistance: number | null = null;

  private pipelineHandles: WebGL2PipelineHandles = {
    defaultPipeline: null,
    ssaoPipeline: null,
    ssrPipeline: null,
    motionBlur: null,
    mirrorTexture: null,
  };

  private isSoftwareGl = false;
  private webgl2Caps: WebGL2Capabilities = {
    webGLVersion: 2,
    isSoftwareRenderer: false,
    rendererName: 'WebGL2',
    maxTextureSize: 4096,
    maxDrawBuffers: 4,
    drawBuffersSupported: true,
    texelFetchSupported: true,
    halfFloatRenderSupported: true,
    halfFloatFilterSupported: true,
    floatRenderSupported: true,
    floatFilterSupported: true,
    maxMSAASamples: 4,
  };
  private engineError: string | null = null;
  private disposed = false;
  private rafId: number | null = null;
  private softwareTimerId: ReturnType<typeof setTimeout> | null = null;

  private currentFps = 60;
  private avgFrameTimeMs = 16.6;
  private worstFrameTimeMs = 16.6;
  private lastSimTimeMs = 0;
  private lastCatchupSteps = 0;
  private lastCpuRenderTimeMs = 0;
  private lastCpuTotalTimeMs = 0;
  private timeAccumulator = 0;
  private readonly FIXED_DT = 1 / 60;
  private envSyncAccum = 0;
  private coverSwayAccum = 0;
  private adaptiveWarmupTimer = 3.5;
  private adaptiveHighFrameTimeSec = 0;
  private adaptiveCooldownTimer = 0;

  private level: LevelConfig = getLevelById('verdant-valley');
  private heights: Float32Array = new Float32Array(0);
  private scorchMask: Float32Array = new Float32Array(0);
  private terrainPositions: Float32Array | null = null;
  private terrainNormals: Float32Array | null = null;
  private terrainColors: Float32Array | null = null;
  private terrainMesh: Mesh | null = null;
  private terrainMat: PBRMaterial | null = null;

  private armorTex: Texture | null = null;
  private concreteTex: Texture | null = null;
  private woodCrateTex: Texture | null = null;
  private textureFactory: ProceduralTextureFactory | null = null;
  private assetLoader: AssetLoader | null = null;
  private babylonUI: BabylonUIManager | null = null;

  private tanks: TankState[] = [];
  private tankRigs: Map<string, TankRig> = new Map();
  private covers: CoverObject[] = [];
  private coverRigs: Map<string, CoverRig> = new Map();
  private smokeZones: SmokeZone[] = [];

  private activeProjectiles: ProjectileState[] = [];
  private projectileMeshes: Map<string, Mesh> = new Map();
  private arcDots: Mesh[] = [];
  private strikeJet: TransformNode | null = null;
  private airstrike: AirstrikeSequence = {
    active: false,
    ownerId: '',
    targetX: 0,
    targetZ: 0,
    jetX: -140,
    bombsDropped: 0,
    timer: 0,
  };

  private worldController: WorldController | null = null;
  private havokManager: HavokManager | null = null;
  private debrisPhysics: DebrisPhysics | null = null;
  private destructionPhysics: DestructionPhysics | null = null;
  private vfxManager: VFXManager | null = null;
  private flashLight: PointLight | null = null;
  private flashTimer = 0;

  private phase: GamePhase = 'title';
  private turnNumber = 1;
  private activeTankId = 'p1';
  private weather: WeatherState;
  private cameraMode: CameraMode = 'dynamic';
  private trackProjectile = true;
  private graphics: GraphicsSettings = qualityProfileToGraphicsSettings('medium', false);

  private playerLivery: TankLivery;
  private playerUpgrades: TankUpgrades;
  private chargingPower: number | null = null;
  private chargeDir = 1;
  private impactHoldTimer = 0;
  private impactFocusPoint: Vector3 | null = null;
  private aiThinkTimer = 0;
  private shakeTrauma = 0;
  private elapsedTime = 0;
  private matchStartTime = 0;
  private cratersCarved = 0;
  private directHits = 0;
  private coverDestroyed = 0;
  private lastEventBanner: string | null = null;
  private bannerTimer = 0;
  private treadSoundCooldown = 0;
  private hudEmitAccum = 0;

  private camPos = new Vector3(0, 32, -82);
  private camTarget = new Vector3(0, 4, 0);
  private cameraController = new BattlefieldCameraController();
  private terrainVisibility = new TerrainVisibilityController();
  private keysPressed = new Set<string>();
  private isDragging = false;
  private dragMode: 'orbit' | 'pan' = 'orbit';
  private lastPointerX = 0;
  private lastPointerY = 0;

  private freeCameraActive = false;
  private savedCamState: {
    mode: CameraMode;
    pos: Vector3;
    target: Vector3;
  } | null = null;
  private freeCamYaw = 0;
  private freeCamPitch = 0.25;

  private onHudUpdate: (snapshot: HudSnapshot) => void;
  private resizeObserver: ResizeObserver | null = null;

  constructor(
    canvas: HTMLCanvasElement,
    initialLivery: TankLivery,
    initialUpgrades: TankUpgrades,
    onHudUpdate: (snapshot: HudSnapshot) => void
  ) {
    this.canvas = canvas;
    this.playerLivery = initialLivery;
    this.playerUpgrades = initialUpgrades;
    this.onHudUpdate = onHudUpdate;
    this.weather = createWeatherForLevel(this.level, 1);
  }

  private ensureValidCanvasDimensions(): Promise<DOMRect> {
    return new Promise((resolve) => {
      if (!this.canvas) {
        resolve({
          width: 800,
          height: 600,
          top: 0,
          left: 0,
          bottom: 600,
          right: 800,
          x: 0,
          y: 0,
          toJSON: () => {},
        } as DOMRect);
        return;
      }
      let rect = this.canvas.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        resolve(rect);
        return;
      }
      let attempts = 0;
      const check = () => {
        if (this.disposed || !this.canvas) {
          resolve(this.canvas ? this.canvas.getBoundingClientRect() : rect);
          return;
        }
        rect = this.canvas.getBoundingClientRect();
        if ((rect.width > 0 && rect.height > 0) || attempts > 120) {
          resolve(rect);
        } else {
          attempts++;
          requestAnimationFrame(check);
        }
      };
      requestAnimationFrame(check);
    });
  }

  public async init(initialPhase: GamePhase = 'title', levelId = 'verdant-valley') {
    if (this.engine || this.scene || this.disposed) return;
    this.phase = initialPhase;
    this.level = getLevelById(levelId);
    this.engineError = null;

    const rect = await this.ensureValidCanvasDimensions();
    const cssWidth = rect.width > 0 ? rect.width : (this.canvas.clientWidth || 800);
    const cssHeight = rect.height > 0 ? rect.height : (this.canvas.clientHeight || 600);
    const dpr = typeof window !== 'undefined' ? Math.min(2, Math.max(1, window.devicePixelRatio || 1)) : 1;

    const probe = detectSoftwareWebGL2();
    this.isSoftwareGl = probe.isSoftwareRenderer;

    this.canvas.width = Math.round(cssWidth * (this.isSoftwareGl ? 1 : dpr));
    this.canvas.height = Math.round(cssHeight * (this.isSoftwareGl ? 1 : dpr));

    console.log('[Tankworms Init] Canvas CSS:', { width: cssWidth, height: cssHeight }, 'Backing Store:', { width: this.canvas.width, height: this.canvas.height }, 'BoundingClientRect:', rect, 'Renderer:', probe.rendererName, 'Software:', this.isSoftwareGl);

    try {
      this.engine = createWebGL2Engine(this.canvas, this.isSoftwareGl);
    } catch (err) {
      this.engine = null;
      this.engineError =
        err instanceof WebGL2UnavailableError
          ? err.message
          : 'Unable to initialize WebGL2 graphics context. Please ensure hardware acceleration and WebGL2 are enabled in your browser.';
      this.emitHud();
      return;
    }

    this.engine.setSize(cssWidth, cssHeight);
    this.engine.resize();

    this.webgl2Caps = inspectWebGL2Capabilities(
      this.engine,
      this.isSoftwareGl,
      probe.rendererName
    );

    const initialProfile = getEnvironmentQualityProfile(
      this.isSoftwareGl ? 'low' : 'medium',
      this.isSoftwareGl
    );
    this.graphics = qualityProfileToGraphicsSettings(initialProfile, this.isSoftwareGl);

    this.engine.setHardwareScalingLevel(1.0);

    if (this.disposed) {
      this.engine.dispose();
      return;
    }

    this.scene = new Scene(this.engine);
    this.scene.useRightHandedSystem = false;
    this.sceneInstrumentation = new SceneInstrumentation(this.scene);
    this.sceneInstrumentation.captureActiveMeshesEvaluationTime = false;
    this.sceneInstrumentation.captureRenderTime = true;
    this.sceneInstrumentation.captureFrameTime = true;

    this.camera = new UniversalCamera('main-cam', new Vector3(0, 32, -82), this.scene);
    this.camera.minZ = 0.5;
    this.camera.maxZ = 1800;
    this.camera.fov = 0.54;

    this.worldController = new WorldController(this.level, this.isSoftwareGl);
    this.textureFactory = new ProceduralTextureFactory(
      this.scene,
      this.worldController.getConfig().qualityTier,
      this.isSoftwareGl,
      this.worldController.getConfig().anisotropy
    );
    this.assetLoader = new AssetLoader(this.scene);
    this.babylonUI = new BabylonUIManager(this.scene);

    const tier = this.worldController.getConfig().qualityTier;
    this.havokManager = new HavokManager(this.scene, tier, this.isSoftwareGl);
    const vfxMaterials = new VFXMaterials(this.scene);
    this.debrisPhysics = new DebrisPhysics(this.scene, this.havokManager, vfxMaterials);
    this.destructionPhysics = new DestructionPhysics(this.havokManager, this.debrisPhysics);
    this.vfxManager = new VFXManager({
      scene: this.scene,
      debrisPhysics: this.debrisPhysics,
      materials: vfxMaterials,
      tier,
      isSoftwareRenderer: this.isSoftwareGl,
      sampleTerrainHeight: (x, z) => sampleHeightFromGrid(this.heights, this.level, x, z),
    });
    this.havokManager.onReady(() => {
      if (this.disposed) return;
      this.havokManager?.rebuildTerrainCollidersFromGrid(
        this.level,
        (x, z) => sampleHeightFromGrid(this.heights, this.level, x, z)
      );
      this.havokManager?.syncStaticCoverColliders(
        this.covers,
        (id) => this.coverRigs.get(id)?.root
      );
      this.havokManager?.syncTankShields(
        this.tanks,
        (id) => this.tankRigs.get(id)?.root
      );
    });

    this.setupLighting();
    this.setupSharedTextures();
    this.setupPools();
    this.loadLevel(this.level.id, this.phase);
    this.applyGraphicsSettings(this.graphics);
    this.attachInputListeners();

    if (this.isSoftwareGl) {
      this.engine.setHardwareScalingLevel(1.25);
    }

    let lastW = 0;
    let lastH = 0;
    this.resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const cr = entry.contentRect;
        const w = cr ? cr.width : (this.canvas?.clientWidth ?? 0);
        const h = cr ? cr.height : (this.canvas?.clientHeight ?? 0);
        if (w > 0 && h > 0 && (Math.abs(w - lastW) > 2 || Math.abs(h - lastH) > 2)) {
          lastW = w;
          lastH = h;
          this.engine?.resize();
        }
      }
      if (this.phase === 'paused') {
        this.emitHud();
      }
    });
    this.resizeObserver.observe(this.canvas);

    this.engine.onContextLostObservable.add(() => {
      // Handle context lost safely
    });
    this.engine.onContextRestoredObservable.add(() => {
      this.engine?.resize();
    });

    // Render an immediate first successful frame so the preview is never blank on mount
    if (this.scene && this.camera) {
      this.scene.render();
      console.log('[Tankworms Init] First successful frame rendered. Active Camera:', this.camera.name, 'Drawing Buffer:', { width: this.engine.getRenderWidth(), height: this.engine.getRenderHeight() });
    }

    let lastTime = performance.now();
    console.log('[Tankworms Init] Starting render loop. Embedded Preview:', isEmbeddedPreview(), 'Software Renderer:', this.isSoftwareGl);

    this.engine.runRenderLoop(() => {
      if (this.disposed || !this.scene) return;
      const now = performance.now();
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;
      const clampedDt = Math.min(Math.max(rawDt, 0.001), 0.1);

      const frameMs = rawDt * 1000;
      this.avgFrameTimeMs = this.avgFrameTimeMs * 0.9 + frameMs * 0.1;
      if (frameMs > this.worstFrameTimeMs) {
        this.worstFrameTimeMs = frameMs;
      } else {
        this.worstFrameTimeMs *= 0.99;
      }

      // Bound backlog to avoid spiral-of-death on background tab or giant freeze,
      // but retain fractional remainder across frames to preserve 1:1 real-time simulation pacing.
      const MAX_ACC_TIME = this.FIXED_DT * 6; // ~100ms cap
      this.timeAccumulator = Math.min(this.timeAccumulator + clampedDt, MAX_ACC_TIME);

      let steps = 0;
      const maxSteps = 5;
      const simStart = performance.now();
      while (this.timeAccumulator >= this.FIXED_DT && steps < maxSteps) {
        this.update(this.FIXED_DT);
        this.timeAccumulator -= this.FIXED_DT;
        steps++;
      }
      const simEnd = performance.now();
      this.lastSimTimeMs = simEnd - simStart;
      this.lastCatchupSteps = steps;

      const renderStart = performance.now();
      this.scene.render();
      const renderEnd = performance.now();
      this.lastCpuRenderTimeMs = renderEnd - renderStart;
      this.lastCpuTotalTimeMs = renderEnd - now;
    });

    this.emitHud();
  }

  private setupLighting() {
    if (!this.scene) return;
    this.hemiLight = new HemisphericLight('hemi-fill', new Vector3(0, 1, 0), this.scene);
    this.hemiLight.intensity = 0.82;
    const biome = this.level.biome;
    if (biome === 'sand') {
      this.hemiLight.diffuse = new Color3(0.92, 0.86, 0.74);
      this.hemiLight.groundColor = new Color3(0.42, 0.32, 0.22);
    } else if (biome === 'snow') {
      this.hemiLight.diffuse = new Color3(0.8, 0.89, 1.0);
      this.hemiLight.groundColor = new Color3(0.35, 0.42, 0.52);
    } else if (biome === 'coastal') {
      this.hemiLight.diffuse = new Color3(0.84, 0.92, 0.98);
      this.hemiLight.groundColor = new Color3(0.25, 0.35, 0.4);
    } else {
      this.hemiLight.diffuse = new Color3(0.84, 0.9, 0.98);
      this.hemiLight.groundColor = new Color3(0.28, 0.34, 0.25);
    }

    const profile = getEnvironmentQualityProfile(
      this.isSoftwareGl ? 'low' : 'medium',
      this.isSoftwareGl
    );
    this.sunLight = new DirectionalLight('sun-key', new Vector3(-0.5, -0.75, 0.4), this.scene);
    this.sunLight.position = new Vector3(65, 95, -55);
    this.sunLight.intensity = this.level.sunIntensity * 1.12;
    this.sunLight.shadowMinZ = 10;
    this.sunLight.shadowMaxZ = profile.shadowDistance;
    this.currentShadowDistance = profile.shadowDistance;

    const shadowMapSize = Math.min(profile.shadowMapSize, this.webgl2Caps.maxTextureSize);
    this.currentShadowMapSize = shadowMapSize;
    this.currentShadowSoftness = profile.shadowSoftness;
    this.shadowGenerator = new CascadedShadowGenerator(shadowMapSize, this.sunLight);
    this.shadowGenerator.numCascades = this.isSoftwareGl ? 2 : 4;
    this.shadowGenerator.stabilizeCascades = true;
    this.shadowGenerator.lambda = 0.72;
    this.shadowGenerator.cascadeBlendPercentage = 0.08;
    this.shadowGenerator.autoCalcDepthBounds = false;
    this.shadowGenerator.shadowMaxZ = profile.shadowDistance;
    this.shadowGenerator.usePercentageCloserFiltering = !this.isSoftwareGl;
    this.shadowGenerator.filteringQuality =
      this.isSoftwareGl || profile.shadowSoftness < 0.6
        ? ShadowGenerator.QUALITY_LOW
        : profile.shadowSoftness > 1.2
          ? ShadowGenerator.QUALITY_HIGH
          : ShadowGenerator.QUALITY_MEDIUM;
    this.shadowGenerator.bias = this.isSoftwareGl ? 0.005 : 0.0022;
    this.shadowGenerator.normalBias = this.isSoftwareGl ? 0.055 : 0.032;

    this.flashLight = new PointLight('blast-flash', new Vector3(0, -50, 0), this.scene);
    this.flashLight.diffuse = new Color3(1.0, 0.65, 0.2);
    this.flashLight.intensity = 0;
    this.flashLight.range = 42;
  }

  private setupSharedTextures() {
    if (!this.scene || !this.textureFactory) return;
    this.armorTex = this.textureFactory.getArmorTexture();
    this.concreteTex = this.textureFactory.getConcreteTexture();
    this.woodCrateTex = this.textureFactory.getWoodCrateTexture();
  }

  private syncTextureAnisotropy(anisotropy: number) {
    this.textureFactory?.setAnisotropy(anisotropy);
    if (this.terrainMat?.albedoTexture) {
      this.terrainMat.albedoTexture.anisotropicFilteringLevel = anisotropy;
    }
    if (this.terrainMat?.bumpTexture) {
      this.terrainMat.bumpTexture.anisotropicFilteringLevel = anisotropy;
    }
    this.tankRigs.forEach((rig) => {
      if (rig.hullMaterial.albedoTexture) {
        rig.hullMaterial.albedoTexture.anisotropicFilteringLevel = anisotropy;
      }
    });
  }

  private setupPools() {
    if (!this.scene) return;

    // Dotted ballistic preview orbs
    const dotMat = new StandardMaterial('arc-dot-mat', this.scene);
    dotMat.emissiveColor = new Color3(1.0, 0.78, 0.24);
    dotMat.disableLighting = true;
    dotMat.alpha = 0.85;

    for (let i = 0; i < 48; i++) {
      const dot = MeshBuilder.CreateSphere(`arc-dot-${i}`, { diameter: 0.22 }, this.scene);
      dot.material = dotMat;
      dot.isVisible = false;
      dot.isPickable = false;
      this.arcDots.push(dot);
    }

    this.strikeJet = buildStrikeJet(this.scene);
  }

  public async loadLevel(levelId: string, nextPhase: GamePhase) {
    if (!this.scene) return;
    this.level = getLevelById(levelId);
    this.phase = nextPhase;
    if (nextPhase === 'playing') {
      this.havokManager?.startAsyncInit();
    }
    this.turnNumber = 1;
    this.cratersCarved = 0;
    this.directHits = 0;
    this.coverDestroyed = 0;
    this.matchStartTime = this.elapsedTime;
    this.chargingPower = null;
    this.impactHoldTimer = 0;
    this.impactFocusPoint = null;
    this.aiThinkTimer = 0;
    this.lastEventBanner = null;
    this.cameraController.resetForLevel(this.level);
    this.terrainVisibility.reset();
    this.adaptiveWarmupTimer = 3.5;
    this.adaptiveHighFrameTimeSec = 0;

    // Clear old projectiles, tanks, cover, smoke, and physics/VFX state
    this.havokManager?.clearLevelColliders();
    this.destructionPhysics?.resetLevel();
    this.vfxManager?.resetLevel();

    this.activeProjectiles = [];
    this.projectileMeshes.forEach((m) => m.dispose());
    this.projectileMeshes.clear();

    this.tankRigs.forEach((r) => r.root.dispose());
    this.tankRigs.clear();

    this.coverRigs.forEach((c) => c.root.dispose());
    this.coverRigs.clear();

    this.smokeZones = [];

    this.terrainMesh?.dispose();
    this.terrainMat?.dispose();
    this.terrainPositions = null;
    this.terrainNormals = null;
    this.terrainColors = null;

    // 1. Generate heightmap & terrain mesh
    this.heights = generateLevelHeightmap(this.level);
    this.scorchMask = new Float32Array(this.heights.length);
    this.buildTerrainMesh();
    await new Promise((r) => requestAnimationFrame(r));

    const sampleH = (x: number, z: number) => sampleHeightFromGrid(this.heights, this.level, x, z);
    const sampleNY = (x: number, z: number) => sampleTerrainNormal(sampleH, x, z).y;

    // 2. Weather & WorldController subsystem coordination
    this.weather = createWeatherForLevel(this.level, 1);
    if (this.worldController && this.scene) {
      this.worldController.attachScene({
        scene: this.scene,
        camera: this.camera,
        sunLight: this.sunLight,
        hemiLight: this.hemiLight,
        terrainMat: this.terrainMat,
        defaultPipeline: this.pipelineHandles.defaultPipeline,
        defaultPipelineHdr: Boolean(this.pipelineHandles.appliedHdr),
        baseSunIntensity: this.level.sunIntensity * 1.12,
        baseHemiIntensity: 0.82,
        sampleHeight: sampleH,
        sampleNormalY: sampleNY,
        onSurfaceStateChanged: () => this.recomputeTerrainColorsAndNormals(),
        textureFactory: this.textureFactory ?? undefined,
      });
      this.worldController.syncLevel(this.level, this.weather);
    }
    this.recomputeTerrainColorsAndNormals();

    // 3. Squads & Tanks across multi-level 3D terrain
    this.tanks = createTankSquads(
      this.playerLivery,
      this.playerUpgrades,
      sampleH,
      false,
      this.level.spawnPoints ?? this.level.spawnXs,
      this.level
    );
    this.activeTankId = this.tanks[0].id;

    for (const t of this.tanks) {
      const rig = buildTankRig(
        t,
        this.scene,
        this.shadowGenerator,
        this.armorTex!,
        this.textureFactory
      );
      this.tankRigs.set(t.id, rig);
      this.syncTankRig(t, rig);
    }
    await new Promise((r) => requestAnimationFrame(r));

    // 4. Cover & Procedural Nature
    this.covers = generateLevelCover(this.level, sampleH);
    this.worldController?.buildNature({
      level: this.level,
      covers: this.covers,
      sampleHeight: sampleH,
      sampleNormalY: sampleNY,
      textureFactory: this.textureFactory ?? undefined,
    });
    const natureMats = this.worldController?.getNatureMaterials();
    for (const c of this.covers) {
      const crig = buildCoverRigCustom(
        c,
        this.level,
        this.scene,
        this.shadowGenerator,
        this.concreteTex!,
        natureMats,
        this.woodCrateTex,
        this.textureFactory
      );
      this.coverRigs.set(c.id, crig);
    }
    await new Promise((r) => requestAnimationFrame(r));

    // 5. Physics colliders & water reflections
    this.havokManager?.rebuildTerrainCollidersFromGrid(this.level, sampleH);
    this.havokManager?.syncStaticCoverColliders(
      this.covers,
      (id) => this.coverRigs.get(id)?.root
    );
    this.havokManager?.syncTankShields(
      this.tanks,
      (id) => this.tankRigs.get(id)?.root
    );
    this.syncVfxEnvironmentContext();

    // Attach active MirrorTexture to rebuilt WaterSystem & GroundEffects puddles
    const activeWaterMat = this.worldController?.getWaterMaterial() ?? null;
    if (
      activeWaterMat &&
      this.pipelineHandles.mirrorTexture &&
      this.graphics.planarWaterReflections &&
      !this.isSoftwareGl
    ) {
      this.pipelineHandles.mirrorTexture.mirrorPlane = new Plane(0, -1, 0, this.level.waterLevel);
      if (activeWaterMat instanceof PBRMaterial) {
        activeWaterMat.reflectionTexture = this.pipelineHandles.mirrorTexture;
      }
      this.worldController?.setWaterReflectionTexture(this.pipelineHandles.mirrorTexture);
    }
    this.refreshMirrorRenderList();
    if (this.camera) {
      const hero = this.tanks[0];
      if (this.phase === 'title') {
        if (this.level.oceanSide === 'left') {
          this.camPos.set(-34, Math.max(18, (hero?.y ?? 2) + 16), -58);
          this.camTarget.set(22, (hero?.y ?? 2) + 2, 0);
        } else {
          const hx = hero ? hero.x : -40;
          const hz = hero ? hero.z : 0;
          const hy = hero ? hero.y : 4;
          this.camPos.set(hx * 0.55 - 24, hy + 24, hz - 64);
          this.camTarget.set(hx * 0.2, hy + 2.5, hz * 0.25);
        }
      } else if (hero) {
        this.camPos.set(hero.x - 18, hero.y + 22, hero.z - 46);
        this.camTarget.set(hero.x, hero.y + 2.0, hero.z);
      }
      this.cameraController.syncImmediate(this.camPos, this.camTarget);
      this.camera.position.copyFrom(this.camPos);
      this.camera.setTarget(this.camTarget);
    }
    this.emitHud();
  }

  private buildTerrainMesh() {
    if (!this.scene) return;
    const { width, depth, gridX, gridZ } = this.level;
    const cols = gridX + 1;
    const rows = gridZ + 1;
    const vertCount = cols * rows;

    // Cache typed vertex buffers once on level build for fast regional updates on craters
    const positions = new Float32Array(vertCount * 3);
    const normals = new Float32Array(vertCount * 3);
    const uvs = new Float32Array(vertCount * 2);
    const colors = new Float32Array(vertCount * 4);
    const indices = new Uint16Array(gridX * gridZ * 6);

    for (let rz = 0; rz < rows; rz++) {
      const z = (rz / gridZ - 0.5) * depth;
      for (let cx = 0; cx < cols; cx++) {
        const idx = rz * cols + cx;
        const x = (cx / gridX - 0.5) * width;
        const y = this.heights[idx];
        const p3 = idx * 3;
        const u2 = idx * 2;
        const c4 = idx * 4;
        positions[p3] = x;
        positions[p3 + 1] = y;
        positions[p3 + 2] = z;
        uvs[u2] = (cx / gridX) * 14;
        uvs[u2 + 1] = (rz / gridZ) * 7;
        colors[c4] = 1;
        colors[c4 + 1] = 1;
        colors[c4 + 2] = 1;
        colors[c4 + 3] = 1;
      }
    }

    let ii = 0;
    for (let rz = 0; rz < gridZ; rz++) {
      for (let cx = 0; cx < gridX; cx++) {
        const a = rz * cols + cx;
        const b = a + 1;
        const c = (rz + 1) * cols + cx;
        const d = c + 1;
        indices[ii++] = a;
        indices[ii++] = b;
        indices[ii++] = c;
        indices[ii++] = b;
        indices[ii++] = d;
        indices[ii++] = c;
      }
    }

    VertexData.ComputeNormals(positions, indices, normals);
    this.terrainPositions = positions;
    this.terrainNormals = normals;
    this.terrainColors = colors;

    const vertexData = new VertexData();
    vertexData.positions = positions;
    vertexData.indices = indices;
    vertexData.normals = normals;
    vertexData.uvs = uvs;
    vertexData.colors = colors;

    const mesh = new Mesh('destructible-terrain', this.scene);
    vertexData.applyToMesh(mesh, true);
    mesh.receiveShadows = true;
    this.terrainMesh = mesh;

    const anisotropy = this.worldController?.getConfig().anisotropy ?? (this.isSoftwareGl ? 2 : 4);
    const mat = this.textureFactory
      ? createTerrainPBRCustomMaterial({
          scene: this.scene,
          biome: this.level.biome,
          textureFactory: this.textureFactory,
          waterLevel: this.level.waterLevel,
          anisotropy,
        })
      : new PBRMaterial('terrain-pbr', this.scene);
    mesh.material = mat;
    this.terrainMat = mat;

    this.recomputeTerrainColorsAndNormals();
    mesh.computeWorldMatrix(true);
    mesh.freezeWorldMatrix();
  }

  /**
   * Full terrain recomputation — reserved for level load and major surface-state resets.
   */
  private recomputeTerrainColorsAndNormals() {
    if (!this.terrainMesh || !this.terrainPositions || !this.terrainNormals || !this.terrainColors) {
      return;
    }
    const pos = this.terrainPositions;
    const normals = this.terrainNormals;
    const colors = this.terrainColors;
    const indices = this.terrainMesh.getIndices();
    if (!indices) return;

    const cols = this.level.gridX + 1;
    const rows = this.level.gridZ + 1;
    for (let rz = 0; rz < rows; rz++) {
      for (let cx = 0; cx < cols; cx++) {
        const idx = rz * cols + cx;
        pos[idx * 3 + 1] = this.heights[idx];
      }
    }

    VertexData.ComputeNormals(pos, indices, normals);

    for (let i = 0; i < this.heights.length; i++) {
      const h = this.heights[i];
      const n3 = i * 3;
      const c4 = i * 4;
      const [r, g, b] = this.worldController
        ? this.worldController.computeTerrainVertexColor({
            height: h,
            normalX: normals[n3],
            normalY: normals[n3 + 1],
            normalZ: normals[n3 + 2],
            x: pos[n3],
            z: pos[n3 + 2],
            scorch: this.scorchMask[i],
          })
        : ([0.96, 0.96, 0.96] as [number, number, number]);

      colors[c4] = r;
      colors[c4 + 1] = g;
      colors[c4 + 2] = b;
      colors[c4 + 3] = 1;
    }

    this.terrainMesh.updateVerticesData(VertexBuffer.PositionKind, pos);
    this.terrainMesh.updateVerticesData(VertexBuffer.NormalKind, normals);
    this.terrainMesh.updateVerticesData(VertexBuffer.ColorKind, colors);
  }

  /**
   * Incremental crater deformation update: recomputes positions, smooth normals, and
   * vertex colors strictly within the impacted region and performs partial GPU uploads.
   */
  private recomputeTerrainRegion(cx: number, cz: number, radius: number) {
    if (!this.terrainMesh || !this.terrainPositions || !this.terrainNormals || !this.terrainColors) {
      this.recomputeTerrainColorsAndNormals();
      return;
    }

    const pos = this.terrainPositions;
    const normals = this.terrainNormals;
    const colors = this.terrainColors;
    const bounds = computeTerrainRegionBounds(this.level, cx, cz, radius, 2);

    updateTerrainRegionPositionsAndNormals(this.heights, pos, normals, this.level, bounds);

    const { minCx, maxCx, minRz, maxRz, cols } = bounds;
    for (let rz = minRz; rz <= maxRz; rz++) {
      const rowOff = rz * cols;
      for (let vxIdx = minCx; vxIdx <= maxCx; vxIdx++) {
        const i = rowOff + vxIdx;
        const n3 = i * 3;
        const c4 = i * 4;
        const [r, g, b] = this.worldController
          ? this.worldController.computeTerrainVertexColor({
              height: this.heights[i],
              normalX: normals[n3],
              normalY: normals[n3 + 1],
              normalZ: normals[n3 + 2],
              x: pos[n3],
              z: pos[n3 + 2],
              scorch: this.scorchMask[i],
            })
          : ([0.96, 0.96, 0.96] as [number, number, number]);
        colors[c4] = r;
        colors[c4 + 1] = g;
        colors[c4 + 2] = b;
        colors[c4 + 3] = 1;
      }
    }

    const startVert = minRz * cols;
    const endVert = (maxRz + 1) * cols;
    this.uploadTerrainVertexSlice(VertexBuffer.PositionKind, pos, startVert, endVert, 3);
    this.uploadTerrainVertexSlice(VertexBuffer.NormalKind, normals, startVert, endVert, 3);
    this.uploadTerrainVertexSlice(VertexBuffer.ColorKind, colors, startVert, endVert, 4);
  }

  private uploadTerrainVertexSlice(
    kind: string,
    fullArray: Float32Array,
    startVert: number,
    endVert: number,
    stride: number
  ) {
    if (!this.terrainMesh) return;
    const vb = this.terrainMesh.getVertexBuffer(kind);
    if (vb && vb.isUpdatable()) {
      const startFloat = startVert * stride;
      const endFloat = endVert * stride;
      const slice = fullArray.subarray(startFloat, endFloat);
      vb.updateDirectly(slice, startFloat, false);
      // Preserve backing CPU buffer reference for queries while keeping partial GPU bufferSubData
      const underlying = vb.getBuffer() as unknown as { _data?: Float32Array | null };
      if (underlying && underlying._data === null) {
        underlying._data = fullArray;
      }
      return;
    }
    this.terrainMesh.updateVerticesData(kind, fullArray);
  }

  private applyWeatherToScene(immediate = false) {
    if (!this.scene || !this.worldController) return;
    this.worldController.applyGameplayWeather(this.weather, this.level, { immediate });
  }

  public setWeatherPreset(preset: WeatherPresetId, durationSeconds?: number) {
    this.worldController?.setWeatherPreset(preset, { durationSeconds });
    this.syncGameplayWeatherFromWorld();
    this.emitHud();
  }

  public setTimeOfDay(timeOfDay: TimeOfDayPreset) {
    this.worldController?.setTimeOfDay(timeOfDay);
    this.emitHud();
  }

  public updateEnvironmentSettings(next: Partial<WeatherReactionSettings>) {
    this.worldController?.updateEnvironmentSettings(next);
    this.emitHud();
  }

  public updateEnvironmentOverrides(next: Partial<WeatherOverrideParams>) {
    this.worldController?.updateEnvironmentOverrides(next);
    this.syncGameplayWeatherFromWorld();
    this.emitHud();
  }

  public fastForwardEnvironment(seconds = 18) {
    this.worldController?.fastForwardEnvironment(seconds);
    this.syncGameplayWeatherFromWorld();
    this.emitHud();
  }

  public resetEnvironmentState() {
    this.worldController?.resetEnvironmentState();
    this.syncGameplayWeatherFromWorld();
    this.emitHud();
  }

  public getDiagnostics(): EnvironmentDiagnostics {
    const fps = this.engine ? Math.round(this.engine.getFps()) : 0;
    const drawCalls = this.sceneInstrumentation?.drawCallsCounter.current ?? 0;
    const activeMeshes = this.scene?.getActiveMeshes().length ?? 0;
    const totalMeshes = this.scene?.meshes.length ?? 0;
    const activeParticles =
      (this.worldController?.getActiveParticleCount() ?? 0) +
      (this.vfxManager?.getActiveParticleCount() ?? 0);
    const vegetationInstances = this.worldController?.getVegetationCounts() ?? {
      trees: 0,
      shrubs: 0,
      rocks: 0,
      grass: 0,
      total: 0,
    };
    const qualityTier = this.worldController?.getConfig().qualityTier ?? 'medium';
    const texturesCount = this.scene?.textures.length ?? 0;
    const geometriesCount = this.scene?.geometries.length ?? 0;
    const jsHeapMB =
      typeof performance !== 'undefined' && (performance as any).memory
        ? Math.round((performance as any).memory.usedJSHeapSize / 1048576)
        : null;

    const gpuRenderTime = this.sceneInstrumentation?.renderTimeCounter.current ?? 0;
    const cpuFrameTimeMs = Number(this.lastCpuTotalTimeMs.toFixed(2));
    const gpuRenderTimeMs = Number(gpuRenderTime.toFixed(2));
    const simulationTimeMs = Number(this.lastSimTimeMs.toFixed(2));
    const simulationCatchupSteps = this.lastCatchupSteps;
    const simulationTimeAccMs = Number((this.timeAccumulator * 1000).toFixed(1));

    return {
      fps,
      avgFrameTimeMs: Number(this.avgFrameTimeMs.toFixed(2)),
      worstFrameTimeMs: Number(this.worstFrameTimeMs.toFixed(2)),
      cpuFrameTimeMs,
      gpuRenderTimeMs,
      simulationTimeMs,
      simulationCatchupSteps,
      simulationTimeAccMs,
      drawCalls,
      activeMeshes,
      totalMeshes,
      activeParticles,
      vegetationInstances,
      qualityTier,
      texturesCount,
      geometriesCount,
      jsHeapMB,
      isSoftwareRenderer: this.isSoftwareGl,
      rendererName: this.webgl2Caps.rendererName,
      isEmbeddedPreview: isEmbeddedPreview(),
      simulationTimestep: Number((this.FIXED_DT * 1000).toFixed(1)),
    };
  }

  public getRenderDiagnostics(): RenderPipelineDiagnostics {
    const matchedTier = detectMatchingQualityTier(this.graphics, this.isSoftwareGl);
    const drawingBufferWidth = this.engine ? this.engine.getRenderWidth() : this.canvas.width;
    const drawingBufferHeight = this.engine ? this.engine.getRenderHeight() : this.canvas.height;
    const cssWidth = this.canvas.clientWidth || drawingBufferWidth;
    const cssHeight = this.canvas.clientHeight || drawingBufferHeight;
    const hwScale = this.engine ? this.engine.getHardwareScalingLevel() : 1;
    const dp = this.pipelineHandles.defaultPipeline;
    const ssao = this.pipelineHandles.ssaoPipeline;
    const ssr = this.pipelineHandles.ssrPipeline;
    const mb = this.pipelineHandles.motionBlur;
    const mirror = this.pipelineHandles.mirrorTexture;
    const gpuRenderTime = this.sceneInstrumentation?.renderTimeCounter.current ?? 0;

    return {
      qualityTier: matchedTier,
      backend: 'WebGL2',
      rendererName: this.webgl2Caps.rendererName,
      isSoftwareRenderer: this.isSoftwareGl,
      cpuFrameTimeMs: Number(this.lastCpuTotalTimeMs.toFixed(2)),
      gpuRenderTimeMs: Number(gpuRenderTime.toFixed(2)),
      simulationTimeMs: Number(this.lastSimTimeMs.toFixed(2)),
      simulationCatchupSteps: this.lastCatchupSteps,
      drawingBufferWidth,
      drawingBufferHeight,
      cssWidth,
      cssHeight,
      devicePixelRatio:
        this.webgl2Caps.devicePixelRatio ??
        (typeof window !== 'undefined' ? window.devicePixelRatio : 1),
      hardwareScalingLevel: Number(hwScale.toFixed(4)),
      renderScale: this.graphics.renderScale,
      fxaaEnabled: Boolean(dp?.fxaaEnabled),
      msaaSamples: dp ? Math.min(4, Math.max(1, dp.samples)) : 1,
      maxMSAASamples: this.webgl2Caps.maxMSAASamples,
      motionBlurEnabled: Boolean(mb),
      ssaoEnabled: Boolean(ssao),
      ssaoRatio: ssao ? this.graphics.ssaoRatio : 0,
      bloomEnabled: Boolean(dp?.bloomEnabled),
      sharpenEnabled: Boolean(dp?.sharpenEnabled),
      ssrEnabled: Boolean(ssr),
      planarWaterReflectionsEnabled: Boolean(mirror && this.graphics.planarWaterReflections),
      waterReflectionSize: mirror ? this.graphics.waterReflectionSize : 0,
      shadowEnabled: Boolean(this.sunLight?.shadowEnabled),
      shadowMapSize: this.sunLight?.shadowEnabled ? this.currentShadowMapSize : 0,
      edgeDetectionEnabled: Boolean(this.pipelineHandles.edgeDetection),
    };
  }

  public setFreeCameraPreview(active: boolean): void {
    if (this.freeCameraActive === active) return;
    this.freeCameraActive = active;
    if (active) {
      this.savedCamState = {
        mode: this.cameraMode,
        pos: this.camPos.clone(),
        target: this.camTarget.clone(),
      };
      if (this.camera) {
        const dir = this.camTarget.subtract(this.camPos).normalize();
        this.freeCamPitch = Math.asin(-Math.max(-0.95, Math.min(0.95, dir.y)));
        this.freeCamYaw = Math.atan2(dir.x, dir.z);
      }
    } else {
      if (this.savedCamState) {
        this.cameraMode = this.savedCamState.mode;
        this.camPos.copyFrom(this.savedCamState.pos);
        this.camTarget.copyFrom(this.savedCamState.target);
        this.savedCamState = null;
      }
    }
    this.emitHud();
  }

  public isFreeCameraPreviewActive(): boolean {
    return this.freeCameraActive;
  }

  public getStudioConfig(): EnvironmentStudioConfig | null {
    return this.worldController?.getStudioConfig() ?? null;
  }

  public updateStudioSection<K extends StudioSectionKey>(
    section: K,
    patch: Partial<EnvironmentStudioConfig[K]>
  ): void {
    this.worldController?.updateStudioSection(section, patch);
    if (section === 'lighting') {
      this.syncShadowGeneratorSettings();
    }
    if (section === 'nature') {
      this.refreshMirrorRenderList();
    }
    this.syncGameplayWeatherFromWorld();
    this.emitHud();
  }

  public resetStudioSection(section: StudioSectionKey): void {
    this.worldController?.resetStudioSection(section);
    if (section === 'lighting') {
      this.syncShadowGeneratorSettings();
    }
    if (section === 'nature') {
      this.refreshMirrorRenderList();
    }
    this.syncGameplayWeatherFromWorld();
    this.emitHud();
  }

  public resetFullStudio(): void {
    this.worldController?.resetFullStudio();
    this.syncShadowGeneratorSettings();
    this.refreshMirrorRenderList();
    this.syncGameplayWeatherFromWorld();
    this.emitHud();
  }

  public setQualityTier(tier: WorldQualityTier, isAdaptiveStep = false): void {
    if (!isAdaptiveStep) {
      this.adaptiveWarmupTimer = 4.0;
      this.adaptiveHighFrameTimeSec = 0;
    }
    this.worldController?.setQualityTier(tier);
    this.havokManager?.setQuality(tier, this.isSoftwareGl);
    this.debrisPhysics?.syncQuality();
    this.vfxManager?.setQuality(tier, this.isSoftwareGl);
    const profile = getEnvironmentQualityProfile(tier, this.isSoftwareGl);
    this.syncTextureAnisotropy(profile.anisotropy);
    const gSettings = qualityProfileToGraphicsSettings(profile, this.isSoftwareGl);
    this.applyGraphicsSettings(gSettings, isAdaptiveStep);
    this.refreshMirrorRenderList();
    this.emitHud();
  }

  public exportStudioPreset(): FullStudioPresetPayload | null {
    return this.worldController?.exportStudioPreset() ?? null;
  }

  public applyFullStudioPreset(payload: FullStudioPresetPayload): void {
    this.adaptiveWarmupTimer = 4.0;
    this.adaptiveHighFrameTimeSec = 0;
    const sampleH = (x: number, z: number) => sampleHeightFromGrid(this.heights, this.level, x, z);
    const sampleNY = (x: number, z: number) => sampleTerrainNormal(sampleH, x, z).y;
    this.worldController?.applyFullStudioPreset(payload, this.covers, sampleH, sampleNY);
    this.havokManager?.setQuality(payload.qualityTier, this.isSoftwareGl);
    this.debrisPhysics?.syncQuality();
    this.vfxManager?.setQuality(payload.qualityTier, this.isSoftwareGl);
    const profile = getEnvironmentQualityProfile(payload.qualityTier, this.isSoftwareGl);
    this.syncTextureAnisotropy(profile.anisotropy);
    const gSettings = qualityProfileToGraphicsSettings(profile, this.isSoftwareGl);
    this.applyGraphicsSettings(gSettings);
    this.refreshMirrorRenderList();
    this.syncGameplayWeatherFromWorld();
    this.emitHud();
  }

  private syncShadowGeneratorSettings() {
    if (!this.sunLight || !this.scene) return;
    const studio = this.worldController?.getStudioConfig();
    const lighting = studio?.lighting;
    const tier = this.worldController?.getConfig().qualityTier ?? 'medium';
    const profile = getEnvironmentQualityProfile(tier, this.isSoftwareGl);

    if (!this.graphics.shadows) {
      if (this.shadowGenerator) {
        this.shadowGenerator.dispose();
        this.shadowGenerator = null;
        this.currentShadowMapSize = 0;
      }
      this.sunLight.shadowEnabled = false;
      return;
    }

    this.sunLight.shadowEnabled = true;
    const targetRes = Math.min(
      lighting?.shadowResolution ?? this.graphics.shadowMapSize ?? profile.shadowMapSize,
      this.webgl2Caps.maxTextureSize
    ) as 512 | 1024 | 2048 | 4096;
    const targetSoftness = lighting?.shadowSoftness ?? profile.shadowSoftness;
    const targetDistance = lighting?.shadowDistance ?? profile.shadowDistance;

    if (this.currentShadowDistance !== targetDistance) {
      this.currentShadowDistance = targetDistance;
      this.sunLight.shadowMaxZ = targetDistance;
      if (this.shadowGenerator) {
        this.shadowGenerator.shadowMaxZ = targetDistance;
      }
    }

    if (this.currentShadowMapSize !== targetRes || !this.shadowGenerator) {
      this.currentShadowMapSize = targetRes;
      this.shadowGenerator?.dispose();
      this.shadowGenerator = new CascadedShadowGenerator(targetRes, this.sunLight);
      this.shadowGenerator.numCascades = tier === 'low' || this.isSoftwareGl ? 2 : 4;
      this.shadowGenerator.stabilizeCascades = true;
      this.shadowGenerator.lambda = 0.72;
      this.shadowGenerator.cascadeBlendPercentage = 0.08;
      this.shadowGenerator.autoCalcDepthBounds = false;
      this.shadowGenerator.shadowMaxZ = targetDistance;
      this.shadowGenerator.usePercentageCloserFiltering = !this.isSoftwareGl;
      this.shadowGenerator.filteringQuality =
        this.isSoftwareGl || targetSoftness < 0.6
          ? ShadowGenerator.QUALITY_LOW
          : targetSoftness > 1.2
            ? ShadowGenerator.QUALITY_HIGH
            : ShadowGenerator.QUALITY_MEDIUM;
      this.shadowGenerator.bias = this.isSoftwareGl ? 0.005 : 0.0022;
      this.shadowGenerator.normalBias = this.isSoftwareGl ? 0.055 : 0.032;

      for (const rig of this.tankRigs.values()) {
        rig.root.getChildMeshes().forEach((m) => {
          this.shadowGenerator?.addShadowCaster(m);
        });
      }
      for (const crig of this.coverRigs.values()) {
        crig.root.getChildMeshes().forEach((m) => {
          this.shadowGenerator?.addShadowCaster(m);
        });
      }
    }

    if (this.currentShadowSoftness !== targetSoftness && this.shadowGenerator) {
      this.currentShadowSoftness = targetSoftness;
      this.shadowGenerator.filteringQuality =
        this.isSoftwareGl || targetSoftness < 0.6
          ? ShadowGenerator.QUALITY_LOW
          : targetSoftness > 1.2
            ? ShadowGenerator.QUALITY_HIGH
            : ShadowGenerator.QUALITY_MEDIUM;
    }
  }

  private syncGameplayWeatherFromWorld() {
    const ww = this.worldController?.getWeatherState();
    if (!ww) return;
    this.weather = {
      ...this.weather,
      label: ww.label,
      windX: Number((ww.windDirection.x * ww.windSpeed).toFixed(1)),
      windZ: Number((ww.windDirection.z * ww.windSpeed).toFixed(1)),
      visibilityFog: Math.min(1, ww.fogDensity / 0.025),
      wetness: ww.groundWetness,
      snowCoverage: ww.snowCoverage,
      turbulence: ww.turbulence,
    };
  }

  public applyGraphicsSettings(next: GraphicsSettings, isAdaptiveStep = false) {
    if (!isAdaptiveStep) {
      this.adaptiveWarmupTimer = 4.0;
      this.adaptiveHighFrameTimeSec = 0;
    }
    this.graphics = { ...next };
    if (!this.scene || !this.camera || !this.engine) return;

    const waterMat = this.worldController?.getWaterMaterial() ?? null;
    const config = applyWebGL2RenderingPipeline({
      scene: this.scene,
      camera: this.camera,
      engine: this.engine,
      waterMat,
      waterLevel: this.level.waterLevel,
      sunLight: this.sunLight,
      requested: next,
      caps: this.webgl2Caps,
      handles: this.pipelineHandles,
      refreshMirrorRenderList: () => this.refreshMirrorRenderList(),
    });

    this.worldController?.setWaterReflectionTexture(
      config.planarWaterReflection ? this.pipelineHandles.mirrorTexture : null
    );
    this.graphics = { ...config.resolvedSettings };
    this.worldController?.setPostPipeline(
      this.pipelineHandles.defaultPipeline,
      Boolean(this.pipelineHandles.appliedHdr)
    );
    this.worldController?.setGraphicsBloomEnabled(this.graphics.bloom);
    this.syncShadowGeneratorSettings();

    if (this.tanks.length > 0 && !isAdaptiveStep) {
      this.emitHud();
    }
  }

  private refreshMirrorRenderList() {
    const mirror = this.pipelineHandles.mirrorTexture;
    if (!mirror || !this.scene) return;
    mirror.mirrorPlane = new Plane(0, -1, 0, this.level.waterLevel);
    const list: Mesh[] = [];
    if (this.terrainMesh) list.push(this.terrainMesh);
    const skyMesh = this.worldController?.getSkyMesh();
    if (skyMesh) list.push(skyMesh);
    const cloudMeshes = this.worldController?.getSkyManager()?.getCloudMeshes() ?? [];
    for (const m of cloudMeshes) {
      if (m.isEnabled()) list.push(m);
    }
    this.tankRigs.forEach((rig) => {
      rig.root.getChildMeshes().forEach((m) => list.push(m as Mesh));
    });
    this.coverRigs.forEach((rig) => {
      rig.root.getChildMeshes().forEach((m) => list.push(m as Mesh));
    });
    const natureMeshes = this.worldController?.getNatureManager()?.getReflectionMeshes() ?? [];
    for (const m of natureMeshes) list.push(m);
    mirror.renderList = list;
  }

  public startGame(levelId: string, livery: TankLivery, upgrades: TankUpgrades) {
    this.playerLivery = { ...livery };
    this.playerUpgrades = { ...upgrades };
    this.loadLevel(levelId, 'playing');
    document.body.dataset.state = 'playing';
    this.canvas.focus();
  }

  public setPhase(phase: GamePhase) {
    this.phase = phase;
    document.body.dataset.state = phase;
    if (phase !== 'playing') {
      this.keysPressed.clear();
      this.chargingPower = null;
    }
    this.emitHud();
  }

  public updateCustomizations(livery: TankLivery, upgrades: TankUpgrades) {
    this.playerLivery = { ...livery };
    this.playerUpgrades = { ...upgrades };
    if (!this.scene) return;
    for (const tank of this.tanks) {
      if (tank.team === 'player') {
        tank.livery = { ...livery };
        tank.upgrades = { ...upgrades };
        const rig = this.tankRigs.get(tank.id);
        if (rig) updateTankLivery(rig, livery, this.scene);
      }
    }
    this.emitHud();
  }

  public selectAmmo(ammo: AmmoType) {
    const active = this.getActiveTank();
    if (!active || active.isAI || this.phase !== 'playing') return;
    if (active.ammoStock[ammo] === 0) return;
    active.selectedAmmo = ammo;
    soundEngine.playClick();
    this.emitHud();
  }

  public setCameraMode(mode: CameraMode) {
    this.cameraMode = mode;
    this.cameraController.setModeDefaults(mode, true);
    soundEngine.playClick();
    this.emitHud();
  }

  public cycleCameraMode() {
    const order: CameraMode[] = ['dynamic', 'chase', 'longshot'];
    const idx = order.indexOf(this.cameraMode);
    this.setCameraMode(order[(idx + 1) % order.length]);
  }

  public setTrackProjectile(track: boolean) {
    this.trackProjectile = track;
    this.emitHud();
  }

  public setAimControls(pitchDeg?: number, power?: number, turretYawDeg?: number) {
    const active = this.getActiveTank();
    if (!active || active.isAI || this.phase !== 'playing' || this.isAwaitingImpact()) return;
    if (typeof pitchDeg === 'number') {
      active.barrelPitchRad = Math.max(0.08, Math.min(1.36, (pitchDeg * Math.PI) / 180));
    }
    if (typeof power === 'number') {
      active.power = Math.max(20, Math.min(100, power));
    }
    if (typeof turretYawDeg === 'number') {
      active.turretYawRad = (turretYawDeg * Math.PI) / 180;
    }
    const rig = this.tankRigs.get(active.id);
    if (rig) this.syncTankRig(active, rig);
    this.emitHud();
  }

  public fireCurrentTank(overridePower?: number) {
    const active = this.getActiveTank();
    if (!active || !active.alive || this.phase !== 'playing') return;
    if (this.isAwaitingImpact()) return;

    if (typeof overridePower === 'number') {
      active.power = Math.max(20, Math.min(100, overridePower));
    }
    const ammo = active.selectedAmmo;
    if (active.ammoStock[ammo] === 0) {
      active.selectedAmmo = 'he';
    }
    if (active.ammoStock[active.selectedAmmo] > 0) {
      active.ammoStock[active.selectedAmmo]--;
    }

    const origin = computeMuzzleOrigin(active);
    const velocity = computeMuzzleVelocity(active, active.selectedAmmo);
    const proj: ProjectileState = {
      id: `proj-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      ownerId: active.id,
      ammoType: active.selectedAmmo,
      position: origin,
      velocity,
      age: 0,
      splitDone: false,
      isSubmunition: false,
    };

    this.spawnProjectileVisual(proj);
    this.activeProjectiles.push(proj);
    this.chargingPower = null;

    // Recoil & directional muzzle blast VFX
    const rig = this.tankRigs.get(active.id);
    if (rig) rig.recoilOffset = 0.55;
    this.vfxManager?.triggerMuzzleFlash({
      origin: new Vector3(origin.x, origin.y, origin.z),
      forwardDir: new Vector3(velocity.x, velocity.y, velocity.z),
      powerScale: active.power / 100,
    });
    this.triggerFlash(origin, 18);
    this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.35);
    soundEngine.playFire(active.selectedAmmo);

    this.emitHud();
  }

  public toggleMute(): boolean {
    soundEngine.muted = !soundEngine.muted;
    this.emitHud();
    return soundEngine.muted;
  }

  private getActiveTank(): TankState | undefined {
    return this.tanks.find((t) => t.id === this.activeTankId);
  }

  private isAwaitingImpact(): boolean {
    return (
      this.activeProjectiles.length > 0 ||
      this.airstrike.active ||
      this.impactHoldTimer > 0
    );
  }

  private spawnProjectileVisual(proj: ProjectileState) {
    if (!this.scene) return;
    const mesh = MeshBuilder.CreateSphere(
      proj.id,
      { diameter: proj.isSubmunition ? 0.18 : proj.ammoType === 'ap' ? 0.2 : 0.26 },
      this.scene
    );
    const mat = new StandardMaterial(`mat-${proj.id}`, this.scene);
    mat.emissiveColor = Color3.FromHexString(AMMO_SPECS[proj.ammoType].accentHex);
    mat.disableLighting = true;
    mesh.material = mat;
    mesh.position.set(proj.position.x, proj.position.y, proj.position.z);
    this.projectileMeshes.set(proj.id, mesh);
  }

  private stepAdaptiveQuality(dt: number) {
    if (this.isSoftwareGl) return;
    if (this.adaptiveWarmupTimer > 0) {
      this.adaptiveWarmupTimer -= dt;
      return;
    }
    if (this.adaptiveCooldownTimer > 0) {
      this.adaptiveCooldownTimer -= dt;
      return;
    }

    // Adaptive mirror reflection throttle: immediately run at refreshRate = 2 if frame time exceeds 21ms
    if (this.pipelineHandles.mirrorTexture) {
      if (this.avgFrameTimeMs > 21.0 && this.pipelineHandles.mirrorTexture.refreshRate === 1) {
        this.pipelineHandles.mirrorTexture.refreshRate = 2;
      } else if (this.avgFrameTimeMs < 14.0 && this.pipelineHandles.mirrorTexture.refreshRate === 2) {
        const tier = this.worldController?.getConfig().qualityTier ?? 'medium';
        if (tier === 'ultra' || tier === 'high') {
          this.pipelineHandles.mirrorTexture.refreshRate = 1;
        }
      }
    }

    // Dynamic LOD distance scaling: tighten LOD slightly when frame times are heavy, restore when smooth
    const lod = this.worldController?.getLodManager();
    if (lod) {
      const currentScale = lod.getDistanceScale();
      if (this.avgFrameTimeMs > 22.0 && currentScale > 0.82) {
        this.worldController?.setLodDistanceScale(Math.max(0.82, currentScale - dt * 0.08));
      } else if (this.avgFrameTimeMs < 15.0 && currentScale < 1.0) {
        this.worldController?.setLodDistanceScale(Math.min(1.0, currentScale + dt * 0.04));
      }
    }

    if (this.avgFrameTimeMs > 23.5) {
      this.adaptiveHighFrameTimeSec += dt;
    } else {
      this.adaptiveHighFrameTimeSec = Math.max(0, this.adaptiveHighFrameTimeSec - dt * 1.5);
    }

    if (this.adaptiveHighFrameTimeSec < 3.2) return;

    this.adaptiveHighFrameTimeSec = 0;
    this.adaptiveCooldownTimer = 5.0;

    const tier = this.worldController?.getConfig().qualityTier ?? 'medium';
    if (tier === 'ultra') {
      console.log('[AdaptiveQuality] Sustained frame time > 23.5ms — stepping down Ultra -> High');
      this.setQualityTier('high', true);
      return;
    }
    if (tier === 'high') {
      console.log('[AdaptiveQuality] Sustained frame time > 23.5ms — stepping down High -> Medium');
      this.setQualityTier('medium', true);
      return;
    }
    if (tier === 'medium') {
      console.log('[AdaptiveQuality] Sustained frame time > 23.5ms — stepping down Medium -> Low');
      this.setQualityTier('low', true);
      return;
    }

    // Already on Low tier: progressively strip remaining expensive passes if user turned any on
    const next = { ...this.graphics };
    if (next.ssr) {
      next.ssr = false;
      this.applyGraphicsSettings(next, true);
    } else if (next.planarWaterReflections) {
      next.planarWaterReflections = false;
      this.applyGraphicsSettings(next, true);
    } else if (next.shadowMapSize > 512) {
      next.shadowMapSize = 512;
      this.applyGraphicsSettings(next, true);
    } else if (next.ssao && next.ssaoRatio > 0.5) {
      next.ssaoRatio = 0.5;
      this.applyGraphicsSettings(next, true);
    }
  }

  private update(dt: number) {
    this.elapsedTime += dt;

    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) this.lastEventBanner = null;
    }

    if (this.phase === 'title') {
      this.worldController?.stepWaveAnimation(dt);
      this.envSyncAccum += dt;
      if (this.envSyncAccum >= 0.6) {
        this.envSyncAccum = 0;
        this.worldController?.update(0.6);
        this.syncGameplayWeatherFromWorld();
      }
      this.updateTitleCamera(dt);
      this.babylonUI?.update(dt);
      return;
    }

    if (this.phase === 'paused' || this.phase === 'gameover') {
      this.babylonUI?.update(dt);
      return;
    }

    this.stepAdaptiveQuality(dt);
    this.havokManager?.stepDeferredUpdates(dt);
    this.worldController?.stepWaveAnimation(dt);

    const envInterval = this.worldController?.getConfig().qualityTier === 'low' ? 0.4 : 0.3;
    this.envSyncAccum += dt;
    if (this.envSyncAccum >= envInterval) {
      const stepDt = this.envSyncAccum;
      this.envSyncAccum = 0;
      this.worldController?.update(stepDt);
      this.syncGameplayWeatherFromWorld();
      this.syncVfxEnvironmentContext();
    }

    // Throttle cover tree wind sway so non-windy frames skip trig + Euler updates
    this.coverSwayAccum += dt;
    if (this.coverSwayAccum >= 0.085) {
      this.coverSwayAccum = 0;
      const windSystem = this.worldController?.getWindSystem();
      const visualWindX = windSystem ? windSystem.getWindX() : this.weather.windX;
      if (Math.abs(visualWindX) >= 1.2 || this.weather.turbulence > 0.15) {
        const envSnapshot = this.worldController?.getEnvironmentSnapshot();
        const coverWindScale = envSnapshot?.vegetation?.windBendScale ?? 1.0;
        for (const c of this.covers) {
          if (c.destroyed || c.kind !== 'tree') continue;
          const rig = this.coverRigs.get(c.id);
          if (rig) {
            const trunkTilt = windSystem
              ? windSystem.getTreeSwayAngle(rig.swayPhase, 0.72 * coverWindScale)
              : -(visualWindX * 0.005 * coverWindScale);
            rig.root.rotation.z = trunkTilt;
            if (rig.crownNode && windSystem) {
              rig.crownNode.rotation.z = windSystem.getTreeSwayAngle(
                rig.swayPhase + 0.6,
                0.45 * coverWindScale
              );
              rig.crownNode.rotation.x = windSystem.getFoliageFlutter(rig.swayPhase) * coverWindScale;
            }
          }
        }
      }
    }

    // Update Havok debris physics, VFX subsystems & Babylon GUI world callouts
    this.updateEffects(dt);
    this.babylonUI?.update(dt);

    // Active Playing Loop
    const active = this.getActiveTank();

    // Update tank recoil & hit flashes
    for (const t of this.tanks) {
      const rig = this.tankRigs.get(t.id);
      if (!rig) continue;
      rig.selectionRing.isVisible = t.alive && t.id === this.activeTankId && !this.isAwaitingImpact();
      if (rig.selectionRing.isVisible) {
        const pulse = 1 + Math.sin(this.elapsedTime * 5) * 0.05;
        rig.selectionRing.scaling.set(pulse, 1, pulse);
      }
      if (rig.recoilOffset > 0.001) {
        rig.recoilOffset *= Math.exp(-10 * dt);
        rig.barrelMesh.position.x = 1.6 - rig.recoilOffset;
      }
      if (rig.hitFlashTimer > 0) {
        rig.hitFlashTimer -= dt;
        rig.hullMaterial.emissiveColor =
          rig.hitFlashTimer > 0 ? new Color3(0.95, 0.35, 0.1) : Color3.Black();
      }
    }

    // Handle active player or AI input when no projectile is in flight
    if (active && active.alive && !this.isAwaitingImpact()) {
      if (active.isAI) {
        this.aiThinkTimer += dt;
        if (this.aiThinkTimer >= 0.95) {
          this.aiThinkTimer = 0;
          const sol = computeAIFiringSolution(
            active,
            this.tanks,
            this.weather,
            this.smokeZones,
            (x, z) => sampleHeightFromGrid(this.heights, this.level, x, z)
          );
          active.turretYawRad = sol.turretYawRad;
          active.barrelPitchRad = sol.barrelPitchRad;
          active.power = sol.power;
          active.selectedAmmo = sol.ammoType;
          const rig = this.tankRigs.get(active.id);
          if (rig) this.syncTankRig(active, rig);
          this.fireCurrentTank();
        }
      } else {
        this.handlePlayerTurnInput(active, dt);
      }
    }

    // Update Ballistic Preview Arc
    this.updateArcPreview(active);

    // Step projectiles & air support
    this.stepActiveProjectiles(dt);
    this.stepAirstrike(dt);

    // Impact linger countdown before advancing turn
    if (this.impactHoldTimer > 0 && this.activeProjectiles.length === 0 && !this.airstrike.active) {
      this.impactHoldTimer -= dt;
      if (this.impactHoldTimer <= 0) {
        this.impactFocusPoint = null;
        this.advanceTurn();
      }
    }

    // Update Camera
    this.updateGameplayCamera(dt);

    // Throttled HUD emission: slower when idle to reduce React state clones, responsive while charging
    const hudInterval = this.chargingPower !== null || this.activeProjectiles.length > 0 ? 0.12 : 0.22;
    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= hudInterval) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }
  }

  private handlePlayerTurnInput(tank: TankState, dt: number) {
    if (this.freeCameraActive) return;
    let moved = false;

    const shiftHeld =
      this.keysPressed.has('ShiftLeft') || this.keysPressed.has('ShiftRight');

    // Camera-relative 3D driving across X & Z
    const rightInput =
      (this.keysPressed.has('KeyD') || this.keysPressed.has('ArrowRight') ? 1 : 0) -
      (this.keysPressed.has('KeyA') || this.keysPressed.has('ArrowLeft') ? 1 : 0);
    const forwardInput =
      (this.keysPressed.has('KeyR') ||
      (shiftHeld && (this.keysPressed.has('KeyW') || this.keysPressed.has('ArrowUp')))
        ? 1
        : 0) -
      (this.keysPressed.has('KeyF') ||
      (shiftHeld && (this.keysPressed.has('KeyS') || this.keysPressed.has('ArrowDown')))
        ? 1
        : 0);

    if ((rightInput !== 0 || forwardInput !== 0) && tank.fuel > 0) {
      const basis = this.cameraController.getHorizontalBasis();
      let dirX = basis.rightX * rightInput + basis.forwardX * forwardInput;
      let dirZ = basis.rightZ * rightInput + basis.forwardZ * forwardInput;
      const dirLen = Math.hypot(dirX, dirZ) || 1;
      dirX /= dirLen;
      dirZ /= dirLen;

      const speed = 8.2 + tank.upgrades.engineLevel * 1.15;
      const stepDist = speed * dt;
      const maxX = this.level.width * 0.46;
      const maxZ = this.level.depth * 0.46;
      const nextX = Math.max(-maxX, Math.min(maxX, tank.x + dirX * stepDist));
      const nextZ = Math.max(-maxZ, Math.min(maxZ, tank.z + dirZ * stepDist));
      const actualDist = Math.hypot(nextX - tank.x, nextZ - tank.z);

      if (actualDist > 0.0005) {
        const nextH = sampleHeightFromGrid(this.heights, this.level, nextX, nextZ);
        const slope = (nextH - tank.y) / (actualDist + 0.001);
        const maxClimb = 1.2 + tank.upgrades.engineLevel * 0.25;

        const blockedByTank = this.tanks.some(
          (other) =>
            other.id !== tank.id &&
            other.alive &&
            Math.hypot(nextX - other.x, nextZ - other.z) < 4.2
        );
        const blockedByCover = this.covers.some(
          (c) =>
            !c.destroyed &&
            c.kind !== 'crate' &&
            Math.hypot(nextX - c.x, nextZ - c.z) < c.radius + 1.45
        );

        if (slope <= maxClimb && !blockedByTank && !blockedByCover) {
          tank.x = nextX;
          tank.z = nextZ;
          tank.y = nextH;

          // Smoothly rotate chassis toward 3D travel heading while preserving world turret aim
          const targetHeading = Math.atan2(dirZ, dirX);
          let deltaH = targetHeading - tank.headingRad;
          while (deltaH > Math.PI) deltaH -= Math.PI * 2;
          while (deltaH < -Math.PI) deltaH += Math.PI * 2;

          if (Math.abs(deltaH) > 0.005) {
            const turnStep = Math.sign(deltaH) * Math.min(Math.abs(deltaH), dt * 7.5);
            const prevWorldYaw = tank.headingRad + tank.turretYawRad;
            tank.headingRad += turnStep;
            let relYaw = prevWorldYaw - tank.headingRad;
            while (relYaw > Math.PI) relYaw -= Math.PI * 2;
            while (relYaw < -Math.PI) relYaw += Math.PI * 2;
            tank.turretYawRad = relYaw;
          }

          tank.fuel = Math.max(0, tank.fuel - actualDist * 2.1);
          moved = true;

          const rig = this.tankRigs.get(tank.id);
          if (rig) {
            const wheelSign = rightInput !== 0 ? rightInput : forwardInput;
            rig.wheels.forEach((w) => {
              w.rotation.y += wheelSign * dt * 8;
            });
          }

          // Reactive terrain tread dust/sand/snow & engine exhaust particles
          this.vfxManager?.emitTankDrivingEffects(tank, rightInput || forwardInput, dt);

          this.treadSoundCooldown -= dt;
          if (this.treadSoundCooldown <= 0) {
            soundEngine.playTreadStep();
            this.treadSoundCooldown = 0.14;
          }

          // Check deep water hazard
          if (tank.y < this.level.waterLevel - 1.15) {
            tank.hp = 0;
            tank.alive = false;
            this.havokManager?.removeTankShield(tank.id);
            const waterPos = new Vector3(tank.x, this.level.waterLevel, tank.z);
            this.vfxManager?.triggerExplosion({
              origin: waterPos,
              normal: Vector3.Up(),
              radius: 9.0,
              intensity: 0.95,
              hitWater: true,
              onFlash: (o, s) => this.triggerFlash(o, s),
            });
            soundEngine.playExplosion(0.9, true);
            this.setBanner(`${tank.name} submerged in deep water!`);
            this.impactHoldTimer = 0.9;
          }
        }
      }
    } else {
      // Idle diesel exhaust wisps
      this.vfxManager?.emitTankDrivingEffects(tank, 0, dt);
    }

    // Barrel Pitch (W / S or ArrowUp / ArrowDown when Shift isn't held for Z driving)
    const pitchInput = shiftHeld
      ? 0
      : (this.keysPressed.has('KeyW') || this.keysPressed.has('ArrowUp') ? 1 : 0) -
        (this.keysPressed.has('KeyS') || this.keysPressed.has('ArrowDown') ? 1 : 0);
    if (pitchInput !== 0) {
      tank.barrelPitchRad = Math.max(
        0.08,
        Math.min(1.36, tank.barrelPitchRad + pitchInput * dt * 0.85)
      );
      moved = true;
    }

    // Full 360° Turret Yaw (Q / E)
    const yawInput =
      (this.keysPressed.has('KeyE') ? 1 : 0) -
      (this.keysPressed.has('KeyQ') ? 1 : 0);
    if (yawInput !== 0) {
      let nextYaw = tank.turretYawRad + yawInput * dt * 1.45;
      while (nextYaw > Math.PI) nextYaw -= Math.PI * 2;
      while (nextYaw < -Math.PI) nextYaw += Math.PI * 2;
      tank.turretYawRad = nextYaw;
      moved = true;
    }

    // Power charging via Spacebar hold
    if (this.keysPressed.has('Space')) {
      if (this.chargingPower === null) {
        this.chargingPower = tank.power;
        this.chargeDir = 1;
      } else {
        this.chargingPower += this.chargeDir * dt * 52;
        if (this.chargingPower >= 100) {
          this.chargingPower = 100;
          this.chargeDir = -1;
        } else if (this.chargingPower <= 20) {
          this.chargingPower = 20;
          this.chargeDir = 1;
        }
        tank.power = Math.round(this.chargingPower);
      }
    }

    if (moved) {
      const rig = this.tankRigs.get(tank.id);
      if (rig) this.syncTankRig(tank, rig);
    }
  }

  private syncTankRig(tank: TankState, rig: TankRig) {
    rig.root.position.set(tank.x, tank.y, tank.z);
    const submerged = tank.y < this.level.waterLevel - 0.85;
    rig.root.setEnabled(tank.alive || !submerged);

    // Align chassis to terrain slope normal
    const normal = sampleTerrainNormal(
      (x, z) => sampleHeightFromGrid(this.heights, this.level, x, z),
      tank.x,
      tank.z
    );
    const up = new Vector3(normal.x, normal.y, normal.z).normalize();
    const forward = new Vector3(Math.cos(tank.headingRad), 0, Math.sin(tank.headingRad));
    const right = Vector3.Cross(up, forward).normalize();
    const orthoForward = Vector3.Cross(right, up).normalize();

    const rotMat = Matrix.FromValues(
      orthoForward.x, orthoForward.y, orthoForward.z, 0,
      up.x, up.y, up.z, 0,
      right.x, right.y, right.z, 0,
      0, 0, 0, 1
    );
    rig.chassis.rotationQuaternion = Quaternion.FromRotationMatrix(rotMat);
    if (tank.alive) {
      rig.turret.rotation.y = -tank.turretYawRad;
      rig.barrelPivot.rotation.z = tank.barrelPitchRad;
    } else {
      // Charred wreck appearance on destroyed tanks
      rig.selectionRing.isVisible = false;
      rig.turret.rotation.y = -tank.turretYawRad + 0.18;
      rig.barrelPivot.rotation.z = -0.14;
      rig.hullMaterial.albedoColor.set(0.24, 0.22, 0.21);
      rig.hullMaterial.roughness = 0.92;
      rig.hullMaterial.metallic = 0.25;
      rig.accentMaterial.albedoColor.set(0.18, 0.16, 0.15);
    }
  }

  private updateArcPreview(active: TankState | undefined) {
    const showArc =
      this.phase === 'playing' &&
      active &&
      active.alive &&
      !active.isAI &&
      !this.isAwaitingImpact();

    if (!showArc || !active) {
      for (const dot of this.arcDots) dot.isVisible = false;
      return;
    }

    const pts = sampleBallisticArc(
      active,
      active.selectedAmmo,
      this.weather,
      (x, z) => sampleHeightFromGrid(this.heights, this.level, x, z),
      this.arcDots.length
    );

    const accent = Color3.FromHexString(AMMO_SPECS[active.selectedAmmo].accentHex);
    for (let i = 0; i < this.arcDots.length; i++) {
      const dot = this.arcDots[i];
      if (i < pts.length) {
        dot.isVisible = true;
        dot.position.set(pts[i].x, pts[i].y, pts[i].z);
        const s = 1 - (i / pts.length) * 0.55;
        dot.scaling.setAll(s);
        (dot.material as StandardMaterial).emissiveColor = accent;
      } else {
        dot.isVisible = false;
      }
    }
  }

  private stepActiveProjectiles(dt: number) {
    if (this.activeProjectiles.length === 0) return;

    const survivors: ProjectileState[] = [];
    for (let i = 0; i < this.activeProjectiles.length; i++) {
      let proj = stepProjectile(this.activeProjectiles[i], this.weather, dt);

      // Cluster auto-split slightly past apex
      if (
        proj.ammoType === 'cluster' &&
        !proj.splitDone &&
        !proj.isSubmunition &&
        proj.age > 0.35 &&
        proj.velocity.y < -1.5
      ) {
        const subs = spawnClusterSubmunitions(proj);
        this.projectileMeshes.get(proj.id)?.dispose();
        this.projectileMeshes.delete(proj.id);
        this.vfxManager?.triggerClusterSplit(
          new Vector3(proj.position.x, proj.position.y, proj.position.z)
        );
        soundEngine.playFire('he');
        for (const sub of subs) {
          this.spawnProjectileVisual(sub);
          survivors.push(sub);
        }
        continue;
      }

      const mesh = this.projectileMeshes.get(proj.id);
      if (mesh) {
        mesh.position.set(proj.position.x, proj.position.y, proj.position.z);
        this.vfxManager?.emitProjectileTrail(
          new Vector3(proj.position.x, proj.position.y, proj.position.z),
          proj.ammoType,
          dt
        );
      }

      // Check out-of-bounds
      if (
        Math.abs(proj.position.x) > this.level.width * 0.62 ||
        Math.abs(proj.position.z) > this.level.depth * 0.62 ||
        proj.position.y < -42
      ) {
        mesh?.dispose();
        this.projectileMeshes.delete(proj.id);
        this.impactHoldTimer = Math.max(this.impactHoldTimer, 0.55);
        continue;
      }

      // Check collision with tanks (ignore shooter for first 0.14s)
      let hitTank = false;
      for (const t of this.tanks) {
        if (!t.alive) continue;
        if (t.id === proj.ownerId && proj.age < 0.14) continue;
        const dist = Math.hypot(
          proj.position.x - t.x,
          proj.position.y - (t.y + 1.1),
          proj.position.z - t.z
        );
        if (dist < 2.35) {
          hitTank = true;
          break;
        }
      }

      // Check collision with destructible cover
      let hitCoverObj: CoverObject | null = null;
      if (!hitTank) {
        for (const c of this.covers) {
          if (c.destroyed) continue;
          const horiz = Math.hypot(proj.position.x - c.x, proj.position.z - c.z);
          if (horiz < c.radius * 0.85 && proj.position.y >= c.y && proj.position.y <= c.y + c.height) {
            hitCoverObj = c;
            break;
          }
        }
      }

      const terrainY = sampleHeightFromGrid(
        this.heights,
        this.level,
        proj.position.x,
        proj.position.z
      );
      const hitWater = proj.position.y <= this.level.waterLevel && terrainY < this.level.waterLevel;
      const hitGround = proj.position.y <= terrainY;

      if (hitTank || hitCoverObj || hitGround || hitWater) {
        mesh?.dispose();
        this.projectileMeshes.delete(proj.id);
        const surface: ImpactSurfaceKind = hitTank
          ? 'tankArmor'
          : hitCoverObj
            ? resolveCoverImpactSurface(hitCoverObj.kind)
            : hitWater
              ? 'water'
              : 'ground';
        this.resolveImpact(proj, hitWater, surface);
      } else {
        survivors.push(proj);
      }
    }

    this.activeProjectiles = survivors;
  }

  private resolveImpact(
    proj: ProjectileState,
    hitWater: boolean,
    impactSurface: ImpactSurfaceKind = hitWater ? 'water' : 'ground'
  ) {
    const spec = AMMO_SPECS[proj.ammoType];
    const pos = proj.position;
    const blastVec = new Vector3(pos.x, pos.y, pos.z);

    if (proj.ammoType === 'airstrike' && !proj.isSubmunition) {
      // Trigger supersonic strike jet flyover!
      this.airstrike = {
        active: true,
        ownerId: proj.ownerId,
        targetX: pos.x,
        targetZ: pos.z,
        jetX: pos.x - 115,
        bombsDropped: 0,
        timer: 0,
      };
      this.setBanner('Air Support Inbound — Take Cover!');
      soundEngine.playJetFlyover();
      this.impactFocusPoint = new Vector3(pos.x, pos.y + 3, pos.z);
      this.impactHoldTimer = 1.6;
      return;
    }

    if (proj.ammoType === 'smoke') {
      this.spawnSmokeZone(pos.x, pos.y, pos.z, spec.blastRadius);
      soundEngine.playExplosion(0.55, false);
      this.setBanner('Smoke Screen Deployed');
      this.impactFocusPoint = new Vector3(pos.x, pos.y + 2, pos.z);
      this.impactHoldTimer = 1.0;
      return;
    }

    // Carve Crater into Destructible Terrain!
    if (!hitWater) {
      const mod = carveCraterInHeightmap(
        this.heights,
        this.scorchMask,
        this.level,
        pos.x,
        pos.z,
        spec.craterRadius,
        spec.craterDepth
      );
      if (mod > 0) {
        this.cratersCarved++;
        this.recomputeTerrainRegion(pos.x, pos.z, spec.craterRadius);
        this.havokManager?.markTerrainRegionDirty(pos.x, pos.z, spec.craterRadius);
        this.worldController?.notifyTerrainCrater(
          pos.x,
          pos.z,
          spec.craterRadius,
          (x, z) => sampleHeightFromGrid(this.heights, this.level, x, z)
        );
      }
    }

    if (hitWater) {
      this.worldController?.notifyWaterImpact(pos.x, pos.z, spec.blastRadius);
    }

    const groundNormalRaw = hitWater
      ? { x: 0, y: 1, z: 0 }
      : sampleTerrainNormal(
          (x, z) => sampleHeightFromGrid(this.heights, this.level, x, z),
          pos.x,
          pos.z
        );
    const groundNormal = new Vector3(groundNormalRaw.x, groundNormalRaw.y, groundNormalRaw.z);

    // Unified Multi-Stage Procedural Explosion + Havok Radial Impulse
    this.debrisPhysics?.applyBlastImpulseToActive(
      blastVec,
      spec.blastRadius * 1.4,
      proj.isSubmunition ? 16 : 26,
      this.covers
    );
    this.vfxManager?.triggerExplosion({
      origin: blastVec,
      normal: groundNormal,
      radius: spec.blastRadius,
      intensity: proj.isSubmunition ? 0.72 : 1.0,
      hitWater,
      isSubmunition: proj.isSubmunition,
      allowSecondaryBlasts: proj.ammoType === 'he' || proj.ammoType === 'airstrike',
      covers: this.covers,
      onFlash: (o, s) => this.triggerFlash(o, s),
    });
    this.vfxManager?.triggerSurfaceImpact({
      surface: impactSurface,
      origin: blastVec,
      intensity: proj.isSubmunition ? 0.72 : 1.0,
    });
    this.shakeTrauma = Math.min(1, this.shakeTrauma + (proj.isSubmunition ? 0.25 : 0.65));
    soundEngine.playExplosion(proj.isSubmunition ? 0.6 : 1.05, hitWater);

    // Damage Cover Objects & Trees
    for (const c of this.covers) {
      if (c.destroyed) continue;
      const dist = Math.hypot(c.x - pos.x, c.y - pos.y, c.z - pos.z);
      if (dist <= spec.blastRadius * 1.1) {
        const dmg = spec.baseDamage * (1 - dist / (spec.blastRadius * 1.15)) * (1 + spec.armorPenetration);
        c.hp -= dmg;
        if (c.hp <= 0) {
          c.destroyed = true;
          this.coverDestroyed++;
          this.coverRigs.get(c.id)?.root.setEnabled(false);
          this.destructionPhysics?.handleCoverDestroyed({
            cover: c,
            blastOrigin: blastVec,
            blastRadius: spec.blastRadius,
            biome: this.level.biome,
            covers: this.covers,
          });
        } else {
          // Reseat cover onto cratered ground
          c.y = sampleHeightFromGrid(this.heights, this.level, c.x, c.z);
          const rig = this.coverRigs.get(c.id);
          if (rig) {
            rig.root.position.y = c.y;
            for (const m of rig.meshes) {
              m.computeWorldMatrix(true);
            }
          }
        }
      }
    }

    // Damage Tanks & Re-seat onto newly cratered terrain
    const attacker = this.tanks.find((t) => t.id === proj.ownerId);
    const attackerBarrel = attacker ? attacker.upgrades.barrelLevel : 0;

    for (const t of this.tanks) {
      if (!t.alive) continue;
      t.y = sampleHeightFromGrid(this.heights, this.level, t.x, t.z);
      const rig = this.tankRigs.get(t.id);

      const { damage, directHit } = calculateBlastDamage(
        pos,
        { x: t.x, y: t.y + 0.9, z: t.z },
        proj.ammoType,
        attackerBarrel,
        t.upgrades.armorLevel
      );

      if (damage > 0) {
        t.hp = Math.max(0, t.hp - damage);
        if (attacker) attacker.damageDealt += damage;
        if (directHit) this.directHits++;
        if (rig) rig.hitFlashTimer = 0.16;

        // Radial 3D knockback away from explosion center
        const kdx = t.x - pos.x;
        const kdz = t.z - pos.z;
        const kDist = Math.hypot(kdx, kdz);
        const pushMag = directHit ? 1.5 : 0.75;
        const dirX = kDist > 0.05 ? kdx / kDist : t.x >= pos.x ? 1 : -1;
        const dirZ = kDist > 0.05 ? kdz / kDist : 0;
        t.x = Math.max(-this.level.width * 0.46, Math.min(this.level.width * 0.46, t.x + dirX * pushMag));
        t.z = Math.max(-this.level.depth * 0.46, Math.min(this.level.depth * 0.46, t.z + dirZ * pushMag));
        t.y = sampleHeightFromGrid(this.heights, this.level, t.x, t.z);

        if (t.hp <= 0 || t.y < this.level.waterLevel - 1.2) {
          const submerged = t.y < this.level.waterLevel - 1.2;
          t.hp = 0;
          t.alive = false;
          if (attacker && attacker.id !== t.id) attacker.kills++;

          const wreckPos = new Vector3(t.x, t.y + 0.6, t.z);
          this.destructionPhysics?.handleTankDestroyed({
            tank: t,
            blastOrigin: blastVec,
            blastRadius: spec.blastRadius,
            covers: this.covers,
          });
          this.vfxManager?.triggerExplosion({
            origin: wreckPos,
            normal: Vector3.Up(),
            radius: 10.5,
            intensity: 1.15,
            hitWater: submerged,
            allowSecondaryBlasts: !submerged,
            covers: this.covers,
            onFlash: (o, s) => this.triggerFlash(o, s),
          });
          if (!submerged) {
            this.vfxManager?.startBurningWreck(t.id, new Vector3(t.x, t.y, t.z));
          }

          this.setBanner(`${t.name} Destroyed!`);
          this.babylonUI?.showImpactCallout({
            text: 'DESTROYED!',
            worldPos: { x: t.x, y: t.y + 3.2, z: t.z },
            colorHex: '#f87171',
          });
        } else {
          this.setBanner(`${directHit ? 'Direct Hit!' : 'Splash Hit'} −${damage} HP on ${t.name}`);
          this.babylonUI?.showImpactCallout({
            text: directHit ? `DIRECT −${damage}` : `−${damage} HP`,
            worldPos: { x: t.x, y: t.y + 3.0, z: t.z },
            colorHex: directHit ? '#fb923c' : '#fbbf24',
          });
        }
      }
      if (rig) this.syncTankRig(t, rig);
    }

    this.impactFocusPoint = new Vector3(pos.x, pos.y + 2, pos.z);
    this.impactHoldTimer = Math.max(this.impactHoldTimer, 1.05);
    this.emitHud();
  }

  private stepAirstrike(dt: number) {
    if (!this.airstrike.active || !this.strikeJet) return;
    this.airstrike.timer += dt;
    this.airstrike.jetX += dt * 110;

    this.strikeJet.setEnabled(true);
    this.strikeJet.position.set(this.airstrike.jetX, 34, this.airstrike.targetZ);

    // Drop 3 staggered laser-guided bombs over targetX
    const dropOffsets = [-11, 0, 11];
    while (
      this.airstrike.bombsDropped < 3 &&
      this.airstrike.jetX >= this.airstrike.targetX + dropOffsets[this.airstrike.bombsDropped]
    ) {
      const idx = this.airstrike.bombsDropped;
      const bomb: ProjectileState = {
        id: `airbomb-${Date.now()}-${idx}`,
        ownerId: this.airstrike.ownerId,
        ammoType: 'airstrike',
        position: {
          x: this.airstrike.targetX + dropOffsets[idx],
          y: 32,
          z: this.airstrike.targetZ + (idx - 1) * 1.4,
        },
        velocity: { x: 8, y: -22, z: 0 },
        age: 0,
        splitDone: true,
        isSubmunition: true,
      };
      this.spawnProjectileVisual(bomb);
      this.activeProjectiles.push(bomb);
      this.airstrike.bombsDropped++;
    }

    if (this.airstrike.jetX > this.airstrike.targetX + 125) {
      this.airstrike.active = false;
      this.strikeJet.setEnabled(false);
    }
  }

  private spawnSmokeZone(x: number, y: number, z: number, radius: number) {
    if (!this.scene) return;
    const zoneId = `smoke-${Date.now()}`;
    this.smokeZones.push({ id: zoneId, x, y, z, radius, turnsRemaining: 3 });
    this.vfxManager?.createSmokeZone(zoneId, new Vector3(x, y, z), radius);
  }

  private advanceTurn() {
    const winner = checkWinnerTeam(this.tanks);
    if (winner) {
      this.phase = 'gameover';
      document.body.dataset.state = 'gameover';
      soundEngine.playVictoryFanfare(winner === 'player');
      this.emitHud(winner);
      return;
    }

    // Age smoke screens
    for (const s of this.smokeZones) s.turnsRemaining--;
    const expired = this.smokeZones.filter((s) => s.turnsRemaining <= 0).map((s) => s.id);
    if (expired.length > 0) {
      this.smokeZones = this.smokeZones.filter((s) => s.turnsRemaining > 0);
      for (const id of expired) {
        this.vfxManager?.removeSmokeZone(id);
      }
    }

    const nextId = getNextAliveTankId(this.tanks, this.activeTankId);
    if (nextId) {
      this.activeTankId = nextId;
      const nextTank = this.getActiveTank();
      if (nextTank) {
        nextTank.fuel = nextTank.maxFuel;
      }
    }

    this.turnNumber++;
    // Shift weather dynamically every 2 turns
    if (this.turnNumber % 2 === 1) {
      this.weather = createWeatherForLevel(this.level, this.turnNumber);
      this.applyWeatherToScene();
      this.setBanner(`Weather Shift: ${this.weather.label} (${this.weather.windX > 0 ? '→' : '←'} ${Math.abs(this.weather.windX).toFixed(1)} m/s)`);
    }

    this.aiThinkTimer = 0;
    this.emitHud();
  }

  private syncVfxEnvironmentContext() {
    if (!this.vfxManager) return;
    const ww = this.worldController?.getWeatherState();
    const wind = this.worldController?.getWindSample();
    const sunProfile = this.worldController?.getSkyManager()?.getLatestSunProfile();
    const ambientLightScale = sunProfile
      ? Math.max(0.32, Math.min(1.15, sunProfile.directIntensityScale * 0.85 + sunProfile.sunVisibility * 0.25))
      : 1.0;
    this.vfxManager.syncEnvironmentContext({
      biome: this.level.biome,
      windX: wind ? wind.x : this.weather.windX,
      windZ: wind ? wind.z : this.weather.windZ,
      wetness: ww ? ww.groundWetness : this.weather.wetness,
      snowCoverage: ww ? ww.snowCoverage : this.weather.snowCoverage,
      ambientLightScale,
      fogTint: this.scene?.fogColor ?? new Color3(0.75, 0.8, 0.85),
    });
  }

  private triggerFlash(origin: { x: number; y: number; z: number }, intensity: number) {
    if (!this.flashLight) return;
    this.flashLight.position.set(origin.x, origin.y + 2.5, origin.z);
    this.flashLight.intensity = intensity;
    this.flashTimer = 0.14;
  }

  private updateEffects(dt: number) {
    if (this.flashTimer > 0 && this.flashLight) {
      this.flashTimer -= dt;
      if (this.flashTimer <= 0) {
        this.flashLight.intensity = 0;
      }
    }

    const sampleH = (x: number, z: number) => sampleHeightFromGrid(this.heights, this.level, x, z);
    this.debrisPhysics?.update(
      dt,
      this.camera ? this.camera.position : this.camPos,
      sampleH,
      this.level.waterLevel
    );
    this.vfxManager?.update(dt);

    if (this.shakeTrauma > 0) {
      this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 1.75);
    }
  }

  private updateTitleCamera(dt: number) {
    if (!this.camera) return;
    const t = this.elapsedTime * 0.19;
    let desiredPos: Vector3;
    let desiredTarget: Vector3;
    const hero = this.tanks[0];
    if (this.level.oceanSide === 'left') {
      // Frame the dominant open ocean on the left alongside the vanguard tanks on the sandy shore
      const focusX = 4 + Math.sin(t) * 16;
      desiredPos = new Vector3(focusX - 36, Math.max(18, (hero?.y ?? 2) + 18 + Math.cos(t * 0.8) * 2.5), -56 + Math.sin(t * 0.5) * 14);
      desiredTarget = new Vector3(focusX + 18, (hero?.y ?? 2) + 2.5, 4);
    } else {
      // Wide sweeping 360° scenic showcase framing multi-level topography & staggered squads
      const orbitRadius = Math.max(66, this.level.width * 0.25);
      const sweepYaw = -0.35 + Math.sin(t * 0.7) * 0.85;
      const focusX = Math.sin(t * 0.6) * 24;
      const focusZ = Math.cos(t * 0.45) * 14;
      const groundY = sampleHeightFromGrid(this.heights, this.level, focusX, focusZ);
      const camX = focusX - Math.sin(sweepYaw) * orbitRadius;
      const camZ = focusZ - Math.cos(sweepYaw) * orbitRadius;
      const camGroundY = sampleHeightFromGrid(this.heights, this.level, camX, camZ);
      desiredPos = new Vector3(
        camX,
        Math.max(groundY + 26 + Math.cos(t * 0.8) * 3.5, camGroundY + 10, this.level.waterLevel + 12),
        camZ
      );
      desiredTarget = new Vector3(focusX, groundY + 3.5, focusZ);
    }
    const damp = 1 - Math.exp(-3.0 * dt);
    this.camPos = Vector3.Lerp(this.camPos, desiredPos, damp);
    this.camTarget = Vector3.Lerp(this.camTarget, desiredTarget, damp);
    this.camera.position.copyFrom(this.camPos);
    this.camera.setTarget(this.camTarget);
  }

  private updateGameplayCamera(dt: number) {
    if (!this.camera) return;
    const sampleH = (x: number, z: number) => sampleHeightFromGrid(this.heights, this.level, x, z);

    if (this.freeCameraActive) {
      const speed =
        (this.keysPressed.has('ShiftLeft') || this.keysPressed.has('ShiftRight') ? 65 : 28) * dt;
      const forwardX = Math.sin(this.freeCamYaw);
      const forwardZ = Math.cos(this.freeCamYaw);
      const rightX = Math.cos(this.freeCamYaw);
      const rightZ = -Math.sin(this.freeCamYaw);

      if (this.keysPressed.has('KeyW') || this.keysPressed.has('ArrowUp')) {
        this.camPos.x += forwardX * speed;
        this.camPos.z += forwardZ * speed;
      }
      if (this.keysPressed.has('KeyS') || this.keysPressed.has('ArrowDown')) {
        this.camPos.x -= forwardX * speed;
        this.camPos.z -= forwardZ * speed;
      }
      if (this.keysPressed.has('KeyD') || this.keysPressed.has('ArrowRight')) {
        this.camPos.x += rightX * speed;
        this.camPos.z += rightZ * speed;
      }
      if (this.keysPressed.has('KeyA') || this.keysPressed.has('ArrowLeft')) {
        this.camPos.x -= rightX * speed;
        this.camPos.z -= rightZ * speed;
      }
      if (this.keysPressed.has('KeyE') || this.keysPressed.has('Space')) {
        this.camPos.y += speed;
      }
      if (this.keysPressed.has('KeyQ')) {
        this.camPos.y -= speed;
      }

      this.camPos.y = Math.max(this.level.waterLevel + 1.4, Math.min(180, this.camPos.y));
      this.camPos.x = Math.max(-this.level.width * 0.58, Math.min(this.level.width * 0.58, this.camPos.x));
      this.camPos.z = Math.max(-this.level.depth * 0.58, Math.min(this.level.depth * 0.58, this.camPos.z));

      const dirX = Math.sin(this.freeCamYaw) * Math.cos(this.freeCamPitch);
      const dirY = -Math.sin(this.freeCamPitch);
      const dirZ = Math.cos(this.freeCamYaw) * Math.cos(this.freeCamPitch);
      this.camTarget.set(
        this.camPos.x + dirX * 20,
        this.camPos.y + dirY * 20,
        this.camPos.z + dirZ * 20
      );

      this.camera.position.copyFrom(this.camPos);
      this.camera.setTarget(this.camTarget);
      this.terrainVisibility.update({
        dt,
        cameraPos: this.camera.position,
        tanks: this.tanks,
        activeTankId: this.activeTankId,
        sampleHeight: sampleH,
        terrainMat: this.terrainMat,
      });
      return;
    }

    // Keyboard camera panning via I/J/K/L across the 3D battlefield
    const panRight =
      (this.keysPressed.has('KeyL') ? 1 : 0) -
      (this.keysPressed.has('KeyJ') ? 1 : 0);
    const panForward =
      (this.keysPressed.has('KeyI') ? 1 : 0) -
      (this.keysPressed.has('KeyK') ? 1 : 0);
    this.cameraController.panByAxes(panRight, panForward, dt, this.level);

    const active = this.getActiveTank();
    const { position, target, fov } = this.cameraController.update({
      dt,
      cameraMode: this.cameraMode,
      trackProjectile: this.trackProjectile,
      activeTank: active,
      activeProjectiles: this.activeProjectiles,
      airstrike: this.airstrike,
      impactFocusPoint: this.impactFocusPoint,
      level: this.level,
      sampleHeight: sampleH,
      shakeTrauma: this.shakeTrauma,
    });

    this.camPos.copyFrom(position);
    this.camTarget.copyFrom(target);
    this.camera.position.copyFrom(position);
    this.camera.setTarget(target);
    this.camera.fov = fov;

    const dp = this.pipelineHandles.defaultPipeline;
    if (dp && dp.depthOfFieldEnabled && dp.depthOfField) {
      dp.depthOfField.focusDistance = Math.max(8000, Vector3.Distance(position, target) * 1000);
    }

    // Update terrain occlusion visibility cutaway along sightlines to all alive tanks
    this.terrainVisibility.update({
      dt,
      cameraPos: this.camera.position,
      tanks: this.tanks,
      activeTankId: this.activeTankId,
      sampleHeight: sampleH,
      terrainMat: this.terrainMat,
    });
  }

  private setBanner(msg: string) {
    this.lastEventBanner = msg;
    this.bannerTimer = 3.2;
  }

  private emitHud(winnerOverride?: 'player' | 'enemy') {
    const winner = winnerOverride ?? (this.phase === 'gameover' ? checkWinnerTeam(this.tanks) : null);
    const stats: MatchStats | null = winner
      ? {
          winnerTeam: winner,
          turnsElapsed: this.turnNumber,
          cratersCarved: this.cratersCarved,
          directHits: this.directHits,
          totalDamageDealt: this.tanks
            .filter((t) => t.team === 'player')
            .reduce((acc, t) => acc + t.damageDealt, 0),
          coverDestroyed: this.coverDestroyed,
          levelName: this.level.name,
          durationSec: Math.max(1, Math.round(this.elapsedTime - this.matchStartTime)),
        }
      : null;

    const active = this.getActiveTank();
    const worldWeather = this.worldController?.getWeatherState();
    const hudWeather: WeatherState = worldWeather
      ? {
          ...this.weather,
          label: worldWeather.label,
          windX: Number((worldWeather.windDirection.x * worldWeather.windSpeed).toFixed(1)),
          windZ: Number((worldWeather.windDirection.z * worldWeather.windSpeed).toFixed(1)),
          wetness: worldWeather.groundWetness,
          snowCoverage: worldWeather.snowCoverage,
        }
      : { ...this.weather };

    this.onHudUpdate({
      phase: this.phase,
      levelId: this.level.id,
      turnNumber: this.turnNumber,
      activeTankId: this.activeTankId,
      isAwaitingImpact: this.isAwaitingImpact(),
      isAITurn: Boolean(active?.isAI),
      playerTanks: this.tanks.filter((t) => t.team === 'player').map((t) => ({ ...t })),
      enemyTanks: this.tanks.filter((t) => t.team === 'enemy').map((t) => ({ ...t })),
      weather: hudWeather,
      cameraMode: this.cameraMode,
      trackProjectile: this.trackProjectile,
      chargingPower: this.chargingPower !== null ? Math.round(this.chargingPower) : null,
      engineBackend: 'WebGL2',
      lastEventBanner: this.lastEventBanner,
      muted: soundEngine.muted,
      stats,
      resolvedGraphics: { ...this.graphics },
      renderDiagnostics: this.getRenderDiagnostics(),
      engineError: this.engineError,
      timeOfDay: this.worldController?.getTimeOfDay() ?? 'daytime',
      weatherPreset: this.worldController?.getWeatherManager().getTargetPreset() ?? 'sunny',
      environment: this.worldController?.getEnvironmentSnapshot() ?? null,
      studioConfig: this.worldController?.getStudioConfig(),
      diagnostics: this.getDiagnostics(),
      freeCameraActive: this.freeCameraActive,
      qualityTier: this.worldController?.getConfig().qualityTier ?? 'medium',
    });
  }

  private isFormElementFocused(): boolean {
    const tag = document.activeElement?.tagName?.toLowerCase();
    return tag === 'input' || tag === 'select' || tag === 'textarea';
  }

  private onKeyDown = (e: KeyboardEvent) => {
    if (this.phase !== 'playing' || this.isFormElementFocused()) return;
    this.keysPressed.add(e.code);

    if (this.freeCameraActive) {
      if (e.code === 'Escape') {
        this.setFreeCameraPreview(false);
      }
      return;
    }

    if (e.code === 'Space') {
      e.preventDefault();
      const active = this.getActiveTank();
      if (active && active.alive && !active.isAI && !this.isAwaitingImpact() && this.chargingPower === null) {
        this.chargingPower = active.power;
        this.chargeDir = 1;
      }
    } else if (e.code === 'KeyC') {
      this.cycleCameraMode();
    } else if (e.code === 'Digit1') {
      this.selectAmmo('he');
    } else if (e.code === 'Digit2') {
      this.selectAmmo('ap');
    } else if (e.code === 'Digit3') {
      this.selectAmmo('cluster');
    } else if (e.code === 'Digit4') {
      this.selectAmmo('smoke');
    } else if (e.code === 'Digit5') {
      this.selectAmmo('airstrike');
    } else if (e.code === 'KeyM') {
      this.toggleMute();
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keysPressed.delete(e.code);
    if (this.freeCameraActive) return;
    if (e.code === 'Space' && this.phase === 'playing' && this.chargingPower !== null) {
      this.fireCurrentTank(this.chargingPower);
    }
  };

  private onBlur = () => {
    this.keysPressed.clear();
    this.chargingPower = null;
    this.isDragging = false;
  };

  private onContextMenu = (e: MouseEvent) => {
    if (this.phase === 'playing') {
      e.preventDefault();
    }
  };

  private onPointerDown = (e: PointerEvent) => {
    this.isDragging = true;
    this.dragMode = e.button === 2 || e.button === 1 || e.shiftKey ? 'pan' : 'orbit';
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
  };

  private onPointerMove = (e: PointerEvent) => {
    if (!this.isDragging || this.phase !== 'playing') return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;

    if (this.freeCameraActive) {
      this.freeCamYaw += dx * 0.0035;
      this.freeCamPitch = Math.max(-1.42, Math.min(1.42, this.freeCamPitch + dy * 0.0035));
      return;
    }

    if (this.dragMode === 'pan' || e.shiftKey) {
      this.cameraController.panByScreenDelta(dx, dy, this.level);
    } else {
      this.cameraController.orbitBy(dx, dy);
    }
  };

  private onPointerUp = () => {
    this.isDragging = false;
  };

  private onWheel = (e: WheelEvent) => {
    if (this.phase !== 'playing') return;
    this.cameraController.zoomBy(e.deltaY);
  };

  private attachInputListeners() {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    this.canvas.addEventListener('contextmenu', this.onContextMenu);
    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    this.canvas.addEventListener('wheel', this.onWheel, { passive: true });
  }

  public dispose() {
    this.disposed = true;
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    if (this.softwareTimerId !== null) {
      clearTimeout(this.softwareTimerId);
      this.softwareTimerId = null;
    }
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    this.canvas.removeEventListener('contextmenu', this.onContextMenu);
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    this.canvas.removeEventListener('wheel', this.onWheel);
    this.resizeObserver?.disconnect();

    disposeWebGL2PostPipelines(this.pipelineHandles);
    this.pipelineHandles.mirrorTexture?.dispose();
    this.pipelineHandles.mirrorTexture = null;
    this.sceneInstrumentation?.dispose();
    this.sceneInstrumentation = null;
    this.shadowGenerator?.dispose();
    this.shadowGenerator = null;
    this.vfxManager?.dispose();
    this.vfxManager = null;
    this.debrisPhysics?.dispose();
    this.debrisPhysics = null;
    this.destructionPhysics = null;
    this.havokManager?.dispose();
    this.havokManager = null;
    this.babylonUI?.dispose();
    this.babylonUI = null;
    this.assetLoader?.dispose();
    this.assetLoader = null;
    this.armorTex = null;
    this.concreteTex = null;
    this.woodCrateTex = null;
    this.worldController?.dispose();
    this.worldController = null;
    this.textureFactory?.dispose();
    this.textureFactory = null;
    this.terrainMesh?.dispose();
    this.terrainMat?.dispose();
    this.scene?.dispose();
    this.engine?.dispose();
  }
}
