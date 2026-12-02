import type { Mesh, Vector3 } from '@babylonjs/core';

export type DistanceLodBand = 'near' | 'mid' | 'far' | 'culled';

export interface LodNodeItem {
  id: string;
  mesh: Mesh;
  lod1Mesh?: Mesh;
  position: Vector3;
  midDistance: number;
  cullDistance: number;
}

/**
 * Pure multi-tier distance LOD classifier shared between discrete mesh LOD nodes
 * and ThinInstance vegetation batches.
 */
export function computeDistanceLodBand(
  distSq: number,
  midDistance: number,
  cullDistance: number,
  distanceScale = 1.0
): DistanceLodBand {
  const s = Math.max(0.4, Math.min(2.5, distanceScale));
  const cullSq = cullDistance * cullDistance * s * s;
  if (distSq > cullSq) return 'culled';

  const midSq = midDistance * midDistance * s * s;
  if (distSq > midSq) return 'far';

  const nearSq = midSq * 0.35;
  return distSq <= nearSq ? 'near' : 'mid';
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

  public register(
    id: string,
    mesh: Mesh,
    cullDistance = 180,
    options?: { midDistance?: number; lod1Mesh?: Mesh }
  ): void {
    this.unregister(id);
    this.items.push({
      id,
      mesh,
      lod1Mesh: options?.lod1Mesh,
      position: mesh.position,
      midDistance: options?.midDistance ?? cullDistance * 0.58,
      cullDistance,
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

      const band = computeDistanceLodBand(
        distSq,
        item.midDistance,
        item.cullDistance,
        this.distanceScale
      );

      if (band === 'culled') {
        if (item.mesh.isEnabled()) item.mesh.setEnabled(false);
        if (item.lod1Mesh?.isEnabled()) item.lod1Mesh.setEnabled(false);
      } else if (band === 'far' && item.lod1Mesh) {
        if (item.mesh.isEnabled()) item.mesh.setEnabled(false);
        if (!item.lod1Mesh.isEnabled()) item.lod1Mesh.setEnabled(true);
      } else {
        if (!item.mesh.isEnabled()) item.mesh.setEnabled(true);
        if (item.lod1Mesh?.isEnabled()) item.lod1Mesh.setEnabled(false);
      }
    }
  }

  public dispose(): void {
    this.items = [];
  }
}
