import { soundEngine } from '../audio';
import type { AudioStudioConfig } from '../world/StudioConfig';
import type { WorldWeatherState } from '../world/WorldState';

export class EnvironmentAudio {
  private noiseNode: AudioBufferSourceNode | null = null;
  private noiseGain: GainNode | null = null;
  private noiseFilter: BiquadFilterNode | null = null;
  private windOsc: OscillatorNode | null = null;
  private windGain: GainNode | null = null;

  private currentMode: 'none' | 'rain' | 'blizzard' | 'sandstorm' | 'wind' = 'none';
  private running = false;

  public start(): void {
    if (this.running) return;
    this.running = true;
  }

  public stop(): void {
    if (!this.running) return;
    this.running = false;
    this.teardownLoop();
  }

  private teardownLoop(): void {
    try {
      this.noiseNode?.stop();
      this.noiseNode?.disconnect();
      this.windOsc?.stop();
      this.windOsc?.disconnect();
    } catch {
      // Ignore teardown errors
    }
    this.noiseNode = null;
    this.noiseGain = null;
    this.noiseFilter = null;
    this.windOsc = null;
    this.windGain = null;
    this.currentMode = 'none';
  }

  public update(
    weather: WorldWeatherState,
    muted: boolean,
    audioStudio?: Partial<AudioStudioConfig>
  ): void {
    const enabled = audioStudio?.audioEnabled ?? true;
    if (muted || !enabled || !this.running) {
      if (this.currentMode !== 'none') {
        this.teardownLoop();
      }
      return;
    }

    const ac = soundEngine.ensureCtx();
    if (!ac) {
      if (this.currentMode !== 'none') {
        this.teardownLoop();
      }
      return;
    }

    const precip = weather.precipitationType;
    const intensity = Math.max(0, Math.min(1, weather.precipitationIntensity));
    const wind = Math.max(0, Math.min(35, weather.windSpeed));

    let targetMode: 'none' | 'rain' | 'blizzard' | 'sandstorm' | 'wind' = 'none';
    if (precip === 'rain' || precip === 'hail') targetMode = 'rain';
    else if (precip === 'snow') targetMode = 'blizzard';
    else if (precip === 'sand') targetMode = 'sandstorm';
    else if (wind > 5.0) targetMode = 'wind';

    if (targetMode === 'none') {
      if (this.currentMode !== 'none') {
        this.teardownLoop();
      }
      return;
    }

    if (!this.noiseNode || this.currentMode !== targetMode) {
      this.teardownLoop();
      this.currentMode = targetMode;
      this.initLoop(targetMode, ac);
    }

    const rainVolScale = audioStudio?.rainVolume ?? 1.0;
    const windVolScale = audioStudio?.windVolume ?? 1.0;
    const snowSandVolScale = audioStudio?.snowSandAmbienceVolume ?? 1.0;

    // Smooth gain & filter modulation based on weather parameters
    const now = ac.currentTime;
    if (this.noiseGain && this.noiseFilter) {
      let vol = 0.08;
      let cutoff = 800;

      if (targetMode === 'rain') {
        vol = (0.04 + intensity * 0.16) * rainVolScale;
        cutoff = 1200 + intensity * 1800;
      } else if (targetMode === 'blizzard') {
        vol = (0.05 + intensity * 0.18 + (wind / 25) * 0.1) * snowSandVolScale;
        cutoff = 550 + intensity * 900;
      } else if (targetMode === 'sandstorm') {
        vol = (0.06 + intensity * 0.22) * snowSandVolScale;
        cutoff = 400 + intensity * 650;
      } else if (targetMode === 'wind') {
        vol = (0.03 + (wind / 25) * 0.12) * windVolScale;
        cutoff = 350 + wind * 40;
      }

      this.noiseGain.gain.setTargetAtTime(Math.max(0, vol), now, 0.2);
      this.noiseFilter.frequency.setTargetAtTime(cutoff, now, 0.2);
    }

    if (this.windGain && this.windOsc) {
      const baseWindVol = wind > 3.0 ? Math.min(0.08, (wind / 25) * 0.08) : 0.001;
      const windVol = baseWindVol * windVolScale;
      const windFreq = 85 + wind * 12;
      this.windGain.gain.setTargetAtTime(Math.max(0, windVol), now, 0.3);
      this.windOsc.frequency.setTargetAtTime(windFreq, now, 0.3);
    }
  }

  private initLoop(mode: 'rain' | 'blizzard' | 'sandstorm' | 'wind', ac: AudioContext): void {
    const now = ac.currentTime;
    const bufferSize = ac.sampleRate * 4;
    const buffer = ac.createBuffer(1, bufferSize, ac.sampleRate);
    const data = buffer.getChannelData(0);

    for (let i = 0; i < bufferSize; i++) {
      let sample = Math.random() * 2 - 1;
      if (mode === 'rain') {
        if (Math.random() < 0.002) sample *= 3.5;
      }
      data[i] = sample;
    }

    const noise = ac.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;

    const filter = ac.createBiquadFilter();
    filter.type = mode === 'rain' ? 'bandpass' : 'lowpass';
    filter.frequency.setValueAtTime(mode === 'rain' ? 1800 : 700, now);
    if (mode === 'rain') filter.Q.value = 1.2;

    const gain = ac.createGain();
    gain.gain.setValueAtTime(0.001, now);

    const out = soundEngine.getMasterGain() ?? ac.destination;
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    noise.start(now);

    this.noiseNode = noise;
    this.noiseFilter = filter;
    this.noiseGain = gain;

    if (mode !== 'rain') {
      const osc = ac.createOscillator();
      const wGain = ac.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(110, now);
      wGain.gain.setValueAtTime(0.001, now);
      osc.connect(wGain);
      wGain.connect(out);
      osc.start(now);
      this.windOsc = osc;
      this.windGain = wGain;
    }
  }
}

export const environmentAudio = new EnvironmentAudio();

