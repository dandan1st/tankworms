import {
  BaseTexture,
  Color4,
  GPUParticleSystem,
  ParticleSystem,
  Scene,
  Vector3,
} from '@babylonjs/core';

export interface ParticleSystemSpec {
  name: string;
  capacity: number;
  texture: BaseTexture;
  blendMode: number;
  preferGpu: boolean;
  emitter?: Vector3;
  minEmitBox?: Vector3;
  maxEmitBox?: Vector3;
  direction1?: Vector3;
  direction2?: Vector3;
  gravity?: Vector3;
  minLifeTime?: number;
  maxLifeTime?: number;
  minSize?: number;
  maxSize?: number;
  minEmitPower?: number;
  maxEmitPower?: number;
  minAngularSpeed?: number;
  maxAngularSpeed?: number;
  emitRate?: number;
  updateSpeed?: number;
  color1?: Color4;
  color2?: Color4;
  colorDead?: Color4;
}

export interface ManagedParticleSystem {
  system: ParticleSystem | GPUParticleSystem;
  isGpu: boolean;
  capacity: number;
  burst: (count: number) => void;
  setEmitter: (pos: Vector3) => void;
  dispose: () => void;
}

export function isGpuParticlesSupported(): boolean {
  try {
    return GPUParticleSystem.IsSupported;
  } catch {
    return false;
  }
}

export class ParticleFactory {
  private scene: Scene;

  constructor(scene: Scene) {
    this.scene = scene;
  }

  public create(spec: ParticleSystemSpec, useGpuAllowed: boolean): ManagedParticleSystem {
    const cap = Math.max(8, Math.round(spec.capacity));
    const useGpu = spec.preferGpu && useGpuAllowed && isGpuParticlesSupported();

    let system: ParticleSystem | GPUParticleSystem;
    let isGpu = false;
    if (useGpu) {
      try {
        const gpu = new GPUParticleSystem(spec.name, { capacity: cap }, this.scene);
        gpu.activeParticleCount = cap;
        system = gpu;
        isGpu = true;
      } catch {
        system = new ParticleSystem(spec.name, cap, this.scene);
      }
    } else {
      system = new ParticleSystem(spec.name, cap, this.scene);
    }

    system.particleTexture = spec.texture;
    system.blendMode = spec.blendMode;
    system.emitter = spec.emitter ? spec.emitter.clone() : Vector3.Zero();
    system.minEmitBox = spec.minEmitBox ? spec.minEmitBox.clone() : new Vector3(-0.2, -0.2, -0.2);
    system.maxEmitBox = spec.maxEmitBox ? spec.maxEmitBox.clone() : new Vector3(0.2, 0.2, 0.2);
    system.direction1 = spec.direction1 ? spec.direction1.clone() : new Vector3(-1, 1, -1);
    system.direction2 = spec.direction2 ? spec.direction2.clone() : new Vector3(1, 3, 1);
    system.gravity = spec.gravity ? spec.gravity.clone() : new Vector3(0, -9.8, 0);
    system.minLifeTime = spec.minLifeTime ?? 0.4;
    system.maxLifeTime = spec.maxLifeTime ?? 1.0;
    system.minSize = spec.minSize ?? 0.4;
    system.maxSize = spec.maxSize ?? 1.0;
    system.minEmitPower = spec.minEmitPower ?? 1.0;
    system.maxEmitPower = spec.maxEmitPower ?? 3.0;
    system.minAngularSpeed = spec.minAngularSpeed ?? -1.5;
    system.maxAngularSpeed = spec.maxAngularSpeed ?? 1.5;
    system.emitRate = spec.emitRate ?? 0;
    system.updateSpeed = spec.updateSpeed ?? 0.016;
    if (spec.color1) system.color1 = spec.color1.clone();
    if (spec.color2) system.color2 = spec.color2.clone();
    if (spec.colorDead) system.colorDead = spec.colorDead.clone();

    return {
      system,
      isGpu,
      capacity: cap,
      burst: (count: number) => {
        const n = Math.max(1, Math.min(cap, Math.round(count)));
        system.manualEmitCount =
          system.manualEmitCount > 0 ? Math.min(cap, system.manualEmitCount + n) : n;
        if (!system.isStarted()) {
          system.start();
        }
      },
      setEmitter: (pos: Vector3) => {
        if (system.emitter instanceof Vector3) {
          system.emitter.copyFrom(pos);
        } else {
          system.emitter = pos.clone();
        }
      },
      dispose: () => {
        system.stop();
        system.dispose(false);
      },
    };
  }
}
