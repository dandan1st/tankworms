import { Matrix, Scene, Vector3 } from '@babylonjs/core';
import { AdvancedDynamicTexture, Control, Rectangle, TextBlock } from '@babylonjs/gui/2D';

export interface FloatingCalloutOptions {
  text: string;
  worldPos: { x: number; y: number; z: number };
  colorHex?: string;
  durationSec?: number;
}

interface ActiveCallout {
  container: Rectangle;
  label: TextBlock;
  worldPos: Vector3;
  age: number;
  durationSec: number;
  active: boolean;
}

/**
 * Lightweight Babylon-native 3D-projected overlay layer powered by @babylonjs/gui.
 * Supplements (and never replaces) the React HUD with subtle floating combat impact callouts.
 */
export class BabylonUIManager {
  private scene: Scene;
  private adt: AdvancedDynamicTexture;
  private callouts: ActiveCallout[] = [];
  private readonly projectedScratch = new Vector3();

  constructor(scene: Scene, poolSize = 8) {
    this.scene = scene;
    this.adt = AdvancedDynamicTexture.CreateFullscreenUI('tankworms-world-gui', true, scene);
    this.adt.renderScale = 1;

    for (let i = 0; i < poolSize; i++) {
      const container = new Rectangle(`callout-box-${i}`);
      container.adaptWidthToChildren = true;
      container.adaptHeightToChildren = true;
      container.paddingLeftInPixels = 8;
      container.paddingRightInPixels = 8;
      container.paddingTopInPixels = 3;
      container.paddingBottomInPixels = 3;
      container.cornerRadius = 4;
      container.thickness = 1;
      container.color = 'rgba(255, 255, 255, 0.25)';
      container.background = 'rgba(10, 14, 22, 0.72)';
      container.isVisible = false;
      container.isHitTestVisible = false;
      container.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_LEFT;
      container.verticalAlignment = Control.VERTICAL_ALIGNMENT_TOP;

      const label = new TextBlock(`callout-lbl-${i}`, '');
      label.color = '#fbbf24';
      label.fontSize = 14;
      label.fontWeight = '700';
      label.fontFamily = 'Inter, system-ui, sans-serif';
      label.resizeToFit = true;
      label.isHitTestVisible = false;
      container.addControl(label);

      this.adt.addControl(container);
      this.callouts.push({
        container,
        label,
        worldPos: new Vector3(),
        age: 0,
        durationSec: 1.4,
        active: false,
      });
    }
  }

  public showImpactCallout(opts: FloatingCalloutOptions): void {
    let slot = this.callouts.find((c) => !c.active);
    if (!slot) {
      slot = this.callouts.reduce((oldest, curr) => (curr.age > oldest.age ? curr : oldest));
    }
    slot.active = true;
    slot.age = 0;
    slot.durationSec = opts.durationSec ?? 1.45;
    slot.worldPos.set(opts.worldPos.x, opts.worldPos.y, opts.worldPos.z);
    slot.label.text = opts.text;
    slot.label.color = opts.colorHex ?? '#fbbf24';
    slot.container.alpha = 1;
    slot.container.isVisible = true;
    this.projectCallout(slot);
  }

  public update(dt: number): void {
    for (let i = 0; i < this.callouts.length; i++) {
      const c = this.callouts[i];
      if (!c.active) continue;
      c.age += dt;
      if (c.age >= c.durationSec) {
        c.active = false;
        c.container.isVisible = false;
        continue;
      }
      c.worldPos.y += dt * 2.4;
      const u = c.age / c.durationSec;
      c.container.alpha = u > 0.65 ? Math.max(0, 1 - (u - 0.65) / 0.35) : 1;
      this.projectCallout(c);
    }
  }

  private projectCallout(c: ActiveCallout): void {
    const cam = this.scene.activeCamera;
    const engine = this.scene.getEngine();
    if (!cam || !engine) {
      c.container.isVisible = false;
      return;
    }

    const viewport = cam.viewport.toGlobal(
      engine.getRenderWidth(),
      engine.getRenderHeight()
    );
    Vector3.ProjectToRef(
      c.worldPos,
      Matrix.IdentityReadOnly,
      this.scene.getTransformMatrix(),
      viewport,
      this.projectedScratch
    );

    if (this.projectedScratch.z < 0 || this.projectedScratch.z > 1) {
      c.container.isVisible = false;
      return;
    }

    const hwScaling = engine.getHardwareScalingLevel();
    c.container.isVisible = true;
    c.container.leftInPixels = Math.round(this.projectedScratch.x * hwScaling - 36);
    c.container.topInPixels = Math.round(this.projectedScratch.y * hwScaling - 16);
  }

  public getActiveCount(): number {
    let n = 0;
    for (const c of this.callouts) {
      if (c.active) n++;
    }
    return n;
  }

  public dispose(): void {
    this.adt.dispose();
    this.callouts = [];
  }
}
