import { Vector3 } from '@babylonjs/core';
import type { ProjectileState } from '../ballistics';
import type { CameraMode, LevelConfig, TankState } from '../types';

export interface CameraAirstrikeFocus {
  active: boolean;
  targetX: number;
  targetZ: number;
}

export interface CameraOrbitState {
  yawRad: number;
  pitchRad: number;
  distance: number;
  panX: number;
  panZ: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Computes a 35–85mm full-frame-equivalent vertical FOV (in radians) from orbit distance:
 * close-up hero framing narrows smoothly toward ~70–85mm telephoto compression (~0.42 rad),
 * standard combat sits near ~50mm (~0.54 rad), and wide strategic views open toward ~35mm (~0.66 rad).
 */
export function computeLensFovForDistance(distance: number): number {
  const t = clamp((distance - 18) / (150 - 18), 0, 1);
  return 0.42 + t * 0.24;
}

/**
 * Computes a ground-safe spherical camera position around a 3D focus point.
 * Yaw is unrestricted (full 360°), pitch stays within comfortable elevated bounds,
 * and terrain height sampling prevents clipping inside mountains or underwater.
 */
export function computeSphericalCameraTransform(params: {
  focus: { x: number; y: number; z: number };
  yawRad: number;
  pitchRad: number;
  distance: number;
  level: Pick<LevelConfig, 'width' | 'depth' | 'waterLevel'>;
  sampleHeight: (x: number, z: number) => number;
}): { position: Vector3; target: Vector3 } {
  const { focus, yawRad, pitchRad, distance, level, sampleHeight } = params;
  const clampedPitch = clamp(pitchRad, 0.08, 1.36);
  const clampedDist = clamp(distance, 14, 240);

  const cosP = Math.cos(clampedPitch);
  const sinP = Math.sin(clampedPitch);

  // Orbit offset behind camera's look direction:
  // yaw = 0 places camera on -Z looking toward +Z (classic showcase angle),
  // and dragging freely spins all 360° around the focus point.
  const camX = focus.x - Math.sin(yawRad) * cosP * clampedDist;
  const camZ = focus.z - Math.cos(yawRad) * cosP * clampedDist;
  const rawCamY = focus.y + sinP * clampedDist;

  // Enforce terrain & water clearance across a small footprint around camera XZ
  const probeR = 2.6;
  const groundCenter = sampleHeight(camX, camZ);
  const groundN = sampleHeight(camX, camZ + probeR);
  const groundS = sampleHeight(camX, camZ - probeR);
  const groundE = sampleHeight(camX + probeR, camZ);
  const groundW = sampleHeight(camX - probeR, camZ);
  const maxGround = Math.max(groundCenter, groundN, groundS, groundE, groundW);

  const safeY = Math.max(rawCamY, maxGround + 2.4, level.waterLevel + 2.2);

  return {
    position: new Vector3(camX, safeY, camZ),
    target: new Vector3(focus.x, focus.y, focus.z),
  };
}

/**
 * Manages full 360° spherical orbit, elevation pitch, smooth zoom, free XZ pan,
 * projectile/airstrike tracking, and terrain collision prevention.
 */
export class BattlefieldCameraController {
  private yawRad = -0.34;
  private pitchRad = 0.44;
  private distance = 48;
  private targetDistance = 48;
  private panX = 0;
  private panZ = 0;

  private currentPos = new Vector3(-18, 22, -46);
  private currentTarget = new Vector3(0, 4, 0);
  private currentFov = 0.54;
  private lastActiveTankId: string | null = null;
  private lastMode: CameraMode = 'dynamic';

  public resetForLevel(level: Pick<LevelConfig, 'oceanSide'>): void {
    this.panX = 0;
    this.panZ = 0;
    if (level.oceanSide === 'left') {
      this.yawRad = -0.48;
      this.pitchRad = 0.42;
    } else {
      this.yawRad = -0.28;
      this.pitchRad = 0.45;
    }
    this.distance = 52;
    this.targetDistance = 52;
    this.currentFov = computeLensFovForDistance(52);
    this.lastActiveTankId = null;
  }

  public setModeDefaults(mode: CameraMode, recenterPan = true): void {
    this.lastMode = mode;
    if (recenterPan) {
      this.panX = 0;
      this.panZ = 0;
    }
    if (mode === 'chase') {
      this.targetDistance = 24;
      this.pitchRad = clamp(this.pitchRad, 0.14, 0.72);
    } else if (mode === 'longshot') {
      this.targetDistance = 148;
      this.pitchRad = clamp(Math.max(this.pitchRad, 0.48), 0.25, 1.32);
    } else {
      this.targetDistance = 52;
      this.pitchRad = clamp(this.pitchRad, 0.2, 1.05);
    }
  }

  public orbitBy(deltaX: number, deltaY: number): void {
    // Unrestricted 360° horizontal azimuth
    this.yawRad += deltaX * 0.0065;
    this.pitchRad = clamp(this.pitchRad + deltaY * 0.005, 0.09, 1.34);
  }

  public panByScreenDelta(deltaX: number, deltaY: number, level: Pick<LevelConfig, 'width' | 'depth'>): void {
    const scale = Math.max(0.06, this.distance * 0.0022);
    const fwdX = Math.sin(this.yawRad);
    const fwdZ = Math.cos(this.yawRad);
    const rightX = Math.cos(this.yawRad);
    const rightZ = -Math.sin(this.yawRad);

    this.panX += (-rightX * deltaX + fwdX * deltaY) * scale;
    this.panZ += (-rightZ * deltaX + fwdZ * deltaY) * scale;

    const maxX = level.width * 0.48;
    const maxZ = level.depth * 0.48;
    this.panX = clamp(this.panX, -maxX, maxX);
    this.panZ = clamp(this.panZ, -maxZ, maxZ);
  }

  public panByAxes(
    rightInput: number,
    forwardInput: number,
    dt: number,
    level: Pick<LevelConfig, 'width' | 'depth'>
  ): void {
    if (rightInput === 0 && forwardInput === 0) return;
    const speed = clamp(this.distance * 0.85, 28, 120) * dt;
    const fwdX = Math.sin(this.yawRad);
    const fwdZ = Math.cos(this.yawRad);
    const rightX = Math.cos(this.yawRad);
    const rightZ = -Math.sin(this.yawRad);

    this.panX += (rightX * rightInput + fwdX * forwardInput) * speed;
    this.panZ += (rightZ * rightInput + fwdZ * forwardInput) * speed;

    this.panX = clamp(this.panX, -level.width * 0.48, level.width * 0.48);
    this.panZ = clamp(this.panZ, -level.depth * 0.48, level.depth * 0.48);
  }

  public zoomBy(deltaY: number): void {
    const factor = Math.exp(deltaY * 0.0011);
    this.targetDistance = clamp(this.targetDistance * factor, 15, 235);
  }

  public getHorizontalBasis(): {
    forwardX: number;
    forwardZ: number;
    rightX: number;
    rightZ: number;
  } {
    const forwardX = Math.sin(this.yawRad);
    const forwardZ = Math.cos(this.yawRad);
    const rightX = Math.cos(this.yawRad);
    const rightZ = -Math.sin(this.yawRad);
    return { forwardX, forwardZ, rightX, rightZ };
  }

  public getState(): CameraOrbitState {
    return {
      yawRad: this.yawRad,
      pitchRad: this.pitchRad,
      distance: this.distance,
      panX: this.panX,
      panZ: this.panZ,
    };
  }

  public syncImmediate(pos: Vector3, target: Vector3): void {
    this.currentPos.copyFrom(pos);
    this.currentTarget.copyFrom(target);
  }

  public getPosition(): Vector3 {
    return this.currentPos;
  }

  public getTarget(): Vector3 {
    return this.currentTarget;
  }

  public update(params: {
    dt: number;
    cameraMode: CameraMode;
    trackProjectile: boolean;
    activeTank: TankState | undefined;
    activeProjectiles: readonly ProjectileState[];
    airstrike: CameraAirstrikeFocus;
    impactFocusPoint: Vector3 | null;
    level: Pick<LevelConfig, 'width' | 'depth' | 'waterLevel'>;
    sampleHeight: (x: number, z: number) => number;
    shakeTrauma: number;
  }): { position: Vector3; target: Vector3; fov: number } {
    const {
      dt,
      cameraMode,
      trackProjectile,
      activeTank,
      activeProjectiles,
      airstrike,
      impactFocusPoint,
      level,
      sampleHeight,
      shakeTrauma,
    } = params;

    if (cameraMode !== this.lastMode) {
      this.setModeDefaults(cameraMode, true);
    }

    // Gently clear manual pan offset when the active turn switches to another unit,
    // while keeping user's chosen 360° yaw, elevation pitch, and zoom intact!
    if (activeTank && activeTank.id !== this.lastActiveTankId) {
      this.lastActiveTankId = activeTank.id;
      this.panX *= 0.15;
      this.panZ *= 0.15;
    }

    // Smooth zoom interpolation
    const zoomDamp = 1 - Math.exp(-8.5 * dt);
    this.distance += (this.targetDistance - this.distance) * zoomDamp;

    let focusX = 0;
    let focusY = 4;
    let focusZ = 0;
    let effectiveDistance = this.distance;
    let effectivePitch = this.pitchRad;
    let effectiveYaw = this.yawRad;

    const trackingProj =
      trackProjectile &&
      (cameraMode === 'dynamic' || cameraMode === 'chase') &&
      activeProjectiles.length > 0;

    if (trackingProj) {
      const lead = activeProjectiles[0];
      focusX = lead.position.x;
      focusY = Math.max(lead.position.y, sampleHeight(lead.position.x, lead.position.z) + 1.5);
      focusZ = lead.position.z;
      effectiveDistance = clamp(this.distance * 0.72, 24, 62);
      effectivePitch = clamp(this.pitchRad, 0.22, 0.9);
    } else if (airstrike.active && cameraMode !== 'longshot') {
      focusX = airstrike.targetX;
      focusY = sampleHeight(airstrike.targetX, airstrike.targetZ) + 6;
      focusZ = airstrike.targetZ;
      effectiveDistance = clamp(Math.max(this.distance, 68), 55, 110);
    } else if (impactFocusPoint && cameraMode === 'dynamic') {
      focusX = impactFocusPoint.x;
      focusY = impactFocusPoint.y + 1.5;
      focusZ = impactFocusPoint.z;
      effectiveDistance = clamp(this.distance * 0.85, 28, 72);
    } else if (cameraMode === 'longshot' || !activeTank) {
      focusX = this.panX;
      focusZ = this.panZ;
      focusY = sampleHeight(focusX, focusZ) + 3.5;
    } else if (cameraMode === 'chase') {
      const worldYaw = activeTank.headingRad + activeTank.turretYawRad;
      focusX = activeTank.x + Math.cos(worldYaw) * 6.5 + this.panX;
      focusY = activeTank.y + 2.2;
      focusZ = activeTank.z + Math.sin(worldYaw) * 6.5 + this.panZ;
    } else {
      // Dynamic tactical cam: centered near active tank + slight forward aim lead + free pan
      const worldYaw = activeTank.headingRad + activeTank.turretYawRad;
      focusX = activeTank.x + Math.cos(worldYaw) * 5.0 + this.panX;
      focusY = activeTank.y + 2.0;
      focusZ = activeTank.z + Math.sin(worldYaw) * 5.0 + this.panZ;
    }

    const desired = computeSphericalCameraTransform({
      focus: { x: focusX, y: focusY, z: focusZ },
      yawRad: effectiveYaw,
      pitchRad: effectivePitch,
      distance: effectiveDistance,
      level,
      sampleHeight,
    });

    const damp = 1 - Math.exp(-6.4 * dt);
    this.currentPos = Vector3.Lerp(this.currentPos, desired.position, damp);
    this.currentTarget = Vector3.Lerp(this.currentTarget, desired.target, damp);

    const shake = shakeTrauma * shakeTrauma * 1.4;
    const sx = shake > 0.001 ? (Math.random() - 0.5) * shake : 0;
    const sy = shake > 0.001 ? (Math.random() - 0.5) * shake : 0;

    const targetFov = computeLensFovForDistance(effectiveDistance);
    this.currentFov += (targetFov - this.currentFov) * (1 - Math.exp(-6.0 * dt));

    return {
      position: new Vector3(this.currentPos.x + sx, this.currentPos.y + sy, this.currentPos.z),
      target: this.currentTarget.clone(),
      fov: this.currentFov,
    };
  }
}
