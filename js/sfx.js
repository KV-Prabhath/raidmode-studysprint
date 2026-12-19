// Procedural Web Audio API sound effects engine for RAIDMODE.
// Zero external audio assets, zero network calls, graceful no-op when AudioContext is blocked/unavailable.

const SOUND_KEY = 'raidmode:v1:soundEnabled';

let sharedCtx = null;
let masterGain = null;
let compressor = null;
let introBus = null;
let noiseBuffer = null;
let jetNoiseBuffer = null;
let memorySoundEnabled = readInitialSoundPref();
const listeners = new Set();
const lastPlayedAt = new Map();

function readInitialSoundPref() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return true;
    return window.localStorage.getItem(SOUND_KEY) !== '0';
  } catch {
    return true;
  }
}

export function isSoundEnabled() {
  return memorySoundEnabled;
}

export function setSoundEnabled(next, { silent = false } = {}) {
  const val = Boolean(next);
  memorySoundEnabled = val;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(SOUND_KEY, val ? '1' : '0');
    }
  } catch {
    // Ignore storage failures cleanly in restricted browsing modes
  }
  if (!val) {
    stopIntroAudio();
    stopAmbientFocus();
  }
  for (const fn of listeners) {
    try {
      fn(val);
    } catch {
      // Ignore subscriber errors
    }
  }
  if (!silent && val) {
    unlockAudio().then((running) => {
      if (running && memorySoundEnabled) playToggle(true);
    });
  }
  return val;
}

export function toggleSoundEnabled() {
  return setSoundEnabled(!memorySoundEnabled);
}

export function subscribeSoundChange(fn) {
  if (typeof fn !== 'function') return () => {};
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function getContext({ allowResume = false } = {}) {
  if (typeof window === 'undefined') return null;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;

  if (!sharedCtx) {
    try {
      sharedCtx = new AudioCtx();
      compressor = sharedCtx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-16, sharedCtx.currentTime);
      compressor.knee.setValueAtTime(18, sharedCtx.currentTime);
      compressor.ratio.setValueAtTime(6, sharedCtx.currentTime);
      compressor.attack.setValueAtTime(0.004, sharedCtx.currentTime);
      compressor.release.setValueAtTime(0.14, sharedCtx.currentTime);

      masterGain = sharedCtx.createGain();
      masterGain.gain.setValueAtTime(0.62, sharedCtx.currentTime);

      introBus = sharedCtx.createGain();
      introBus.gain.setValueAtTime(1, sharedCtx.currentTime);
      introBus.connect(compressor);

      compressor.connect(masterGain);
      masterGain.connect(sharedCtx.destination);
    } catch {
      sharedCtx = null;
      return null;
    }
  }

  if (sharedCtx.state === 'suspended' && (allowResume || (typeof navigator !== 'undefined' && navigator.userActivation?.isActive))) {
    sharedCtx.resume().catch(() => {});
  }
  return sharedCtx;
}

export function isAudioRunning() {
  return Boolean(sharedCtx && sharedCtx.state === 'running');
}

export function unlockAudio() {
  if (!memorySoundEnabled) return Promise.resolve(false);
  const ctx = getContext({ allowResume: true });
  if (!ctx) return Promise.resolve(false);
  if (ctx.state === 'running') return Promise.resolve(true);
  try {
    // Prime mobile Safari / iOS audio hardware synchronously within the user gesture
    const prime = ctx.createBuffer(1, 1, 22050);
    const src = ctx.createBufferSource();
    src.buffer = prime;
    src.connect(ctx.destination);
    src.start(0);
  } catch {
    // Ignore hardware prime failure
  }
  if (ctx.state === 'suspended') {
    return ctx
      .resume()
      .then(() => ctx.state === 'running')
      .catch(() => false);
  }
  return Promise.resolve(ctx.state === 'running');
}

function throttled(key, minGapMs) {
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const prev = lastPlayedAt.get(key) || 0;
  if (now - prev < minGapMs) return true;
  lastPlayedAt.set(key, now);
  return false;
}

function scheduleTone({
  freq = 440,
  endFreq = null,
  startOffset = 0,
  duration = 0.12,
  type = 'sine',
  gain = 0.08,
  filterFreq = 0,
  filterEndFreq = 0,
  useIntroBus = false
}) {
  if (!memorySoundEnabled) return;
  const ctx = getContext();
  const dest = useIntroBus && introBus ? introBus : compressor;
  if (!ctx || !dest) return;

  try {
    const t0 = ctx.currentTime + Math.max(0, startOffset);
    const tEnd = t0 + Math.max(0.02, duration);

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), t0);
    if (endFreq && endFreq > 0) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), tEnd);
    }

    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(Math.max(0.001, gain), t0 + Math.min(0.015, duration * 0.22));
    g.gain.exponentialRampToValueAtTime(0.0001, tEnd);

    if (filterFreq > 0) {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(filterFreq, t0);
      if (filterEndFreq > 0) {
        filter.frequency.exponentialRampToValueAtTime(Math.max(60, filterEndFreq), tEnd);
      }
      osc.connect(filter);
      filter.connect(g);
    } else {
      osc.connect(g);
    }

    g.connect(dest);
    osc.start(t0);
    osc.stop(tEnd + 0.01);
  } catch {
    // Ignore audio errors cleanly
  }
}

function scheduleNoise({
  startOffset = 0,
  duration = 0.12,
  filterFreq = 1200,
  filterEndFreq = 360,
  gain = 0.05,
  useIntroBus = false
}) {
  if (!memorySoundEnabled) return;
  const ctx = getContext();
  const dest = useIntroBus && introBus ? introBus : compressor;
  if (!ctx || !dest) return;

  try {
    if (!noiseBuffer || noiseBuffer.sampleRate !== ctx.sampleRate) {
      const len = Math.floor(ctx.sampleRate * 0.35);
      noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i += 1) {
        data[i] = Math.random() * 2 - 1;
      }
    }

    const t0 = ctx.currentTime + Math.max(0, startOffset);
    const tEnd = t0 + Math.max(0.02, duration);

    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(filterFreq, t0);
    if (filterEndFreq > 0) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(80, filterEndFreq), tEnd);
    }
    filter.Q.setValueAtTime(1.4, t0);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, tEnd);

    src.connect(filter);
    filter.connect(g);
    g.connect(dest);
    src.start(t0);
    src.stop(tEnd + 0.01);
  } catch {
    // Ignore audio errors cleanly
  }
}

// --- UI & App Feedback Sounds ---

export function playUiTap() {
  if (throttled('tap', 45)) return;
  scheduleTone({ freq: 860, endFreq: 1240, duration: 0.042, type: 'sine', gain: 0.032 });
}

export function playToggle(on = true) {
  if (on) {
    scheduleTone({ freq: 523.25, duration: 0.065, type: 'triangle', gain: 0.06 });
    scheduleTone({ freq: 783.99, startOffset: 0.045, duration: 0.09, type: 'sine', gain: 0.07 });
  }
}

export function playTargetSaved() {
  scheduleTone({ freq: 523.25, duration: 0.08, type: 'triangle', gain: 0.065 });
  scheduleTone({ freq: 659.25, startOffset: 0.055, duration: 0.14, type: 'sine', gain: 0.075 });
}

export function playMissionLogged() {
  const notes = [523.25, 659.25, 783.99, 1046.5];
  notes.forEach((n, idx) => {
    scheduleTone({
      freq: n,
      startOffset: idx * 0.058,
      duration: idx === notes.length - 1 ? 0.24 : 0.11,
      type: idx === notes.length - 1 ? 'sine' : 'triangle',
      gain: idx === notes.length - 1 ? 0.09 : 0.068
    });
  });
  scheduleTone({ freq: 1567.98, startOffset: 0.175, duration: 0.24, type: 'sine', gain: 0.035 });
}

export function playLevelUp() {
  const fanfare = [
    { f: 392.0, t: 0, d: 0.12 },
    { f: 493.88, t: 0.075, d: 0.12 },
    { f: 587.33, t: 0.15, d: 0.13 },
    { f: 783.99, t: 0.23, d: 0.36 }
  ];
  fanfare.forEach((item) => {
    scheduleTone({ freq: item.f, startOffset: item.t, duration: item.d, type: 'triangle', gain: 0.085 });
  });
  scheduleTone({ freq: 987.77, startOffset: 0.23, duration: 0.36, type: 'sine', gain: 0.05 });
  scheduleTone({ freq: 1174.66, startOffset: 0.26, duration: 0.36, type: 'sine', gain: 0.045 });
}

export function playAchievement() {
  const notes = [659.25, 830.61, 987.77, 1318.51];
  notes.forEach((n, idx) => {
    scheduleTone({
      freq: n,
      startOffset: idx * 0.065,
      duration: idx === 3 ? 0.28 : 0.11,
      type: 'sine',
      gain: 0.065
    });
  });
}

export function playBossDefeated() {
  const chord = [293.66, 440.0, 587.33, 739.99, 880.0];
  chord.forEach((n, idx) => {
    scheduleTone({
      freq: n,
      startOffset: idx * 0.055,
      duration: 0.36,
      type: idx < 2 ? 'sawtooth' : 'triangle',
      gain: idx < 2 ? 0.055 : 0.07,
      filterFreq: 2200
    });
  });
  scheduleNoise({ startOffset: 0.02, duration: 0.16, filterFreq: 1600, filterEndFreq: 420, gain: 0.035 });
}

export function playTimerStart() {
  scheduleTone({ freq: 440, endFreq: 660, duration: 0.09, type: 'sine', gain: 0.065 });
  scheduleTone({ freq: 880, startOffset: 0.05, duration: 0.11, type: 'triangle', gain: 0.05 });
}

export function playTimerComplete() {
  [0, 0.22].forEach((offset) => {
    scheduleTone({ freq: 880, startOffset: offset, duration: 0.28, type: 'sine', gain: 0.08 });
    scheduleTone({ freq: 1318.51, startOffset: offset + 0.02, duration: 0.26, type: 'sine', gain: 0.045 });
  });
}

export function playDelete() {
  scheduleTone({ freq: 250, endFreq: 120, duration: 0.13, type: 'triangle', gain: 0.065, filterFreq: 900 });
}

export function playError() {
  if (throttled('error', 150)) return;
  scheduleTone({ freq: 260, endFreq: 210, duration: 0.09, type: 'sawtooth', gain: 0.045, filterFreq: 900 });
  scheduleTone({ freq: 195, startOffset: 0.08, duration: 0.1, type: 'sawtooth', gain: 0.045, filterFreq: 750 });
}

// --- Boss Raid Arcade SFX ---

export function playRaidDodge() {
  if (throttled('raidDodge', 55)) return;
  scheduleTone({ freq: 340, endFreq: 520, duration: 0.065, type: 'sine', gain: 0.048 });
  scheduleNoise({ duration: 0.045, filterFreq: 1500, filterEndFreq: 700, gain: 0.018 });
}

export function playRaidBolt() {
  if (throttled('raidBolt', 190)) return;
  scheduleTone({ freq: 920, endFreq: 420, duration: 0.048, type: 'triangle', gain: 0.018 });
}

export function playRaidHit() {
  if (throttled('raidHit', 95)) return;
  scheduleTone({ freq: 380, endFreq: 170, duration: 0.055, type: 'triangle', gain: 0.032 });
}

export function playRaidOrb() {
  scheduleTone({ freq: 659.25, duration: 0.075, type: 'sine', gain: 0.07 });
  scheduleTone({ freq: 987.77, startOffset: 0.045, duration: 0.12, type: 'sine', gain: 0.075 });
  scheduleTone({ freq: 1318.51, startOffset: 0.09, duration: 0.14, type: 'triangle', gain: 0.05 });
}

export function playRaidSuper() {
  scheduleTone({
    freq: 170,
    endFreq: 860,
    duration: 0.24,
    type: 'sawtooth',
    gain: 0.085,
    filterFreq: 3200,
    filterEndFreq: 680
  });
  scheduleTone({ freq: 110, endFreq: 58, duration: 0.28, type: 'sine', gain: 0.1 });
  scheduleNoise({ startOffset: 0.02, duration: 0.22, filterFreq: 2400, filterEndFreq: 340, gain: 0.055 });
}

export function playRaidHurt() {
  scheduleTone({ freq: 210, endFreq: 78, duration: 0.18, type: 'sawtooth', gain: 0.09, filterFreq: 1100, filterEndFreq: 260 });
  scheduleNoise({ duration: 0.12, filterFreq: 700, filterEndFreq: 200, gain: 0.045 });
}

export function playRaidVictory() {
  const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
  notes.forEach((f, idx) => {
    scheduleTone({
      freq: f,
      startOffset: idx * 0.068,
      duration: idx === notes.length - 1 ? 0.36 : 0.13,
      type: idx < 3 ? 'triangle' : 'sine',
      gain: 0.08
    });
  });
}

export function playRaidDefeat() {
  const notes = [329.63, 277.18, 220.0, 164.81];
  notes.forEach((f, idx) => {
    scheduleTone({
      freq: f,
      startOffset: idx * 0.09,
      duration: 0.2,
      type: 'triangle',
      gain: 0.075,
      filterFreq: 1200
    });
  });
}

// --- Cinematic 3-Stage Intro SFX ---

function ensureJetNoiseBuffer(ctx) {
  if (jetNoiseBuffer && jetNoiseBuffer.sampleRate === ctx.sampleRate) {
    return jetNoiseBuffer;
  }
  const len = Math.floor(ctx.sampleRate * 3.5);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const out = buf.getChannelData(0);
  // Warm 3-stage pink-weighted noise for realistic jet afterburner rumble
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  for (let i = 0; i < len; i += 1) {
    const white = Math.random() * 2 - 1;
    b0 = 0.997 * b0 + white * 0.099;
    b1 = 0.985 * b1 + white * 0.145;
    b2 = 0.95 * b2 + white * 0.21;
    out[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.18) * 0.36));
  }
  jetNoiseBuffer = buf;
  return buf;
}

export function stopIntroAudio() {
  if (!sharedCtx || !introBus) return;
  try {
    const now = sharedCtx.currentTime;
    introBus.gain.cancelScheduledValues(now);
    introBus.gain.setTargetAtTime(0.0001, now, 0.03);
  } catch {
    // Ignore cleanup errors cleanly
  }
}

export function playIntroJetFlyBy({ elapsedSec = 0 } = {}) {
  if (!memorySoundEnabled) return false;
  const ctx = getContext();
  if (!ctx || !introBus || ctx.state !== 'running') return false;

  const totalDur = 3.2;
  const clampedElapsed = Math.max(0, Math.min(totalDur - 0.35, elapsedSec));
  const rem = totalDur - clampedElapsed;
  const peakRel = Math.max(0.08, 1.62 - clampedElapsed);

  try {
    const now = ctx.currentTime;
    introBus.gain.cancelScheduledValues(now);
    introBus.gain.setValueAtTime(1, now);

    // Stereo pan from left approach (-0.88) -> overhead (0) -> right exit (+0.92)
    let outputNode = introBus;
    if (typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      const startPan = -0.88 + (clampedElapsed / totalDur) * 1.8;
      panner.pan.setValueAtTime(Math.max(-0.95, Math.min(0.95, startPan)), now);
      panner.pan.linearRampToValueAtTime(0.92, now + rem);
      panner.connect(introBus);
      outputNode = panner;
    }

    // 1. Afterburner jet roar (filtered pink noise with overhead Doppler swell)
    const src = ctx.createBufferSource();
    src.buffer = ensureJetNoiseBuffer(ctx);

    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.Q.setValueAtTime(0.8, now);
    const startCut = clampedElapsed < 1.62 ? 380 + (clampedElapsed / 1.62) * 3200 : 3600;
    lowpass.frequency.setValueAtTime(startCut, now);
    if (clampedElapsed < 1.62) {
      lowpass.frequency.exponentialRampToValueAtTime(3800, now + peakRel);
    }
    lowpass.frequency.exponentialRampToValueAtTime(320, now + rem);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.001, now);
    if (clampedElapsed < 1.55) {
      noiseGain.gain.linearRampToValueAtTime(0.11, now + Math.min(0.35, peakRel * 0.4));
      noiseGain.gain.exponentialRampToValueAtTime(0.36, now + peakRel);
    } else {
      noiseGain.gain.linearRampToValueAtTime(0.28, now + 0.06);
    }
    noiseGain.gain.exponentialRampToValueAtTime(0.0008, now + rem);

    src.connect(lowpass);
    lowpass.connect(noiseGain);
    noiseGain.connect(outputNode);
    src.start(now, clampedElapsed);
    src.stop(now + rem + 0.05);

    // 2. Turbine engine sub-harmonic Doppler pitch sweep
    const turbine = ctx.createOscillator();
    turbine.type = 'sawtooth';
    const turbineFilter = ctx.createBiquadFilter();
    turbineFilter.type = 'lowpass';
    turbineFilter.frequency.setValueAtTime(420, now);

    const startHz = clampedElapsed < 1.62 ? 84 + (clampedElapsed / 1.62) * 54 : 138;
    turbine.frequency.setValueAtTime(startHz, now);
    if (clampedElapsed < 1.62) {
      turbine.frequency.exponentialRampToValueAtTime(140, now + peakRel);
    }
    turbine.frequency.exponentialRampToValueAtTime(56, now + rem);

    const turbineGain = ctx.createGain();
    turbineGain.gain.setValueAtTime(0.001, now);
    turbineGain.gain.linearRampToValueAtTime(0.075, now + Math.min(0.4, peakRel));
    turbineGain.gain.exponentialRampToValueAtTime(0.0008, now + rem);

    turbine.connect(turbineFilter);
    turbineFilter.connect(turbineGain);
    turbineGain.connect(outputNode);
    turbine.start(now);
    turbine.stop(now + rem + 0.05);

    // 3. Overhead Mach shock-cone thump as the jet clears center overhead
    if (clampedElapsed < 1.5) {
      const boomAt = now + peakRel;
      const boomOsc = ctx.createOscillator();
      boomOsc.type = 'sine';
      boomOsc.frequency.setValueAtTime(118, boomAt);
      boomOsc.frequency.exponentialRampToValueAtTime(34, boomAt + 0.34);

      const boomGain = ctx.createGain();
      boomGain.gain.setValueAtTime(0.0001, boomAt);
      boomGain.gain.linearRampToValueAtTime(0.18, boomAt + 0.02);
      boomGain.gain.exponentialRampToValueAtTime(0.0001, boomAt + 0.38);

      boomOsc.connect(boomGain);
      boomGain.connect(introBus);
      boomOsc.start(boomAt);
      boomOsc.stop(boomAt + 0.42);
    }

    return true;
  } catch {
    return false;
  }
}

export function playIntroLogoReveal() {
  if (!memorySoundEnabled) return false;
  const ctx = getContext();
  if (!ctx || !introBus || ctx.state !== 'running') return false;

  try {
    const now = ctx.currentTime;
    introBus.gain.cancelScheduledValues(now);
    introBus.gain.setValueAtTime(1, now);

    // 1. Crisp radar-lock ping for the emblem pop
    scheduleTone({
      freq: 1318.51,
      endFreq: 1760,
      startOffset: 0.02,
      duration: 0.14,
      type: 'triangle',
      gain: 0.065,
      useIntroBus: true
    });
    scheduleTone({ freq: 2637.02, startOffset: 0.04, duration: 0.18, type: 'sine', gain: 0.032, useIntroBus: true });

    // 2. Warm product-launch fifth + octave chord swell (D4 - A4 - D5 - F#5)
    const chord = [
      { freq: 293.66, type: 'triangle', gain: 0.065, offset: 0.12 },
      { freq: 440.0, type: 'sine', gain: 0.058, offset: 0.14 },
      { freq: 587.33, type: 'triangle', gain: 0.062, offset: 0.17 },
      { freq: 739.99, type: 'sine', gain: 0.042, offset: 0.22 }
    ];
    chord.forEach((n) => {
      scheduleTone({
        freq: n.freq,
        startOffset: n.offset,
        duration: 1.05,
        type: n.type,
        gain: n.gain,
        filterFreq: 2600,
        filterEndFreq: 950,
        useIntroBus: true
      });
    });

    // 3. Specular sweep air shimmer synced to wordSweep across "RAIDMODE"
    scheduleNoise({
      startOffset: 0.45,
      duration: 0.46,
      filterFreq: 1600,
      filterEndFreq: 3800,
      gain: 0.026,
      useIntroBus: true
    });
    return true;
  } catch {
    return false;
  }
}

export function playIntroHudReady() {
  if (!memorySoundEnabled) return false;
  const ctx = getContext();
  if (!ctx || !introBus || ctx.state !== 'running') return false;

  try {
    const now = ctx.currentTime;
    introBus.gain.cancelScheduledValues(now);
    introBus.gain.setValueAtTime(1, now);
    scheduleTone({ freq: 783.99, startOffset: 0, duration: 0.18, type: 'sine', gain: 0.048, useIntroBus: true });
    scheduleTone({ freq: 1174.66, startOffset: 0.06, duration: 0.26, type: 'sine', gain: 0.042, useIntroBus: true });
    return true;
  } catch {
    return false;
  }
}

// --- Fighter-Jet Pre-Flight Cockpit Switches & Ignition ---

export function playCockpitSwitch(index = 0, on = true) {
  if (!memorySoundEnabled) return;
  const ctx = getContext({ allowResume: true });
  if (!ctx || !compressor) return;

  // Crisp mechanical aviation toggle click
  scheduleNoise({
    startOffset: 0,
    duration: 0.035,
    filterFreq: on ? 2200 : 1200,
    filterEndFreq: on ? 900 : 600,
    gain: 0.085
  });
  scheduleTone({
    freq: on ? 160 : 140,
    endFreq: on ? 70 : 48,
    duration: 0.055,
    type: 'square',
    gain: 0.038,
    filterFreq: 750
  });

  if (!on) {
    // Power-down drop
    scheduleTone({
      freq: 360,
      endFreq: 110,
      startOffset: 0.02,
      duration: 0.16,
      type: 'triangle',
      gain: 0.045,
      filterFreq: 1100
    });
    return;
  }
  const freqs = [330, 440, 659.25];
  const base = freqs[Math.max(0, Math.min(2, index))];
  scheduleTone({
    freq: base * 0.72,
    endFreq: base,
    startOffset: 0.025,
    duration: 0.16,
    type: 'triangle',
    gain: 0.062,
    filterFreq: 1800
  });
}

export function playCockpitChargeStart(index = 0, durationSec = 0.62) {
  if (!memorySoundEnabled) return;
  const ctx = getContext({ allowResume: true });
  if (!ctx || !compressor) return;

  const idx = Math.max(0, Math.min(2, index));
  const baseStarts = [175, 220, 280];
  const baseEnds = [560, 740, 960];

  // Tactile switch snap
  scheduleNoise({
    startOffset: 0,
    duration: 0.032,
    filterFreq: 2400,
    filterEndFreq: 950,
    gain: 0.08
  });

  // Rising turbine / capacitor spool-up sweep
  scheduleTone({
    freq: baseStarts[idx],
    endFreq: baseEnds[idx],
    startOffset: 0.01,
    duration: durationSec,
    type: 'sawtooth',
    gain: 0.048,
    filterFreq: 680,
    filterEndFreq: 2600
  });
  scheduleTone({
    freq: baseStarts[idx] * 0.5,
    endFreq: baseEnds[idx] * 0.5,
    startOffset: 0.01,
    duration: durationSec,
    type: 'triangle',
    gain: 0.058,
    filterFreq: 1400
  });
  scheduleNoise({
    startOffset: 0.02,
    duration: Math.max(0.2, durationSec - 0.04),
    filterFreq: 420,
    filterEndFreq: 1950,
    gain: 0.026
  });
}

export function playCockpitChargeLocked(index = 0, allReady = false) {
  if (!memorySoundEnabled) return;
  const ctx = getContext({ allowResume: true });
  if (!ctx || !compressor) return;

  const notes = [587.33, 739.99, 987.77];
  const freq = notes[Math.max(0, Math.min(2, index))];

  scheduleTone({
    freq,
    endFreq: freq * 1.12,
    startOffset: 0,
    duration: 0.14,
    type: 'triangle',
    gain: 0.072,
    filterFreq: 2400
  });
  scheduleTone({
    freq: freq * 1.5,
    startOffset: 0.035,
    duration: 0.18,
    type: 'sine',
    gain: 0.052
  });

  if (allReady) {
    // Crisp weapon-hot arming dual chime when 3/3 ready for the big red button
    scheduleTone({
      freq: 880,
      startOffset: 0.11,
      duration: 0.16,
      type: 'triangle',
      gain: 0.068
    });
    scheduleTone({
      freq: 1318.51,
      startOffset: 0.18,
      duration: 0.28,
      type: 'sine',
      gain: 0.065
    });
  }
}

export function playCockpitLaunchIgnition() {
  if (!memorySoundEnabled) return;
  const ctx = getContext({ allowResume: true });
  if (!ctx || !compressor) return;

  // Heavy red-button clunk + crimson ignition roar
  scheduleTone({
    freq: 115,
    endFreq: 46,
    startOffset: 0,
    duration: 0.12,
    type: 'sine',
    gain: 0.12,
    useIntroBus: true
  });
  scheduleNoise({
    startOffset: 0,
    duration: 0.38,
    filterFreq: 460,
    filterEndFreq: 2400,
    gain: 0.105,
    useIntroBus: true
  });
  scheduleTone({
    freq: 145,
    endFreq: 480,
    startOffset: 0.02,
    duration: 0.34,
    type: 'sawtooth',
    gain: 0.06,
    filterFreq: 980,
    filterEndFreq: 2600,
    useIntroBus: true
  });
  scheduleTone({
    freq: 523.25,
    endFreq: 880,
    startOffset: 0.04,
    duration: 0.24,
    type: 'triangle',
    gain: 0.065,
    useIntroBus: true
  });
}

// --- Pomodoro Tree Harvest & Procedural Ambient Focus Soundscape ---

export function playTreeGrown() {
  const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
  notes.forEach((n, idx) => {
    scheduleTone({
      freq: n,
      startOffset: idx * 0.075,
      duration: idx === notes.length - 1 ? 0.36 : 0.18,
      type: idx % 2 === 0 ? 'triangle' : 'sine',
      gain: 0.068,
      filterFreq: 2400
    });
  });
}

let activeAmbient = null;

export function getActiveAmbientFocus() {
  return activeAmbient ? activeAmbient.kind : 'off';
}

export function stopAmbientFocus() {
  if (!activeAmbient) return;
  const current = activeAmbient;
  activeAmbient = null;
  try {
    if (sharedCtx && current.gain) {
      const now = sharedCtx.currentTime;
      current.gain.gain.cancelScheduledValues(now);
      current.gain.gain.setTargetAtTime(0.0001, now, 0.08);
    }
    window.setTimeout(() => {
      try {
        current.nodes.forEach((n) => {
          if (typeof n.stop === 'function') n.stop();
          if (typeof n.disconnect === 'function') n.disconnect();
        });
      } catch {
        // Ignore cleanup errors
      }
    }, 240);
  } catch {
    // Ignore cleanup errors
  }
}

export function startAmbientFocus(kind = 'rain') {
  stopAmbientFocus();
  if (!memorySoundEnabled || kind === 'off') return 'off';

  const ctx = getContext({ allowResume: true });
  if (!ctx || !compressor) return 'off';

  try {
    const now = ctx.currentTime;
    const bus = ctx.createGain();
    bus.gain.setValueAtTime(0.0001, now);
    bus.connect(compressor);

    const nodes = [bus];
    if (kind === 'cabin') {
      const src = ctx.createBufferSource();
      src.buffer = ensureJetNoiseBuffer(ctx);
      src.loop = true;

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(240, now);

      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(64, now);
      const oscGain = ctx.createGain();
      oscGain.gain.setValueAtTime(0.08, now);

      src.connect(lp);
      lp.connect(bus);
      osc.connect(oscGain);
      oscGain.connect(bus);

      bus.gain.linearRampToValueAtTime(0.14, now + 0.35);
      src.start(now);
      osc.start(now);
      nodes.push(src, lp, osc, oscGain);
    } else {
      // Soft procedural rain shimmer
      const src = ctx.createBufferSource();
      src.buffer = ensureJetNoiseBuffer(ctx);
      src.loop = true;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1150, now);
      bp.Q.setValueAtTime(0.55, now);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(2600, now);

      src.connect(bp);
      bp.connect(lp);
      lp.connect(bus);

      bus.gain.linearRampToValueAtTime(0.095, now + 0.35);
      src.start(now);
      nodes.push(src, bp, lp);
    }

    activeAmbient = { kind, gain: bus, nodes };
    return kind;
  } catch {
    return 'off';
  }
}
