/**
 * sound.js - Procedural sound effects using Web Audio API
 * No external audio files needed.
 */

class SoundManager {
  constructor() {
    this.ctx = null; // AudioContext, created on first user interaction
    this.masterGain = null;
    this.volume = 0.35;

    // Laser drones (looping oscillator nodes, one per source)
    this._playerLaser = null;
    this._enemyLaser = null;

    // Enemy alert siren
    this._alertNode = null;
  }

  /** Lazily create AudioContext (must happen after user gesture). */
  _ensureCtx() {
    if (this.ctx) return true;
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.volume;
      this.masterGain.connect(this.ctx.destination);
      return true;
    } catch {
      return false;
    }
  }

  // ── Laser beam (sustained drone) ───────────────────────────────

  /** Start a continuous laser hum. Returns a handle object. */
  _startLaserDrone() {
    if (!this._ensureCtx()) return null;
    const c = this.ctx;

    // Two detuned sawtooth oscillators for thickness
    const osc1 = c.createOscillator();
    const osc2 = c.createOscillator();
    osc1.type = 'sawtooth';
    osc2.type = 'sawtooth';
    osc1.frequency.value = 90;
    osc2.frequency.value = 93;

    // Low-pass to tame the buzz
    const filter = c.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 600;
    filter.Q.value = 2;

    const gain = c.createGain();
    gain.gain.value = 0;
    // Ramp in
    gain.gain.linearRampToValueAtTime(0.25, c.currentTime + 0.08);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    osc1.start();
    osc2.start();

    return { osc1, osc2, gain, filter };
  }

  _stopLaserDrone(handle) {
    if (!handle) return;
    const t = this.ctx.currentTime;
    handle.gain.gain.cancelScheduledValues(t);
    handle.gain.gain.setValueAtTime(handle.gain.gain.value, t);
    handle.gain.gain.linearRampToValueAtTime(0, t + 0.06);
    handle.osc1.stop(t + 0.1);
    handle.osc2.stop(t + 0.1);
  }

  startPlayerLaser() {
    if (this._playerLaser) return;
    this._playerLaser = this._startLaserDrone();
  }

  stopPlayerLaser() {
    this._stopLaserDrone(this._playerLaser);
    this._playerLaser = null;
  }

  startEnemyLaser() {
    if (this._enemyLaser) return;
    this._enemyLaser = this._startLaserDrone();
    // Slightly different pitch for the enemy
    if (this._enemyLaser) {
      this._enemyLaser.osc1.frequency.value = 110;
      this._enemyLaser.osc2.frequency.value = 114;
      this._enemyLaser.filter.frequency.value = 500;
    }
  }

  stopEnemyLaser() {
    this._stopLaserDrone(this._enemyLaser);
    this._enemyLaser = null;
  }

  // ── Brick destruction ──────────────────────────────────────────

  playBrickBreak() {
    if (!this._ensureCtx()) return;
    const c = this.ctx;
    const t = c.currentTime;

    // Noise burst for crunch
    const bufLen = c.sampleRate * 0.12;
    const buf = c.createBuffer(1, bufLen, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufLen, 2);
    }
    const noise = c.createBufferSource();
    noise.buffer = buf;

    const noiseFilter = c.createBiquadFilter();
    noiseFilter.type = 'bandpass';
    noiseFilter.frequency.value = 800;
    noiseFilter.Q.value = 1;

    const noiseGain = c.createGain();
    noiseGain.gain.setValueAtTime(0.5, t);
    noiseGain.gain.exponentialRampToValueAtTime(0.01, t + 0.12);

    noise.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(this.masterGain);
    noise.start(t);
    noise.stop(t + 0.15);

    // Low thud
    const osc = c.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(150, t);
    osc.frequency.exponentialRampToValueAtTime(40, t + 0.1);

    const oscGain = c.createGain();
    oscGain.gain.setValueAtTime(0.4, t);
    oscGain.gain.exponentialRampToValueAtTime(0.01, t + 0.12);

    osc.connect(oscGain);
    oscGain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.15);
  }

  // ── Brick crack ────────────────────────────────────────────────

  playBrickCrack() {
    if (!this._ensureCtx()) return;
    const c = this.ctx;
    const t = c.currentTime;

    const bufLen = c.sampleRate * 0.06;
    const buf = c.createBuffer(1, bufLen, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufLen, 3);
    }
    const noise = c.createBufferSource();
    noise.buffer = buf;

    const filter = c.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 2000;

    const gain = c.createGain();
    gain.gain.setValueAtTime(0.2, t);
    gain.gain.exponentialRampToValueAtTime(0.01, t + 0.06);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    noise.start(t);
    noise.stop(t + 0.08);
  }

  // ── Enemy alert (preparation siren) ────────────────────────────

  startAlert(distFactor = 1.0) {
    if (!this._ensureCtx()) return;
    const c = this.ctx;
    const targetGain = 0.12 * distFactor;
    if (this._alertNode) {
      // Just update volume directly — no scheduled API to avoid per-frame clicks
      this._alertNode.gain.gain.value = targetGain;
      return;
    }

    const osc = c.createOscillator();
    osc.type = 'square';
    osc.frequency.value = 440;

    // LFO to modulate frequency for siren effect
    const lfo = c.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 4; // 4 Hz wobble
    const lfoGain = c.createGain();
    lfoGain.gain.value = 120; // ±120 Hz swing
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    const filter = c.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1200;

    const gain = c.createGain();
    gain.gain.value = targetGain;

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    osc.start();
    lfo.start();

    this._alertNode = { osc, lfo, lfoGain, gain, filter };
  }

  stopAlert() {
    if (!this._alertNode) return;
    const t = this.ctx.currentTime;
    this._alertNode.gain.gain.cancelScheduledValues(t);
    this._alertNode.gain.gain.setValueAtTime(this._alertNode.gain.gain.value, t);
    this._alertNode.gain.gain.linearRampToValueAtTime(0, t + 0.1);
    this._alertNode.osc.stop(t + 0.15);
    this._alertNode.lfo.stop(t + 0.15);
    this._alertNode = null;
  }

  // ── Footstep ───────────────────────────────────────────────────

  playStep() {
    if (!this._ensureCtx()) return;
    const c = this.ctx;
    const t = c.currentTime;

    const osc = c.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(300 + Math.random() * 80, t);
    osc.frequency.exponentialRampToValueAtTime(120, t + 0.05);

    const gain = c.createGain();
    gain.gain.setValueAtTime(0.08, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.06);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.07);
  }

  // ── Death explosion ────────────────────────────────────────────

  playExplosion() {
    if (!this._ensureCtx()) return;
    const c = this.ctx;
    const t = c.currentTime;

    // Big noise burst
    const bufLen = c.sampleRate * 0.5;
    const buf = c.createBuffer(1, bufLen, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufLen, 1.5);
    }
    const noise = c.createBufferSource();
    noise.buffer = buf;

    const noiseFilter = c.createBiquadFilter();
    noiseFilter.type = 'lowpass';
    noiseFilter.frequency.setValueAtTime(2000, t);
    noiseFilter.frequency.exponentialRampToValueAtTime(200, t + 0.4);

    const noiseGain = c.createGain();
    noiseGain.gain.setValueAtTime(0.7, t);
    noiseGain.gain.exponentialRampToValueAtTime(0.01, t + 0.5);

    noise.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(this.masterGain);
    noise.start(t);
    noise.stop(t + 0.55);

    // Deep boom
    const osc = c.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(80, t);
    osc.frequency.exponentialRampToValueAtTime(20, t + 0.3);

    const oscGain = c.createGain();
    oscGain.gain.setValueAtTime(0.6, t);
    oscGain.gain.exponentialRampToValueAtTime(0.01, t + 0.35);

    osc.connect(oscGain);
    oscGain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.4);
  }

  // ── Rock crack / break ─────────────────────────────────────────

  playRockCrack() {
    if (!this._ensureCtx()) return;
    const c = this.ctx;
    const t = c.currentTime;
    // Short stony click
    const bufLen = Math.floor(c.sampleRate * 0.05);
    const buf  = c.createBuffer(1, bufLen, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufLen, 4);
    }
    const src = c.createBufferSource();
    src.buffer = buf;
    const filt = c.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.value = 1800;
    filt.Q.value = 0.8;
    const gain = c.createGain();
    gain.gain.setValueAtTime(0.18, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    src.connect(filt); filt.connect(gain); gain.connect(this.masterGain);
    src.start(t); src.stop(t + 0.06);
  }

  playRockBreak() {
    if (!this._ensureCtx()) return;
    const c = this.ctx;
    const t = c.currentTime;
    // Heavier stone-shattering burst
    const bufLen = Math.floor(c.sampleRate * 0.18);
    const buf  = c.createBuffer(1, bufLen, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufLen, 1.8);
    }
    const src = c.createBufferSource();
    src.buffer = buf;
    const filt = c.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.value = 1200;
    const gain = c.createGain();
    gain.gain.setValueAtTime(0.4, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    const osc = c.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(120, t);
    osc.frequency.exponentialRampToValueAtTime(35, t + 0.12);
    const og = c.createGain();
    og.gain.setValueAtTime(0.3, t);
    og.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    src.connect(filt); filt.connect(gain); gain.connect(this.masterGain);
    osc.connect(og); og.connect(this.masterGain);
    src.start(t); src.stop(t + 0.2);
    osc.start(t); osc.stop(t + 0.15);
  }

  // ── Tree burn / break ──────────────────────────────────────────

  playTreeBurn() {
    if (!this._ensureCtx()) return;
    const c = this.ctx;
    const t = c.currentTime;
    // Soft crackle
    const bufLen = Math.floor(c.sampleRate * 0.08);
    const buf  = c.createBuffer(1, bufLen, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufLen, 2);
    }
    const src = c.createBufferSource();
    src.buffer = buf;
    const filt = c.createBiquadFilter();
    filt.type = 'highpass';
    filt.frequency.value = 1500;
    const gain = c.createGain();
    gain.gain.setValueAtTime(0.1, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    src.connect(filt); filt.connect(gain); gain.connect(this.masterGain);
    src.start(t); src.stop(t + 0.09);
  }

  playTreeBreak() {
    if (!this._ensureCtx()) return;
    const c = this.ctx;
    const t = c.currentTime;
    // Woody crack + snap
    const bufLen = Math.floor(c.sampleRate * 0.14);
    const buf  = c.createBuffer(1, bufLen, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufLen, 2.5);
    }
    const src = c.createBufferSource();
    src.buffer = buf;
    const filt = c.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.value = 600;
    filt.Q.value = 1.2;
    const gain = c.createGain();
    gain.gain.setValueAtTime(0.3, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    src.connect(filt); filt.connect(gain); gain.connect(this.masterGain);
    src.start(t); src.stop(t + 0.16);
  }
}

// Global singleton
const Sound = new SoundManager();
