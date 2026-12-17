// Procedural Web Audio API sound effects engine for RAIDMODE.
// Zero external audio assets, zero network calls, graceful no-op when AudioContext is blocked/unavailable.

const SOUND_KEY = 'raidmode:v1:soundEnabled';

let sharedCtx = null;
let masterGain = null;
let compressor = null;
let noiseBuffer = null;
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
  for (const fn of listeners) {
    try {
      fn(val);
    } catch {
      // Ignore subscriber errors
    }
  }
  if (!silent && val) {
    playToggle(true);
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

function getContext() {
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

      compressor.connect(masterGain);
      masterGain.connect(sharedCtx.destination);
    } catch {
      sharedCtx = null;
      return null;
    }
  }

  if (sharedCtx.state === 'suspended') {
    sharedCtx.resume().catch(() => {});
  }
  return sharedCtx;
}

export function unlockAudio() {
  if (!memorySoundEnabled) return;
  getContext();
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
  filterEndFreq = 0
}) {
  if (!memorySoundEnabled) return;
  const ctx = getContext();
  if (!ctx || !compressor) return;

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

    g.connect(compressor);
    osc.start(t0);
    osc.stop(tEnd + 0.01);
  } catch {
    // Ignore audio errors cleanly
  }
}

function scheduleNoise({ startOffset = 0, duration = 0.12, filterFreq = 1200, filterEndFreq = 360, gain = 0.05 }) {
  if (!memorySoundEnabled) return;
  const ctx = getContext();
  if (!ctx || !compressor) return;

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
    g.connect(compressor);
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
