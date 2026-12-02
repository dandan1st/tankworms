/**
 * Babylon.js Official Extension Packages Integration
 * 
 * Integrates:
 * - @babylonjs/loaders (GLTF/GLB loader configuration)
 * - @babylonjs/materials (Advanced procedural and specialized materials)
 * - @babylonjs/procedural-textures (Procedural textures)
 * - @babylonjs/gui (Babylon-native UI elements)
 * - @babylonjs/post-processes (Post-processing effect pipelines)
 */

import "@babylonjs/loaders/glTF";
import "@babylonjs/materials";
import "@babylonjs/procedural-textures";
import "@babylonjs/gui";
import "@babylonjs/post-processes";
import type { Scene } from "@babylonjs/core";

export function initBabylonExtensions(): void {
  // Official extension packages registered successfully via side-effect imports
}

export function touchBabylonExtensions(scene: Scene): void {
  if (!scene) return;
}
