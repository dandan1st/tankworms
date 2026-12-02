import type { WorldConfig } from './WorldConfig';
import type { BiomeKind, WeatherPresetId, WorldWeatherState } from './WorldState';

export interface WorldEventMap {
  'weather:transitionStart': {
    from: WeatherPresetId;
    to: WeatherPresetId;
    durationSeconds: number;
  };
  'weather:updated': {
    state: WorldWeatherState;
    progress: number;
    isTransitioning: boolean;
  };
  'weather:transitionComplete': {
    preset: WeatherPresetId;
    state: WorldWeatherState;
  };
  'biome:changed': {
    levelId: string;
    biome: BiomeKind;
  };
  'config:changed': {
    config: WorldConfig;
  };
  'weather:lightning': {
    intensity: number;
    distanceMeters: number;
    thunderDelaySeconds: number;
  };
  'weather:thunder': {
    intensity: number;
    distanceMeters: number;
  };
  'atmosphere:timeOfDayChanged': {
    timeOfDay: 'sunrise' | 'daytime' | 'sunset' | 'overcast';
  };
  'environment:settingsChanged': {
    reactionIntensity: number;
  };
  'studio:changed': {
    section: string;
  };
  'studio:reset': Record<string, never>;
  'world:disposed': Record<string, never>;
}

export type WorldEventName = keyof WorldEventMap;
export type WorldEventListener<K extends WorldEventName> = (payload: WorldEventMap[K]) => void;

export class WorldEventBus {
  private listeners: {
    [K in WorldEventName]?: Set<WorldEventListener<K>>;
  } = {};

  public on<K extends WorldEventName>(event: K, listener: WorldEventListener<K>): () => void {
    let bucket = this.listeners[event] as Set<WorldEventListener<K>> | undefined;
    if (!bucket) {
      bucket = new Set<WorldEventListener<K>>();
      this.listeners[event] = bucket as never;
    }
    bucket.add(listener);
    return () => this.off(event, listener);
  }

  public once<K extends WorldEventName>(event: K, listener: WorldEventListener<K>): () => void {
    const wrapped: WorldEventListener<K> = (payload) => {
      this.off(event, wrapped);
      listener(payload);
    };
    return this.on(event, wrapped);
  }

  public off<K extends WorldEventName>(event: K, listener: WorldEventListener<K>): void {
    const bucket = this.listeners[event] as Set<WorldEventListener<K>> | undefined;
    bucket?.delete(listener);
  }

  public emit<K extends WorldEventName>(event: K, payload: WorldEventMap[K]): void {
    const bucket = this.listeners[event] as Set<WorldEventListener<K>> | undefined;
    if (!bucket || bucket.size === 0) return;
    for (const listener of Array.from(bucket)) {
      listener(payload);
    }
  }

  public clear(): void {
    for (const key of Object.keys(this.listeners) as WorldEventName[]) {
      this.listeners[key]?.clear();
    }
    this.listeners = {};
  }
}
