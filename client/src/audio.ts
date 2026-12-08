import type { CraftPartType } from '../../shared/types';

export class AudioManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private muted = false;
  private chairsBeatTimer: number | null = null;
  private chairsBeatStep = 0;

  public unlock(): void {
    if (this.muted) {
      return;
    }
    const ctx = this.ensureContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch((err) => {
        console.warn('[AudioManager] Failed to resume AudioContext:', err);
      });
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.muted) {
      this.stopChairsBeat(false);
      if (this.ctx && this.masterGain) {
        this.masterGain.gain.setValueAtTime(0, this.ctx.currentTime);
      }
    } else {
      const ctx = this.ensureContext();
      if (ctx && this.masterGain) {
        this.masterGain.gain.setValueAtTime(1, ctx.currentTime);
      }
      this.unlock();
      this.playClick();
    }
    return this.muted;
  }

  public playClick(): void {
    if (this.muted) return;
    this.playTone({ freq: 640, endFreq: 860, duration: 0.06, type: 'square', gain: 0.07 });
  }

  public playReady(isReady: boolean): void {
    if (this.muted) return;
    if (isReady) {
      this.playTone({ freq: 523.25, duration: 0.07, type: 'triangle', gain: 0.1 });
      this.playTone({ freq: 783.99, duration: 0.1, type: 'triangle', gain: 0.1, delay: 0.07 });
    } else {
      this.playTone({ freq: 493.88, duration: 0.07, type: 'triangle', gain: 0.08 });
      this.playTone({ freq: 392.0, duration: 0.1, type: 'triangle', gain: 0.08, delay: 0.07 });
    }
  }

  public playCountdownTick(secondsLeft: number): void {
    if (this.muted) return;
    const freq = secondsLeft <= 1 ? 880 : 587.33;
    this.playTone({ freq, duration: 0.11, type: 'square', gain: 0.09 });
  }

  public playRoundIntro(): void {
    if (this.muted) return;
    this.playTone({ freq: 440, duration: 0.08, type: 'triangle', gain: 0.09 });
    this.playTone({ freq: 587.33, duration: 0.1, type: 'triangle', gain: 0.09, delay: 0.08 });
    this.playTone({ freq: 880, duration: 0.16, type: 'square', gain: 0.07, delay: 0.16 });
  }

  public playMatchStart(): void {
    if (this.muted) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      this.playTone({
        freq,
        duration: idx === notes.length - 1 ? 0.22 : 0.09,
        type: 'square',
        gain: 0.09,
        delay: idx * 0.075,
      });
    });
  }

  public playDash(isLocal: boolean): void {
    if (this.muted) return;
    const vol = isLocal ? 0.1 : 0.05;
    this.playTone({ freq: 320, endFreq: 860, duration: 0.11, type: 'sawtooth', gain: vol });
    this.playTone({
      freq: 620,
      endFreq: 280,
      duration: 0.09,
      type: 'triangle',
      gain: vol * 0.7,
      delay: 0.03,
    });
  }

  public playPushHit(): void {
    if (this.muted) return;
    this.playTone({ freq: 190, endFreq: 75, duration: 0.14, type: 'square', gain: 0.12 });
    this.playTone({
      freq: 520,
      endFreq: 980,
      duration: 0.08,
      type: 'sawtooth',
      gain: 0.08,
    });
  }

  public playShoot(isLocal: boolean, isTriple: boolean, isCraftGun = false): void {
    if (this.muted) return;
    const vol = isLocal ? 0.095 : 0.045;
    if (isCraftGun) {
      this.playNoiseBurst({
        duration: 0.14,
        centerFreq: 950,
        q: 1.1,
        gain: vol * 1.4,
      });
      this.playTone({
        freq: 260,
        endFreq: 72,
        duration: 0.14,
        type: 'sawtooth',
        gain: vol * 1.1,
      });
      this.playTone({
        freq: 760,
        endFreq: 190,
        duration: 0.08,
        type: 'square',
        gain: vol * 0.65,
      });
      return;
    }

    this.playTone({
      freq: isTriple ? 1120 : 880,
      endFreq: 240,
      duration: 0.11,
      type: 'sawtooth',
      gain: vol,
    });
    if (isTriple) {
      this.playTone({
        freq: 1380,
        endFreq: 360,
        duration: 0.09,
        type: 'square',
        gain: vol * 0.65,
        delay: 0.025,
      });
    }
  }

  public playBulletWall(): void {
    if (this.muted) return;
    this.playTone({ freq: 420, endFreq: 180, duration: 0.045, type: 'triangle', gain: 0.035 });
  }

  public playDamage(): void {
    if (this.muted) return;
    this.playTone({ freq: 260, endFreq: 95, duration: 0.14, type: 'sawtooth', gain: 0.11 });
    this.playTone({ freq: 160, endFreq: 65, duration: 0.15, type: 'square', gain: 0.09, delay: 0.02 });
  }

  public playSawWarning(): void {
    if (this.muted) return;
    this.playTone({ freq: 740, duration: 0.09, type: 'square', gain: 0.07 });
    this.playTone({ freq: 740, duration: 0.09, type: 'square', gain: 0.07, delay: 0.16 });
  }

  public playSawSpawn(): void {
    if (this.muted) return;
    this.playTone({ freq: 220, endFreq: 660, duration: 0.22, type: 'sawtooth', gain: 0.095 });
  }

  public playSawBounce(): void {
    if (this.muted) return;
    this.playTone({ freq: 980, endFreq: 640, duration: 0.05, type: 'triangle', gain: 0.03 });
  }

  public playEliminated(): void {
    if (this.muted) return;
    this.playTone({ freq: 440, endFreq: 82, duration: 0.32, type: 'sawtooth', gain: 0.13 });
    this.playTone({
      freq: 280,
      endFreq: 55,
      duration: 0.36,
      type: 'square',
      gain: 0.11,
      delay: 0.04,
    });
  }

  public playBonusSpawn(): void {
    if (this.muted) return;
    this.playTone({ freq: 659.25, duration: 0.08, type: 'sine', gain: 0.08 });
    this.playTone({ freq: 987.77, duration: 0.12, type: 'triangle', gain: 0.08, delay: 0.08 });
  }

  public playBonusPickup(): void {
    if (this.muted) return;
    const notes = [587.33, 783.99, 1174.66];
    notes.forEach((freq, idx) => {
      this.playTone({
        freq,
        duration: 0.1,
        type: 'triangle',
        gain: 0.1,
        delay: idx * 0.055,
      });
    });
  }

  public playEasterEgg(): void {
    if (this.muted) return;
    this.playNoiseBurst({ duration: 0.14, centerFreq: 1100, endFreq: 420, q: 1.4, gain: 0.1 });
    const notes = [330, 392, 523.25, 659.25, 783.99];
    notes.forEach((freq, idx) => {
      this.playTone({
        freq,
        duration: idx === notes.length - 1 ? 0.24 : 0.12,
        type: 'sawtooth',
        gain: 0.095,
        delay: idx * 0.06,
      });
    });
  }

  public playFatality(): void {
    if (this.muted) return;
    this.playNoiseBurst({ duration: 0.22, centerFreq: 720, endFreq: 120, q: 1.0, gain: 0.14 });
    this.playTone({ freq: 180, endFreq: 48, duration: 0.5, type: 'sawtooth', gain: 0.16 });
    this.playTone({ freq: 110, endFreq: 38, duration: 0.54, type: 'square', gain: 0.13, delay: 0.05 });
  }

  public playRoundResult(): void {
    if (this.muted) return;
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((freq, idx) => {
      this.playTone({
        freq,
        duration: 0.14,
        type: 'triangle',
        gain: 0.09,
        delay: idx * 0.08,
      });
    });
  }

  public playVictory(): void {
    if (this.muted) return;
    const fanfare = [523.25, 659.25, 783.99, 1046.5, 1318.51];
    fanfare.forEach((freq, idx) => {
      this.playTone({
        freq,
        duration: idx === fanfare.length - 1 ? 0.36 : 0.11,
        type: 'square',
        gain: 0.09,
        delay: idx * 0.09,
      });
    });
  }

  public playNotice(): void {
    if (this.muted) return;
    this.playTone({ freq: 587.33, duration: 0.07, type: 'sine', gain: 0.08 });
    this.playTone({ freq: 880, duration: 0.09, type: 'sine', gain: 0.07, delay: 0.06 });
  }

  public playPartPickup(): void {
    if (this.muted) return;
    this.playTone({ freq: 560, endFreq: 960, duration: 0.09, type: 'triangle', gain: 0.09 });
  }

  public playPartDrop(): void {
    if (this.muted) return;
    this.playTone({ freq: 420, endFreq: 135, duration: 0.16, type: 'sawtooth', gain: 0.1 });
    this.playNoiseBurst({ duration: 0.09, centerFreq: 1400, q: 1.5, gain: 0.06 });
  }

  public playPartDeposit(partType: CraftPartType): void {
    if (this.muted) return;
    if (partType === 'spring') {
      this.playTone({ freq: 240, endFreq: 640, duration: 0.09, type: 'triangle', gain: 0.11 });
      this.playTone({ freq: 640, endFreq: 310, duration: 0.08, type: 'sine', gain: 0.1, delay: 0.08 });
      this.playTone({ freq: 310, endFreq: 540, duration: 0.11, type: 'triangle', gain: 0.09, delay: 0.15 });
    } else if (partType === 'screwdriver') {
      [960, 1220, 1480].forEach((freq, idx) => {
        this.playTone({
          freq,
          endFreq: freq * 0.72,
          duration: 0.04,
          type: 'square',
          gain: 0.075,
          delay: idx * 0.05,
        });
      });
    } else {
      this.playNoiseBurst({
        duration: 0.22,
        centerFreq: 2100,
        endFreq: 3400,
        q: 1.8,
        gain: 0.12,
      });
      this.playTone({ freq: 1850, endFreq: 980, duration: 0.14, type: 'sawtooth', gain: 0.035 });
    }
  }

  public playCraftComplete(): void {
    if (this.muted) return;
    this.playNoiseBurst({ duration: 0.07, centerFreq: 1600, q: 2.2, gain: 0.1 });
    const riff = [220, 329.63, 440, 659.25];
    riff.forEach((freq, idx) => {
      this.playTone({
        freq,
        duration: idx === riff.length - 1 ? 0.28 : 0.085,
        type: 'sawtooth',
        gain: 0.09,
        delay: 0.05 + idx * 0.065,
      });
    });
  }

  public startChairsBeat(): void {
    if (this.muted || this.chairsBeatTimer !== null) {
      return;
    }
    this.chairsBeatStep = 0;
    const playStep = () => {
      if (this.muted) {
        this.stopChairsBeat(false);
        return;
      }
      const bassNotes = [110, 110, 146.83, 110, 164.81, 146.83, 130.81, 98];
      const leadNotes = [440, 0, 523.25, 440, 659.25, 0, 587.33, 493.88];
      const step = this.chairsBeatStep % bassNotes.length;
      this.chairsBeatStep += 1;

      this.playTone({
        freq: bassNotes[step],
        endFreq: bassNotes[step] * 0.92,
        duration: 0.14,
        type: 'sawtooth',
        gain: 0.065,
      });

      const lead = leadNotes[step];
      if (lead > 0) {
        this.playTone({
          freq: lead,
          duration: 0.08,
          type: 'square',
          gain: 0.035,
        });
      }

      if (step % 2 === 1) {
        this.playNoiseBurst({
          duration: 0.035,
          centerFreq: 5200,
          q: 2.5,
          gain: 0.035,
        });
      }
    };

    playStep();
    this.chairsBeatTimer = window.setInterval(playStep, 220);
  }

  public stopChairsBeat(abruptStop: boolean): void {
    if (this.chairsBeatTimer !== null) {
      window.clearInterval(this.chairsBeatTimer);
      this.chairsBeatTimer = null;
    }
    if (abruptStop && !this.muted) {
      this.playTone({ freq: 620, endFreq: 85, duration: 0.18, type: 'sawtooth', gain: 0.11 });
      this.playTone({
        freq: 1046.5,
        duration: 0.14,
        type: 'square',
        gain: 0.1,
        delay: 0.04,
      });
    }
  }

  public playChairSit(): void {
    if (this.muted) return;
    this.playTone({ freq: 523.25, endFreq: 1046.5, duration: 0.14, type: 'triangle', gain: 0.11 });
    this.playTone({ freq: 1318.51, duration: 0.12, type: 'sine', gain: 0.08, delay: 0.07 });
  }

  public playKo(): void {
    if (this.muted) return;
    this.playNoiseBurst({ duration: 0.28, centerFreq: 680, endFreq: 140, q: 1.0, gain: 0.15 });
    this.playTone({ freq: 240, endFreq: 46, duration: 0.34, type: 'sawtooth', gain: 0.14 });
    this.playTone({ freq: 160, endFreq: 40, duration: 0.32, type: 'square', gain: 0.12, delay: 0.04 });
  }

  public playClockTick(accent: boolean): void {
    if (this.muted) return;
    this.playNoiseBurst({
      duration: 0.028,
      centerFreq: accent ? 2500 : 1850,
      q: 3.5,
      gain: 0.065,
    });
    this.playTone({
      freq: accent ? 1180 : 880,
      duration: 0.025,
      type: 'triangle',
      gain: 0.055,
    });
  }

  public playClockGlitch(): void {
    if (this.muted) return;
    this.playNoiseBurst({ duration: 0.14, centerFreq: 2200, endFreq: 800, q: 1.4, gain: 0.09 });
    this.playTone({ freq: 1240, endFreq: 380, duration: 0.09, type: 'square', gain: 0.075 });
    this.playTone({ freq: 480, endFreq: 1520, duration: 0.08, type: 'sawtooth', gain: 0.065, delay: 0.06 });
  }

  public playAlarmLock(): void {
    if (this.muted) return;
    this.playTone({ freq: 680, duration: 0.06, type: 'square', gain: 0.09 });
    this.playTone({ freq: 1020, duration: 0.09, type: 'triangle', gain: 0.09, delay: 0.05 });
  }

  public playAlarmRing(): void {
    if (this.muted) return;
    for (let i = 0; i < 8; i += 1) {
      const delay = i * 0.065;
      this.playTone({
        freq: i % 2 === 0 ? 1680 : 2120,
        duration: 0.05,
        type: 'square',
        gain: 0.08,
        delay,
      });
      this.playTone({
        freq: i % 2 === 0 ? 2240 : 1840,
        duration: 0.05,
        type: 'triangle',
        gain: 0.06,
        delay,
      });
    }
  }

  public playGroundhog(): void {
    if (this.muted) return;
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
    notes.forEach((freq, idx) => {
      this.playTone({
        freq,
        duration: idx === notes.length - 1 ? 0.28 : 0.09,
        type: 'triangle',
        gain: 0.1,
        delay: idx * 0.06,
      });
    });
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') {
      return null;
    }
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) {
        return null;
      }
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 1;
      this.masterGain.connect(this.ctx.destination);
    }
    return this.ctx;
  }

  private playTone(opts: {
    freq: number;
    endFreq?: number;
    duration: number;
    type: OscillatorType;
    gain: number;
    delay?: number;
  }): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime + (opts.delay ?? 0);
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();

    osc.type = opts.type;
    osc.frequency.setValueAtTime(opts.freq, now);
    if (opts.endFreq) {
      osc.frequency.exponentialRampToValueAtTime(opts.endFreq, now + opts.duration);
    }

    amp.gain.setValueAtTime(0.0001, now);
    amp.gain.linearRampToValueAtTime(opts.gain, now + 0.01);
    amp.gain.exponentialRampToValueAtTime(0.0001, now + opts.duration);

    osc.connect(amp);
    amp.connect(this.masterGain);

    osc.start(now);
    osc.stop(now + opts.duration + 0.02);
  }

  private playNoiseBurst(opts: {
    duration: number;
    centerFreq: number;
    endFreq?: number;
    q: number;
    gain: number;
    delay?: number;
  }): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * opts.duration));
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }

    const now = ctx.currentTime + (opts.delay ?? 0);
    const source = ctx.createBufferSource();
    source.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(opts.centerFreq, now);
    if (opts.endFreq) {
      filter.frequency.exponentialRampToValueAtTime(opts.endFreq, now + opts.duration);
    }
    filter.Q.value = opts.q;

    const amp = ctx.createGain();
    amp.gain.setValueAtTime(opts.gain, now);
    amp.gain.exponentialRampToValueAtTime(0.0001, now + opts.duration);

    source.connect(filter);
    filter.connect(amp);
    amp.connect(this.masterGain);

    source.start(now);
    source.stop(now + opts.duration + 0.02);
  }
}
