// Zero-cost Web Audio API Ambient Sound Engine & Gentle Alarm Chime

export type AmbientSoundMode = 'off' | 'brown' | 'rain' | 'library';

class AudioStudio {
  private ctx: AudioContext | null = null;
  private sourceNode: AudioBufferSourceNode | null = null;
  private gainNode: GainNode | null = null;
  private mode: AmbientSoundMode = 'off';

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) this.ctx = new AudioCtx();
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public getMode(): AmbientSoundMode {
    return this.mode;
  }

  public stopAmbient(): void {
    try {
      this.sourceNode?.stop();
      this.sourceNode?.disconnect();
      this.gainNode?.disconnect();
    } catch {
      // ignore
    }
    this.sourceNode = null;
    this.gainNode = null;
    this.mode = 'off';
  }

  public setAmbient(mode: AmbientSoundMode, volume = 0.14): AmbientSoundMode {
    this.stopAmbient();
    if (mode === 'off') return 'off';

    const ctx = this.ensureContext();
    if (!ctx) return 'off';

    const bufferSize = ctx.sampleRate * 3;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);

    let lastOut = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      if (mode === 'brown') {
        lastOut = (lastOut + 0.02 * white) / 1.02;
        data[i] = lastOut * 3.2;
      } else if (mode === 'rain') {
        lastOut = (lastOut + 0.08 * white) / 1.08;
        data[i] = lastOut * 1.8 + white * 0.18;
      } else {
        // library subtle warm murmur
        lastOut = (lastOut + 0.015 * white) / 1.015;
        data[i] = lastOut * 2.1;
      }
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = mode === 'rain' ? 1400 : mode === 'library' ? 520 : 380;

    const gain = ctx.createGain();
    gain.gain.value = volume;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start();

    this.sourceNode = src;
    this.gainNode = gain;
    this.mode = mode;
    return mode;
  }

  public playChime(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.12);
      gain.gain.setValueAtTime(0.001, now + idx * 0.12);
      gain.gain.exponentialRampToValueAtTime(0.12, now + idx * 0.12 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.12 + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.12);
      osc.stop(now + idx * 0.12 + 0.38);
    });
  }
}

export const audioStudio = new AudioStudio();
