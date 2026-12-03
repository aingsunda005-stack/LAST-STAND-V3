class SoundController {
  private ctx: AudioContext | null = null;
  public muted = false;
  public masterVolume = 0.85;
  public musicVolume = 0.55;
  public sfxVolume = 0.85;

  private musicInterval: number | null = null;
  private musicActive = false;
  private musicStep = 0;

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public applyVolumes(master: number, music: number, sfx: number): void {
    this.masterVolume = Math.max(0, Math.min(1, master));
    this.musicVolume = Math.max(0, Math.min(1, music));
    this.sfxVolume = Math.max(0, Math.min(1, sfx));
  }

  public playTone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    gain = 0.08,
    isMusic = false,
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const volScale = this.masterVolume * (isMusic ? this.musicVolume : this.sfxVolume);
    const effectiveGain = gain * volScale;
    if (effectiveGain <= 0.0005) return;

    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    amp.gain.setValueAtTime(effectiveGain, ctx.currentTime);
    amp.gain.exponentialRampToValueAtTime(0.0008, ctx.currentTime + duration);

    osc.connect(amp);
    amp.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
  }

  public startLobbyMusic(): void {
    if (this.musicActive) return;
    this.musicActive = true;
    const bassNotes = [110, 110, 130.81, 146.83, 110, 110, 98.0, 123.47];
    const padNotes = [220, 261.63, 293.66, 329.63];

    this.musicInterval = window.setInterval(() => {
      if (!this.musicActive || this.muted || this.musicVolume <= 0.01) return;
      if (!this.ctx || this.ctx.state !== 'running') return;
      const b = bassNotes[this.musicStep % bassNotes.length];
      this.playTone(b, 0.42, 'triangle', 0.032, true);
      if (this.musicStep % 2 === 0) {
        const p = padNotes[(this.musicStep / 2) % padNotes.length];
        this.playTone(p, 0.85, 'sine', 0.022, true);
      }
      this.musicStep += 1;
    }, 520);
  }

  public stopLobbyMusic(): void {
    this.musicActive = false;
    if (this.musicInterval !== null) {
      window.clearInterval(this.musicInterval);
      this.musicInterval = null;
    }
  }

  public unlockAudio(): void {
    this.ensureContext();
  }

  public playClick(): void {
    this.playTone(540, 0.05, 'triangle', 0.045);
  }

  public playPurchase(): void {
    this.playTone(523.25, 0.09, 'triangle', 0.07);
    setTimeout(() => this.playTone(659.25, 0.09, 'triangle', 0.07), 70);
    setTimeout(() => this.playTone(783.99, 0.16, 'triangle', 0.08), 140);
  }

  public playEmoteChime(): void {
    this.playTone(440, 0.1, 'sine', 0.06);
    setTimeout(() => this.playTone(587.33, 0.14, 'triangle', 0.065), 80);
  }

  public playJump(): void {
    this.playTone(320, 0.14, 'triangle', 0.1);
    setTimeout(() => this.playTone(210, 0.22, 'sine', 0.08), 55);
  }

  public playParachuteOpen(): void {
    this.playTone(180, 0.09, 'sawtooth', 0.06);
    setTimeout(() => this.playTone(440, 0.18, 'triangle', 0.09), 60);
  }

  public playLand(): void {
    this.playTone(115, 0.16, 'triangle', 0.11);
  }

  public playZoneWarning(): void {
    this.playTone(620, 0.12, 'square', 0.04);
    setTimeout(() => this.playTone(760, 0.16, 'square', 0.04), 140);
  }

  public playWinnerFanfare(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      setTimeout(() => this.playTone(n, 0.24, 'triangle', 0.09), idx * 110);
    });
  }

  public playGunshot(heavy = false): void {
    this.playTone(heavy ? 110 : 175, heavy ? 0.14 : 0.08, 'sawtooth', heavy ? 0.11 : 0.075);
    setTimeout(() => this.playTone(heavy ? 68 : 95, 0.07, 'square', 0.05), 18);
  }

  public playReload(): void {
    this.playTone(280, 0.06, 'triangle', 0.05);
    setTimeout(() => this.playTone(420, 0.07, 'triangle', 0.06), 120);
  }

  public playHitmarker(): void {
    this.playTone(980, 0.045, 'triangle', 0.06);
  }
}

export const audioFx = new SoundController();
