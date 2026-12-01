import type { Mesh, Vector3 } from '@babylonjs/core';

export interface LodNodeItem {
  id: string;
  mesh: Mesh;
  position: Vector3;
  cullDistance: number;
}

export class EnvironmentLODManager {
  private items: LodNodeItem[] = [];
  private distanceScale = 1.0;

  public setDistanceScale(scale: number): void {
    this.distanceScale = Math.max(0.4, Math.min(2.5, scale));
  }

  public getDistanceScale(): number {
    return this.distanceScale;
  }

  public getRegisteredCount(): number {
    return this.items.length;
  }

  public register(id: string, mesh: Mesh, cullDistance = 180): void {
    this.unregister(id);
    this.items.push({
      id,
      mesh,
      position: mesh.position,
      cullDistance,
    });
  }

  public unregister(id: string): void {
    this.items = this.items.filter((item) => item.id !== id);
  }

  public update(cameraPosition: Vector3): void {
    const cx = cameraPosition.x;
    const cz = cameraPosition.z;
    const scaleSq = this.distanceScale * this.distanceScale;

    for (let i = 0; i < this.items.length; i++) {
      const item = this.items[i];
      const dx = item.position.x - cx;
      const dz = item.position.z - cz;
      const distSq = dx * dx + dz * dz;

      const maxDistSq = item.cullDistance * item.cullDistance * scaleSq;
      const shouldEnable = distSq <= maxDistSq;
      if (item.mesh.isEnabled() !== shouldEnable) {
        item.mesh.setEnabled(shouldEnable);
      }
    }
  }

  public dispose(): void {
    this.items = [];
  }
}
