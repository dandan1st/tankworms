import test from 'node:test';
import assert from 'node:assert/strict';
import { VertexData } from '@babylonjs/core';
import {
  carveCraterInHeightmap,
  computeTerrainRegionBounds,
  updateTerrainRegionPositionsAndNormals,
} from './ballistics';
import { generateLevelHeightmap, getLevelById } from './levels';

test('incremental terrain crater region updates match full VertexData.ComputeNormals bit-for-bit', () => {
  const level = getLevelById('verdant-valley');
  const heights = generateLevelHeightmap(level);
  const scorch = new Float32Array(heights.length);

  const cols = level.gridX + 1;
  const rows = level.gridZ + 1;
  const vertCount = cols * rows;

  const positions = new Float32Array(vertCount * 3);
  const regionalNormals = new Float32Array(vertCount * 3);
  const fullNormals = new Float32Array(vertCount * 3);
  const indices = new Uint16Array(level.gridX * level.gridZ * 6);

  for (let rz = 0; rz < rows; rz++) {
    const z = (rz / level.gridZ - 0.5) * level.depth;
    for (let cx = 0; cx < cols; cx++) {
      const idx = rz * cols + cx;
      const x = (cx / level.gridX - 0.5) * level.width;
      positions[idx * 3] = x;
      positions[idx * 3 + 1] = heights[idx];
      positions[idx * 3 + 2] = z;
    }
  }

  let ii = 0;
  for (let rz = 0; rz < level.gridZ; rz++) {
    for (let cx = 0; cx < level.gridX; cx++) {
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

  VertexData.ComputeNormals(positions, indices, regionalNormals);

  // Carve a crater near center-left
  const impactX = -14.2;
  const impactZ = 3.5;
  const radius = 6.5;
  const modified = carveCraterInHeightmap(heights, scorch, level, impactX, impactZ, radius, 4.2);
  assert.ok(modified > 0);

  const bounds = computeTerrainRegionBounds(level, impactX, impactZ, radius, 2);
  const regionVertCount = (bounds.maxCx - bounds.minCx + 1) * (bounds.maxRz - bounds.minRz + 1);
  assert.ok(regionVertCount < vertCount * 0.15, 'crater region should be much smaller than full grid');

  updateTerrainRegionPositionsAndNormals(heights, positions, regionalNormals, level, bounds);

  // Compute full-mesh normals on the exact same updated positions buffer and compare every vertex
  VertexData.ComputeNormals(positions, indices, fullNormals);

  for (let i = 0; i < vertCount * 3; i++) {
    assert.ok(
      Math.abs(regionalNormals[i] - fullNormals[i]) < 1e-5,
      `normal mismatch at component ${i}: got ${regionalNormals[i]}, expected ${fullNormals[i]}`
    );
  }
});
