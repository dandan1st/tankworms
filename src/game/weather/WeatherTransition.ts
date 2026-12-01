import {
  cloneWorldWeatherState,
  normalizeWindDirection,
  type RgbTuple,
  type WindDirection,
  type WorldWeatherState,
} from '../world/WorldState';

export function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

export function lerpNumber(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function smoothstep(t: number): number {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
}

export function lerpRgb(a: RgbTuple, b: RgbTuple, t: number): RgbTuple {
  return [
    lerpNumber(a[0], b[0], t),
    lerpNumber(a[1], b[1], t),
    lerpNumber(a[2], b[2], t),
  ];
}

export function lerpWindDirection(a: WindDirection, b: WindDirection, t: number): WindDirection {
  const angleA = Math.atan2(a.z, a.x);
  const angleB = Math.atan2(b.z, b.x);
  let delta = angleB - angleA;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  const angle = angleA + delta * t;
  return normalizeWindDirection(Math.cos(angle), Math.sin(angle));
}

export function interpolateWorldWeatherState(
  from: WorldWeatherState,
  to: WorldWeatherState,
  rawProgress: number
): WorldWeatherState {
  const p = clamp01(rawProgress);
  if (p <= 0) return cloneWorldWeatherState(from);
  if (p >= 1) return cloneWorldWeatherState(to);

  const t = smoothstep(p);

  // When precipitation types differ, ramp down old precipitation in first half and ramp up new in second half
  let precipitationType = to.precipitationType;
  let precipitationIntensity = lerpNumber(
    from.precipitationIntensity,
    to.precipitationIntensity,
    t
  );

  if (from.precipitationType !== to.precipitationType) {
    if (p < 0.5) {
      precipitationType = from.precipitationType;
      precipitationIntensity = lerpNumber(from.precipitationIntensity, 0, smoothstep(p * 2));
    } else {
      precipitationType = to.precipitationType;
      precipitationIntensity = lerpNumber(0, to.precipitationIntensity, smoothstep((p - 0.5) * 2));
    }
  }

  return {
    preset: p >= 0.5 ? to.preset : from.preset,
    label: p >= 0.5 ? to.label : from.label,
    temperature: lerpNumber(from.temperature, to.temperature, t),
    windSpeed: lerpNumber(from.windSpeed, to.windSpeed, t),
    windDirection: lerpWindDirection(from.windDirection, to.windDirection, t),
    cloudCoverage: lerpNumber(from.cloudCoverage, to.cloudCoverage, t),
    cloudDensity: lerpNumber(from.cloudDensity, to.cloudDensity, t),
    precipitationType,
    precipitationIntensity,
    fogDensity: lerpNumber(from.fogDensity, to.fogDensity, t),
    humidity: lerpNumber(from.humidity, to.humidity, t),
    groundWetness: lerpNumber(from.groundWetness, to.groundWetness, t),
    snowCoverage: lerpNumber(from.snowCoverage, to.snowCoverage, t),
    sunlightIntensity: lerpNumber(from.sunlightIntensity, to.sunlightIntensity, t),
    fogColor: lerpRgb(from.fogColor, to.fogColor, t),
    skyTopColor: lerpRgb(from.skyTopColor, to.skyTopColor, t),
    skyHorizonColor: lerpRgb(from.skyHorizonColor, to.skyHorizonColor, t),
    sunColor: lerpRgb(from.sunColor, to.sunColor, t),
    ambientIntensity: lerpNumber(from.ambientIntensity, to.ambientIntensity, t),
    turbulence: lerpNumber(from.turbulence, to.turbulence, t),
  };
}

export class WeatherTransitionRunner {
  private fromState: WorldWeatherState;
  private toState: WorldWeatherState;
  private durationSeconds = 0;
  private elapsedSeconds = 0;
  private active = false;

  constructor(initialState: WorldWeatherState) {
    this.fromState = cloneWorldWeatherState(initialState);
    this.toState = cloneWorldWeatherState(initialState);
  }

  public start(
    currentState: WorldWeatherState,
    targetState: WorldWeatherState,
    durationSeconds: number
  ): void {
    this.fromState = cloneWorldWeatherState(currentState);
    this.toState = cloneWorldWeatherState(targetState);
    this.durationSeconds = Math.max(0, durationSeconds);
    this.elapsedSeconds = 0;
    this.active = this.durationSeconds > 0.001;
  }

  public step(dt: number): {
    state: WorldWeatherState;
    progress: number;
    justCompleted: boolean;
    isTransitioning: boolean;
  } {
    if (!this.active) {
      return {
        state: cloneWorldWeatherState(this.toState),
        progress: 1,
        justCompleted: false,
        isTransitioning: false,
      };
    }

    this.elapsedSeconds = Math.min(this.durationSeconds, this.elapsedSeconds + Math.max(0, dt));
    const rawProgress =
      this.durationSeconds <= 0.001 ? 1 : clamp01(this.elapsedSeconds / this.durationSeconds);
    const state = interpolateWorldWeatherState(this.fromState, this.toState, rawProgress);

    const completed = rawProgress >= 1;
    if (completed) {
      this.active = false;
    }

    return {
      state,
      progress: rawProgress,
      justCompleted: completed,
      isTransitioning: !completed,
    };
  }

  public isActive(): boolean {
    return this.active;
  }

  public getProgress(): number {
    if (!this.active || this.durationSeconds <= 0.001) return 1;
    return clamp01(this.elapsedSeconds / this.durationSeconds);
  }

  public getTargetState(): WorldWeatherState {
    return cloneWorldWeatherState(this.toState);
  }

  public cancel(currentState: WorldWeatherState): void {
    this.fromState = cloneWorldWeatherState(currentState);
    this.toState = cloneWorldWeatherState(currentState);
    this.elapsedSeconds = 0;
    this.durationSeconds = 0;
    this.active = false;
  }
}
