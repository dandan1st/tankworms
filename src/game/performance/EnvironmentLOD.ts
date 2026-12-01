import type { Mesh } from '@babylonjs/core';
import type { Vector3 } from '@babylonjs/core';

export interface LodNodeItem {
  id: string;
  mesh: Mesh;
  position: Vector3;
  cullDistanceSquared: number;
}

export class EnvironmentLODManager {
  private items: LodNodeItem[] = [];

  public register(id: string, mesh: Mesh, cullDistance = 180): void {
    this.items.push({
      id,
      mesh,
      position: mesh.position,
      cullDistanceSquared: cullDistance * cullDistance,
    });
  }

  public unregister(id: string): void {
    this.items = this.items.filter((item) => item.id !== id);
  }

  public update(cameraPosition: Vector3): void {
    const cx = cameraPosition.x;
    const cz = cameraPosition.z;

    for (let i = 0; i < this.items.length; i++) {
      const item = this.items[i];
      const dx = item.position.x - cx;
      const dz = item.position.z - cz;
      const distSq = dx * dx + dz * dz;

      const shouldEnable = distSq <= item.cullDistanceSquared;
      if (item.mesh.isEnabled() !== shouldEnable) {
        item.mesh.setEnabled(shouldEnable);
      }
    }
  }

  public dispose(): void {
    this.items = [];
  }
}
