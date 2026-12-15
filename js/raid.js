// Boss Raid 60 FPS HTML5 Canvas minigame (EXTRA feature).
// Completely isolated from study metrics: never mutates study entries, XP, levels, streak, weekly target, or weekly boss HP.

import { createTrophySvg, clear, el, svgEl } from './ui.js';
import { evaluateRaidTier, subjectAccent } from './calc.js';

const activeRaidInstances = new Set();

export function getActiveRaidInstances() {
  return activeRaidInstances.size;
}

const LOGICAL_W = 360;
const LOGICAL_H = 600;
const LANE_CENTERS = [LOGICAL_W * 0.22, LOGICAL_W * 0.5, LOGICAL_W * 0.78];
const PLAYER_Y = LOGICAL_H - 76;
const BOSS_Y = 92;
const RAID_DURATION_SEC = 45;
const BOSS_MAX_HP = 1000;

const MAX_BOLTS = 24;
const MAX_ENEMY_PROJ = 24;
const MAX_ORBS = 12;
const MAX_PARTICLES = 120;
const MAX_FLOAT_TEXTS = 16;

const BOSS_ARCHETYPES = {
  physics: { kind: 'atom', title: 'Orbiting-Atom Golem', subtitle: 'Physics Warden' },
  chemistry: { kind: 'flask', title: 'Bubbling Flask Slime', subtitle: 'Chemistry Warden' },
  mathematics: { kind: 'sphinx', title: 'Geometric Sphinx', subtitle: 'Mathematics Warden' },
  biology: { kind: 'cell', title: 'Cell Hydra', subtitle: 'Biology Warden' },
  english: { kind: 'wyrm', title: 'Book-Wyrm', subtitle: 'Literary Warden' },
  other: { kind: 'wyrm', title: 'Book-Wyrm', subtitle: 'Archive Warden' }
};

export function resolveBossArchetype(subject) {
  const key = String(subject || '').trim().toLowerCase();
  if (BOSS_ARCHETYPES[key]) return BOSS_ARCHETYPES[key];
  return { kind: 'glitch', title: 'Glitch-Core', subtitle: `${subject || 'Syllabus'} Warden` };
}

function createTinyAudio(enabledRef) {
  let ctx = null;
  const playTone = (freq, durationSec, type = 'triangle', gainVal = 0.06) => {
    if (!enabledRef.value) return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      if (!ctx) ctx = new AudioCtx();
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, ctx.currentTime);
      gain.gain.setValueAtTime(gainVal, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + durationSec);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + durationSec);
    } catch {
      // Audio unavailable — ignore silently
    }
  };
  const close = () => {
    if (ctx && typeof ctx.close === 'function') {
      ctx.close().catch(() => {});
      ctx = null;
    }
  };
  return { playTone, close };
}

function buildStaticBackdropCanvas(accentColor) {
  if (typeof document === 'undefined') return null;
  const off = document.createElement('canvas');
  off.width = LOGICAL_W;
  off.height = LOGICAL_H;
  const ctx = off.getContext('2d');
  if (!ctx) return off;

  // Deep space gradient
  const grad = ctx.createLinearGradient(0, 0, 0, LOGICAL_H);
  grad.addColorStop(0, '#050811');
  grad.addColorStop(0.65, '#091020');
  grad.addColorStop(1, '#0d172c');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

  // Subtle nebula glow behind boss
  const nebula = ctx.createRadialGradient(LOGICAL_W / 2, 110, 12, LOGICAL_W / 2, 110, 170);
  nebula.addColorStop(0, `${accentColor}33`);
  nebula.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = nebula;
  ctx.fillRect(0, 0, LOGICAL_W, 300);

  // Parallax Layer 1 static stars
  for (let i = 0; i < 42; i += 1) {
    const sx = ((i * 89 + 37) % (LOGICAL_W - 12)) + 6;
    const sy = ((i * 151 + 23) % (LOGICAL_H - 40)) + 10;
    const r = i % 5 === 0 ? 1.6 : 1;
    ctx.fillStyle = i % 7 === 0 ? accentColor : 'rgba(226, 232, 240, 0.45)';
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Perspective grid floor (bottom zone)
  ctx.save();
  ctx.strokeStyle = `${accentColor}26`;
  ctx.lineWidth = 1;
  const horizonY = 390;
  for (let y = horizonY; y <= LOGICAL_H; y += 26) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(LOGICAL_W, y);
    ctx.stroke();
  }
  for (let i = -3; i <= 3; i += 1) {
    ctx.beginPath();
    ctx.moveTo(LOGICAL_W / 2 + i * 32, horizonY);
    ctx.lineTo(LOGICAL_W / 2 + i * 95, LOGICAL_H);
    ctx.stroke();
  }
  ctx.restore();

  // 3-Lane vertical guide tracks
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
  ctx.setLineDash([6, 8]);
  for (const lx of LANE_CENTERS) {
    ctx.beginPath();
    ctx.moveTo(lx, 150);
    ctx.lineTo(lx, PLAYER_Y + 26);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  // Subtle scanlines
  ctx.fillStyle = 'rgba(255, 255, 255, 0.02)';
  for (let y = 0; y < LOGICAL_H; y += 4) {
    ctx.fillRect(0, y, LOGICAL_W, 1);
  }

  return off;
}

function drawBossSprite(ctx, archetype, cx, cy, t, accentColor, hitFlash, scale = 1) {
  ctx.save();
  ctx.translate(cx, cy + Math.sin(t * 2.4) * 4);
  ctx.scale(scale, scale);

  const primary = hitFlash > 0 ? '#FFFFFF' : accentColor;
  const secondary = hitFlash > 0 ? '#FDE68A' : '#FBBF24';

  // Glow aura
  ctx.fillStyle = `${accentColor}24`;
  ctx.beginPath();
  ctx.arc(0, 0, 48, 0, Math.PI * 2);
  ctx.fill();

  if (archetype.kind === 'atom') {
    // Orbiting-Atom Golem
    for (let i = 0; i < 3; i += 1) {
      ctx.save();
      ctx.rotate(t * (0.9 + i * 0.25) + (i * Math.PI) / 3);
      ctx.strokeStyle = primary;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 0, 40, 15, 0, 0, Math.PI * 2);
      ctx.stroke();
      const ex = Math.cos(t * 3 + i) * 40;
      const ey = Math.sin(t * 3 + i) * 15;
      ctx.fillStyle = secondary;
      ctx.beginPath();
      ctx.arc(ex, ey, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = '#0E1627';
    ctx.strokeStyle = primary;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = secondary;
    ctx.fillRect(-8, -4, 5, 5);
    ctx.fillRect(3, -4, 5, 5);
  } else if (archetype.kind === 'flask') {
    // Bubbling Flask Slime
    ctx.fillStyle = '#0E1627';
    ctx.strokeStyle = primary;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-12, -32);
    ctx.lineTo(12, -32);
    ctx.lineTo(12, -14);
    ctx.lineTo(32, 22);
    ctx.quadraticCurveTo(34, 34, 20, 34);
    ctx.lineTo(-20, 34);
    ctx.quadraticCurveTo(-34, 34, -32, 22);
    ctx.lineTo(-12, -14);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Bubbling liquid fill
    ctx.fillStyle = `${accentColor}66`;
    ctx.beginPath();
    ctx.moveTo(-26, 12);
    ctx.lineTo(26, 12);
    ctx.lineTo(29, 28);
    ctx.lineTo(-29, 28);
    ctx.closePath();
    ctx.fill();

    for (let b = 0; b < 4; b += 1) {
      const by = 22 - ((t * 28 + b * 14) % 44);
      const bx = Math.sin(t * 3 + b * 2) * 10;
      ctx.fillStyle = secondary;
      ctx.beginPath();
      ctx.arc(bx, by, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#F1F5F9';
    ctx.fillRect(-10, -2, 6, 6);
    ctx.fillRect(4, -2, 6, 6);
  } else if (archetype.kind === 'sphinx') {
    // Geometric Sphinx with floating symbols
    ctx.save();
    ctx.rotate(Math.sin(t) * 0.12);
    ctx.fillStyle = '#0E1627';
    ctx.strokeStyle = primary;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, -34);
    ctx.lineTo(34, 0);
    ctx.lineTo(0, 34);
    ctx.lineTo(-34, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = secondary;
    ctx.beginPath();
    ctx.arc(0, 0, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const glyphs = ['π', '∑', '∫', 'Δ'];
    ctx.font = '700 13px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = secondary;
    glyphs.forEach((g, idx) => {
      const ang = t * 1.4 + (idx * Math.PI) / 2;
      ctx.fillText(g, Math.cos(ang) * 44, Math.sin(ang) * 28 + 4);
    });
  } else if (archetype.kind === 'cell') {
    // Cell Hydra
    ctx.fillStyle = '#0E1627';
    ctx.strokeStyle = primary;
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let i = 0; i <= 16; i += 1) {
      const a = (i / 16) * Math.PI * 2;
      const r = 30 + Math.sin(a * 5 + t * 4) * 5;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = `${secondary}88`;
    ctx.beginPath();
    ctx.arc(-6, -2, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#F1F5F9';
    ctx.beginPath();
    ctx.arc(8, -6, 4, 0, Math.PI * 2);
    ctx.arc(10, 6, 4, 0, Math.PI * 2);
    ctx.fill();
  } else if (archetype.kind === 'wyrm') {
    // Book-Wyrm
    const flap = Math.sin(t * 5) * 8;
    ctx.fillStyle = '#131D33';
    ctx.strokeStyle = primary;
    ctx.lineWidth = 2.5;
    // Left & right wing pages
    ctx.beginPath();
    ctx.moveTo(-8, 0);
    ctx.lineTo(-42, -16 + flap);
    ctx.lineTo(-36, 18 + flap * 0.4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(8, 0);
    ctx.lineTo(42, -16 + flap);
    ctx.lineTo(36, 18 + flap * 0.4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#0E1627';
    ctx.beginPath();
    ctx.moveTo(0, -28);
    ctx.lineTo(18, 0);
    ctx.lineTo(0, 28);
    ctx.lineTo(-18, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = secondary;
    ctx.fillRect(-7, -6, 5, 5);
    ctx.fillRect(2, -6, 5, 5);
  } else {
    // Glitch-Core
    ctx.strokeStyle = primary;
    ctx.fillStyle = '#0E1627';
    ctx.lineWidth = 3;
    const jitter = hitFlash > 0 ? 3 : Math.sin(t * 14) > 0.85 ? 2 : 0;
    ctx.fillRect(-26 + jitter, -26, 52, 52);
    ctx.strokeRect(-26 + jitter, -26, 52, 52);
    ctx.strokeStyle = secondary;
    ctx.strokeRect(-15 - jitter, -15, 30, 30);
    ctx.fillStyle = primary;
    ctx.fillRect(-6, -6, 12, 12);
  }

  ctx.restore();
}

function drawPlayerShip(ctx, x, y, superReady, invincibleTimer, t) {
  if (invincibleTimer > 0 && Math.floor(t * 14) % 2 === 0) return;

  ctx.save();
  ctx.translate(x, y);

  // Thruster glow
  ctx.fillStyle = superReady ? 'rgba(251, 191, 36, 0.45)' : 'rgba(34, 211, 238, 0.35)';
  ctx.beginPath();
  ctx.moveTo(-8, 16);
  ctx.lineTo(8, 16);
  ctx.lineTo(0, 28 + Math.sin(t * 25) * 4);
  ctx.closePath();
  ctx.fill();

  // Fighter hull
  ctx.fillStyle = '#0E1627';
  ctx.strokeStyle = superReady ? '#FBBF24' : '#22D3EE';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(0, -22);
  ctx.lineTo(20, 14);
  ctx.lineTo(6, 10);
  ctx.lineTo(0, 18);
  ctx.lineTo(-6, 10);
  ctx.lineTo(-20, 14);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Canopy visor
  ctx.fillStyle = superReady ? '#FBBF24' : '#67E8F9';
  ctx.beginPath();
  ctx.moveTo(0, -10);
  ctx.lineTo(5, 2);
  ctx.lineTo(-5, 2);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

function createHowToSvg(kind) {
  if (kind === 'dodge') {
    return svgEl('svg', { width: '28', height: '28', viewBox: '0 0 32 32', 'aria-hidden': 'true' }, [
      svgEl('path', { d: 'M12 8 L4 16 L12 24', fill: 'none', stroke: '#22D3EE', 'stroke-width': '2.5', 'stroke-linecap': 'round' }),
      svgEl('path', { d: 'M20 8 L28 16 L20 24', fill: 'none', stroke: '#22D3EE', 'stroke-width': '2.5', 'stroke-linecap': 'round' })
    ]);
  }
  if (kind === 'orb') {
    return svgEl('svg', { width: '28', height: '28', viewBox: '0 0 32 32', 'aria-hidden': 'true' }, [
      svgEl('circle', { cx: '16', cy: '16', r: '9', fill: 'rgba(251,191,36,0.22)', stroke: '#FBBF24', 'stroke-width': '2.5' }),
      svgEl('circle', { cx: '16', cy: '16', r: '3.5', fill: '#FBBF24' })
    ]);
  }
  return svgEl('svg', { width: '28', height: '28', viewBox: '0 0 32 32', 'aria-hidden': 'true' }, [
    svgEl('polygon', { points: '18,3 7,18 15,18 13,29 25,14 17,14', fill: '#F472B6' })
  ]);
}

export function openBossRaidOverlay({
  bossSubject = 'Syllabus',
  isPractice = false,
  dailyAlreadyClaimed = false,
  bestScore = 0,
  onComplete,
  onExit
}) {
  const accent = subjectAccent(bossSubject);
  const archetype = resolveBossArchetype(bossSubject);
  const reducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const soundEnabled = { value: false };
  const audio = createTinyAudio(soundEnabled);
  const instanceToken = Symbol('raid');
  activeRaidInstances.add(instanceToken);

  const prevOverflow = document.body.style.overflow;
  document.body.style.overflow = 'hidden';

  let phase = 'title'; // 'title' | 'playing' | 'paused' | 'gameover'
  let calmMode = false;
  let currentIsPractice = Boolean(isPractice);
  let rafId = null;
  let destroyed = false;
  let lastFrameTime = 0;
  let elapsedSec = 0;

  const setBodyState = (nextPhase) => {
    phase = nextPhase;
    document.body.dataset.state = nextPhase;
  };
  setBodyState('title');

  // Pre-allocated object pools (zero allocations inside animation loop)
  const bolts = Array.from({ length: MAX_BOLTS }, () => ({ active: false, x: 0, y: 0, vx: 0, vy: -460, dmg: 14 }));
  const enemyProj = Array.from({ length: MAX_ENEMY_PROJ }, () => ({
    active: false,
    lane: 1,
    x: 0,
    y: 0,
    vy: 230,
    radius: 11
  }));
  const orbs = Array.from({ length: MAX_ORBS }, () => ({ active: false, lane: 1, x: 0, y: 0, vy: 155 }));
  const particles = Array.from({ length: MAX_PARTICLES }, () => ({
    active: false,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    life: 0,
    maxLife: 0.5,
    size: 3,
    color: '#22D3EE'
  }));
  const floatTexts = Array.from({ length: MAX_FLOAT_TEXTS }, () => ({
    active: false,
    x: 0,
    y: 0,
    text: '',
    life: 0,
    color: '#FBBF24'
  }));

  // 3 lanes telegraph timers
  const laneWarnings = [0, 0, 0];

  const sim = {
    playerLane: 1,
    playerX: LANE_CENTERS[1],
    bossX: LOGICAL_W / 2,
    hasMoved: false,
    hearts: 3,
    maxHearts: 3,
    invincibleTimer: 0,
    bossHp: BOSS_MAX_HP,
    bossMaxHp: BOSS_MAX_HP,
    bossHitFlash: 0,
    superMeter: 0,
    score: 0,
    timeLeftSec: RAID_DURATION_SEC,
    boltCooldown: 0,
    attackTimer: 1.1,
    orbTimer: 2.2,
    shakeTimer: 0,
    superFlashTimer: 0,
    slowMoTimer: 0,
    pendingVictory: false,
    streakMultiplier: 1
  };

  // Overlay DOM
  const overlay = el('div', {
    id: 'raid-overlay',
    className: 'raid-overlay',
    role: 'dialog',
    'aria-modal': 'true',
    'aria-label': `Boss Raid Arena: ${bossSubject}`
  });

  const frame = el('div', { className: 'raid-frame' });

  // Top Arena HUD Bar (outside canvas so no blur over canvas)
  const heartsEl = el('span', { className: 'raid-hearts', id: 'raid-hearts-text', textContent: '❤️❤️❤️' });
  const timerEl = el('span', { className: 'raid-timer', id: 'raid-timer-text', textContent: '00:45' });
  const scoreEl = el('span', { className: 'raid-score', id: 'raid-score-text', textContent: '0 pts' });
  const pauseBtn = el(
    'button',
    {
      type: 'button',
      className: 'btn btn-secondary btn-sm',
      id: 'raid-pause-btn',
      hidden: true,
      onClick: () => {
        if (phase === 'playing') enterPause();
        else if (phase === 'paused') resumeFromPause();
      }
    },
    'Pause'
  );
  const exitBtn = el(
    'button',
    {
      type: 'button',
      className: 'btn btn-ghost btn-sm',
      id: 'raid-exit-btn',
      onClick: () => {
        if (phase === 'playing') {
          enterPause(true);
        } else {
          cleanupAndExit();
        }
      }
    },
    'Exit'
  );

  const topbar = el('div', { className: 'raid-topbar' }, [
    el('div', { className: 'raid-topbar-stats' }, [heartsEl, timerEl, scoreEl]),
    el('div', { className: 'raid-topbar-actions' }, [pauseBtn, exitBtn])
  ]);

  // Boss HP Bar
  const bossHpFill = el('div', { className: 'progress-fill progress-fill--magenta', style: 'width: 100%' });
  const bossHpLabel = el('span', { className: 'mission-meta', textContent: `${BOSS_MAX_HP} / ${BOSS_MAX_HP} HP` });
  const bossBarWrap = el('div', { className: 'raid-boss-bar', hidden: true }, [
    el('div', { className: 'raid-boss-bar-head' }, [
      el('strong', { textContent: `${archetype.title} (${bossSubject})` }),
      bossHpLabel
    ]),
    el('div', { className: 'progress-track' }, [bossHpFill])
  ]);

  // Canvas Wrapper
  const canvasWrap = el('div', { className: 'raid-canvas-wrap' });
  const canvas = el('canvas', {
    id: 'raid-canvas',
    className: 'raid-canvas',
    width: String(LOGICAL_W),
    height: String(LOGICAL_H)
  });
  canvasWrap.appendChild(canvas);

  const stageOverlaySlot = el('div', { className: 'raid-stage-slot' });
  canvasWrap.appendChild(stageOverlaySlot);

  // Bottom Controls Bar (Super Strike)
  const superFill = el('div', { className: 'progress-fill progress-fill--amber', style: 'width: 0%' });
  const superBtn = el(
    'button',
    {
      type: 'button',
      className: 'btn raid-super-btn',
      id: 'raid-super-btn',
      disabled: true,
      onClick: () => triggerSuperStrike()
    },
    'SUPER STRIKE (0%)'
  );
  const bottomBar = el('div', { className: 'raid-bottom-bar', hidden: true }, [
    el('div', { className: 'progress-track' }, [superFill]),
    superBtn
  ]);

  frame.appendChild(topbar);
  frame.appendChild(bossBarWrap);
  frame.appendChild(canvasWrap);
  frame.appendChild(bottomBar);
  overlay.appendChild(frame);
  document.body.appendChild(overlay);

  const staticBg = buildStaticBackdropCanvas(accent.color);
  const ctx = canvas.getContext('2d');
  let dpr = 1;

  function resizeCanvas() {
    if (!canvas || !canvasWrap) return;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(LOGICAL_W * dpr);
    canvas.height = Math.round(LOGICAL_H * dpr);
  }
  resizeCanvas();

  function spawnParticle(x, y, vx, vy, color, size = 3, maxLife = 0.45) {
    if (reducedMotion) return;
    for (let i = 0; i < MAX_PARTICLES; i += 1) {
      const p = particles[i];
      if (!p.active) {
        p.active = true;
        p.x = x;
        p.y = y;
        p.vx = vx;
        p.vy = vy;
        p.color = color;
        p.size = size;
        p.life = maxLife;
        p.maxLife = maxLife;
        return;
      }
    }
  }

  function spawnBurst(x, y, count, color) {
    if (reducedMotion) return;
    for (let i = 0; i < count; i += 1) {
      const ang = (Math.PI * 2 * i) / count + (i % 3) * 0.2;
      const spd = 60 + (i % 4) * 45;
      spawnParticle(x, y, Math.cos(ang) * spd, Math.sin(ang) * spd, color, 3.2, 0.5);
    }
  }

  function spawnFloatText(x, y, text, color) {
    for (let i = 0; i < MAX_FLOAT_TEXTS; i += 1) {
      const ft = floatTexts[i];
      if (!ft.active) {
        ft.active = true;
        ft.x = x;
        ft.y = y;
        ft.text = text;
        ft.life = 0.7;
        ft.color = color;
        return;
      }
    }
  }

  function spawnPlayerBolt() {
    for (let i = 0; i < MAX_BOLTS; i += 1) {
      const b = bolts[i];
      if (!b.active) {
        b.active = true;
        b.x = sim.playerX;
        b.y = PLAYER_Y - 22;
        b.vy = -480;
        const travelTime = (b.y - BOSS_Y) / 480;
        b.vx = (sim.bossX - b.x) / Math.max(0.2, travelTime);
        b.dmg = 15;
        return;
      }
    }
  }

  function spawnEnemyProjectile(lane) {
    for (let i = 0; i < MAX_ENEMY_PROJ; i += 1) {
      const p = enemyProj[i];
      if (!p.active) {
        p.active = true;
        p.lane = lane;
        p.x = LANE_CENTERS[lane];
        p.y = BOSS_Y + 34;
        const baseSpeed = calmMode ? 145 : 240;
        const ramp = Math.min(85, ((RAID_DURATION_SEC - sim.timeLeftSec) / RAID_DURATION_SEC) * 85);
        p.vy = baseSpeed + (calmMode ? ramp * 0.6 : ramp);
        p.radius = 12;
        return;
      }
    }
  }

  function spawnFocusOrb(lane) {
    for (let i = 0; i < MAX_ORBS; i += 1) {
      const o = orbs[i];
      if (!o.active) {
        o.active = true;
        o.lane = lane;
        o.x = LANE_CENTERS[lane];
        o.y = BOSS_Y + 36;
        o.vy = calmMode ? 125 : 165;
        return;
      }
    }
  }

  function resetPools() {
    for (let i = 0; i < MAX_BOLTS; i += 1) bolts[i].active = false;
    for (let i = 0; i < MAX_ENEMY_PROJ; i += 1) enemyProj[i].active = false;
    for (let i = 0; i < MAX_ORBS; i += 1) orbs[i].active = false;
    for (let i = 0; i < MAX_PARTICLES; i += 1) particles[i].active = false;
    for (let i = 0; i < MAX_FLOAT_TEXTS; i += 1) floatTexts[i].active = false;
    laneWarnings[0] = 0;
    laneWarnings[1] = 0;
    laneWarnings[2] = 0;
  }

  function resetSimulation() {
    resetPools();
    sim.playerLane = 1;
    sim.playerX = LANE_CENTERS[1];
    sim.bossX = LOGICAL_W / 2;
    sim.hasMoved = false;
    sim.maxHearts = calmMode ? 5 : 3;
    sim.hearts = sim.maxHearts;
    sim.invincibleTimer = 0;
    sim.bossHp = BOSS_MAX_HP;
    sim.bossMaxHp = BOSS_MAX_HP;
    sim.bossHitFlash = 0;
    sim.superMeter = 0;
    sim.score = 0;
    sim.timeLeftSec = RAID_DURATION_SEC;
    sim.boltCooldown = 0.1;
    sim.attackTimer = 1.2;
    sim.orbTimer = 1.8;
    sim.shakeTimer = 0;
    sim.superFlashTimer = 0;
    sim.slowMoTimer = 0;
    sim.pendingVictory = false;
    elapsedSec = 0;
    updateHudDom();
  }

  function updateHudDom() {
    let heartsStr = '';
    for (let i = 0; i < sim.maxHearts; i += 1) {
      heartsStr += i < sim.hearts ? '❤️' : '🖤';
    }
    heartsEl.textContent = heartsStr;
    const secs = Math.max(0, Math.ceil(sim.timeLeftSec));
    timerEl.textContent = `00:${String(secs).padStart(2, '0')}`;
    scoreEl.textContent = `${sim.score} pts`;

    const hpPct = Math.max(0, Math.min(100, Math.round((sim.bossHp / sim.bossMaxHp) * 100)));
    bossHpFill.style.width = `${hpPct}%`;
    bossHpLabel.textContent = `${Math.max(0, Math.round(sim.bossHp))} / ${sim.bossMaxHp} HP`;

    const meterPct = Math.min(100, Math.round(sim.superMeter));
    superFill.style.width = `${meterPct}%`;
    const ready = meterPct >= 100;
    superBtn.disabled = !ready || phase !== 'playing';
    superBtn.textContent = ready ? '⚡ FIRE SUPER STRIKE! (Space)' : `SUPER STRIKE (${meterPct}%)`;
    if (ready) superBtn.classList.add('raid-super-btn--ready');
    else superBtn.classList.remove('raid-super-btn--ready');
  }

  function shiftLane(delta) {
    if (phase !== 'playing' || sim.pendingVictory) return;
    const next = Math.max(0, Math.min(2, sim.playerLane + delta));
    if (next !== sim.playerLane) {
      sim.playerLane = next;
      sim.hasMoved = true;
      audio.playTone(360, 0.05, 'sine', 0.03);
    }
  }

  function triggerSuperStrike() {
    if (phase !== 'playing' || sim.pendingVictory || sim.superMeter < 100) return;
    sim.superMeter = 0;
    sim.superFlashTimer = 0.25;
    if (!reducedMotion) sim.shakeTimer = 0.25;
    audio.playTone(620, 0.18, 'sawtooth', 0.07);

    let cleared = 0;
    for (let i = 0; i < MAX_ENEMY_PROJ; i += 1) {
      if (enemyProj[i].active) {
        spawnBurst(enemyProj[i].x, enemyProj[i].y, 6, '#FBBF24');
        enemyProj[i].active = false;
        cleared += 1;
      }
    }
    const bonusDmg = 190 + cleared * 12;
    sim.bossHp = Math.max(0, sim.bossHp - bonusDmg);
    sim.bossHitFlash = 0.22;
    sim.score += 250 + cleared * 25;
    spawnBurst(sim.bossX, BOSS_Y, 22, '#FBBF24');
    spawnFloatText(sim.bossX, BOSS_Y + 34, `SUPER -${bonusDmg}!`, '#FBBF24');

    if (sim.bossHp <= 0) {
      triggerWinSequence();
    }
    updateHudDom();
  }

  function triggerWinSequence() {
    if (sim.pendingVictory) return;
    sim.pendingVictory = true;
    sim.slowMoTimer = reducedMotion ? 0.05 : 0.5;
    sim.score += Math.round(sim.timeLeftSec * 25) + sim.hearts * 120;
    spawnBurst(LOGICAL_W / 2, BOSS_Y, 28, '#34D399');
    audio.playTone(740, 0.25, 'triangle', 0.08);
  }

  function finishRound(won) {
    setBodyState('gameover');
    canvas.style.touchAction = '';
    pauseBtn.hidden = true;
    bottomBar.hidden = true;
    bossBarWrap.hidden = true;

    const outcomePayload = {
      won,
      score: sim.score,
      heartsLeft: sim.hearts,
      maxHearts: sim.maxHearts,
      bossHp: Math.max(0, Math.round(sim.bossHp)),
      bossMaxHp: sim.bossMaxHp,
      timeLeftSec: Math.max(0, sim.timeLeftSec),
      bossSubject
    };

    let resultSummary = evaluateRaidTier(outcomePayload);
    let trophyAwarded = null;
    if (typeof onComplete === 'function') {
      const persisted = onComplete(outcomePayload, currentIsPractice);
      if (persisted) {
        resultSummary = { tier: persisted.tier, won: persisted.won, hpRemainingPct: persisted.hpRemainingPct };
        trophyAwarded = persisted.trophyAwarded;
      }
    }

    renderPostRaidModal(resultSummary, trophyAwarded);
  }

  function renderPreRaidModal() {
    clear(stageOverlaySlot);
    stageOverlaySlot.hidden = false;
    pauseBtn.hidden = true;
    bossBarWrap.hidden = true;
    bottomBar.hidden = true;

    const calmInput = el('input', {
      type: 'checkbox',
      checked: calmMode,
      onChange: () => {
        calmMode = calmInput.checked;
        sim.maxHearts = calmMode ? 5 : 3;
        sim.hearts = sim.maxHearts;
        updateHudDom();
      }
    });
    const soundInput = el('input', {
      type: 'checkbox',
      checked: soundEnabled.value,
      onChange: () => {
        soundEnabled.value = soundInput.checked;
        if (soundEnabled.value) audio.playTone(520, 0.08, 'sine', 0.04);
      }
    });

    const card = el('div', { className: 'raid-modal-card' }, [
      el('div', { className: 'raid-mode-badge', textContent: currentIsPractice ? 'PRACTICE (NO REWARDS)' : dailyAlreadyClaimed ? 'DAILY REWARD ALREADY CLAIMED TODAY' : 'DAILY BOSS RAID' }),
      el('h2', { className: 'raid-modal-title', textContent: archetype.title }),
      el('p', { className: 'panel-sub', textContent: `${bossSubject} · Boss HP: ${BOSS_MAX_HP}` }),
      el('div', { className: 'raid-howto-grid' }, [
        el('div', { className: 'raid-howto-item' }, [
          createHowToSvg('dodge'),
          el('span', { textContent: 'Tap / Swipe / A-D to dodge' })
        ]),
        el('div', { className: 'raid-howto-item' }, [
          createHowToSvg('orb'),
          el('span', { textContent: 'Grab Focus Orbs to charge' })
        ]),
        el('div', { className: 'raid-howto-item' }, [
          createHowToSvg('super'),
          el('span', { textContent: 'Unleash Super Strike' })
        ])
      ]),
      el('div', { className: 'raid-toggles' }, [
        el('label', { className: 'raid-toggle-label' }, [calmInput, el('span', { textContent: 'Calm raid (40% slower, 5 hearts)' })]),
        el('label', { className: 'raid-toggle-label' }, [soundInput, el('span', { textContent: 'Sound effects' })])
      ]),
      el('button', {
        type: 'button',
        className: 'btn btn-primary raid-start-btn',
        'data-start': 'true',
        onClick: startPlaying
      }, 'Start Raid')
    ]);

    stageOverlaySlot.appendChild(card);
  }

  function renderPauseModal(confirmExitPrompt = false) {
    clear(stageOverlaySlot);
    stageOverlaySlot.hidden = false;

    const actions = [
      el('button', {
        type: 'button',
        className: 'btn btn-primary',
        onClick: resumeFromPause
      }, 'Resume')
    ];

    if (confirmExitPrompt) {
      actions.push(
        el('button', {
          type: 'button',
          className: 'btn btn-danger',
          onClick: cleanupAndExit
        }, 'Confirm Exit')
      );
    } else {
      actions.push(
        el('button', {
          type: 'button',
          className: 'btn btn-danger',
          onClick: () => renderPauseModal(true)
        }, 'Exit Raid')
      );
    }

    const card = el('div', { className: 'raid-modal-card' }, [
      el('h2', { className: 'raid-modal-title', textContent: confirmExitPrompt ? 'EXIT BOSS RAID?' : 'RAID PAUSED' }),
      el('p', {
        className: 'panel-sub',
        textContent: confirmExitPrompt
          ? 'Leaving now ends this arena run. Study data is never affected.'
          : 'Take a breather. Tap Resume when ready.'
      }),
      el('div', { className: 'banner-actions', style: 'justify-content: center;' }, actions)
    ]);
    stageOverlaySlot.appendChild(card);
  }

  function renderPostRaidModal(resultSummary, trophyAwarded) {
    clear(stageOverlaySlot);
    stageOverlaySlot.hidden = false;

    const tierLabel =
      resultSummary.tier === 'gold'
        ? 'GOLD VICTORY!'
        : resultSummary.tier === 'silver'
          ? 'SILVER VICTORY!'
          : resultSummary.tier === 'bronze'
            ? resultSummary.won
              ? 'BRONZE VICTORY!'
              : 'BRONZE CONSOLATION!'
            : 'BOSS SURVIVED';

    const rewardNote = currentIsPractice
      ? 'Practice run complete (no rewards).'
      : trophyAwarded
        ? `Earned ${trophyAwarded.toUpperCase()} Trophy!`
        : dailyAlreadyClaimed
          ? 'Daily trophy already claimed earlier today.'
          : 'No trophy awarded this run — try dodging for higher HP!';

    const card = el('div', { className: 'raid-modal-card' }, [
      createTrophySvg(resultSummary.tier),
      el('h2', { className: 'raid-modal-title', textContent: tierLabel }),
      el('p', { className: 'panel-sub', textContent: rewardNote }),
      el('div', { className: 'raid-results-grid' }, [
        el('div', { className: 'raid-stat-box' }, [
          el('span', { className: 'kpi-label', textContent: 'Score' }),
          el('strong', { textContent: `${sim.score} pts` })
        ]),
        el('div', { className: 'raid-stat-box' }, [
          el('span', { className: 'kpi-label', textContent: 'Best Score' }),
          el('strong', { textContent: `${Math.max(bestScore, currentIsPractice ? 0 : sim.score)} pts` })
        ]),
        el('div', { className: 'raid-stat-box' }, [
          el('span', { className: 'kpi-label', textContent: 'Hearts Left' }),
          el('strong', { textContent: `${sim.hearts}/${sim.maxHearts}` })
        ]),
        el('div', { className: 'raid-stat-box' }, [
          el('span', { className: 'kpi-label', textContent: 'Boss HP Left' }),
          el('strong', { textContent: `${resultSummary.hpRemainingPct}%` })
        ])
      ]),
      el('div', { className: 'banner-actions', style: 'justify-content: center;' }, [
        el('button', {
          type: 'button',
          className: 'btn btn-secondary',
          onClick: () => {
            currentIsPractice = true;
            startPlaying();
          }
        }, 'Retry (practice)'),
        el('button', {
          type: 'button',
          className: 'btn btn-primary',
          onClick: cleanupAndExit
        }, 'Back to HUD')
      ])
    ]);

    stageOverlaySlot.appendChild(card);
  }

  function startPlaying() {
    resetSimulation();
    clear(stageOverlaySlot);
    stageOverlaySlot.hidden = true;
    pauseBtn.hidden = false;
    pauseBtn.textContent = 'Pause';
    bossBarWrap.hidden = false;
    bottomBar.hidden = false;
    canvas.style.touchAction = 'none';
    setBodyState('playing');
    updateHudDom();
  }

  function enterPause(confirmExitPrompt = false) {
    if (phase !== 'playing') return;
    setBodyState('paused');
    pauseBtn.textContent = 'Resume';
    canvas.style.touchAction = '';
    renderPauseModal(confirmExitPrompt);
  }

  function resumeFromPause() {
    if (phase !== 'paused') return;
    clear(stageOverlaySlot);
    stageOverlaySlot.hidden = true;
    pauseBtn.textContent = 'Pause';
    canvas.style.touchAction = 'none';
    lastFrameTime = performance.now();
    setBodyState('playing');
  }

  function updateSimulation(rawDt) {
    let dt = rawDt;
    if (sim.pendingVictory) {
      sim.slowMoTimer -= rawDt;
      dt = rawDt * 0.25;
      if (sim.slowMoTimer <= 0) {
        finishRound(true);
        return;
      }
    } else {
      sim.timeLeftSec = Math.max(0, sim.timeLeftSec - dt);
      if (sim.timeLeftSec <= 0) {
        finishRound(false);
        return;
      }
    }

    if (sim.invincibleTimer > 0) sim.invincibleTimer = Math.max(0, sim.invincibleTimer - dt);
    if (sim.bossHitFlash > 0) sim.bossHitFlash = Math.max(0, sim.bossHitFlash - dt);
    if (sim.shakeTimer > 0) sim.shakeTimer = Math.max(0, sim.shakeTimer - dt);
    if (sim.superFlashTimer > 0) sim.superFlashTimer = Math.max(0, sim.superFlashTimer - dt);

    // Smooth lane slide & gentle boss hover
    const targetX = LANE_CENTERS[sim.playerLane];
    sim.playerX += (targetX - sim.playerX) * Math.min(1, dt * 16);
    sim.bossX = LOGICAL_W / 2 + Math.sin(elapsedSec * 1.1) * 74;

    // Auto-fire bolts upward
    if (!sim.pendingVictory) {
      sim.boltCooldown -= dt;
      if (sim.boltCooldown <= 0) {
        spawnPlayerBolt();
        sim.boltCooldown = 0.21;
      }
    }

    // Telegraph & spawn boss projectiles
    const elapsedInRun = RAID_DURATION_SEC - sim.timeLeftSec;
    const isEasyIntro = elapsedInRun < 8;

    for (let l = 0; l < 3; l += 1) {
      if (laneWarnings[l] > 0) {
        laneWarnings[l] -= dt;
        if (laneWarnings[l] <= 0) {
          laneWarnings[l] = 0;
          spawnEnemyProjectile(l);
        }
      }
    }

    if (!sim.pendingVictory) {
      sim.attackTimer -= dt;
      if (sim.attackTimer <= 0) {
        const laneA = Math.floor(Math.random() * 3);
        if (laneWarnings[laneA] === 0) laneWarnings[laneA] = 0.6;
        if (!isEasyIntro && Math.random() > 0.48) {
          const laneB = (laneA + 1 + Math.floor(Math.random() * 2)) % 3;
          if (laneWarnings[laneB] === 0) laneWarnings[laneB] = 0.6;
        }
        const baseCd = calmMode ? 1.55 : 1.05;
        sim.attackTimer = isEasyIntro ? baseCd * 1.35 : Math.max(0.55, baseCd - (elapsedInRun / RAID_DURATION_SEC) * 0.35);
      }

      sim.orbTimer -= dt;
      if (sim.orbTimer <= 0) {
        const orbLane = Math.floor(Math.random() * 3);
        spawnFocusOrb(orbLane);
        sim.orbTimer = calmMode ? 2.4 : 2.9;
      }
    }

    // Update bolts
    for (let i = 0; i < MAX_BOLTS; i += 1) {
      const b = bolts[i];
      if (!b.active) continue;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.y < BOSS_Y + 30 && Math.abs(b.x - sim.bossX) < 56) {
        b.active = false;
        sim.bossHp = Math.max(0, sim.bossHp - b.dmg);
        sim.bossHitFlash = 0.08;
        sim.score += 12;
        spawnBurst(b.x, BOSS_Y + 18, 4, accent.color);
        if (sim.bossHp <= 0 && !sim.pendingVictory) {
          triggerWinSequence();
        }
      } else if (b.y < -20) {
        b.active = false;
      }
    }

    // Update enemy projectiles
    for (let i = 0; i < MAX_ENEMY_PROJ; i += 1) {
      const p = enemyProj[i];
      if (!p.active) continue;
      p.y += p.vy * dt;
      if (
        !sim.pendingVictory &&
        sim.invincibleTimer <= 0 &&
        Math.abs(p.x - sim.playerX) < 22 &&
        Math.abs(p.y - PLAYER_Y) < 22
      ) {
        p.active = false;
        sim.hearts = Math.max(0, sim.hearts - 1);
        sim.invincibleTimer = 1.5;
        if (!reducedMotion) sim.shakeTimer = 0.2;
        spawnBurst(sim.playerX, PLAYER_Y, 12, '#F472B6');
        spawnFloatText(sim.playerX, PLAYER_Y - 24, '-1 ❤️', '#F472B6');
        audio.playTone(170, 0.16, 'sawtooth', 0.08);
        if (sim.hearts <= 0) {
          finishRound(false);
          return;
        }
      } else if (p.y > LOGICAL_H + 24) {
        p.active = false;
        if (!sim.pendingVictory) sim.score += 8;
      }
    }

    // Update Focus Orbs
    for (let i = 0; i < MAX_ORBS; i += 1) {
      const o = orbs[i];
      if (!o.active) continue;
      o.y += o.vy * dt;
      if (
        !sim.pendingVictory &&
        Math.abs(o.x - sim.playerX) < 26 &&
        Math.abs(o.y - PLAYER_Y) < 26
      ) {
        o.active = false;
        sim.score += 100;
        sim.superMeter = Math.min(100, sim.superMeter + 25);
        spawnBurst(o.x, o.y, 10, '#FBBF24');
        spawnFloatText(o.x, o.y - 16, '+100 ORB', '#FBBF24');
        audio.playTone(540, 0.09, 'sine', 0.06);
      } else if (o.y > LOGICAL_H + 24) {
        o.active = false;
      }
    }

    // Update particles & float text
    for (let i = 0; i < MAX_PARTICLES; i += 1) {
      const pt = particles[i];
      if (!pt.active) continue;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.life -= dt;
      if (pt.life <= 0) pt.active = false;
    }

    for (let i = 0; i < MAX_FLOAT_TEXTS; i += 1) {
      const ft = floatTexts[i];
      if (!ft.active) continue;
      ft.y -= 36 * dt;
      ft.life -= dt;
      if (ft.life <= 0) ft.active = false;
    }

    updateHudDom();
  }

  function renderFrame() {
    if (!ctx) return;
    ctx.save();
    ctx.scale(dpr, dpr);

    // Screen shake (disabled on reduced motion)
    if (sim.shakeTimer > 0 && !reducedMotion) {
      const mag = sim.shakeTimer * 18;
      ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
    }

    // Layer 1 static offscreen backdrop
    if (staticBg) {
      ctx.drawImage(staticBg, 0, 0, LOGICAL_W, LOGICAL_H);
    } else {
      ctx.fillStyle = '#070b14';
      ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
    }

    // Layer 2 subtle drifting stars
    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
    for (let i = 0; i < 16; i += 1) {
      const sx = ((i * 71 + 19) % (LOGICAL_W - 16)) + 8;
      const sy = ((i * 97 + elapsedSec * (24 + (i % 3) * 10)) % LOGICAL_H);
      ctx.fillRect(sx, sy, 2, 2);
    }

    if (phase === 'title') {
      // Animated portrait preview on title screen
      drawBossSprite(ctx, archetype, LOGICAL_W / 2, 136, elapsedSec, accent.color, 0, 1.35);
      ctx.restore();
      return;
    }

    // Telegraph lane warnings (0.6s bright lane beam before drop)
    for (let l = 0; l < 3; l += 1) {
      if (laneWarnings[l] > 0) {
        const lx = LANE_CENTERS[l];
        const pulse = 0.16 + Math.sin(elapsedSec * 24) * 0.08;
        ctx.fillStyle = `rgba(244, 114, 182, ${pulse})`;
        ctx.fillRect(lx - 26, BOSS_Y + 28, 52, LOGICAL_H - BOSS_Y - 40);
        ctx.fillStyle = '#F472B6';
        ctx.font = '700 16px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText('!', lx, BOSS_Y + 56);
      }
    }

    // Boss sprite
    drawBossSprite(ctx, archetype, sim.bossX, BOSS_Y, elapsedSec, accent.color, sim.bossHitFlash, 1);

    // Focus orbs
    for (let i = 0; i < MAX_ORBS; i += 1) {
      const o = orbs[i];
      if (!o.active) continue;
      ctx.fillStyle = 'rgba(251, 191, 36, 0.25)';
      ctx.beginPath();
      ctx.arc(o.x, o.y, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FBBF24';
      ctx.beginPath();
      ctx.arc(o.x, o.y, 8, 0, Math.PI * 2);
      ctx.fill();
    }

    // Enemy projectiles
    for (let i = 0; i < MAX_ENEMY_PROJ; i += 1) {
      const p = enemyProj[i];
      if (!p.active) continue;
      ctx.fillStyle = '#F472B6';
      ctx.beginPath();
      ctx.moveTo(p.x, p.y + p.radius);
      ctx.lineTo(p.x + p.radius, p.y);
      ctx.lineTo(p.x, p.y - p.radius);
      ctx.lineTo(p.x - p.radius, p.y);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Player bolts
    ctx.fillStyle = accent.color;
    for (let i = 0; i < MAX_BOLTS; i += 1) {
      const b = bolts[i];
      if (!b.active) continue;
      ctx.fillRect(b.x - 2.5, b.y - 10, 5, 16);
    }

    // Player craft
    drawPlayerShip(ctx, sim.playerX, PLAYER_Y, sim.superMeter >= 100, sim.invincibleTimer, elapsedSec);

    // First-move onboarding hint inside first 8s
    if (!sim.hasMoved && RAID_DURATION_SEC - sim.timeLeftSec < 8 && phase === 'playing') {
      ctx.fillStyle = 'rgba(7, 11, 20, 0.85)';
      ctx.fillRect(46, PLAYER_Y - 68, LOGICAL_W - 92, 30);
      ctx.strokeStyle = accent.color;
      ctx.strokeRect(46, PLAYER_Y - 68, LOGICAL_W - 92, 30);
      ctx.fillStyle = '#F1F5F9';
      ctx.font = '600 12px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Tap left or right to dodge', LOGICAL_W / 2, PLAYER_Y - 49);
    }

    // Particles
    for (let i = 0; i < MAX_PARTICLES; i += 1) {
      const pt = particles[i];
      if (!pt.active) continue;
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.fillRect(pt.x - pt.size / 2, pt.y - pt.size / 2, pt.size, pt.size);
    }
    ctx.globalAlpha = 1;

    // Floating feedback text
    ctx.font = '700 13px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    for (let i = 0; i < MAX_FLOAT_TEXTS; i += 1) {
      const ft = floatTexts[i];
      if (!ft.active) continue;
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
    }

    // Super strike arena flash
    if (sim.superFlashTimer > 0) {
      ctx.fillStyle = `rgba(251, 191, 36, ${sim.superFlashTimer * 0.8})`;
      ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
    }

    ctx.restore();
  }

  function tick(now) {
    if (destroyed) return;
    const rawDt = Math.min((now - lastFrameTime) / 1000, 0.05);
    lastFrameTime = now;
    if (phase === 'playing') {
      elapsedSec += rawDt;
      updateSimulation(rawDt);
    } else if (phase === 'title') {
      elapsedSec += rawDt;
    }
    renderFrame();
    rafId = window.requestAnimationFrame(tick);
  }

  // Input listeners
  let swipeStartX = null;
  const onPointerDown = (e) => {
    if (phase !== 'playing') return;
    swipeStartX = e.clientX;
  };
  const onPointerUp = (e) => {
    if (phase !== 'playing' || swipeStartX === null) return;
    const dx = e.clientX - swipeStartX;
    swipeStartX = null;
    if (Math.abs(dx) >= 24) {
      shiftLane(dx < 0 ? -1 : 1);
      return;
    }
    const rect = canvas.getBoundingClientRect();
    const relX = e.clientX - rect.left;
    if (relX < rect.width * 0.5) shiftLane(-1);
    else shiftLane(1);
  };

  const onKeyDown = (e) => {
    if (destroyed) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      if (phase === 'playing') enterPause(false);
      else if (phase === 'paused') resumeFromPause();
      else cleanupAndExit();
      return;
    }
    if (phase === 'title' && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      startPlaying();
      return;
    }
    if (phase === 'playing') {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        e.preventDefault();
        shiftLane(-1);
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        shiftLane(1);
      } else if (e.key === ' ') {
        e.preventDefault();
        triggerSuperStrike();
      }
    }
  };

  const onVisibilityChange = () => {
    if (document.hidden && phase === 'playing') {
      enterPause(false);
    }
  };
  const onWindowBlur = () => {
    if (phase === 'playing') {
      enterPause(false);
    }
  };
  const onResize = () => resizeCanvas();

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointerup', onPointerUp);
  document.addEventListener('keydown', onKeyDown);
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('blur', onWindowBlur);
  window.addEventListener('resize', onResize);

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
    canvas.removeEventListener('pointerdown', onPointerDown);
    canvas.removeEventListener('pointerup', onPointerUp);
    document.removeEventListener('keydown', onKeyDown);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('blur', onWindowBlur);
    window.removeEventListener('resize', onResize);
    canvas.style.touchAction = '';
    document.body.style.overflow = prevOverflow;
    delete document.body.dataset.state;
    audio.close();
    activeRaidInstances.delete(instanceToken);
    if (overlay.isConnected) overlay.remove();
  }

  function cleanupAndExit() {
    destroy();
    if (typeof onExit === 'function') onExit();
  }

  renderPreRaidModal();
  lastFrameTime = performance.now();
  rafId = window.requestAnimationFrame(tick);

  return { destroy };
}
