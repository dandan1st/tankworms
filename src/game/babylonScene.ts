import {
  Color3,
  Color4,
  DefaultRenderingPipeline,
  DirectionalLight,
  DynamicTexture,
  Engine,
  HemisphericLight,
  Matrix,
  Mesh,
  MeshBuilder,
  MirrorTexture,
  MotionBlurPostProcess,
  ParticleSystem,
  PBRMaterial,
  Plane,
  PointLight,
  Quaternion,
  Scene,
  ShadowGenerator,
  SSAO2RenderingPipeline,
  SSRRenderingPipeline,
  StandardMaterial,
  Texture,
  TransformNode,
  UniversalCamera,
  Vector3,
  VertexBuffer,
  VertexData,
  WebGPUEngine,
} from '@babylonjs/core';
import { soundEngine } from './audio';
import {
  calculateBlastDamage,
  carveCraterInHeightmap,
  computeMuzzleOrigin,
  computeMuzzleVelocity,
  sampleBallisticArc,
  sampleHeightFromGrid,
  sampleTerrainNormal,
  spawnClusterSubmunitions,
  stepProjectile,
  type ProjectileState,
} from './ballistics';
import { generateLevelCover, generateLevelHeightmap, getLevelById } from './levels';
import {
  buildCoverRig,
  buildStrikeJet,
  buildTankRig,
  updateTankLivery,
  type CoverRig,
  type TankRig,
} from './meshBuilders';
import {
  checkWinnerTeam,
  computeAIFiringSolution,
  createTankSquads,
  createWeatherForLevel,
  getNextAliveTankId,
} from './rules';
import { ASSET_TEXTURES, createLoadedTexture, createProceduralNormalMap } from './textures';
import {
  createDefaultWebGPUCapabilities,
  detectGpuCapabilities,
} from './graphics/gpuCapabilities';
import {
  GraphicsCompatibilityManager,
  validateLivePrePassRenderer,
} from './graphics/graphicsCompatibility';
import { emitDevGraphicsDiagnosticsReport } from './graphics/graphicsDiagnostics';
import type {
  GpuCapabilities,
  GraphicsCompatibilitySummary,
  ValidatedGraphicsPlan,
} from './graphics/types';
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
  type SmokeZone,
  type TankLivery,
  type TankState,
  type TankUpgrades,
  type WeatherState,
} from './types';

interface DebrisShard {
  mesh: Mesh;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  life: number;
  maxLife: number;
  active: boolean;
}

interface ShockwaveRing {
  mesh: Mesh;
  mat: StandardMaterial;
  life: number;
  maxLife: number;
  maxScale: number;
  active: boolean;
}

interface SmokeCloudVisual {
  zoneId: string;
  root: TransformNode;
  puffs: Mesh[];
}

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
  private engine: Engine | WebGPUEngine | null = null;
  private scene: Scene | null = null;
  private camera: UniversalCamera | null = null;
  private sunLight: DirectionalLight | null = null;
  private hemiLight: HemisphericLight | null = null;
  private shadowGenerator: ShadowGenerator | null = null;

  private defaultPipeline: DefaultRenderingPipeline | null = null;
  private ssaoPipeline: SSAO2RenderingPipeline | null = null;
  private ssrPipeline: SSRRenderingPipeline | null = null;
  private motionBlur: MotionBlurPostProcess | null = null;
  private mirrorTexture: MirrorTexture | null = null;

  private isSoftwareGl = false;
  private backend: 'WebGPU' | 'WebGL2' = 'WebGL2';
  private gpuCapabilities: GpuCapabilities = createDefaultWebGPUCapabilities({
    backend: 'WebGL2',
    isSoftwareRenderer: false,
  });
  private graphicsCompat = new GraphicsCompatibilityManager(this.gpuCapabilities);
  private activePlan: ValidatedGraphicsPlan | null = null;
  private lastDiagnosticsSignature: { value: string | null } = { value: null };
  private webgpuDeviceRef: EventTarget | null = null;
  private webgpuUncapturedErrorListener: ((event: Event) => void) | null = null;
  private disposed = false;
  private rafId: number | null = null;

  private level: LevelConfig = getLevelById('verdant-valley');
  private heights: Float32Array = new Float32Array(0);
  private scorchMask: Float32Array = new Float32Array(0);
  private terrainMesh: Mesh | null = null;
  private terrainMat: PBRMaterial | null = null;
  private waterMesh: Mesh | null = null;
  private waterMat: PBRMaterial | null = null;
  private skyDome: Mesh | null = null;
  private skyMat: StandardMaterial | null = null;

  private armorTex: Texture | null = null;
  private concreteTex: Texture | null = null;
  private terrainNormalTex: DynamicTexture | null = null;

  private tanks: TankState[] = [];
  private tankRigs: Map<string, TankRig> = new Map();
  private covers: CoverObject[] = [];
  private coverRigs: Map<string, CoverRig> = new Map();
  private smokeZones: SmokeZone[] = [];
  private smokeVisuals: SmokeCloudVisual[] = [];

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

  private weatherParticles: ParticleSystem | null = null;
  private debrisPool: DebrisShard[] = [];
  private shockwavePool: ShockwaveRing[] = [];
  private flashLight: PointLight | null = null;
  private flashTimer = 0;

  private phase: GamePhase = 'title';
  private turnNumber = 1;
  private activeTankId = 'p1';
  private weather: WeatherState;
  private cameraMode: CameraMode = 'dynamic';
  private trackProjectile = true;
  private graphics: GraphicsSettings = {
    shadows: true,
    ssao: true,
    bloom: true,
    motionBlur: true,
    rayTracedReflections: true,
    renderScale: 1,
  };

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
  private keysPressed = new Set<string>();
  private userOrbitOffset = new Vector3(0, 0, 0);
  private isDragging = false;
  private lastPointerX = 0;
  private lastPointerY = 0;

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

  public async init(initialPhase: GamePhase = 'title', levelId = 'verdant-valley') {
    this.phase = initialPhase;
    this.level = getLevelById(levelId);

    // Detect software WebGL before initializing heavy GPU features
    this.isSoftwareGl = this.detectSoftwareWebGL();

    // Try WebGPU first, gracefully fallback to WebGL2
    let webgpuOk = false;
    try {
      if (typeof navigator !== 'undefined' && 'gpu' in navigator) {
        webgpuOk = await WebGPUEngine.IsSupportedAsync;
      }
    } catch {
      webgpuOk = false;
    }

    if (webgpuOk) {
      try {
        const wgpu = new WebGPUEngine(this.canvas, {
          antialias: true,
          adaptToDeviceRatio: true,
          powerPreference: 'high-performance',
        });
        await wgpu.initAsync();
        this.engine = wgpu;
        this.backend = 'WebGPU';
      } catch {
        this.engine = null;
      }
    }

    if (!this.engine) {
      this.engine = new Engine(
        this.canvas,
        !this.isSoftwareGl,
        {
          preserveDrawingBuffer: false,
          stencil: true,
          antialias: !this.isSoftwareGl,
          powerPreference: 'high-performance',
        },
        !this.isSoftwareGl
      );
      this.backend = 'WebGL2';
    }

    // Inspect actual GPU device/adapter limits before creating any render targets or pipelines
    this.gpuCapabilities = detectGpuCapabilities(this.engine, this.backend, this.isSoftwareGl);
    this.graphicsCompat.updateCapabilities(this.gpuCapabilities);

    if (this.backend === 'WebGPU') {
      const wgpuDevice = (this.engine as unknown as { _device?: EventTarget })._device;
      if (wgpuDevice && typeof wgpuDevice.addEventListener === 'function') {
        const listener = (event: Event) => {
          const gpuError = (event as unknown as { error?: { message?: string } }).error;
          const msg = gpuError?.message ?? 'Unknown WebGPU validation error';
          this.graphicsCompat.logDeduplicatedRuntimeWarning(
            `wgpu-uncaptured:${msg}`,
            `[WebGPU Validation Guard] Uncaptured WebGPU error: ${msg}`
          );
        };
        wgpuDevice.addEventListener('uncapturederror', listener);
        this.webgpuDeviceRef = wgpuDevice;
        this.webgpuUncapturedErrorListener = listener;
      }
    }

    if (this.isSoftwareGl) {
      this.engine.setHardwareScalingLevel(1);
      this.graphics = {
        shadows: true,
        ssao: false,
        bloom: false,
        motionBlur: false,
        rayTracedReflections: false,
        renderScale: 1,
      };
    }

    if (this.disposed) {
      this.engine.dispose();
      return;
    }

    this.scene = new Scene(this.engine);
    this.scene.useRightHandedSystem = false;

    this.camera = new UniversalCamera('main-cam', new Vector3(0, 32, -82), this.scene);
    this.camera.minZ = 0.5;
    this.camera.maxZ = 650;
    this.camera.fov = 0.78;

    this.setupLighting();
    this.setupSharedTextures();
    this.setupPools();
    this.loadLevel(this.level.id, this.phase);
    this.applyGraphicsSettings(this.graphics);
    this.attachInputListeners();

    this.resizeObserver = new ResizeObserver(() => {
      this.engine?.resize();
    });
    this.resizeObserver.observe(this.canvas);

    let lastTime = performance.now();
    let lastRender = 0;
    this.engine.runRenderLoop(() => {
      if (this.disposed || !this.scene) return;
      const now = performance.now();
      if (this.isSoftwareGl && now - lastRender < 45) {
        return;
      }
      lastRender = now;
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;
      const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

      this.update(dt);
      this.scene.render();
    });

    this.emitHud();
  }

  private detectSoftwareWebGL(): boolean {
    try {
      const testCanvas = document.createElement('canvas');
      const gl =
        testCanvas.getContext('webgl2') ||
        testCanvas.getContext('webgl') ||
        testCanvas.getContext('experimental-webgl');
      if (!gl || !(gl instanceof WebGLRenderingContext || gl instanceof WebGL2RenderingContext)) {
        return true;
      }
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      const renderer = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
      return /SwiftShader|llvmpipe|Software/i.test(renderer);
    } catch {
      return false;
    }
  }

  private setupLighting() {
    if (!this.scene) return;
    this.hemiLight = new HemisphericLight('hemi-fill', new Vector3(0, 1, 0), this.scene);
    this.hemiLight.intensity = 0.78;
    this.hemiLight.diffuse = new Color3(0.75, 0.85, 0.98);
    this.hemiLight.groundColor = new Color3(0.26, 0.24, 0.2);

    this.sunLight = new DirectionalLight('sun-key', new Vector3(-0.5, -0.75, 0.4), this.scene);
    this.sunLight.position = new Vector3(65, 95, -55);
    this.sunLight.intensity = 2.8;
    this.sunLight.shadowMinZ = 10;
    this.sunLight.shadowMaxZ = 280;

    const desiredShadowSize = this.isSoftwareGl ? 512 : 2048;
    const shadowMapSize = Math.min(desiredShadowSize, this.gpuCapabilities.limits.maxTextureDimension2D);
    this.shadowGenerator = new ShadowGenerator(shadowMapSize, this.sunLight);
    this.shadowGenerator.usePercentageCloserFiltering = !this.isSoftwareGl;
    this.shadowGenerator.filteringQuality = this.isSoftwareGl
      ? ShadowGenerator.QUALITY_LOW
      : ShadowGenerator.QUALITY_MEDIUM;
    this.shadowGenerator.bias = 0.0008;

    this.flashLight = new PointLight('blast-flash', new Vector3(0, -50, 0), this.scene);
    this.flashLight.diffuse = new Color3(1.0, 0.65, 0.2);
    this.flashLight.intensity = 0;
    this.flashLight.range = 42;
  }

  private setupSharedTextures() {
    if (!this.scene) return;
    this.armorTex = createLoadedTexture(ASSET_TEXTURES.armor, this.scene, 2, 2);
    this.concreteTex = createLoadedTexture(ASSET_TEXTURES.concrete, this.scene, 2, 2);
    this.terrainNormalTex = createProceduralNormalMap(this.scene, 11);
  }

  private setupPools() {
    if (!this.scene) return;

    // Dotted ballistic preview orbs
    const dotMat = new StandardMaterial('arc-dot-mat', this.scene);
    dotMat.emissiveColor = new Color3(1.0, 0.78, 0.24);
    dotMat.disableLighting = true;
    dotMat.alpha = 0.85;

    for (let i = 0; i < 48; i++) {
      const dot = MeshBuilder.CreateSphere(`arc-dot-${i}`, { diameter: 0.42 }, this.scene);
      dot.material = dotMat;
      dot.isVisible = false;
      dot.isPickable = false;
      this.arcDots.push(dot);
    }

    // Debris shard pool
    const shardMat = new PBRMaterial('debris-mat', this.scene);
    shardMat.albedoColor = new Color3(0.32, 0.28, 0.22);
    shardMat.roughness = 0.9;
    shardMat.metallic = 0.1;

    for (let i = 0; i < 64; i++) {
      const m = MeshBuilder.CreateBox(`shard-${i}`, { size: 0.55 }, this.scene);
      m.material = shardMat;
      m.isVisible = false;
      this.debrisPool.push({
        mesh: m,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: 0,
        ry: 0,
        life: 0,
        maxLife: 1,
        active: false,
      });
    }

    // Shockwave ring pool
    for (let i = 0; i < 10; i++) {
      const ring = MeshBuilder.CreateTorus(
        `shock-${i}`,
        { diameter: 2.0, thickness: 0.18, tessellation: 28 },
        this.scene
      );
      const mat = new StandardMaterial(`shock-mat-${i}`, this.scene);
      mat.emissiveColor = new Color3(1.0, 0.62, 0.22);
      mat.disableLighting = true;
      mat.alpha = 0.85;
      ring.material = mat;
      ring.isVisible = false;
      this.shockwavePool.push({
        mesh: ring,
        mat,
        life: 0,
        maxLife: 0.5,
        maxScale: 8,
        active: false,
      });
    }

    this.strikeJet = buildStrikeJet(this.scene);
  }

  public loadLevel(levelId: string, nextPhase: GamePhase) {
    if (!this.scene) return;
    this.level = getLevelById(levelId);
    this.phase = nextPhase;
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
    this.userOrbitOffset.set(0, 0, 0);

    // Clear old projectiles, tanks, cover, smoke
    this.activeProjectiles = [];
    this.projectileMeshes.forEach((m) => m.dispose());
    this.projectileMeshes.clear();

    this.tankRigs.forEach((r) => r.root.dispose());
    this.tankRigs.clear();

    this.coverRigs.forEach((c) => c.root.dispose());
    this.coverRigs.clear();

    this.smokeZones = [];
    this.smokeVisuals.forEach((s) => s.root.dispose());
    this.smokeVisuals = [];

    this.terrainMesh?.dispose();
    this.terrainMat?.dispose();
    this.waterMesh?.dispose();
    this.waterMat?.dispose();
    this.skyDome?.dispose();
    this.skyMat?.dispose();
    this.weatherParticles?.dispose();

    // Generate heightmap & terrain mesh
    this.heights = generateLevelHeightmap(this.level);
    this.scorchMask = new Float32Array(this.heights.length);
    this.buildTerrainMesh();
    this.buildWaterAndSky();

    // Weather
    this.weather = createWeatherForLevel(this.level, 1);
    this.applyWeatherToScene();

    // Squads
    const sampleH = (x: number, z: number) => sampleHeightFromGrid(this.heights, this.level, x, z);
    this.tanks = createTankSquads(this.playerLivery, this.playerUpgrades, sampleH);
    this.activeTankId = this.tanks[0].id;

    for (const t of this.tanks) {
      const rig = buildTankRig(t, this.scene, this.shadowGenerator, this.armorTex!);
      this.tankRigs.set(t.id, rig);
      this.syncTankRig(t, rig);
    }

    // Cover & Trees
    this.covers = generateLevelCover(this.level, sampleH);
    for (const c of this.covers) {
      const crig = buildCoverRig(c, this.level, this.scene, this.shadowGenerator, this.concreteTex!);
      this.coverRigs.set(c.id, crig);
    }

    this.refreshMirrorRenderList();
    this.emitHud();
  }

  private buildTerrainMesh() {
    if (!this.scene) return;
    const { width, depth, gridX, gridZ } = this.level;
    const cols = gridX + 1;
    const rows = gridZ + 1;

    const positions: number[] = [];
    const indices: number[] = [];
    const uvs: number[] = [];
    const colors: number[] = [];

    for (let rz = 0; rz < rows; rz++) {
      const z = (rz / gridZ - 0.5) * depth;
      for (let cx = 0; cx < cols; cx++) {
        const x = (cx / gridX - 0.5) * width;
        const y = this.heights[rz * cols + cx];
        positions.push(x, y, z);
        uvs.push((cx / gridX) * 14, (rz / gridZ) * 7);
        colors.push(1, 1, 1, 1);
      }
    }

    for (let rz = 0; rz < gridZ; rz++) {
      for (let cx = 0; cx < gridX; cx++) {
        const a = rz * cols + cx;
        const b = a + 1;
        const c = (rz + 1) * cols + cx;
        const d = c + 1;
        indices.push(a, b, c);
        indices.push(b, d, c);
      }
    }

    const normals: number[] = [];
    VertexData.ComputeNormals(positions, indices, normals);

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

    const mat = new PBRMaterial('terrain-pbr', this.scene);
    const texUrl =
      this.level.biome === 'sand'
        ? ASSET_TEXTURES.sand
        : this.level.biome === 'snow'
          ? ASSET_TEXTURES.snow
          : ASSET_TEXTURES.grass;
    mat.albedoTexture = createLoadedTexture(texUrl, this.scene, 1, 1);
    mat.bumpTexture = this.terrainNormalTex;
    if (mat.bumpTexture) mat.bumpTexture.level = 0.55;
    mat.metallic = 0.04;
    mat.roughness = 0.88;
    mesh.material = mat;
    this.terrainMat = mat;

    this.recomputeTerrainColorsAndNormals();
  }

  private recomputeTerrainColorsAndNormals() {
    if (!this.terrainMesh) return;
    const pos = this.terrainMesh.getVerticesData(VertexBuffer.PositionKind);
    const indices = this.terrainMesh.getIndices();
    const colors = this.terrainMesh.getVerticesData(VertexBuffer.ColorKind);
    if (!pos || !indices || !colors) return;

    const cols = this.level.gridX + 1;
    const rows = this.level.gridZ + 1;
    for (let rz = 0; rz < rows; rz++) {
      for (let cx = 0; cx < cols; cx++) {
        const idx = rz * cols + cx;
        const h = this.heights[idx];
        pos[idx * 3 + 1] = h;
      }
    }

    const normals = new Array<number>(pos.length);
    VertexData.ComputeNormals(pos, indices, normals);

    for (let i = 0; i < this.heights.length; i++) {
      const h = this.heights[i];
      const ny = normals[i * 3 + 1];
      const scorch = this.scorchMask[i];

      let r = 0.96;
      let g = 0.96;
      let b = 0.96;

      // Shoreline wet mud/sand band near water
      if (h < this.level.waterLevel + 0.85) {
        r = 0.58;
        g = 0.52;
        b = 0.42;
      } else if (ny < 0.78) {
        // Steep rocky cliff face
        r = 0.54;
        g = 0.52;
        b = 0.5;
      } else if (this.weather.snowCoverage > 0.35 && this.level.biome !== 'snow') {
        const s = (this.weather.snowCoverage - 0.35) * 0.6;
        r = 0.95 + s * 0.1;
        g = 0.96 + s * 0.12;
        b = 1.0;
      }

      // Crater blast charring
      if (scorch > 0.01) {
        const k = Math.min(1, scorch);
        r = r * (1 - k) + 0.16 * k;
        g = g * (1 - k) + 0.14 * k;
        b = b * (1 - k) + 0.13 * k;
      }

      colors[i * 4] = r;
      colors[i * 4 + 1] = g;
      colors[i * 4 + 2] = b;
      colors[i * 4 + 3] = 1;
    }

    this.terrainMesh.updateVerticesData(VertexBuffer.PositionKind, pos);
    this.terrainMesh.updateVerticesData(VertexBuffer.NormalKind, normals);
    this.terrainMesh.updateVerticesData(VertexBuffer.ColorKind, colors);
  }

  private buildWaterAndSky() {
    if (!this.scene) return;
    const { width, depth, waterLevel, skyTopColor, skyHorizonColor } = this.level;

    // Sky gradient dome
    const sky = MeshBuilder.CreateSphere('sky-dome', { diameter: 560, segments: 24 }, this.scene);
    const skyTex = new DynamicTexture('sky-grad', { width: 64, height: 256 }, this.scene, false);
    const ctx = skyTex.getContext();
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    const toHex = (c: [number, number, number]) =>
      `rgb(${Math.round(c[0] * 255)}, ${Math.round(c[1] * 255)}, ${Math.round(c[2] * 255)})`;
    grad.addColorStop(0.0, toHex(skyTopColor));
    grad.addColorStop(0.48, toHex(skyHorizonColor));
    grad.addColorStop(1.0, toHex(skyHorizonColor));
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 256);
    skyTex.update();

    const smat = new StandardMaterial('sky-mat', this.scene);
    smat.emissiveTexture = skyTex;
    smat.disableLighting = true;
    smat.backFaceCulling = false;
    sky.material = smat;
    sky.isPickable = false;
    this.skyDome = sky;
    this.skyMat = smat;

    // Water mesh
    const wMesh = MeshBuilder.CreateGround(
      'water-plane',
      { width: width + 80, height: depth + 80, subdivisions: 24, updatable: true },
      this.scene
    );
    wMesh.position.y = waterLevel;

    const wMat = new PBRMaterial('water-pbr', this.scene);
    wMat.albedoColor =
      this.level.biome === 'snow'
        ? new Color3(0.11, 0.31, 0.44)
        : this.level.biome === 'sand'
          ? new Color3(0.12, 0.44, 0.46)
          : new Color3(0.08, 0.34, 0.44);
    wMat.emissiveColor = new Color3(0.02, 0.08, 0.12);
    wMat.metallic = 0.28;
    wMat.roughness = 0.14;
    wMat.alpha = 0.86;
    if (!this.isSoftwareGl) {
      wMat.clearCoat.isEnabled = true;
      wMat.clearCoat.intensity = 1.0;
      wMat.clearCoat.roughness = 0.05;
    }
    wMat.bumpTexture = createProceduralNormalMap(this.scene, 77);
    if (wMat.bumpTexture) {
      wMat.bumpTexture.level = 0.55;
      (wMat.bumpTexture as Texture).uScale = 18;
      (wMat.bumpTexture as Texture).vScale = 12;
    }

    wMesh.material = wMat;
    this.waterMesh = wMesh;
    this.waterMat = wMat;
  }

  private applyWeatherToScene() {
    if (!this.scene) return;

    // Dynamic atmospheric fog & lighting scaled by weather
    const [fr, fg, fb] = this.level.fogColor;
    const weatherFogBoost =
      this.weather.type === 'sandstorm'
        ? 0.0046
        : this.weather.type === 'blizzard'
          ? 0.0042
          : this.weather.type === 'rain'
            ? 0.0028
            : 0;

    this.scene.fogMode = Scene.FOGMODE_EXP2;
    this.scene.fogColor =
      this.weather.type === 'sandstorm'
        ? new Color3(0.84, 0.68, 0.45)
        : new Color3(fr, fg, fb);
    this.scene.fogDensity = this.level.fogDensity + weatherFogBoost;
    this.scene.clearColor = new Color4(
      this.scene.fogColor.r,
      this.scene.fogColor.g,
      this.scene.fogColor.b,
      1
    );

    if (this.sunLight) {
      const [dx, dy, dz] = this.level.sunDirection;
      this.sunLight.direction = new Vector3(dx, dy, dz).normalize();
      const [sr, sg, sb] = this.level.sunColor;
      this.sunLight.diffuse = new Color3(sr, sg, sb);
      this.sunLight.intensity =
        this.level.sunIntensity *
        (this.weather.type === 'clear' ? 1.0 : this.weather.type === 'rain' ? 0.68 : 0.76);
    }

    // Reactive terrain shader parameters (wetness / frost)
    if (this.terrainMat) {
      this.terrainMat.roughness = Math.max(0.28, 0.9 - this.weather.wetness * 0.56);
      this.terrainMat.clearCoat.isEnabled = this.weather.wetness > 0.4;
      this.terrainMat.clearCoat.intensity = this.weather.wetness * 0.65;
      this.terrainMat.clearCoat.roughness = 0.22;
    }

    this.recomputeTerrainColorsAndNormals();

    // Weather particles
    this.weatherParticles?.dispose();
    this.weatherParticles = null;

    if (this.weather.type !== 'clear') {
      const count = this.isSoftwareGl ? 220 : 900;
      const ps = new ParticleSystem('weather-ps', count, this.scene);
      const pTex = new DynamicTexture('weather-ptex', 32, this.scene, false);
      const pctx = pTex.getContext();
      pctx.clearRect(0, 0, 32, 32);
      pctx.fillStyle = '#ffffff';
      if (this.weather.type === 'rain') {
        pctx.fillRect(14, 2, 3, 28);
      } else {
        pctx.beginPath();
        pctx.arc(16, 16, 9, 0, Math.PI * 2);
        pctx.fill();
      }
      pTex.update();
      pTex.hasAlpha = true;

      ps.particleTexture = pTex;
      ps.emitter = new Vector3(0, 42, 0);
      ps.minEmitBox = new Vector3(-95, 0, -45);
      ps.maxEmitBox = new Vector3(95, 6, 45);

      if (this.weather.type === 'rain') {
        ps.color1 = new Color4(0.75, 0.86, 1.0, 0.55);
        ps.color2 = new Color4(0.65, 0.78, 0.95, 0.35);
        ps.minSize = 0.35;
        ps.maxSize = 0.65;
        ps.direction1 = new Vector3(this.weather.windX * 0.9, -28, this.weather.windZ * 0.5);
        ps.direction2 = new Vector3(this.weather.windX * 1.1, -34, this.weather.windZ * 0.5);
      } else if (this.weather.type === 'sandstorm') {
        ps.color1 = new Color4(0.88, 0.72, 0.45, 0.45);
        ps.color2 = new Color4(0.76, 0.58, 0.36, 0.25);
        ps.minSize = 0.55;
        ps.maxSize = 1.45;
        ps.emitter = new Vector3(-this.weather.windX * 2.5, 10, 0);
        ps.minEmitBox = new Vector3(-80, -4, -35);
        ps.maxEmitBox = new Vector3(80, 18, 35);
        ps.direction1 = new Vector3(this.weather.windX * 1.8, -1.5, this.weather.windZ);
        ps.direction2 = new Vector3(this.weather.windX * 2.3, 1.5, this.weather.windZ);
      } else {
        // Blizzard
        ps.color1 = new Color4(0.95, 0.98, 1.0, 0.8);
        ps.color2 = new Color4(0.84, 0.92, 1.0, 0.5);
        ps.minSize = 0.35;
        ps.maxSize = 0.75;
        ps.direction1 = new Vector3(this.weather.windX * 1.2, -9, this.weather.windZ);
        ps.direction2 = new Vector3(this.weather.windX * 1.5, -13, this.weather.windZ);
      }

      ps.minLifeTime = 1.4;
      ps.maxLifeTime = 2.4;
      ps.emitRate = count * 0.75;
      ps.start();
      this.weatherParticles = ps;
    }
  }

  public applyGraphicsSettings(next: GraphicsSettings) {
    // Evaluate compatibility & device attachment budgets BEFORE constructing any render target or pipeline
    const plan = this.graphicsCompat.evaluate(next);
    this.activePlan = plan;
    this.graphics = { ...plan.resolved };
    emitDevGraphicsDiagnosticsReport(this.gpuCapabilities, plan, this.lastDiagnosticsSignature);

    if (!this.scene || !this.camera || !this.engine) return;

    const opts = plan.pipelineOptions;

    // Hardware render scale
    this.engine.setHardwareScalingLevel(this.isSoftwareGl ? 1 : 1 / opts.renderScale);

    // Shadows
    if (this.sunLight) {
      this.sunLight.shadowEnabled = plan.recoverable && opts.shadows;
    }

    // Dispose old post pipelines cleanly before any PrePass rebuild
    this.defaultPipeline?.dispose();
    this.defaultPipeline = null;
    this.ssaoPipeline?.dispose();
    this.ssaoPipeline = null;
    this.ssrPipeline?.dispose();
    this.ssrPipeline = null;
    this.motionBlur?.dispose();
    this.motionBlur = null;

    if (!plan.recoverable) {
      if (this.waterMat) {
        this.waterMat.reflectionTexture = null;
      }
      if (this.tanks.length > 0) this.emitHud();
      return;
    }

    // Water planar mirror reflection (isolated single-target pass; must never inherit PrePass MRT!)
    if (this.waterMat) {
      if (opts.planarWaterReflection && !this.isSoftwareGl) {
        if (!this.mirrorTexture) {
          this.mirrorTexture = new MirrorTexture('water-mirror', 512, this.scene, true);
          this.mirrorTexture.mirrorPlane = new Plane(0, -1, 0, this.level.waterLevel);
          this.mirrorTexture.level = 0.55;
        }
        this.mirrorTexture.noPrePassRenderer = true;
        this.waterMat.reflectionTexture = this.mirrorTexture;
        this.refreshMirrorRenderList();
      } else {
        this.waterMat.reflectionTexture = null;
      }
    }

    // Skip expensive multi-pass post-processing on CPU SwiftShader
    if (this.isSoftwareGl) {
      if (this.tanks.length > 0) this.emitHud();
      return;
    }

    if (opts.hdrPostProcess || opts.bloom || opts.fxaa) {
      try {
        const useHdr = opts.hdrTextureType === 'half_float';
        const pipeline = new DefaultRenderingPipeline('main-post', useHdr, this.scene, [this.camera]);
        pipeline.samples = 1;
        pipeline.fxaaEnabled = opts.fxaa;
        pipeline.bloomEnabled = opts.bloom;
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
        this.defaultPipeline = pipeline;
      } catch (err) {
        this.graphicsCompat.logDeduplicatedRuntimeWarning(
          'default-pipeline-init-failed',
          '[WebGPU Compatibility Guard] DefaultRenderingPipeline creation skipped cleanly.',
          err
        );
      }
    }

    if (opts.ssao) {
      try {
        const ssao = new SSAO2RenderingPipeline('ssao2', this.scene, 0.5, [this.camera]);
        ssao.textureSamples = 1;
        ssao.radius = 2.4;
        ssao.totalStrength = 1.15;
        ssao.samples = opts.ssaoSamples;
        ssao.maxZ = 240;
        this.ssaoPipeline = ssao;
      } catch (err) {
        this.ssaoPipeline = null;
        this.graphicsCompat.logDeduplicatedRuntimeWarning(
          'ssao2-init-failed',
          '[WebGPU Compatibility Guard] SSAO2 initialization skipped cleanly.',
          err
        );
      }
    }

    if (opts.motionBlur) {
      try {
        const mb = new MotionBlurPostProcess('motion-blur', this.scene, 1.0, this.camera);
        mb.isObjectBased = opts.motionBlurObjectBased;
        mb.motionStrength = 0.45;
        mb.motionBlurSamples = 16;
        this.motionBlur = mb;
      } catch (err) {
        this.motionBlur = null;
        this.graphicsCompat.logDeduplicatedRuntimeWarning(
          'motion-blur-init-failed',
          '[WebGPU Compatibility Guard] MotionBlur initialization skipped cleanly.',
          err
        );
      }
    }

    if (opts.ssr && this.backend === 'WebGPU') {
      try {
        const ssr = new SSRRenderingPipeline('ssr-rt', this.scene, [this.camera], false);
        ssr.samples = 1;
        ssr.reflectionSpecularFalloffExponent = 2.0;
        ssr.strength = 0.45;
        ssr.step = 2.0;
        ssr.maxSteps = 48;
        this.ssrPipeline = ssr;
      } catch (err) {
        this.ssrPipeline = null;
        this.graphicsCompat.logDeduplicatedRuntimeWarning(
          'ssr-init-failed',
          '[WebGPU Compatibility Guard] SSR initialization skipped cleanly.',
          err
        );
      }
    }

    // Continuous runtime verification of Babylon's live PrePassRenderer MRT layout before rendering
    this.verifyLivePrePassBudget();

    if (this.tanks.length > 0) {
      this.emitHud();
    }
  }

  private verifyLivePrePassBudget() {
    if (!this.scene?.prePassRenderer) return;
    const prePass = this.scene.prePassRenderer as unknown as {
      _isDirty?: boolean;
      _update?: () => void;
    };

    const forceUpdateAndValidate = () => {
      try {
        if (prePass._isDirty && typeof prePass._update === 'function') {
          prePass._update();
        }
      } catch {
        // Ignore if camera/renderTargets not yet attached
      }
      return validateLivePrePassRenderer(this.scene?.prePassRenderer, this.gpuCapabilities);
    };

    let liveCheck = forceUpdateAndValidate();
    if (!liveCheck || liveCheck.valid) return;

    // Roll back highest-cost secondary MRT effects deterministically before a render pass executes
    if (this.ssrPipeline) {
      this.graphicsCompat.logDeduplicatedRuntimeWarning(
        `live-mrt-ssr:${liveCheck.errors.join('|')}`,
        `[WebGPU Compatibility Guard] Live PrePass MRT exceeded GPU limits (${liveCheck.totalBytesPerSample}/${liveCheck.maxColorAttachmentBytesPerSample}B). Disabling SSR.`
      );
      this.ssrPipeline.dispose();
      this.ssrPipeline = null;
      liveCheck = forceUpdateAndValidate();
      if (!liveCheck || liveCheck.valid) return;
    }

    if (this.motionBlur) {
      this.graphicsCompat.logDeduplicatedRuntimeWarning(
        `live-mrt-mb:${liveCheck.errors.join('|')}`,
        `[WebGPU Compatibility Guard] Live PrePass MRT still exceeded GPU limits (${liveCheck.totalBytesPerSample}/${liveCheck.maxColorAttachmentBytesPerSample}B). Disabling MotionBlur.`
      );
      this.motionBlur.dispose();
      this.motionBlur = null;
      liveCheck = forceUpdateAndValidate();
      if (!liveCheck || liveCheck.valid) return;
    }

    if (this.ssaoPipeline) {
      this.graphicsCompat.logDeduplicatedRuntimeWarning(
        `live-mrt-ssao:${liveCheck.errors.join('|')}`,
        `[WebGPU Compatibility Guard] Live PrePass MRT still exceeded GPU limits (${liveCheck.totalBytesPerSample}/${liveCheck.maxColorAttachmentBytesPerSample}B). Disabling SSAO2.`
      );
      this.ssaoPipeline.dispose();
      this.ssaoPipeline = null;
      this.graphics.ssao = false;
    }
  }

  private refreshMirrorRenderList() {
    if (!this.mirrorTexture || !this.scene) return;
    const list: Mesh[] = [];
    if (this.terrainMesh) list.push(this.terrainMesh);
    if (this.skyDome) list.push(this.skyDome);
    this.tankRigs.forEach((rig) => {
      rig.root.getChildMeshes().forEach((m) => list.push(m as Mesh));
    });
    this.mirrorTexture.renderList = list;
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
    this.userOrbitOffset.set(0, 0, 0);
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

    // Recoil & muzzle flash
    const rig = this.tankRigs.get(active.id);
    if (rig) rig.recoilOffset = 0.55;
    this.spawnBurst(origin, new Color3(1.0, 0.72, 0.25), 10, 2.2);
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
      { diameter: proj.isSubmunition ? 0.52 : proj.ammoType === 'ap' ? 0.56 : 0.74 },
      this.scene
    );
    const mat = new StandardMaterial(`mat-${proj.id}`, this.scene);
    mat.emissiveColor = Color3.FromHexString(AMMO_SPECS[proj.ammoType].accentHex);
    mat.disableLighting = true;
    mesh.material = mat;
    mesh.position.set(proj.position.x, proj.position.y, proj.position.z);
    this.projectileMeshes.set(proj.id, mesh);
  }

  private update(dt: number) {
    this.elapsedTime += dt;

    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) this.lastEventBanner = null;
    }

    // Animate water waves + bump drift
    if (this.waterMat?.bumpTexture) {
      const tex = this.waterMat.bumpTexture as Texture;
      tex.uOffset += dt * (0.015 + this.weather.windX * 0.0025);
      tex.vOffset += dt * 0.012;
    }

    // Sway trees with dynamic wind speed
    for (const c of this.covers) {
      if (c.destroyed || c.kind !== 'tree') continue;
      const rig = this.coverRigs.get(c.id);
      if (rig) {
        const windLean = this.weather.windX * 0.006;
        const gust = Math.sin(this.elapsedTime * 2.1 + rig.swayPhase) * (0.02 + Math.abs(this.weather.windX) * 0.003);
        rig.root.rotation.z = -(windLean + gust);
      }
    }

    // Update debris & shockwave pools
    this.updateEffects(dt);

    if (this.phase === 'paused' || this.phase === 'gameover') {
      return;
    }

    if (this.phase === 'title') {
      this.updateTitleCamera(dt);
      return;
    }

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

    // Throttled HUD emission
    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.08) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }
  }

  private handlePlayerTurnInput(tank: TankState, dt: number) {
    let moved = false;
    const moveDir =
      (this.keysPressed.has('KeyD') || this.keysPressed.has('ArrowRight') ? 1 : 0) -
      (this.keysPressed.has('KeyA') || this.keysPressed.has('ArrowLeft') ? 1 : 0);

    if (moveDir !== 0 && tank.fuel > 0) {
      const speed = 7.5 + tank.upgrades.engineLevel * 1.1;
      const stepX = moveDir * speed * dt;
      const nextX = Math.max(-this.level.width * 0.45, Math.min(this.level.width * 0.45, tank.x + stepX));
      const nextH = sampleHeightFromGrid(this.heights, this.level, nextX, tank.z);

      // Steep cliff resistance unless engine upgraded
      const slope = (nextH - tank.y) / (Math.abs(stepX) + 0.001);
      const maxClimb = 1.15 + tank.upgrades.engineLevel * 0.25;
      if (slope <= maxClimb) {
        tank.x = nextX;
        tank.y = nextH;
        // Turn tank heading smoothly toward travel direction while keeping turret oriented
        const targetHeading = moveDir > 0 ? 0 : Math.PI;
        if (Math.abs(tank.headingRad - targetHeading) > 0.01) {
          const prevWorldYaw = tank.headingRad + tank.turretYawRad;
          tank.headingRad = targetHeading;
          tank.turretYawRad = prevWorldYaw - tank.headingRad;
        }
        tank.fuel = Math.max(0, tank.fuel - Math.abs(stepX) * 2.4);
        moved = true;

        const rig = this.tankRigs.get(tank.id);
        if (rig) {
          rig.wheels.forEach((w) => {
            w.rotation.y += moveDir * dt * 8;
          });
        }

        // Reactive terrain tread dust/sand/snow particles
        if (Math.random() < 0.45) {
          const dustCol =
            this.level.biome === 'sand'
              ? new Color3(0.84, 0.72, 0.5)
              : this.level.biome === 'snow'
                ? new Color3(0.9, 0.95, 1.0)
                : new Color3(0.45, 0.4, 0.3);
          this.spawnBurst({ x: tank.x - moveDir * 1.8, y: tank.y + 0.3, z: tank.z }, dustCol, 2, 1.1);
        }

        this.treadSoundCooldown -= dt;
        if (this.treadSoundCooldown <= 0) {
          soundEngine.playTreadStep();
          this.treadSoundCooldown = 0.14;
        }

        // Check deep water hazard
        if (tank.y < this.level.waterLevel - 1.15) {
          tank.hp = 0;
          tank.alive = false;
          this.spawnBurst({ x: tank.x, y: this.level.waterLevel, z: tank.z }, new Color3(0.7, 0.88, 1.0), 14, 3.8);
          soundEngine.playExplosion(0.9, true);
          this.setBanner(`${tank.name} submerged in deep water!`);
          this.impactHoldTimer = 0.9;
        }
      }
    }

    // Barrel Pitch (W / S or ArrowUp / ArrowDown)
    const pitchInput =
      (this.keysPressed.has('KeyW') || this.keysPressed.has('ArrowUp') ? 1 : 0) -
      (this.keysPressed.has('KeyS') || this.keysPressed.has('ArrowDown') ? 1 : 0);
    if (pitchInput !== 0) {
      tank.barrelPitchRad = Math.max(
        0.08,
        Math.min(1.36, tank.barrelPitchRad + pitchInput * dt * 0.85)
      );
      moved = true;
    }

    // Turret Yaw (Q / E)
    const yawInput =
      (this.keysPressed.has('KeyE') ? 1 : 0) -
      (this.keysPressed.has('KeyQ') ? 1 : 0);
    if (yawInput !== 0) {
      tank.turretYawRad += yawInput * dt * 1.35;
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
    rig.root.setEnabled(tank.alive);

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
    rig.turret.rotation.y = -tank.turretYawRad;
    rig.barrelPivot.rotation.z = tank.barrelPitchRad;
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
        this.spawnBurst(proj.position, new Color3(1.0, 0.72, 0.25), 8, 2.0);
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
        if (Math.random() < 0.55) {
          this.spawnBurst(proj.position, new Color3(0.85, 0.85, 0.88), 1, 0.55);
        }
      }

      // Check out-of-bounds
      if (
        Math.abs(proj.position.x) > this.level.width * 0.6 ||
        Math.abs(proj.position.z) > this.level.depth * 0.6 ||
        proj.position.y < -25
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
      let hitCover = false;
      if (!hitTank) {
        for (const c of this.covers) {
          if (c.destroyed) continue;
          const horiz = Math.hypot(proj.position.x - c.x, proj.position.z - c.z);
          if (horiz < c.radius * 0.85 && proj.position.y >= c.y && proj.position.y <= c.y + c.height) {
            hitCover = true;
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

      if (hitTank || hitCover || hitGround || hitWater) {
        mesh?.dispose();
        this.projectileMeshes.delete(proj.id);
        this.resolveImpact(proj, hitWater);
      } else {
        survivors.push(proj);
      }
    }

    this.activeProjectiles = survivors;
  }

  private resolveImpact(proj: ProjectileState, hitWater: boolean) {
    const spec = AMMO_SPECS[proj.ammoType];
    const pos = proj.position;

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
      this.spawnBurst(pos, new Color3(0.85, 0.88, 0.92), 18, 4.5);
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
        this.recomputeTerrainColorsAndNormals();
      }
    }

    // Visual Explosion & Shockwave
    const blastColor = hitWater
      ? new Color3(0.75, 0.9, 1.0)
      : new Color3(1.0, 0.56, 0.14);
    this.spawnBurst(pos, blastColor, hitWater ? 18 : 24, spec.blastRadius * 0.55);
    this.spawnShockwave(pos, spec.blastRadius);
    this.triggerFlash(pos, hitWater ? 6 : 26);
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
          this.spawnBurst({ x: c.x, y: c.y + 1.5, z: c.z }, new Color3(0.45, 0.42, 0.36), 12, 3.2);
        } else {
          // Reseat cover onto cratered ground
          c.y = sampleHeightFromGrid(this.heights, this.level, c.x, c.z);
          const rig = this.coverRigs.get(c.id);
          if (rig) rig.root.position.y = c.y;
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

        // Knockback along X slightly
        const pushDir = t.x >= pos.x ? 1 : -1;
        t.x = Math.max(-this.level.width * 0.45, Math.min(this.level.width * 0.45, t.x + pushDir * (directHit ? 1.4 : 0.7)));
        t.y = sampleHeightFromGrid(this.heights, this.level, t.x, t.z);

        if (t.hp <= 0 || t.y < this.level.waterLevel - 1.2) {
          t.hp = 0;
          t.alive = false;
          if (attacker && attacker.id !== t.id) attacker.kills++;
          this.spawnBurst({ x: t.x, y: t.y + 1.2, z: t.z }, new Color3(1.0, 0.45, 0.1), 28, 5.2);
          this.setBanner(`${t.name} Destroyed!`);
        } else {
          this.setBanner(`${directHit ? 'Direct Hit!' : 'Splash Hit'} −${damage} HP on ${t.name}`);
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

    const root = new TransformNode(zoneId, this.scene);
    root.position.set(x, y + 1.4, z);
    const mat = new PBRMaterial(`smoke-mat-${zoneId}`, this.scene);
    mat.albedoColor = new Color3(0.76, 0.8, 0.85);
    mat.roughness = 0.98;
    mat.metallic = 0;
    mat.alpha = 0.56;

    const puffs: Mesh[] = [];
    for (let i = 0; i < 8; i++) {
      const puff = MeshBuilder.CreateSphere(`puff-${zoneId}-${i}`, { diameter: 5.5 + (i % 3) * 1.8 }, this.scene);
      puff.parent = root;
      const angle = (i / 8) * Math.PI * 2;
      puff.position.set(Math.cos(angle) * (i % 2 === 0 ? 3.2 : 1.4), (i % 3) * 1.3, Math.sin(angle) * 2.4);
      puff.material = mat;
      puffs.push(puff);
    }
    this.smokeVisuals.push({ zoneId, root, puffs });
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
      this.smokeVisuals = this.smokeVisuals.filter((v) => {
        if (expired.includes(v.zoneId)) {
          v.root.dispose();
          return false;
        }
        return true;
      });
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

  private spawnBurst(origin: { x: number; y: number; z: number }, color: Color3, count: number, speedScale: number) {
    let spawned = 0;
    for (const d of this.debrisPool) {
      if (d.active) continue;
      d.active = true;
      d.life = 0;
      d.maxLife = 0.45 + Math.random() * 0.55;
      d.mesh.position.set(origin.x, origin.y, origin.z);
      d.mesh.scaling.setAll(0.45 + Math.random() * 0.85);
      (d.mesh.material as PBRMaterial).albedoColor = color;
      d.mesh.isVisible = true;
      const theta = Math.random() * Math.PI * 2;
      const up = 0.45 + Math.random() * 1.1;
      const spd = (1.5 + Math.random() * 3.8) * speedScale;
      d.vx = Math.cos(theta) * spd * 0.6;
      d.vy = up * spd;
      d.vz = Math.sin(theta) * spd * 0.6;
      d.rx = (Math.random() - 0.5) * 10;
      d.ry = (Math.random() - 0.5) * 10;
      spawned++;
      if (spawned >= count) break;
    }
  }

  private spawnShockwave(origin: { x: number; y: number; z: number }, maxRadius: number) {
    for (const s of this.shockwavePool) {
      if (s.active) continue;
      s.active = true;
      s.life = 0;
      s.maxLife = 0.45;
      s.maxScale = maxRadius * 0.85;
      s.mesh.position.set(origin.x, origin.y + 0.35, origin.z);
      s.mesh.scaling.setAll(0.4);
      s.mat.alpha = 0.9;
      s.mesh.isVisible = true;
      break;
    }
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

    for (const d of this.debrisPool) {
      if (!d.active) continue;
      d.life += dt;
      if (d.life >= d.maxLife) {
        d.active = false;
        d.mesh.isVisible = false;
        continue;
      }
      d.vy -= 18 * dt;
      d.mesh.position.x += d.vx * dt;
      d.mesh.position.y += d.vy * dt;
      d.mesh.position.z += d.vz * dt;
      d.mesh.rotation.x += d.rx * dt;
      d.mesh.rotation.y += d.ry * dt;
      const fade = 1 - d.life / d.maxLife;
      d.mesh.scaling.setAll(Math.max(0.05, fade));
    }

    for (const s of this.shockwavePool) {
      if (!s.active) continue;
      s.life += dt;
      if (s.life >= s.maxLife) {
        s.active = false;
        s.mesh.isVisible = false;
        continue;
      }
      const t = s.life / s.maxLife;
      const sc = 0.5 + t * s.maxScale;
      s.mesh.scaling.set(sc, 1, sc);
      s.mat.alpha = (1 - t) * 0.85;
    }

    if (this.shakeTrauma > 0) {
      this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 1.75);
    }
  }

  private updateTitleCamera(dt: number) {
    if (!this.camera) return;
    const t = this.elapsedTime * 0.22;
    // Frame the hero tanks and bunkers across the valley right on initial load
    const focusX = -26 + Math.sin(t) * 24;
    const desiredPos = new Vector3(focusX - 18, 13.5 + Math.cos(t * 0.8) * 2.5, -34);
    const desiredTarget = new Vector3(focusX + 18, 2.8, 0);
    const damp = 1 - Math.exp(-3.2 * dt);
    this.camPos = Vector3.Lerp(this.camPos, desiredPos, damp);
    this.camTarget = Vector3.Lerp(this.camTarget, desiredTarget, damp);
    this.camera.position.copyFrom(this.camPos);
    this.camera.setTarget(this.camTarget);
  }

  private updateGameplayCamera(dt: number) {
    if (!this.camera) return;
    const active = this.getActiveTank();

    let desiredPos = new Vector3(0, 34, -84);
    let desiredTarget = new Vector3(0, 4, 0);

    const trackTargetProj =
      this.trackProjectile &&
      (this.cameraMode === 'dynamic' || this.cameraMode === 'chase') &&
      this.activeProjectiles.length > 0;

    if (trackTargetProj) {
      const lead = this.activeProjectiles[0];
      desiredPos = new Vector3(lead.position.x - 10, Math.max(8, lead.position.y + 8), lead.position.z - 26);
      desiredTarget = new Vector3(lead.position.x, lead.position.y, lead.position.z);
    } else if (this.airstrike.active && this.cameraMode !== 'longshot') {
      desiredPos = new Vector3(this.airstrike.targetX, 28, -56);
      desiredTarget = new Vector3(this.airstrike.targetX, 8, this.airstrike.targetZ);
    } else if (this.impactFocusPoint && this.cameraMode === 'dynamic') {
      desiredPos = new Vector3(this.impactFocusPoint.x, this.impactFocusPoint.y + 14, -36);
      desiredTarget = this.impactFocusPoint.clone();
    } else if (this.cameraMode === 'longshot' || !active) {
      desiredPos = new Vector3(0 + this.userOrbitOffset.x, 36 + this.userOrbitOffset.y, -92 + this.userOrbitOffset.z);
      desiredTarget = new Vector3(this.userOrbitOffset.x * 0.6, 3.5, 0);
    } else if (this.cameraMode === 'chase') {
      const yaw = active.headingRad + active.turretYawRad;
      const behindX = -Math.cos(yaw) * 14;
      const behindZ = -Math.sin(yaw) * 14;
      desiredPos = new Vector3(
        active.x + behindX + this.userOrbitOffset.x * 0.4,
        active.y + 6.5 + this.userOrbitOffset.y * 0.3,
        active.z + behindZ - 6
      );
      desiredTarget = new Vector3(
        active.x + Math.cos(yaw) * 18,
        active.y + 2.5,
        active.z + Math.sin(yaw) * 18
      );
    } else {
      // Dynamic cam: frames active tank cleanly in open upper-center-left playfield above HUD console
      const dir = active.team === 'player' ? 1 : -1;
      desiredPos = new Vector3(
        active.x - dir * 18 + this.userOrbitOffset.x * 0.5,
        active.y + 11.5 + this.userOrbitOffset.y * 0.4,
        active.z - 33 + this.userOrbitOffset.z * 0.4
      );
      desiredTarget = new Vector3(active.x + dir * 14, active.y + 1.2, active.z);
    }

    const damp = 1 - Math.exp(-5.5 * dt);
    this.camPos = Vector3.Lerp(this.camPos, desiredPos, damp);
    this.camTarget = Vector3.Lerp(this.camTarget, desiredTarget, damp);

    const shake = this.shakeTrauma * this.shakeTrauma * 1.4;
    const sx = shake > 0.001 ? (Math.random() - 0.5) * shake : 0;
    const sy = shake > 0.001 ? (Math.random() - 0.5) * shake : 0;

    this.camera.position.set(this.camPos.x + sx, this.camPos.y + sy, this.camPos.z);
    this.camera.setTarget(this.camTarget);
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

    const mrtPass = this.activePlan?.passes.find((p) => p.passName === 'scene-prepass-mrt');
    const graphicsCompatibility: GraphicsCompatibilitySummary | undefined = this.activePlan
      ? {
          backend: this.backend,
          preset: this.activePlan.preset,
          maxColorAttachmentBytesPerSample:
            this.gpuCapabilities.limits.maxColorAttachmentBytesPerSample,
          maxColorAttachments: this.gpuCapabilities.limits.maxColorAttachments,
          activeMrtBytesPerSample: mrtPass?.active ? mrtPass.validation.totalBytesPerSample : 0,
          activeMrtCount: mrtPass?.active ? mrtPass.validation.colorAttachmentCount : 0,
          disabledFeatures: this.activePlan.disabledFeatures,
          fallbackSteps: this.activePlan.fallbackSteps,
        }
      : undefined;

    const active = this.getActiveTank();
    this.onHudUpdate({
      phase: this.phase,
      levelId: this.level.id,
      turnNumber: this.turnNumber,
      activeTankId: this.activeTankId,
      isAwaitingImpact: this.isAwaitingImpact(),
      isAITurn: Boolean(active?.isAI),
      playerTanks: this.tanks.filter((t) => t.team === 'player').map((t) => ({ ...t })),
      enemyTanks: this.tanks.filter((t) => t.team === 'enemy').map((t) => ({ ...t })),
      weather: { ...this.weather },
      cameraMode: this.cameraMode,
      trackProjectile: this.trackProjectile,
      chargingPower: this.chargingPower !== null ? Math.round(this.chargingPower) : null,
      engineBackend: this.backend,
      lastEventBanner: this.lastEventBanner,
      muted: soundEngine.muted,
      stats,
      resolvedGraphics: { ...this.graphics },
      graphicsCompatibility,
    });
  }

  private onKeyDown = (e: KeyboardEvent) => {
    if (this.phase !== 'playing') return;
    this.keysPressed.add(e.code);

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
    if (e.code === 'Space' && this.phase === 'playing' && this.chargingPower !== null) {
      this.fireCurrentTank(this.chargingPower);
    }
  };

  private onBlur = () => {
    this.keysPressed.clear();
    this.chargingPower = null;
    this.isDragging = false;
  };

  private onPointerDown = (e: PointerEvent) => {
    this.isDragging = true;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
  };

  private onPointerMove = (e: PointerEvent) => {
    if (!this.isDragging || this.phase !== 'playing') return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;

    this.userOrbitOffset.x = Math.max(-45, Math.min(45, this.userOrbitOffset.x - dx * 0.12));
    this.userOrbitOffset.y = Math.max(-10, Math.min(24, this.userOrbitOffset.y + dy * 0.08));
  };

  private onPointerUp = () => {
    this.isDragging = false;
  };

  private onWheel = (e: WheelEvent) => {
    if (this.phase !== 'playing') return;
    this.userOrbitOffset.z = Math.max(-28, Math.min(28, this.userOrbitOffset.z - e.deltaY * 0.03));
  };

  private attachInputListeners() {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    this.canvas.addEventListener('wheel', this.onWheel, { passive: true });
  }

  public dispose() {
    this.disposed = true;
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    this.canvas.removeEventListener('wheel', this.onWheel);
    this.resizeObserver?.disconnect();

    if (
      this.webgpuDeviceRef &&
      this.webgpuUncapturedErrorListener &&
      typeof this.webgpuDeviceRef.removeEventListener === 'function'
    ) {
      this.webgpuDeviceRef.removeEventListener('uncapturederror', this.webgpuUncapturedErrorListener);
      this.webgpuDeviceRef = null;
      this.webgpuUncapturedErrorListener = null;
    }

    this.defaultPipeline?.dispose();
    this.ssaoPipeline?.dispose();
    this.ssrPipeline?.dispose();
    this.motionBlur?.dispose();
    this.mirrorTexture?.dispose();
    this.scene?.dispose();
    this.engine?.dispose();
  }
}
