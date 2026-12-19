// RICOCORE — procedural audio. Every sound is synthesized with Web Audio; no samples are shipped.
import { PENTATONIC } from './data.js';

const midi = (note) => 440 * Math.pow(2, (note - 69) / 12);
const D2 = 38, F2 = 41, G2 = 43, A2 = 45, C3 = 48, D3 = 50;

export class AudioEngine {
  constructor(profile = {}) {
    this.ctx = null;
    this.master = null;
    this.sfxBus = null;
    this.musicBus = null;
    this.noiseBuffer = null;
    this.sfxOn = profile.sfx !== false;
    this.musicOn = profile.music !== false;
    this.musicTimer = null;
    this.musicStep = 0;
    this.intensity = 0;
    this._hitGate = 0;
    this._nextNoteTime = 0;
    this._started = false;
    this.stepDur = 60 / 104 / 4;
    // 4 bars: Dm, Dm, F, G — roots as MIDI notes.
    this.roots = [D2, D2, F2, G2];
  }

  ensure() {
    if (this.ctx) return true;
    try {
      const C = window.AudioContext || window.webkitAudioContext;
      if (!C) return false;
      const ctx = new C();
      this.ctx = ctx;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.knee.value = 20;
      comp.ratio.value = 5;
      comp.attack.value = 0.004;
      comp.release.value = 0.18;
      this.master = ctx.createGain();
      this.master.gain.value = 0.72;
      this.sfxBus = ctx.createGain();
      this.sfxBus.gain.value = this.sfxOn ? 0.85 : 0;
      this.musicBus = ctx.createGain();
      this.musicBus.gain.value = this.musicOn ? 0.3 : 0;
      this.sfxBus.connect(this.master);
      this.musicBus.connect(this.master);
      this.master.connect(comp);
      comp.connect(ctx.destination);
      // 1 second of white noise, reused for clicks, hats, and explosions.
      const len = ctx.sampleRate;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuffer = buf;
      return true;
    } catch (_) {
      this.ctx = null;
      return false;
    }
  }

  /** Call from a real user gesture. Creates/resumes the context and starts the music scheduler. */
  unlock() {
    if (!this.ensure()) return;
    const ctx = this.ctx;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    if (this.musicOn && !this.musicTimer) this.startMusic();
  }

  setSfx(on) {
    this.sfxOn = !!on;
    if (this.sfxBus && this.ctx) {
      this.sfxBus.gain.setTargetAtTime(this.sfxOn ? 0.85 : 0, this.ctx.currentTime, 0.02);
    }
  }

  setMusic(on) {
    this.musicOn = !!on;
    if (this.musicBus && this.ctx) {
      this.musicBus.gain.setTargetAtTime(this.musicOn ? 0.3 : 0, this.ctx.currentTime, 0.05);
    }
    if (this.musicOn) {
      if (this.ctx && this.ctx.state === 'running') this.startMusic();
    } else {
      this.stopMusic();
    }
  }

  setIntensity(level) {
    this.intensity = Math.max(0, Math.min(2, level));
  }

  startMusic() {
    if (!this.ctx || !this.musicOn) return;
    if (this.musicTimer) return;
    if (this.ctx.state !== 'running') {
      // Resume is async; try again shortly if the gesture has not finished yet.
      this.ctx.resume().then(() => {
        if (this.musicOn && !this.musicTimer) this.startMusic();
      }).catch(() => {});
      return;
    }
    this._nextNoteTime = this.ctx.currentTime + 0.08;
    this.musicTimer = setInterval(() => this._schedule(), 45);
  }

  stopMusic() {
    if (this.musicTimer) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  suspend() {
    this.stopMusic();
    if (this.ctx && this.ctx.state === 'running') this.ctx.suspend().catch(() => {});
  }

  resume() {
    if (!this.ctx) return;
    this.ctx.resume().then(() => {
      if (this.musicOn) this.startMusic();
    }).catch(() => {});
  }

  _schedule() {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const horizon = ctx.currentTime + 0.17;
    let guard = 0;
    while (this._nextNoteTime < horizon && guard < 12) {
      this._scheduleStep(this.musicStep, this._nextNoteTime - ctx.currentTime);
      this.musicStep = (this.musicStep + 1) % 64;
      this._nextNoteTime += this.stepDur;
      guard += 1;
    }
  }

  _scheduleStep(step, when) {
    const bar = Math.floor(step / 16);
    const s = step % 16;
    const root = this.roots[bar];
    const intensity = this.intensity;
    const bus = 'music';

    // --- drums ---
    if (intensity >= 1) {
      if (s === 0 || s === 4 || s === 8 || s === 12) this._kick(when, 0.42);
      if (s === 4 || s === 12) this._noise({ when, dur: 0.12, gain: 0.075, freq: 1600, type: 'bandpass', q: 0.8, bus });
      if (s % 2 === 0) this._noise({ when, dur: 0.028, gain: 0.028, freq: 7200, type: 'highpass', bus });
      if (intensity >= 2 && s % 2 === 1) this._noise({ when, dur: 0.022, gain: 0.02, freq: 8200, type: 'highpass', bus });
      if (intensity >= 2 && s === 14) this._kick(when, 0.2);
    } else {
      // Menu: a soft heartbeat once per bar.
      if (s === 0) this._kick(when, 0.2);
    }

    // --- bass ---
    const bassHits = intensity === 0 ? [0, 8] : [0, 2, 3, 6, 8, 10, 11, 14];
    const bassOffsets = [0, 0, 0, 12, 0, 0, 7, 12];
    const bi = bassHits.indexOf(s);
    if (bi >= 0) {
      const note = root + bassOffsets[bi % bassOffsets.length] + (bar === 3 ? 0 : 0);
      this._tone({
        when, freq: midi(note), type: 'sawtooth', dur: intensity === 0 ? 0.42 : 0.18,
        gain: intensity === 0 ? 0.07 : 0.105, bus, filter: { type: 'lowpass', freq: 420, q: 0.8 },
        attack: 0.008,
      });
    }

    // --- arpeggio / pluck ---
    const chord = [0, 3, 7, 10, 12, 15, 10, 7]; // minor 7 colour
    if (intensity === 0) {
      if (s % 4 === 0) {
        const note = root + 24 + chord[(s / 4 + bar * 2) % chord.length];
        this._tone({ when, freq: midi(note), type: 'triangle', dur: 0.38, gain: 0.038, bus, attack: 0.02 });
      }
    } else {
      const every = intensity >= 2 ? 1 : 2;
      if (s % every === 0) {
        const idx = (s / every + bar * 3) % chord.length;
        const note = root + 24 + chord[idx];
        this._tone({
          when, freq: midi(note), type: 'triangle', dur: intensity >= 2 ? 0.13 : 0.2,
          gain: intensity >= 2 ? 0.045 : 0.034, bus, filter: { type: 'lowpass', freq: intensity >= 2 ? 2400 : 1400, q: 0.6 },
          attack: 0.004,
        });
        if (intensity >= 2) {
          this._tone({
            when, freq: midi(note + 12), type: 'square', dur: 0.07, gain: 0.012,
            bus, filter: { type: 'lowpass', freq: 2600, q: 0.5 }, attack: 0.003,
          });
        }
      }
    }
  }

  _kick(when, gain = 0.4) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t0 = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(135, t0);
    osc.frequency.exponentialRampToValueAtTime(46, t0 + 0.13);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.2);
    osc.connect(g).connect(this.musicBus);
    osc.start(t0);
    osc.stop(t0 + 0.24);
  }

  _noise({ when = 0, dur = 0.1, gain = 0.08, freq = 1200, freqTo = null, type = 'highpass', q = 0.7, bus = 'sfx' } = {}) {
    const ctx = this.ctx;
    if (!ctx || !this.noiseBuffer) return;
    const t0 = ctx.currentTime + when;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(freq, t0);
    if (freqTo) filter.frequency.exponentialRampToValueAtTime(Math.max(20, freqTo), t0 + dur);
    filter.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + Math.min(0.015, dur * 0.3));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter).connect(g).connect(bus === 'music' ? this.musicBus : this.sfxBus);
    src.start(t0, Math.random() * 0.5);
    src.stop(t0 + dur + 0.03);
  }

  _tone({
    when = 0, freq = 440, to = null, type = 'sine', dur = 0.1, gain = 0.06,
    bus = 'sfx', filter = null, attack = 0.008,
  } = {}) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t0 = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), t0);
    if (to && to !== freq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + Math.min(attack, dur * 0.4));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    let node = osc;
    if (filter) {
      const f = ctx.createBiquadFilter();
      f.type = filter.type || 'lowpass';
      f.frequency.setValueAtTime(filter.freq || 1000, t0);
      if (filter.freqTo) f.frequency.exponentialRampToValueAtTime(filter.freqTo, t0 + dur);
      f.Q.value = filter.q || 0.7;
      node.connect(f);
      node = f;
    }
    node.connect(g).connect(bus === 'music' ? this.musicBus : this.sfxBus);
    osc.start(t0);
    osc.stop(t0 + dur + 0.04);
  }

  /** Play a sound effect. Safe to call before unlock (it just does nothing). */
  sfx(name, data = {}) {
    if (!this.ctx || !this.sfxOn) return;
    if (this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const noteAt = (combo = 0, octave = 0) => {
      const idx = Math.min(PENTATONIC.length - 1, Math.max(0, combo));
      return 196 * Math.pow(2, (PENTATONIC[idx] + octave * 12) / 12);
    };
    switch (name) {
      case 'hit': {
        if (now - this._hitGate < 0.014) return;
        this._hitGate = now;
        const f = noteAt(data.combo, data.overdrive ? 1 : 0);
        this._tone({ freq: f, type: 'triangle', dur: 0.075, gain: 0.055 });
        this._tone({ freq: f * 2, type: 'sine', dur: 0.045, gain: 0.02 });
        break;
      }
      case 'armor': {
        if (now - this._hitGate < 0.018) return;
        this._hitGate = now;
        this._tone({ freq: 140, to: 80, type: 'square', dur: 0.07, gain: 0.055, filter: { type: 'lowpass', freq: 900 } });
        this._noise({ dur: 0.04, gain: 0.04, freq: 2600, type: 'bandpass', q: 1.2 });
        break;
      }
      case 'destroy': {
        const f = noteAt(data.combo, data.overdrive ? 1 : 0);
        this._tone({ freq: f, to: f * 1.5, type: 'sine', dur: 0.13, gain: 0.07 });
        this._tone({ freq: f * 2, type: 'triangle', dur: 0.09, gain: 0.03, when: 0.015 });
        this._noise({ dur: 0.045, gain: 0.035, freq: 5200, type: 'highpass' });
        break;
      }
      case 'paddle':
        this._tone({ freq: 155, to: 86, type: 'sine', dur: 0.075, gain: 0.11 });
        this._tone({ freq: 620, to: 380, type: 'triangle', dur: 0.035, gain: 0.028 });
        break;
      case 'wall':
        this._tone({ freq: 380, to: 300, type: 'triangle', dur: 0.025, gain: 0.022 });
        break;
      case 'crit':
        this._tone({ freq: 1320, to: 1760, type: 'square', dur: 0.08, gain: 0.045, filter: { type: 'lowpass', freq: 3000 } });
        break;
      case 'launch':
        this._noise({ dur: 0.2, gain: 0.065, freq: 380, freqTo: 2600, type: 'bandpass', q: 1.2 });
        this._tone({ freq: 220, to: 640, type: 'triangle', dur: 0.16, gain: 0.045 });
        break;
      case 'shard':
        this._tone({ freq: 1046, type: 'sine', dur: 0.12, gain: 0.055 });
        this._tone({ freq: 1568, type: 'sine', dur: 0.16, gain: 0.045, when: 0.055 });
        this._tone({ freq: 2093, type: 'triangle', dur: 0.1, gain: 0.018, when: 0.1 });
        break;
      case 'shardlost':
        this._tone({ freq: 330, to: 180, type: 'sine', dur: 0.16, gain: 0.03 });
        break;
      case 'damage':
        this._tone({ freq: 130, to: 36, type: 'sawtooth', dur: 0.38, gain: 0.15, filter: { type: 'lowpass', freq: 500, freqTo: 120 } });
        this._noise({ dur: 0.3, gain: 0.12, freq: 600, freqTo: 120, type: 'lowpass' });
        break;
      case 'shield':
        this._tone({ freq: 660, to: 1320, type: 'sine', dur: 0.2, gain: 0.08 });
        this._tone({ freq: 990, type: 'triangle', dur: 0.25, gain: 0.045, when: 0.04 });
        this._noise({ dur: 0.12, gain: 0.035, freq: 4200, type: 'bandpass', q: 2 });
        break;
      case 'deflect':
        this._tone({ freq: 260, to: 160, type: 'triangle', dur: 0.08, gain: 0.035 });
        break;
      case 'odready':
        this._tone({ freq: 659, type: 'sine', dur: 0.16, gain: 0.065 });
        this._tone({ freq: 988, type: 'sine', dur: 0.22, gain: 0.06, when: 0.085 });
        this._tone({ freq: 1319, type: 'triangle', dur: 0.25, gain: 0.028, when: 0.17 });
        break;
      case 'overdrive':
        this._tone({ freq: 150, to: 1150, type: 'sawtooth', dur: 0.5, gain: 0.075, filter: { type: 'lowpass', freq: 500, freqTo: 4200, q: 2 } });
        this._noise({ dur: 0.55, gain: 0.085, freq: 300, freqTo: 5200, type: 'bandpass', q: 1.1 });
        [0, 1, 2, 3].forEach((i) => {
          this._tone({ freq: midi(62 + [0, 7, 12, 15][i]), type: 'triangle', dur: 0.3, gain: 0.055, when: 0.28 + i * 0.055 });
        });
        break;
      case 'overdriveend':
        this._tone({ freq: 620, to: 170, type: 'sine', dur: 0.3, gain: 0.055 });
        this._noise({ dur: 0.25, gain: 0.04, freq: 2800, freqTo: 300, type: 'bandpass' });
        break;
      case 'explosion':
        this._noise({ dur: 0.36, gain: 0.2, freq: 700, freqTo: 90, type: 'lowpass' });
        this._tone({ freq: 105, to: 34, type: 'sine', dur: 0.32, gain: 0.19 });
        break;
      case 'hazarddestroyed':
        this._noise({ dur: 0.09, gain: 0.07, freq: 1600, freqTo: 400, type: 'bandpass', q: 1.2 });
        this._tone({ freq: 720, to: 300, type: 'square', dur: 0.1, gain: 0.04, filter: { type: 'lowpass', freq: 1800 } });
        break;
      case 'bossfire':
        this._tone({ freq: 190, to: 95, type: 'sawtooth', dur: 0.22, gain: 0.055, filter: { type: 'lowpass', freq: 700 } });
        break;
      case 'bossdefeated':
        this._noise({ dur: 0.7, gain: 0.22, freq: 1200, freqTo: 60, type: 'lowpass' });
        this._tone({ freq: 95, to: 28, type: 'sine', dur: 0.65, gain: 0.24 });
        [0, 7, 12, 19, 24].forEach((semi, i) => {
          this._tone({ freq: midi(62 + semi), type: 'triangle', dur: 0.35, gain: 0.065, when: 0.18 + i * 0.07 });
        });
        break;
      case 'levelclear':
        [62, 65, 69, 74, 77, 81].forEach((n, i) => {
          this._tone({ freq: midi(n), type: 'triangle', dur: 0.34, gain: 0.065, when: i * 0.065 });
          this._tone({ freq: midi(n + 12), type: 'sine', dur: 0.22, gain: 0.022, when: i * 0.065 });
        });
        break;
      case 'gameover':
        [57, 53, 50, 45].forEach((n, i) => {
          this._tone({ freq: midi(n), type: 'sawtooth', dur: 0.42, gain: 0.06, when: i * 0.2, filter: { type: 'lowpass', freq: 800, freqTo: 300 } });
          this._tone({ freq: midi(n - 12), type: 'sine', dur: 0.5, gain: 0.09, when: i * 0.2 });
        });
        this._noise({ dur: 0.6, gain: 0.07, freq: 400, freqTo: 80, type: 'lowpass', when: 0.1 });
        break;
      case 'revive':
        this._tone({ freq: 110, to: 880, type: 'sawtooth', dur: 0.55, gain: 0.08, filter: { type: 'lowpass', freq: 400, freqTo: 3600, q: 1.5 } });
        [62, 69, 74, 78].forEach((n, i) => this._tone({ freq: midi(n), type: 'triangle', dur: 0.42, gain: 0.06, when: 0.42 + i * 0.06 }));
        this._noise({ dur: 0.4, gain: 0.07, freq: 500, freqTo: 5000, type: 'bandpass' });
        break;
      case 'tesla':
        this._tone({ freq: 1800, to: 420, type: 'square', dur: 0.075, gain: 0.032, filter: { type: 'highpass', freq: 500 } });
        this._noise({ dur: 0.06, gain: 0.035, freq: 3600, type: 'highpass' });
        break;
      case 'upgrade':
        [0, 4, 7, 12].forEach((semi, i) => {
          this._tone({ freq: midi(64 + semi), type: 'triangle', dur: 0.24, gain: 0.06, when: i * 0.055 });
        });
        break;
      case 'ui':
        this._tone({ freq: 660, to: 880, type: 'sine', dur: 0.055, gain: 0.045 });
        break;
      case 'back':
        this._tone({ freq: 560, to: 380, type: 'sine', dur: 0.07, gain: 0.04 });
        break;
      case 'card':
        [0, 7, 12].forEach((semi, i) => {
          this._tone({ freq: midi(66 + semi), type: 'triangle', dur: 0.2, gain: 0.05, when: i * 0.04 });
        });
        break;
      case 'buy':
        [0, 4, 7, 12, 16].forEach((semi, i) => {
          this._tone({ freq: midi(67 + semi), type: 'sine', dur: 0.3, gain: 0.06, when: i * 0.055 });
        });
        break;
      case 'error':
        this._tone({ freq: 160, to: 120, type: 'square', dur: 0.13, gain: 0.045, filter: { type: 'lowpass', freq: 700 } });
        break;
      case 'start':
        this._tone({ freq: 110, to: 660, type: 'sawtooth', dur: 0.42, gain: 0.075, filter: { type: 'lowpass', freq: 350, freqTo: 2800, q: 1.4 } });
        this._noise({ dur: 0.45, gain: 0.075, freq: 250, freqTo: 4200, type: 'bandpass' });
        [0, 7, 12, 19].forEach((semi, i) => this._tone({ freq: midi(62 + semi), type: 'triangle', dur: 0.3, gain: 0.06, when: 0.24 + i * 0.06 }));
        break;
      default:
        break;
    }
  }
}
