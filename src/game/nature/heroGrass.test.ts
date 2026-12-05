import test from 'node:test';
import assert from 'node:assert/strict';
import { NullEngine, PBRMaterial, Scene, VertexBuffer } from '@babylonjs/core';
import { computeLensFovForDistance } from '../camera/BattlefieldCameraController';
import {
  createGroundTurfPBRMaps,
  createHeroGrassAtlasPBRMaps,
} from '../graphics/procedural/ProceduralPBRTextures';
import {
  ProceduralTextureFactory,
  resolveHeroTextureSize,
} from '../graphics/procedural/ProceduralTextureFactory';
import { getLevelById } from '../levels';
import { createWorldConfig } from '../world/WorldConfig';
import { getWeatherPreset } from '../weather/WeatherPresets';
import { computeWindSample } from '../weather/WindSystem';
import { GrassSystem } from './GrassSystem';
import {
  buildHeroGrassClumpMesh,
  HERO_GRASS_DIMENSIONS_METERS,
  HERO_GRASS_IMPERFECTIONS,
  HERO_GRASS_PARTS_SPEC,
} from './HeroGrassBuilder';
import { NatureManager } from './NatureManager';
import { NatureMaterials } from './NatureMaterials';

test('hero grass spec defines real-world dimensions, 15-30 parts, and 5 imperfections', () => {
  assert.ok(HERO_GRASS_PARTS_SPEC.length >= 15 && HERO_GRASS_PARTS_SPEC.length <= 30);
  assert.equal(HERO_GRASS_IMPERFECTIONS.length, 5);
  assert.ok(HERO_GRASS_DIMENSIONS_METERS.clumpSpreadDiameter > 0.3);
  assert.ok(
    HERO_GRASS_DIMENSIONS_METERS.maxCulmHeight >= 0.25 &&
      HERO_GRASS_DIMENSIONS_METERS.maxCulmHeight <= 0.45
  );
});

test('procedural hero grass and ground PBR maps support 1024-2048px resolution with albedo, normal, and ORM', () => {
  assert.equal(resolveHeroTextureSize('medium', false), 1024);
  assert.equal(resolveHeroTextureSize('high', false), 1024);
  assert.equal(resolveHeroTextureSize('ultra', false), 2048);
  assert.equal(resolveHeroTextureSize('low', false), 512);

  const engine = new NullEngine();
  const scene = new Scene(engine);

  const grassBundle = createHeroGrassAtlasPBRMaps(scene, 1024, 8);
  assert.equal(grassBundle.albedoTex.getSize().width, 1024);
  assert.equal(grassBundle.normalTex.getSize().width, 1024);
  assert.equal(grassBundle.ormTex.getSize().width, 1024);

  const groundBundle = createGroundTurfPBRMaps(scene, 1024, 8);
  assert.equal(groundBundle.albedoTex.getSize().width, 1024);
  assert.equal(groundBundle.normalTex.getSize().width, 1024);
  assert.equal(groundBundle.ormTex.getSize().width, 1024);

  const factory = new ProceduralTextureFactory(scene, 'high', false, 8);
  const cachedGrass = factory.getHeroGrassPBRMaps();
  assert.equal(cachedGrass.albedoTex.getSize().width, 1024);

  factory.dispose();
  grassBundle.albedoTex.dispose();
  grassBundle.normalTex.dispose();
  grassBundle.ormTex.dispose();
  groundBundle.albedoTex.dispose();
  groundBundle.normalTex.dispose();
  groundBundle.ormTex.dispose();
  scene.dispose();
  engine.dispose();
});

test('hero grass builder creates 3 seeded asymmetric multi-part variants with smooth normals and UVs', () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  const mats = new NatureMaterials(scene, 'grass', getWeatherPreset('sunny'), 4, undefined, 'medium', false);

  // Verify hero PBR material configuration (not flat color, and neutral albedoColor so instance color doesn't double-darken)
  assert.ok(mats.grassMat instanceof PBRMaterial);
  assert.ok(mats.grassMat.albedoTexture);
  assert.ok(mats.grassMat.bumpTexture);
  assert.ok(mats.grassMat.metallicTexture);
  assert.ok(mats.grassMat.albedoColor.g >= 0.95);
  assert.equal(mats.grassMat.subSurface.isTranslucencyEnabled, true);
  assert.equal(mats.grassMat.sheen.isEnabled, true);
  assert.equal(mats.grassMat.clearCoat.isEnabled, true);

  // Rain/dew raises clearcoat cuticle sheen and lowers roughness
  const dryRough = mats.grassMat.roughness ?? 1;
  const dryClear = mats.grassMat.clearCoat.intensity;
  mats.applyWeather('grass', getWeatherPreset('rainy'));
  assert.ok(mats.grassMat.clearCoat.intensity > dryClear);
  assert.ok((mats.grassMat.roughness ?? 1) < dryRough);

  const v0 = buildHeroGrassClumpMesh(scene, mats, 0, 101);
  const v1 = buildHeroGrassClumpMesh(scene, mats, 1, 101);
  const v2 = buildHeroGrassClumpMesh(scene, mats, 2, 101);

  assert.ok(v0.partCount >= 15 && v0.partCount <= 30, `partCount=${v0.partCount}`);
  assert.ok(v0.mesh.getTotalVertices() > 400);
  assert.ok(v0.mesh.isVerticesDataPresent(VertexBuffer.NormalKind));
  assert.ok(v0.mesh.isVerticesDataPresent(VertexBuffer.UVKind));
  assert.ok(v0.mesh.isVerticesDataPresent(VertexBuffer.ColorKind));

  // Verify distinct geometry variants (no identical clones)
  const pos0 = v0.mesh.getVerticesData(VertexBuffer.PositionKind)!;
  const pos1 = v1.mesh.getVerticesData(VertexBuffer.PositionKind)!;
  const pos2 = v2.mesh.getVerticesData(VertexBuffer.PositionKind)!;
  assert.notEqual(pos0[15], pos1[15]);
  assert.notEqual(pos1[24], pos2[24]);

  // Verify GrassSystem populates Hero LOD0 + LOD1 batches cleanly
  const level = getLevelById('verdant-valley');
  const cfg = createWorldConfig(false, { qualityTier: 'high' });
  const sys = new GrassSystem(scene, level, cfg, mats, [
    { x: 0, y: 2, z: 0, rotY: 0.4, scaleX: 1, scaleY: 1, scaleZ: 1, phase: 0.2, tint: 0.25, active: true },
    { x: 8, y: 2, z: 5, rotY: 1.9, scaleX: 1.1, scaleY: 0.9, scaleZ: 1.1, phase: 1.1, tint: 0.78, active: true },
    { x: 75, y: 3, z: -20, rotY: 3.1, scaleX: 1.2, scaleY: 1.15, scaleZ: 1.2, phase: 2.3, tint: 0.5, active: true },
  ]);
  assert.equal(sys.getHeroMeshCount(), 3);
  assert.equal(sys.getActiveInstanceCount(), 3);
  sys.update(computeWindSample(getWeatherPreset('sunny'), 1.0), 0, -12, 0.016, 1.0);
  sys.carveRadius(0, 0, 3.0, () => 2);
  assert.equal(sys.getActiveInstanceCount(), 2);

  sys.dispose();
  v0.mesh.dispose();
  v1.mesh.dispose();
  v2.mesh.dispose();
  mats.dispose();
  scene.dispose();
  engine.dispose();
});

test('grass terrain biome receives dense stratified full-field grass coverage', () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  const level = getLevelById('verdant-valley');
  const cfg = createWorldConfig(false, { qualityTier: 'medium' });

  const mgr = new NatureManager({
    scene,
    level,
    config: cfg,
    initialWeather: getWeatherPreset('sunny'),
    covers: [],
    sampleHeight: () => 3.5,
    sampleNormalY: () => 0.94,
  });
  const counts = mgr.getInstanceCounts();
  assert.ok(counts.grass >= 5000, `expected dense grass coverage >= 5000, got ${counts.grass}`);

  mgr.dispose();
  scene.dispose();
  engine.dispose();
});

test('camera lens FOV stays within 35-85mm full-frame equivalent range', () => {
  const closeFov = computeLensFovForDistance(18);
  const midFov = computeLensFovForDistance(52);
  const wideFov = computeLensFovForDistance(150);
  assert.ok(closeFov >= 0.4 && closeFov < midFov);
  assert.ok(midFov < wideFov && wideFov <= 0.68);
});
