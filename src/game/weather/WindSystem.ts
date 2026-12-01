import type { WorldWeatherState } from '../world/WorldState';

export interface WindSample {
  x: number;
  z: number;
  speed: number;
  dirX: number;
  dirZ: number;
  gustFactor: number;
  turbulence: number;
  elapsedSeconds: number;
}

/**
 * Pure deterministic wind & gust calculation driven by WorldWeatherState.
 */
export function computeWindSample(
  weather: WorldWeatherState,
  elapsedSeconds: number
): WindSample {
  const baseSpeed = Math.max(0, weather.windSpeed);
  const turb = Math.max(0, Math.min(1, weather.turbulence));

  // Multi-frequency organic gust wave
  const primaryWave = Math.sin(elapsedSeconds * 0.72) * 0.65;
  const secondaryWave = Math.sin(elapsedSeconds * 1.85 + 1.3) * 0.35;
  const gustDelta = (primaryWave + secondaryWave) * (0.12 + turb * 0.36);
  const gustFactor = Math.max(0.55, 1 + gustDelta);

  const speed = baseSpeed * gustFactor;
  const x = weather.windDirection.x * speed;
  const z = weather.windDirection.z * speed;

  return {
    x,
    z,
    speed,
    dirX: weather.windDirection.x,
    dirZ: weather.windDirection.z,
    gustFactor,
    turbulence: turb,
    elapsedSeconds,
  };
}

export class WindSystem {
  private elapsedSeconds = 0;
  private sample: WindSample = {
    x: 0,
    z: 0,
    speed: 0,
    dirX: 1,
    dirZ: 0,
    gustFactor: 1,
    turbulence: 0,
    elapsedSeconds: 0,
  };

  public update(weather: WorldWeatherState, dt: number): WindSample {
    this.elapsedSeconds += Math.max(0, dt);
    const next = computeWindSample(weather, this.elapsedSeconds);
    this.sample.x = next.x;
    this.sample.z = next.z;
    this.sample.speed = next.speed;
    this.sample.dirX = next.dirX;
    this.sample.dirZ = next.dirZ;
    this.sample.gustFactor = next.gustFactor;
    this.sample.turbulence = next.turbulence;
    this.sample.elapsedSeconds = next.elapsedSeconds;
    return this.sample;
  }

  public getSample(): WindSample {
    return this.sample;
  }

  public getWindX(): number {
    return this.sample.x;
  }

  public getWindZ(): number {
    return this.sample.z;
  }

  public getSpeed(): number {
    return this.sample.speed;
  }

  public getGustFactor(): number {
    return this.sample.gustFactor;
  }

  /**
   * Computes branch/trunk tilt angle in radians for a tree with a given phase and stiffness.
   */
  public getTreeSwayAngle(phase: number, stiffness = 1.0): number {
    const lean = this.sample.x * 0.0055 * stiffness;
    const osc =
      Math.sin(this.elapsedSeconds * (1.85 + this.sample.speed * 0.08) + phase) *
      (0.014 + Math.abs(this.sample.x) * 0.0028) *
      stiffness;
    return -(lean + osc);
  }

  /**
   * Computes cross-axis foliage flutter in radians.
   */
  public getFoliageFlutter(phase: number): number {
    return (
      Math.cos(this.elapsedSeconds * (2.6 + this.sample.speed * 0.12) + phase * 1.7) *
      (0.018 + this.sample.speed * 0.0032)
    );
  }

  public reset(): void {
    this.elapsedSeconds = 0;
  }
}
