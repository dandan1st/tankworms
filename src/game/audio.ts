import type { AmmoType } from './types';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  public muted = false;
  public audioEnabled = true;
  public masterVolume = 1.0; // 0.0 .. 1.0

  public ensureCtx(): AudioContext | null {
    if (this.muted || !this.audioEnabled) return null;
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.masterVolume;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    if (this.masterGain) {
      this.masterGain.gain.setValueAtTime(this.masterVolume, this.ctx.currentTime);
    }
    return this.ctx;
  }

  public syncMasterVolume(): void {
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setValueAtTime(
        this.muted || !this.audioEnabled ? 0 : this.masterVolume,
        this.ctx.currentTime
      );
    }
  }

  public getMasterGain(): AudioNode | null {
    return this.masterGain ?? this.ctx?.destination ?? null;
  }

  public playClick() {
    const ctx = this.ensureCtx();
    const out = this.getMasterGain();
    if (!ctx || !out) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.045);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  public playFire(ammo: AmmoType) {
    const ctx = this.ensureCtx();
    const out = this.getMasterGain();
    if (!ctx || !out) return;
    const now = ctx.currentTime;

    // Punchy low-end cannon thump
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = ammo === 'ap' ? 'sawtooth' : 'triangle';
    const startFreq = ammo === 'ap' ? 230 : ammo === 'smoke' ? 140 : 175;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.28);
    oscGain.gain.setValueAtTime(0.32, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    osc.connect(oscGain);
    oscGain.connect(out);
    osc.start(now);
    osc.stop(now + 0.32);

    // Filtered noise burst for propellant blast
    const bufferSize = Math.floor(ctx.sampleRate * 0.26);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.28));
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(ammo === 'ap' ? 2400 : 1300, now);
    filter.frequency.exponentialRampToValueAtTime(180, now + 0.25);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.28, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);

    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(out);
    noise.start(now);
  }

  public playExplosion(intensity = 1.0, isWater = false) {
    const ctx = this.ensureCtx();
    const out = this.getMasterGain();
    if (!ctx || !out) return;
    const now = ctx.currentTime;
    const dur = Math.min(1.1, 0.48 + intensity * 0.32);

    const bufferSize = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.32));
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = isWater ? 'bandpass' : 'lowpass';
    filter.frequency.setValueAtTime(isWater ? 920 : 620, now);
    filter.frequency.exponentialRampToValueAtTime(isWater ? 260 : 68, now + dur);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(Math.min(0.45, 0.25 * intensity), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    noise.start(now);

    if (!isWater) {
      const sub = ctx.createOscillator();
      const subGain = ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(92, now);
      sub.frequency.exponentialRampToValueAtTime(24, now + 0.42);
      subGain.gain.setValueAtTime(0.3, now);
      subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
      sub.connect(subGain);
      subGain.connect(out);
      sub.start(now);
      sub.stop(now + 0.46);
    }
  }

  public playJetFlyover() {
    const ctx = this.ensureCtx();
    const out = this.getMasterGain();
    if (!ctx || !out) return;
    const now = ctx.currentTime;
    const dur = 1.15;
    const bufferSize = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      const env = Math.sin((i / bufferSize) * Math.PI);
      data[i] = (Math.random() * 2 - 1) * env;
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 2.4;
    filter.frequency.setValueAtTime(1400, now);
    filter.frequency.exponentialRampToValueAtTime(340, now + dur);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.2, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    src.start(now);
  }

  public playTreadStep() {
    const ctx = this.ensureCtx();
    const out = this.getMasterGain();
    if (!ctx || !out) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(58 + Math.random() * 14, now);
    gain.gain.setValueAtTime(0.035, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.065);
  }

  public playLightning(distanceNorm = 0.4, volumeScale = 1.0) {
    if (volumeScale <= 0.01) return;
    const ctx = this.ensureCtx();
    const out = this.getMasterGain();
    if (!ctx || !out) return;
    const now = ctx.currentTime;
    const dist = Math.max(0, Math.min(1, distanceNorm));
    const dur = 0.4 + dist * 0.3;

    // High-voltage snap / crack before the deep thunder roll
    const bufferSize = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      const t = i / bufferSize;
      const crack = Math.exp(-t * 22) * (Math.random() * 2 - 1);
      data[i] = crack;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(1800, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(Math.min(0.45, 0.22 * (1 - dist * 0.5) * volumeScale), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    noise.start(now);
  }

  public playThunder(intensity = 0.85, distanceNorm = 0.4, volumeScale = 1.0) {
    if (volumeScale <= 0.01) return;
    const ctx = this.ensureCtx();
    const out = this.getMasterGain();
    if (!ctx || !out) return;
    const now = ctx.currentTime;
    const dist = Math.max(0, Math.min(1, distanceNorm));
    const dur = 1.6 + dist * 1.4;
    const vol = Math.min(0.6, (0.28 - dist * 0.14) * Math.max(0.3, intensity) * volumeScale);

    // Filtered low rumble noise with secondary roll
    const bufferSize = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      const t = i / bufferSize;
      const crack = t < 0.08 ? Math.exp(-t * 30) * (1 - dist * 0.7) : 0;
      const roll = Math.sin(t * Math.PI) * Math.exp(-t * 1.8) * (0.7 + 0.3 * Math.sin(t * 19));
      data[i] = (Math.random() * 2 - 1) * (crack + roll);
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    const startCutoff = 950 - dist * 600;
    filter.frequency.setValueAtTime(Math.max(220, startCutoff), now);
    filter.frequency.exponentialRampToValueAtTime(75, now + dur);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    noise.start(now);
  }

  public playVictoryFanfare(win: boolean) {
    const ctx = this.ensureCtx();
    const out = this.getMasterGain();
    if (!ctx || !out) return;
    const now = ctx.currentTime;
    const notes = win ? [392, 493.88, 587.33, 783.99] : [311.13, 277.18, 246.94, 196];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.13;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.14, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 0.36);
    });
  }
}

export const soundEngine = new SoundEngine();

