/**
 * Synthesised forest ambience: wind that follows the visual gusts, a leafy rustle when the
 * cursor brushes through the canopy, and the odd distant bird. No audio files needed.
 */
export class ForestAmbience {
  private ac: AudioContext | null = null;
  private master!: GainNode;
  private windGain!: GainNode;
  private windFilter!: BiquadFilterNode;
  private rustleGain!: GainNode;
  private birdTimer: ReturnType<typeof setTimeout> | null = null;
  private on = false;

  async start() {
    if (!this.ac) this.init();
    const ac = this.ac!;
    if (ac.state === "suspended") await ac.resume();
    this.on = true;
    this.master.gain.setTargetAtTime(0.9, ac.currentTime, 0.8);
    this.scheduleBird();
  }

  stop() {
    if (!this.ac) return;
    this.on = false;
    this.master.gain.setTargetAtTime(0, this.ac.currentTime, 0.3);
    if (this.birdTimer) clearTimeout(this.birdTimer);
  }

  dispose() {
    this.stop();
    this.ac?.close();
    this.ac = null;
  }

  update(wind: number, rustle: number) {
    if (!this.ac || !this.on) return;
    const now = this.ac.currentTime;
    this.windGain.gain.setTargetAtTime(0.05 + wind * 0.22, now, 0.6);
    this.windFilter.frequency.setTargetAtTime(260 + wind * 520, now, 0.8);
    this.rustleGain.gain.setTargetAtTime(0.012 * wind + rustle * 0.26, now, 0.08);
  }

  private init() {
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ac = (this.ac = new Ctor());
    this.master = ac.createGain();
    this.master.gain.value = 0;
    this.master.connect(ac.destination);

    // pink-ish noise
    const len = ac.sampleRate * 4;
    const buf = ac.createBuffer(2, len, ac.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + w * 0.029591;
        b1 = 0.985 * b1 + w * 0.032534;
        b2 = 0.95 * b2 + w * 0.048056;
        d[i] = (b0 + b1 + b2 + w * 0.05) * 0.8;
      }
    }
    const noise = () => {
      const src = ac.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.start(0, Math.random() * 4);
      return src;
    };

    this.windFilter = ac.createBiquadFilter();
    this.windFilter.type = "bandpass";
    this.windFilter.frequency.value = 400;
    this.windFilter.Q.value = 0.6;
    this.windGain = ac.createGain();
    this.windGain.gain.value = 0;
    noise().connect(this.windFilter).connect(this.windGain).connect(this.master);

    const hp = ac.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 2200;
    const peak = ac.createBiquadFilter();
    peak.type = "peaking";
    peak.frequency.value = 5200;
    peak.gain.value = 6;
    this.rustleGain = ac.createGain();
    this.rustleGain.gain.value = 0;
    noise().connect(hp).connect(peak).connect(this.rustleGain).connect(this.master);
  }

  private scheduleBird() {
    if (this.birdTimer) clearTimeout(this.birdTimer);
    this.birdTimer = setTimeout(() => {
      if (!this.on) return;
      this.chirp();
      this.scheduleBird();
    }, 6000 + Math.random() * 14000);
  }

  private chirp() {
    const ac = this.ac;
    if (!ac) return;
    const pan = ac.createStereoPanner();
    pan.pan.value = Math.random() * 1.6 - 0.8;
    const out = ac.createGain();
    out.gain.value = 0.035 + Math.random() * 0.03;
    const lp = ac.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 6000;
    out.connect(lp).connect(pan).connect(this.master);
    const notes = 2 + Math.floor(Math.random() * 4);
    const base = 2600 + Math.random() * 1600;
    let t = ac.currentTime + 0.05;
    for (let i = 0; i < notes; i++) {
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.type = "sine";
      const dur = 0.06 + Math.random() * 0.09;
      const f0 = base * (0.85 + Math.random() * 0.3);
      o.frequency.setValueAtTime(f0, t);
      o.frequency.exponentialRampToValueAtTime(f0 * (Math.random() < 0.5 ? 1.35 : 0.7), t + dur);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(1, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g).connect(out);
      o.start(t);
      o.stop(t + dur + 0.02);
      t += dur + 0.04 + Math.random() * 0.08;
    }
  }
}
