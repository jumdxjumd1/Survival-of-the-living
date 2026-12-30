import type { WeaponId } from './types';

/**
 * Procedural Web Audio synthesizer for zero-dependency game foley & SFX.
 * Unlocked gracefully on the first user gesture and respects mute toggle.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  public muted = false;

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.createNoiseBuffer();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => undefined);
    }
  }

  private createNoiseBuffer(): void {
    if (!this.ctx) return;
    const length = Math.floor(this.ctx.sampleRate * 0.6);
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
  }

  private ready(): AudioContext | null {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return null;
    return this.ctx;
  }

  public playWeaponShot(weaponId: WeaponId): void {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const pitchVar = 0.93 + Math.random() * 0.14;

    let filterFreq = 1150;
    let endFreq = 220;
    let decay = 0.2;
    let gainAmt = 0.3;
    let thumpStart = 175;
    let thumpEnd = 42;
    let thumpGain = 0.26;

    if (weaponId === 'ak_worn') {
      filterFreq = 980;
      endFreq = 190;
      decay = 0.17;
      gainAmt = 0.33;
      thumpStart = 155;
      thumpEnd = 45;
      thumpGain = 0.28;
    } else if (weaponId === 'shotgun_new') {
      filterFreq = 680;
      endFreq = 110;
      decay = 0.36;
      gainAmt = 0.42;
      thumpStart = 128;
      thumpEnd = 30;
      thumpGain = 0.4;
    } else if (weaponId === 'carbine_new') {
      filterFreq = 1480;
      endFreq = 320;
      decay = 0.14;
      gainAmt = 0.25;
      thumpStart = 195;
      thumpEnd = 62;
      thumpGain = 0.2;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(filterFreq * pitchVar, now);
    filter.frequency.exponentialRampToValueAtTime(endFreq, now + decay * 0.85);
    filter.Q.value = weaponId === 'shotgun_new' ? 0.5 : 0.8;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(gainAmt, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + decay);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);
    noise.stop(now + decay + 0.03);

    const osc = ctx.createOscillator();
    osc.type = weaponId === 'shotgun_new' ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(thumpStart * pitchVar, now);
    osc.frequency.exponentialRampToValueAtTime(thumpEnd, now + Math.min(0.24, decay * 0.72));

    const oscGain = ctx.createGain();
    oscGain.gain.setValueAtTime(thumpGain, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + Math.min(0.25, decay * 0.75));

    osc.connect(oscGain);
    oscGain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + Math.min(0.27, decay * 0.8));
  }

  public playGunshot(): void {
    this.playWeaponShot('pistol_worn');
  }

  public playEmptyClick(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(920, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.03);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.04);
  }

  public playReload(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Two metallic clacks
    [0, 0.22].forEach((offset, idx) => {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(idx === 0 ? 380 : 560, now + offset);
      osc.frequency.exponentialRampToValueAtTime(idx === 0 ? 180 : 280, now + offset + 0.07);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.06, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.08);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.09);
    });
  }

  public playHit(kill = false): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = kill ? 'sawtooth' : 'sine';
    osc.frequency.setValueAtTime(kill ? 220 : 320, now);
    osc.frequency.exponentialRampToValueAtTime(kill ? 68 : 110, now + (kill ? 0.16 : 0.08));
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(kill ? 0.18 : 0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (kill ? 0.18 : 0.09));
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  public playPlayerHurt(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.24);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.28);
  }

  public playBuild(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    [0, 0.11].forEach((offset) => {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(150 + Math.random() * 40, now + offset);
      osc.frequency.exponentialRampToValueAtTime(65, now + offset + 0.09);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.18, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.1);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.11);
    });
  }

  public playHeal(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(660, now + 0.22);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.1, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  public playPickup(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(780, now + 0.09);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  public playMolotov(): void {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(1600, now);
    filter.frequency.exponentialRampToValueAtTime(340, now + 0.36);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.45);
  }

  public playRunnerAlert(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(290, now);
    osc.frequency.exponentialRampToValueAtTime(540, now + 0.14);
    osc.frequency.exponentialRampToValueAtTime(210, now + 0.28);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 720;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.07, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.32);
  }

  public playFlashlight(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(760, now);
    osc.frequency.exponentialRampToValueAtTime(360, now + 0.035);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  public playFootstep(): void {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 340 + Math.random() * 110;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.045, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.075);
  }

  public playEat(isWater = false): void {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    if (isWater) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(260, now);
      osc.frequency.exponentialRampToValueAtTime(480, now + 0.14);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.17);
      return;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1400 + Math.random() * 500, now);
    filter.Q.value = 1.4;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.1);
  }

  public playCarEnter(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const door = ctx.createOscillator();
    door.type = 'triangle';
    door.frequency.setValueAtTime(130, now);
    door.frequency.exponentialRampToValueAtTime(48, now + 0.11);
    const doorGain = ctx.createGain();
    doorGain.gain.setValueAtTime(0.24, now);
    doorGain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    door.connect(doorGain);
    doorGain.connect(ctx.destination);
    door.start(now);
    door.stop(now + 0.14);

    const eng = ctx.createOscillator();
    eng.type = 'sawtooth';
    eng.frequency.setValueAtTime(70, now + 0.12);
    eng.frequency.exponentialRampToValueAtTime(125, now + 0.34);
    eng.frequency.exponentialRampToValueAtTime(62, now + 0.55);
    const filt = ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.value = 320;
    const eg = ctx.createGain();
    eg.gain.setValueAtTime(0.001, now + 0.1);
    eg.gain.linearRampToValueAtTime(0.14, now + 0.22);
    eg.gain.exponentialRampToValueAtTime(0.001, now + 0.58);
    eng.connect(filt);
    filt.connect(eg);
    eg.connect(ctx.destination);
    eng.start(now + 0.12);
    eng.stop(now + 0.6);
  }

  public playCarRam(): void {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const thud = ctx.createOscillator();
    thud.type = 'sawtooth';
    thud.frequency.setValueAtTime(115, now);
    thud.frequency.exponentialRampToValueAtTime(34, now + 0.2);
    const tg = ctx.createGain();
    tg.gain.setValueAtTime(0.32, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    thud.connect(tg);
    tg.connect(ctx.destination);
    thud.start(now);
    thud.stop(now + 0.24);
  }

  public playCarBump(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(92, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.14);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.2, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  public playWeaponEquip(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(540, now + 0.06);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.055, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close().catch(() => undefined);
      this.ctx = null;
      this.noiseBuffer = null;
    }
  }
}
