import type { LevelConfig, WeatherState } from '../types';
import type { WorldEventBus } from '../world/WorldEvents';
import {
  cloneWorldWeatherState,
  normalizeWindDirection,
  type WeatherPresetId,
  type WorldWeatherState,
} from '../world/WorldState';
import {
  createTargetWeatherFromGameplay,
  getWeatherPreset,
  resolvePresetFromGameplayWeather,
} from './WeatherPresets';
import { WeatherTransitionRunner } from './WeatherTransition';

export interface WeatherTransitionOptions {
  durationSeconds?: number;
  windX?: number;
  windZ?: number;
  immediate?: boolean;
}

export class WeatherManager {
  private current: WorldWeatherState;
  private targetPreset: WeatherPresetId;
  private runner: WeatherTransitionRunner;
  private defaultDurationSeconds: number;
  private events: WorldEventBus;

  constructor(
    initialPreset: WeatherPresetId,
    events: WorldEventBus,
    defaultDurationSeconds = 4.5
  ) {
    this.events = events;
    this.defaultDurationSeconds = defaultDurationSeconds;
    this.current = getWeatherPreset(initialPreset);
    this.targetPreset = initialPreset;
    this.runner = new WeatherTransitionRunner(this.current);
  }

  public setDefaultTransitionDuration(seconds: number): void {
    this.defaultDurationSeconds = Math.max(0.2, seconds);
  }

  public getCurrentWeather(): WorldWeatherState {
    return cloneWorldWeatherState(this.current);
  }

  public getTargetPreset(): WeatherPresetId {
    return this.targetPreset;
  }

  public isTransitioning(): boolean {
    return this.runner.isActive();
  }

  public getTransitionProgress(): number {
    return this.runner.getProgress();
  }

  public transitionToPreset(
    preset: WeatherPresetId,
    options: WeatherTransitionOptions = {}
  ): void {
    const target = getWeatherPreset(preset);
    if (typeof options.windX === 'number' || typeof options.windZ === 'number') {
      const wx = options.windX ?? target.windDirection.x * target.windSpeed;
      const wz = options.windZ ?? target.windDirection.z * target.windSpeed;
      target.windSpeed = Math.hypot(wx, wz);
      target.windDirection = normalizeWindDirection(wx, wz);
    }
    this.beginTransition(target, options.durationSeconds, Boolean(options.immediate));
  }

  public transitionFromGameplayWeather(
    gameplayWeather: WeatherState,
    level: LevelConfig,
    options: Pick<WeatherTransitionOptions, 'durationSeconds' | 'immediate'> = {}
  ): void {
    const target = createTargetWeatherFromGameplay(gameplayWeather, level);
    this.beginTransition(target, options.durationSeconds, Boolean(options.immediate));
  }

  public syncLevelImmediate(level: LevelConfig, gameplayWeather?: WeatherState): void {
    if (gameplayWeather) {
      this.transitionFromGameplayWeather(gameplayWeather, level, { immediate: true });
      return;
    }
    const preset = resolvePresetFromGameplayWeather(level.defaultWeather, level.biome);
    const target = getWeatherPreset(preset);
    target.fogColor = [...level.fogColor];
    target.fogDensity = level.fogDensity;
    target.skyTopColor = [...level.skyTopColor];
    target.skyHorizonColor = [...level.skyHorizonColor];
    target.sunColor = [...level.sunColor];
    this.beginTransition(target, 0, true);
  }

  private beginTransition(
    target: WorldWeatherState,
    durationOverride?: number,
    immediate = false
  ): void {
    const fromPreset = this.current.preset;
    const duration = immediate ? 0 : (durationOverride ?? this.defaultDurationSeconds);
    this.targetPreset = target.preset;

    if (duration <= 0.001) {
      this.current = cloneWorldWeatherState(target);
      this.runner.cancel(this.current);
      this.events.emit('weather:updated', {
        state: this.getCurrentWeather(),
        progress: 1,
        isTransitioning: false,
      });
      this.events.emit('weather:transitionComplete', {
        preset: target.preset,
        state: this.getCurrentWeather(),
      });
      return;
    }

    this.runner.start(this.current, target, duration);
    this.events.emit('weather:transitionStart', {
      from: fromPreset,
      to: target.preset,
      durationSeconds: duration,
    });
  }

  public update(dt: number): {
    state: WorldWeatherState;
    changed: boolean;
    completedPreset?: WeatherPresetId;
  } {
    if (!this.runner.isActive()) {
      return {
        state: this.current,
        changed: false,
      };
    }

    const result = this.runner.step(dt);
    this.current = result.state;

    this.events.emit('weather:updated', {
      state: this.getCurrentWeather(),
      progress: result.progress,
      isTransitioning: result.isTransitioning,
    });

    if (result.justCompleted) {
      this.events.emit('weather:transitionComplete', {
        preset: this.targetPreset,
        state: this.getCurrentWeather(),
      });
      return {
        state: this.current,
        changed: true,
        completedPreset: this.targetPreset,
      };
    }

    return {
      state: this.current,
      changed: true,
    };
  }

  public dispose(): void {
    this.runner.cancel(this.current);
  }
}
