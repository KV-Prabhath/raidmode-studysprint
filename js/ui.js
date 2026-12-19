// Safe DOM helpers, toasts, modals/bottom-sheets, welcome-back pop-up, and hand-drawn SVG charts/mascot.
// Strictly avoids innerHTML with any user-supplied text.

import { formatMinutes } from './dates.js';
import { playLevelUp } from './sfx.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

export function clear(node) {
  while (node.firstChild) {
    node.removeChild(node.firstChild);
  }
}

export function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'className') {
      node.className = v;
    } else if (k === 'textContent') {
      node.textContent = String(v);
    } else if (k === 'dataset' && typeof v === 'object') {
      for (const [dk, dv] of Object.entries(v)) {
        node.dataset[dk] = String(dv);
      }
    } else if (k.startsWith('on') && typeof v === 'function') {
      node.addEventListener(k.slice(2).toLowerCase(), v);
    } else if (v === true) {
      node.setAttribute(k, '');
    } else {
      node.setAttribute(k, String(v));
    }
  }
  const list = Array.isArray(children) ? children : [children];
  for (const child of list) {
    if (child === null || child === undefined || child === false) continue;
    if (typeof child === 'string' || typeof child === 'number') {
      node.appendChild(document.createTextNode(String(child)));
    } else {
      node.appendChild(child);
    }
  }
  return node;
}

export function svgEl(tag, attrs = {}, children = []) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined) continue;
    if (k === 'textContent') {
      node.textContent = String(v);
    } else if (k === 'className') {
      node.setAttribute('class', String(v));
    } else {
      node.setAttribute(k, String(v));
    }
  }
  const list = Array.isArray(children) ? children : [children];
  for (const child of list) {
    if (child === null || child === undefined || child === false) continue;
    if (typeof child === 'string' || typeof child === 'number') {
      node.appendChild(document.createTextNode(String(child)));
    } else {
      node.appendChild(child);
    }
  }
  return node;
}

export function showToast(message, variant = 'info', durationMs = 2600) {
  const region = document.getElementById('toast-region');
  if (!region) return;

  while (region.children.length >= 2) {
    region.firstElementChild?.remove();
  }

  const toast = el('div', { className: `toast toast--${variant}`, role: 'status' }, [
    el('span', { textContent: message }),
    el(
      'button',
      {
        type: 'button',
        className: 'icon-close-btn',
        'aria-label': 'Dismiss notification',
        onClick: () => toast.remove()
      },
      '✕'
    )
  ]);

  region.appendChild(toast);
  window.setTimeout(() => {
    if (toast.isConnected) toast.remove();
  }, durationMs);
}

let activeModalCloseHandler = null;
let lastFocusedBeforeModal = null;

export function isModalOpen() {
  const backdrop = document.getElementById('modal-backdrop');
  return Boolean(backdrop && !backdrop.hidden);
}

export function closeModal() {
  const backdrop = document.getElementById('modal-backdrop');
  const body = document.getElementById('modal-body');
  if (!backdrop || backdrop.hidden) return;
  backdrop.hidden = true;
  if (body) clear(body);
  if (typeof activeModalCloseHandler === 'function') {
    const fn = activeModalCloseHandler;
    activeModalCloseHandler = null;
    fn();
  }
  if (lastFocusedBeforeModal && typeof lastFocusedBeforeModal.focus === 'function') {
    lastFocusedBeforeModal.focus();
  }
  lastFocusedBeforeModal = null;
}

export function openModal({ title, renderContent, onClose }) {
  const backdrop = document.getElementById('modal-backdrop');
  const titleEl = document.getElementById('modal-title');
  const body = document.getElementById('modal-body');
  if (!backdrop || !titleEl || !body) return;

  lastFocusedBeforeModal = document.activeElement;
  activeModalCloseHandler = onClose || null;
  titleEl.textContent = title;
  clear(body);
  renderContent(body, closeModal);
  backdrop.hidden = false;

  const focusable = body.querySelector('input, select, button, textarea, [tabindex]:not([tabindex="-1"])');
  if (focusable && typeof focusable.focus === 'function') {
    focusable.focus();
  } else {
    document.getElementById('modal-close-btn')?.focus();
  }
}

export function wireGlobalModalEvents() {
  const backdrop = document.getElementById('modal-backdrop');
  const closeBtn = document.getElementById('modal-close-btn');
  if (closeBtn) {
    closeBtn.addEventListener('click', closeModal);
  }
  if (backdrop) {
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeModal();
    });
  }
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (isModalOpen()) {
        closeModal();
      } else {
        dismissWelcomePopup();
      }
    }
  });
  // Ensure mobile soft keyboard never hides focused input fields inside modals or pages
  document.addEventListener('focusin', (e) => {
    const target = e.target;
    if (
      target instanceof HTMLElement &&
      (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA')
    ) {
      window.setTimeout(() => {
        try {
          target.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        } catch {
          // Ignore older browsers
        }
      }, 150);
    }
  });
}

export function confirmModal({ title, message, confirmLabel = 'Confirm', cancelLabel = 'Cancel', danger = false }) {
  return new Promise((resolve) => {
    let settled = false;
    openModal({
      title,
      onClose: () => {
        if (!settled) {
          settled = true;
          resolve(false);
        }
      },
      renderContent: (body, close) => {
        body.appendChild(
          el('div', { className: 'stack' }, [
            el('p', { className: 'alert-text', textContent: message }),
            el('div', { className: 'banner-actions' }, [
              el(
                'button',
                {
                  type: 'button',
                  className: danger ? 'btn btn-danger' : 'btn btn-primary',
                  onClick: () => {
                    settled = true;
                    close();
                    resolve(true);
                  }
                },
                confirmLabel
              ),
              el(
                'button',
                {
                  type: 'button',
                  className: 'btn btn-ghost',
                  onClick: () => {
                    settled = true;
                    close();
                    resolve(false);
                  }
                },
                cancelLabel
              )
            ])
          ])
        );
      }
    });
  });
}

// Smoother easeOutQuart count-up curve for mission-control KPI metrics
export function animateCounter(elNode, targetNumber, formatter, durationMs = 460) {
  if (!elNode) return;
  const target = Math.max(0, Number(targetNumber) || 0);
  const reduced =
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const prev = Number(elNode.dataset.counterVal);
  elNode.dataset.counterVal = String(target);

  if (reduced || !Number.isFinite(prev) || prev === target || typeof window === 'undefined') {
    elNode.textContent = formatter(target);
    return;
  }

  const startTime = performance.now();
  const step = (now) => {
    if (!elNode.isConnected) return;
    const t = Math.min(1, (now - startTime) / durationMs);
    const eased = 1 - Math.pow(1 - t, 4);
    const cur = Math.round(prev + (target - prev) * eased);
    elNode.textContent = formatter(cur);
    if (t < 1) {
      window.requestAnimationFrame(step);
    } else {
      elNode.textContent = formatter(target);
    }
  };
  window.requestAnimationFrame(step);
}

export function createTargetProgressRingSvg({ barPercent = 0, percent = 0, reached = false, hasTarget = false } = {}) {
  const r = 30;
  const circ = 2 * Math.PI * r;
  const clamped = hasTarget ? Math.max(0, Math.min(100, Number(barPercent) || 0)) : 0;
  const targetOffset = Number((circ * (1 - clamped / 100)).toFixed(2));
  const strokeColor = !hasTarget ? '#64748B' : reached ? '#34D399' : '#22D3EE';

  const svg = svgEl('svg', {
    id: 'hud-target-ring',
    class: `hud-target-ring ${hasTarget && clamped > 0 ? 'is-active' : ''} ${reached ? 'is-reached' : ''}`,
    viewBox: '0 0 76 76',
    width: '76',
    height: '76',
    'aria-hidden': 'true'
  });

  svg.appendChild(
    svgEl('circle', {
      class: 'hud-target-ring-halo',
      cx: '38',
      cy: '38',
      r: '35',
      fill: 'none',
      stroke: strokeColor,
      'stroke-width': '1.25',
      'stroke-dasharray': '3 6',
      opacity: hasTarget ? '0.42' : '0.16'
    })
  );

  svg.appendChild(
    svgEl('circle', {
      cx: '38',
      cy: '38',
      r: String(r),
      fill: 'rgba(7, 11, 20, 0.72)',
      stroke: 'rgba(148, 163, 184, 0.18)',
      'stroke-width': '5.5'
    })
  );

  const fillRing = svgEl('circle', {
    class: 'hud-target-ring-fill',
    'data-target-ring': '1',
    cx: '38',
    cy: '38',
    r: String(r),
    fill: 'none',
    stroke: strokeColor,
    'stroke-width': '5.5',
    'stroke-linecap': 'round',
    'stroke-dasharray': circ.toFixed(2),
    'stroke-dashoffset': circ.toFixed(2),
    transform: 'rotate(-90 38 38)'
  });
  fillRing.style.strokeDashoffset = circ.toFixed(2);
  svg.appendChild(fillRing);

  const targetPctNum = Math.round(Number(percent) || 0);
  const label = svgEl('text', {
    x: '38',
    y: '42',
    'text-anchor': 'middle',
    class: 'hud-target-ring-text',
    fill: reached ? '#34D399' : '#F8FAFC',
    textContent: hasTarget ? `${targetPctNum}%` : '—'
  });
  svg.appendChild(label);

  const prefersReduced =
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (prefersReduced || typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
    fillRing.setAttribute('stroke-dashoffset', String(targetOffset));
    fillRing.style.strokeDashoffset = String(targetOffset);
  } else {
    if (hasTarget && targetPctNum > 0) {
      label.textContent = '0%';
      animateCounter(label, targetPctNum, (v) => `${v}%`, 720);
    }
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        fillRing.setAttribute('stroke-dashoffset', String(targetOffset));
        fillRing.style.strokeDashoffset = String(targetOffset);
      });
    });
  }

  return svg;
}

export function createTrophySvg(tier) {
  const palette =
    tier === 'gold'
      ? { stroke: '#FBBF24', fill: '#F59E0B', glow: 'rgba(251, 191, 36, 0.25)', label: 'Gold Trophy' }
      : tier === 'silver'
        ? { stroke: '#E2E8F0', fill: '#94A3B8', glow: 'rgba(226, 232, 240, 0.2)', label: 'Silver Trophy' }
        : tier === 'bronze'
          ? { stroke: '#F59E0B', fill: '#B45309', glow: 'rgba(245, 158, 11, 0.2)', label: 'Bronze Trophy' }
          : { stroke: '#F472B6', fill: '#9D174D', glow: 'rgba(244, 114, 182, 0.2)', label: 'Raid Shield' };

  return svgEl(
    'svg',
    {
      viewBox: '0 0 80 80',
      width: '72',
      height: '72',
      role: 'img',
      'aria-label': palette.label,
      style: 'margin: 0 auto; display: block;'
    },
    [
      svgEl('circle', { cx: '40', cy: '40', r: '34', fill: palette.glow }),
      svgEl('path', {
        d: 'M26 20 H54 V34 C54 44 47 50 40 50 C33 50 26 44 26 34 Z',
        fill: '#0B1120',
        stroke: palette.stroke,
        'stroke-width': '3'
      }),
      svgEl('path', {
        d: 'M26 24 H18 C16 32 20 38 26 38 M54 24 H62 C64 32 60 38 54 38',
        fill: 'none',
        stroke: palette.stroke,
        'stroke-width': '2.5',
        'stroke-linecap': 'round'
      }),
      svgEl('rect', { x: '37', y: '50', width: '6', height: '10', fill: palette.fill }),
      svgEl('rect', { x: '27', y: '60', width: '26', height: '6', rx: '2', fill: palette.stroke }),
      svgEl('polygon', { points: '40,26 43,32 49,33 44,37 45,43 40,40 35,43 36,37 31,33 37,32', fill: palette.stroke })
    ]
  );
}

export function showLevelUpModal({ heading, title, detail }) {
  playLevelUp();
  openModal({
    title: heading,
    renderContent: (body, close) => {
      const confettiBits = el(
        'div',
        { className: 'confetti-bits', 'aria-hidden': 'true' },
        Array.from({ length: 10 }, () => el('span', { className: 'confetti-bit' }))
      );

      const emblem = svgEl('svg', { viewBox: '0 0 80 80', width: '68', height: '68', 'aria-hidden': 'true', style: 'margin: 0 auto 6px; display: block;' }, [
        svgEl('polygon', { points: '40,4 72,22 72,58 40,76 8,58 8,22', fill: '#0B1120', stroke: '#FBBF24', 'stroke-width': '3' }),
        svgEl('polygon', { points: '40,16 46,32 62,34 50,44 53,60 40,52 27,60 30,44 18,34 34,32', fill: '#22D3EE' })
      ]);

      body.appendChild(
        el('div', { className: 'stack' }, [
          el('div', { className: 'confetti-stage levelup-glow levelup-stage--large' }, [
            confettiBits,
            emblem,
            el('h3', { className: 'view-title', textContent: title }),
            el('p', { className: 'panel-sub', textContent: detail })
          ]),
          el(
            'button',
            {
              type: 'button',
              className: 'btn btn-primary',
              onClick: close
            },
            'Continue Mission'
          )
        ])
      );
    }
  });
}

export function dismissWelcomePopup() {
  const region = document.getElementById('welcome-popup-region');
  if (region) clear(region);
}

export function showWelcomeBackPopup({ briefing, onStartFocus, onLogMission }) {
  const region = document.getElementById('welcome-popup-region');
  if (!region || !briefing) return;
  clear(region);

  const list = el(
    'ul',
    { className: 'welcome-list' },
    briefing.items.map((txt) => el('li', { textContent: txt }))
  );

  const popup = el(
    'aside',
    {
      className: 'welcome-popup',
      role: 'region',
      'aria-label': 'Welcome back briefing'
    },
    [
      el('div', { className: 'welcome-popup-head' }, [
        el('h2', { className: 'welcome-popup-title', textContent: 'WELCOME BACK BRIEFING' }),
        el(
          'button',
          {
            type: 'button',
            className: 'icon-close-btn',
            'aria-label': 'Close welcome briefing',
            onClick: dismissWelcomePopup
          },
          '✕'
        )
      ]),
      list,
      el('div', { className: 'banner-actions' }, [
        el(
          'button',
          {
            type: 'button',
            className: 'btn btn-primary btn-sm',
            onClick: () => {
              dismissWelcomePopup();
              onStartFocus(briefing.focusGoalMins);
            }
          },
          `Start ${briefing.focusGoalMins}m Focus Timer`
        ),
        el(
          'button',
          {
            type: 'button',
            className: 'btn btn-secondary btn-sm',
            onClick: () => {
              dismissWelcomePopup();
              onLogMission();
            }
          },
          'Log Mission'
        )
      ])
    ]
  );

  region.appendChild(popup);
}

// Improvement: Bespoke geometric cyber-owl SVG aligned to #070B14 / #0F172A / #141D30 surfaces
// with corner reticle ticks, faceted visor armor, and balanced dual-optic cyan glow.
export function createCyberOwlSvg() {
  return svgEl(
    'svg',
    {
      viewBox: '0 0 120 120',
      width: '108',
      height: '108',
      role: 'img',
      'aria-label': 'RAIDMODE cyber-owl mascot'
    },
    [
      svgEl('defs', {}, [
        svgEl('linearGradient', { id: 'owlHullGrad', x1: '0', y1: '0', x2: '0', y2: '1' }, [
          svgEl('stop', { offset: '0%', 'stop-color': '#141D30' }),
          svgEl('stop', { offset: '100%', 'stop-color': '#070B14' })
        ]),
        svgEl('linearGradient', { id: 'owlCyanGrad', x1: '0', y1: '0', x2: '1', y2: '1' }, [
          svgEl('stop', { offset: '0%', 'stop-color': '#67E8F9' }),
          svgEl('stop', { offset: '100%', 'stop-color': '#22D3EE' })
        ]),
        svgEl('radialGradient', { id: 'owlAuraGrad', cx: '50%', cy: '46%', r: '50%' }, [
          svgEl('stop', { offset: '0%', 'stop-color': '#22D3EE', 'stop-opacity': '0.26' }),
          svgEl('stop', { offset: '100%', 'stop-color': '#22D3EE', 'stop-opacity': '0' })
        ])
      ]),
      // Ambient radial aura + tactical corner reticle ticks
      svgEl('circle', { cx: '60', cy: '58', r: '52', fill: 'url(#owlAuraGrad)' }),
      svgEl('circle', {
        cx: '60',
        cy: '60',
        r: '51',
        fill: 'none',
        stroke: 'rgba(34,211,238,0.2)',
        'stroke-width': '1',
        'stroke-dasharray': '4 5'
      }),
      svgEl('path', {
        d: 'M14 22 V14 H22 M98 14 H106 V22 M14 98 V106 H22 M98 106 H106 V98',
        fill: 'none',
        stroke: 'rgba(34,211,238,0.45)',
        'stroke-width': '1.4',
        'stroke-linecap': 'round'
      }),
      // Outer faceted shield
      svgEl('polygon', {
        points: '60,9 101,30 101,85 60,111 19,85 19,30',
        fill: 'url(#owlHullGrad)',
        stroke: 'url(#owlCyanGrad)',
        'stroke-width': '2.1'
      }),
      // Inner chamfered frame
      svgEl('polygon', {
        points: '60,15 95,34 95,81 60,104 25,81 25,34',
        fill: 'none',
        stroke: 'rgba(148,163,184,0.22)',
        'stroke-width': '1'
      }),
      // Swept tactical ear tufts
      svgEl('polygon', {
        points: '25,36 42,19 52,37 36,42',
        fill: '#141D30',
        stroke: '#22D3EE',
        'stroke-width': '1.8',
        'stroke-linejoin': 'round'
      }),
      svgEl('polygon', {
        points: '95,36 78,19 68,37 84,42',
        fill: '#141D30',
        stroke: '#22D3EE',
        'stroke-width': '1.8',
        'stroke-linejoin': 'round'
      }),
      // Gold brow crest plate
      svgEl('polygon', {
        points: '46,36 60,29 74,36 60,44',
        fill: '#0F172A',
        stroke: '#FBBF24',
        'stroke-width': '1.6'
      }),
      // Recessed visor housing
      svgEl('path', {
        d: 'M28 46 L42 42 L78 42 L92 46 L88 66 L70 70 L50 70 L32 66 Z',
        fill: '#070B14',
        stroke: '#22D3EE',
        'stroke-width': '2',
        'stroke-linejoin': 'round'
      }),
      // Dual-ring cyan optics
      svgEl('circle', { cx: '45', cy: '56', r: '8', fill: 'rgba(34,211,238,0.16)', stroke: '#22D3EE', 'stroke-width': '1.5' }),
      svgEl('circle', { cx: '45', cy: '56', r: '3.5', fill: '#67E8F9' }),
      svgEl('circle', { cx: '75', cy: '56', r: '8', fill: 'rgba(34,211,238,0.16)', stroke: '#22D3EE', 'stroke-width': '1.5' }),
      svgEl('circle', { cx: '75', cy: '56', r: '3.5', fill: '#67E8F9' }),
      // Optical bridge + diamond beak
      svgEl('line', { x1: '55', y1: '55', x2: '65', y2: '55', stroke: '#FBBF24', 'stroke-width': '1.8', 'stroke-linecap': 'round' }),
      svgEl('polygon', { points: '55,66 65,66 60,79', fill: '#FBBF24' }),
      // Wing chevrons
      svgEl('path', {
        d: 'M32 76 L60 88 L88 76',
        fill: 'none',
        stroke: '#34D399',
        'stroke-width': '2',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round'
      }),
      svgEl('path', {
        d: 'M40 87 L60 96 L80 87',
        fill: 'none',
        stroke: 'rgba(34,211,238,0.55)',
        'stroke-width': '1.6',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round'
      })
    ]
  );
}

// Empty chart radar pulse glyph
function createEmptyChartGlyph() {
  return el('div', { className: 'empty-scan-pulse', 'aria-hidden': 'true' }, [
    svgEl('svg', { width: '22', height: '22', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round' }, [
      svgEl('circle', { cx: '12', cy: '12', r: '8', opacity: '0.45' }),
      svgEl('path', { d: 'M12 4 A8 8 0 0 1 20 12' }),
      svgEl('circle', { cx: '12', cy: '12', r: '2.2', fill: 'currentColor' })
    ])
  ]);
}

// Improvement: Tighter 390x224 viewBox boosts label legibility at 360px mobile without overlap,
// softer translucent fills, faint grid lines, and crisp tabular numeric labels.
export function createWeeklyBarChartSvg(perSubjectWeek) {
  if (!perSubjectWeek || perSubjectWeek.length === 0) {
    return el('div', { className: 'empty-state empty-state--chart' }, [
      createEmptyChartGlyph(),
      el('p', { textContent: 'No sessions logged in the last 7 days yet. Log a mission to populate this chart.' })
    ]);
  }

  const width = 390;
  const height = 224;
  const padLeft = 38;
  const padRight = 14;
  const padTop = 30;
  const padBottom = 50;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const maxMinutes = Math.max(60, ...perSubjectWeek.map((s) => s.minutes));
  const count = perSubjectWeek.length;
  const slotW = plotW / count;
  const barW = Math.min(38, Math.max(16, slotW * 0.54));

  const svg = svgEl('svg', {
    class: 'chart-svg',
    viewBox: `0 0 ${width} ${height}`,
    role: 'img',
    'aria-label': 'Hours per subject, last 7 days'
  });

  // Softer translucent gradient bar fills matching cyan palette
  svg.appendChild(
    svgEl('defs', {}, [
      svgEl('linearGradient', { id: 'raidBarPrimary', x1: '0', y1: '0', x2: '0', y2: '1' }, [
        svgEl('stop', { offset: '0%', 'stop-color': '#67E8F9', 'stop-opacity': '0.88' }),
        svgEl('stop', { offset: '50%', 'stop-color': '#22D3EE', 'stop-opacity': '0.68' }),
        svgEl('stop', { offset: '100%', 'stop-color': '#0284C7', 'stop-opacity': '0.24' })
      ]),
      svgEl('linearGradient', { id: 'raidBarSecondary', x1: '0', y1: '0', x2: '0', y2: '1' }, [
        svgEl('stop', { offset: '0%', 'stop-color': '#38BDF8', 'stop-opacity': '0.78' }),
        svgEl('stop', { offset: '100%', 'stop-color': '#0369A1', 'stop-opacity': '0.2' })
      ])
    ])
  );

  // Faint horizontal grid lines (top, mid, bottom)
  for (let i = 0; i <= 2; i += 1) {
    const y = padTop + (plotH * i) / 2;
    svg.appendChild(
      svgEl('line', {
        x1: padLeft,
        y1: y,
        x2: width - padRight,
        y2: y,
        stroke: 'rgba(148,163,184,0.12)',
        'stroke-dasharray': i < 2 ? '3 5' : null,
        'stroke-width': '1'
      })
    );
  }

  const baseY = padTop + plotH;
  svg.appendChild(
    svgEl('line', {
      x1: padLeft,
      y1: baseY,
      x2: width - padRight,
      y2: baseY,
      stroke: 'rgba(148,163,184,0.3)',
      'stroke-width': '1.2'
    })
  );

  // Clear Y-axis ticks (max, mid, 0h)
  const maxHrsLabel = `${(maxMinutes / 60).toFixed(1)}h`;
  const midHrsLabel = `${(maxMinutes / 120).toFixed(1)}h`;
  [
    { y: padTop + 4, text: maxHrsLabel },
    { y: padTop + plotH / 2 + 4, text: midHrsLabel },
    { y: baseY + 3, text: '0h' }
  ].forEach((tick) => {
    svg.appendChild(
      svgEl('text', {
        x: padLeft - 7,
        y: tick.y,
        fill: '#9DB0CA',
        'font-size': '9.5',
        'font-family': 'JetBrains Mono, monospace',
        'text-anchor': 'end',
        textContent: tick.text
      })
    );
  });

  const maxChars = count >= 6 ? 5 : count >= 4 ? 7 : 12;
  const valFontSize = count >= 6 ? '9' : '10';

  perSubjectWeek.forEach((item, idx) => {
    const cx = padLeft + slotW * idx + slotW / 2;
    const barH = Math.max(4, Math.round((item.minutes / maxMinutes) * plotH));
    const x = cx - barW / 2;
    const y = baseY - barH;

    // Subtle vertical guide behind bar
    svg.appendChild(
      svgEl('line', {
        x1: cx,
        y1: padTop,
        x2: cx,
        y2: baseY,
        stroke: 'rgba(148,163,184,0.06)',
        'stroke-width': '1'
      })
    );

    svg.appendChild(
      svgEl('rect', {
        x,
        y,
        width: barW,
        height: barH,
        rx: '6',
        fill: idx === 0 ? 'url(#raidBarPrimary)' : 'url(#raidBarSecondary)',
        stroke: idx === 0 ? 'rgba(103,232,249,0.52)' : 'rgba(56,189,248,0.32)',
        'stroke-width': '1'
      })
    );

    // Non-overlapping numeric label above each bar (staggered when dense)
    const valLabel = item.minutes >= 60 ? formatMinutes(item.minutes) : `${item.minutes}m`;
    const staggerOffset = count >= 5 && idx % 2 === 1 ? -11 : 0;
    const labelY = Math.max(12, y - 7 + staggerOffset);

    svg.appendChild(
      svgEl('text', {
        x: cx,
        y: labelY,
        fill: '#F8FAFC',
        'font-size': valFontSize,
        'font-weight': '600',
        'font-family': 'JetBrains Mono, monospace',
        'text-anchor': 'middle',
        textContent: valLabel
      })
    );

    const shortName = item.subject.length > maxChars ? `${item.subject.slice(0, maxChars - 1)}…` : item.subject;
    const xLabelY = count >= 6 && idx % 2 === 1 ? baseY + 32 : baseY + 19;
    svg.appendChild(
      svgEl('text', {
        x: cx,
        y: xLabelY,
        fill: '#DCE6F4',
        'font-size': count >= 6 ? '9.5' : '10.5',
        'font-weight': '500',
        'text-anchor': 'middle',
        textContent: shortName
      })
    );
  });

  return el('div', { className: 'chart-wrap' }, svg);
}

export function createGearIconSvg(gearId, color = '#22D3EE', size = 28) {
  const svg = svgEl('svg', {
    viewBox: '0 0 24 24',
    width: String(size),
    height: String(size),
    fill: 'none',
    stroke: color,
    'stroke-width': '1.8',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
    className: 'gear-svg'
  });

  switch (gearId) {
    case 'visor':
      svg.appendChild(svgEl('path', { d: 'M2 9c2-3 5-4 10-4s8 1 10 4c-1 5-4 9-10 9S3 14 2 9z' }));
      svg.appendChild(svgEl('circle', { cx: '12', cy: '10', r: '2.5' }));
      svg.appendChild(svgEl('line', { x1: '12', y1: '5', x2: '12', y2: '7.5' }));
      svg.appendChild(svgEl('line', { x1: '12', y1: '12.5', x2: '12', y2: '15' }));
      svg.appendChild(svgEl('line', { x1: '7', y1: '10', x2: '9.5', y2: '10' }));
      svg.appendChild(svgEl('line', { x1: '14.5', y1: '10', x2: '17', y2: '10' }));
      break;
    case 'chrono':
      svg.appendChild(svgEl('circle', { cx: '12', cy: '13', r: '8' }));
      svg.appendChild(svgEl('path', { d: 'M12 9v4l3 2' }));
      svg.appendChild(svgEl('line', { x1: '12', y1: '5', x2: '12', y2: '2' }));
      svg.appendChild(svgEl('line', { x1: '9', y1: '2', x2: '15', y2: '2' }));
      svg.appendChild(svgEl('path', { d: 'M19 6l-1.5 1.5M5 6l1.5 1.5' }));
      break;
    case 'quill':
      svg.appendChild(svgEl('path', { d: 'M20 3c-4 1-8 4-10 8l-4 4 1 2 2 1 4-4c4-2 7-6 8-11z' }));
      svg.appendChild(svgEl('line', { x1: '4', y1: '21', x2: '7', y2: '20' }));
      svg.appendChild(svgEl('line', { x1: '13', y1: '8', x2: '16', y2: '11' }));
      break;
    case 'suit':
      svg.appendChild(svgEl('path', { d: 'M7 3h10l3 4-2 7-3-1v8H9v-8L6 14 4 7l3-4z' }));
      svg.appendChild(svgEl('circle', { cx: '12', cy: '9', r: '2' }));
      svg.appendChild(svgEl('line', { x1: '9', y1: '3', x2: '9', y2: '7' }));
      svg.appendChild(svgEl('line', { x1: '15', y1: '3', x2: '15', y2: '7' }));
      break;
    case 'cowl':
      svg.appendChild(svgEl('path', { d: 'M4 14c0-5 3.5-9 8-9s8 4 8 9c0 4-3 6-8 6s-8-2-8-6z' }));
      svg.appendChild(svgEl('path', { d: 'M7 13h10' }));
      svg.appendChild(svgEl('path', { d: 'M9 10l3 2 3-2' }));
      svg.appendChild(svgEl('circle', { cx: '12', cy: '6.5', r: '1.5', fill: color }));
      break;
    case 'aegis':
      svg.appendChild(svgEl('path', { d: 'M12 2l8 4v6c0 5.5-3.5 10-8 11C7.5 22 4 17.5 4 12V6l8-4z' }));
      svg.appendChild(svgEl('line', { x1: '12', y1: '6', x2: '12', y2: '19' }));
      svg.appendChild(svgEl('path', { d: 'M8 10l4-2 4 2' }));
      svg.appendChild(svgEl('path', { d: 'M8 14l4-2 4 2' }));
      break;
    case 'reactor':
      svg.appendChild(svgEl('circle', { cx: '12', cy: '12', r: '9' }));
      svg.appendChild(svgEl('circle', { cx: '12', cy: '12', r: '4' }));
      svg.appendChild(svgEl('line', { x1: '12', y1: '3', x2: '12', y2: '6' }));
      svg.appendChild(svgEl('line', { x1: '12', y1: '18', x2: '12', y2: '21' }));
      svg.appendChild(svgEl('line', { x1: '3', y1: '12', x2: '6', y2: '12' }));
      svg.appendChild(svgEl('line', { x1: '18', y1: '12', x2: '21', y2: '12' }));
      break;
    case 'wings':
    default:
      svg.appendChild(svgEl('path', { d: 'M12 3l3 6 7 2-8 3 1 6-3-3-3 3 1-6-8-3 7-2 3-6z' }));
      svg.appendChild(svgEl('line', { x1: '12', y1: '14', x2: '12', y2: '18' }));
      svg.appendChild(svgEl('path', { d: 'M10 16l2 2 2-2' }));
      break;
  }

  return svg;
}

export function createFlightVelocityGaugeSvg({ mach, status }) {
  const svg = svgEl('svg', {
    viewBox: '0 0 280 182',
    className: 'velocity-gauge-svg',
    'aria-hidden': 'true'
  });

  const cx = 140;
  const cy = 104;
  const r = 82;
  const startAngle = 140;
  const totalSweep = 260;

  // Background arc
  const startRad = (startAngle * Math.PI) / 180;
  const endRad = ((startAngle + totalSweep) * Math.PI) / 180;
  const bgPath = `M ${(cx + r * Math.cos(startRad)).toFixed(2)} ${(cy + r * Math.sin(startRad)).toFixed(2)} A ${r} ${r} 0 1 1 ${(cx + r * Math.cos(endRad)).toFixed(2)} ${(cy + r * Math.sin(endRad)).toFixed(2)}`;

  svg.appendChild(
    svgEl('path', {
      d: bgPath,
      fill: 'none',
      stroke: 'rgba(30, 41, 59, 0.75)',
      'stroke-width': '10',
      'stroke-linecap': 'round'
    })
  );

  // Tick marks for Mach levels
  const ticks = [
    { label: '0M', val: 0.0 },
    { label: '0.8M', val: 0.8 },
    { label: '1.2M', val: 1.2 },
    { label: '2.0M', val: 2.0 }
  ];
  ticks.forEach((tk) => {
    const tRatio = Math.min(1, Math.max(0, tk.val / 2.5));
    const angle = (startAngle + totalSweep * tRatio) * (Math.PI / 180);
    const x1 = cx + (r - 9) * Math.cos(angle);
    const y1 = cy + (r - 9) * Math.sin(angle);
    const x2 = cx + (r + 9) * Math.cos(angle);
    const y2 = cy + (r + 9) * Math.sin(angle);
    svg.appendChild(
      svgEl('line', {
        x1: x1.toFixed(1),
        y1: y1.toFixed(1),
        x2: x2.toFixed(1),
        y2: y2.toFixed(1),
        stroke: 'rgba(148, 163, 184, 0.35)',
        'stroke-width': '1.5'
      })
    );
  });

  // Active progress arc
  const clampedMach = Math.max(0, Math.min(3.0, mach));
  const ratio = Math.min(1, Math.max(0, clampedMach / 2.5));

  if (ratio > 0.02) {
    const pAngle = startAngle + totalSweep * ratio;
    const pRad = (pAngle * Math.PI) / 180;
    const largeArc = totalSweep * ratio > 180 ? '1' : '0';
    const activePath = `M ${(cx + r * Math.cos(startRad)).toFixed(2)} ${(cy + r * Math.sin(startRad)).toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${(cx + r * Math.cos(pRad)).toFixed(2)} ${(cy + r * Math.sin(pRad)).toFixed(2)}`;

    svg.appendChild(
      svgEl('path', {
        d: activePath,
        fill: 'none',
        stroke: status.color,
        'stroke-width': '10',
        'stroke-linecap': 'round'
      })
    );
  }

  // Outer-rim indicator along the arc (never intrudes into inner text area)
  const needleAngle = (startAngle + totalSweep * ratio) * (Math.PI / 180);
  const nInnerX = cx + (r - 3) * Math.cos(needleAngle);
  const nInnerY = cy + (r - 3) * Math.sin(needleAngle);
  const nOuterX = cx + (r + 10) * Math.cos(needleAngle);
  const nOuterY = cy + (r + 10) * Math.sin(needleAngle);
  const tipX = cx + r * Math.cos(needleAngle);
  const tipY = cy + r * Math.sin(needleAngle);

  svg.appendChild(
    svgEl('line', {
      x1: nInnerX.toFixed(1),
      y1: nInnerY.toFixed(1),
      x2: nOuterX.toFixed(1),
      y2: nOuterY.toFixed(1),
      stroke: '#F8FAFC',
      'stroke-width': '2.5',
      'stroke-linecap': 'round'
    })
  );

  svg.appendChild(
    svgEl('circle', {
      cx: tipX.toFixed(1),
      cy: tipY.toFixed(1),
      r: '4.5',
      fill: '#F8FAFC',
      stroke: status.color,
      'stroke-width': '2'
    })
  );

  // Center Mach Text
  svg.appendChild(
    svgEl('text', {
      x: cx.toFixed(1),
      y: (cy - 4).toFixed(1),
      'text-anchor': 'middle',
      fill: '#F8FAFC',
      'font-family': 'Outfit, sans-serif',
      'font-size': '24',
      'font-weight': '800',
      'letter-spacing': '0.02em'
    }, `Mach ${mach.toFixed(2)}`)
  );

  // Subtext Tier (sized proportionally to clear inner arc margins cleanly)
  svg.appendChild(
    svgEl('text', {
      x: cx.toFixed(1),
      y: (cy + 19).toFixed(1),
      'text-anchor': 'middle',
      fill: status.color,
      'font-family': 'Outfit, sans-serif',
      'font-size': '8.5',
      'font-weight': '700',
      'letter-spacing': '0.06em'
    }, status.label.toUpperCase())
  );

  return svg;
}

export function createReconHeatmapElement(heatmapData, onSelectDay) {
  const wrap = el('div', { className: 'recon-heatmap-container' });

  // Summary Row
  const statsRow = el('div', { className: 'recon-stats-row' }, [
    el('div', { className: 'recon-stat-item' }, [
      el('span', { className: 'recon-stat-label', textContent: 'Active Recon Days' }),
      el('span', { className: 'recon-stat-val', textContent: `${heatmapData.activeDaysCount}/${heatmapData.totalDays}` })
    ]),
    el('div', { className: 'recon-stat-item' }, [
      el('span', { className: 'recon-stat-label', textContent: 'Longest Streak' }),
      el('span', { className: 'recon-stat-val text-amber', textContent: `${heatmapData.longestStreak} Days` })
    ]),
    el('div', { className: 'recon-stat-item' }, [
      el('span', { className: 'recon-stat-label', textContent: 'Total Flight Time' }),
      el('span', { className: 'recon-stat-val text-cyan', textContent: `${(heatmapData.totalMinutes / 60).toFixed(1)} hrs` })
    ])
  ]);
  wrap.appendChild(statsRow);

  // Detail display banner that updates on hover/focus/tap
  const detailBanner = el('div', {
    className: 'recon-detail-banner',
    textContent: 'Hover or tap any mission recon cell to view daily sorties.'
  });

  function updateDetail(day) {
    if (day.isFuture) {
      detailBanner.textContent = `📅 ${day.date} • Future mission horizon (Uncharted)`;
      return;
    }
    const hoursStr = (Number(day.minutes || 0) / 60).toFixed(1);
    const minsStr = Number(day.minutes || 0) > 0 ? `${day.minutes} mins (${hoursStr} hrs)` : 'No sorties logged (Standby)';
    const intensityLabels = ['Level 0 (Standby)', 'Level 1 (Patrol)', 'Level 2 (Tactical)', 'Level 3 (Combat)', 'Level 4 (Apex Overdrive)'];
    detailBanner.textContent = `📅 ${day.date}${day.isToday ? ' [TODAY]' : ''} • ${minsStr} • ${intensityLabels[day.level] || 'Level 0'}`;
  }

  // Grid wrapper with horizontal scroll protection
  const gridScroll = el('div', { className: 'recon-grid-scroll' });
  const grid = el('div', { className: 'recon-heatmap-grid', role: 'grid', 'aria-label': 'Tactical Recon Heatmap' });

  // Weekday column
  const weekdaysCol = el('div', { className: 'recon-weekdays-col', 'aria-hidden': 'true' }, [
    el('span', { className: 'recon-weekday-label', textContent: 'M' }),
    el('span', { className: 'recon-weekday-label', textContent: '' }),
    el('span', { className: 'recon-weekday-label', textContent: 'W' }),
    el('span', { className: 'recon-weekday-label', textContent: '' }),
    el('span', { className: 'recon-weekday-label', textContent: 'F' }),
    el('span', { className: 'recon-weekday-label', textContent: '' }),
    el('span', { className: 'recon-weekday-label', textContent: 'S' })
  ]);
  grid.appendChild(weekdaysCol);

  // Week columns
  heatmapData.weeks.forEach((week) => {
    const col = el('div', { className: 'recon-week-col', role: 'row' });
    week.forEach((day) => {
      const hoursStr = (Number(day.minutes || 0) / 60).toFixed(1);
      const cellLabel = `${day.date}: ${day.minutes || 0} mins (${hoursStr}h)${day.isToday ? ' [TODAY]' : ''}`;
      const cell = el('button', {
        type: 'button',
        className: `recon-cell level-${day.level || 0}${day.isToday ? ' is-today' : ''}${day.isFuture ? ' is-future' : ''}`,
        role: 'gridcell',
        'aria-label': cellLabel,
        tabIndex: day.isFuture ? -1 : 0,
        disabled: Boolean(day.isFuture),
        onMouseEnter: () => updateDetail(day),
        onFocus: () => updateDetail(day),
        onClick: () => {
          updateDetail(day);
          if (typeof onSelectDay === 'function') onSelectDay(day);
        }
      });
      col.appendChild(cell);
    });
    grid.appendChild(col);
  });

  gridScroll.appendChild(grid);
  wrap.appendChild(gridScroll);

  // Footer Legend
  const legend = el('div', { className: 'recon-legend' }, [
    el('span', { className: 'recon-legend-label', textContent: 'Sortie Density:' }),
    el('span', { className: 'recon-legend-text', textContent: '0h' }),
    el('span', { className: 'recon-cell-sample level-0', title: '0m' }),
    el('span', { className: 'recon-cell-sample level-1', title: '1-30m' }),
    el('span', { className: 'recon-cell-sample level-2', title: '31-60m' }),
    el('span', { className: 'recon-cell-sample level-3', title: '61-120m' }),
    el('span', { className: 'recon-cell-sample level-4', title: '120m+' }),
    el('span', { className: 'recon-legend-text', textContent: '2h+' })
  ]);

  const footerRow = el('div', { className: 'recon-footer-row' }, [detailBanner, legend]);
  wrap.appendChild(footerRow);

  return wrap;
}

// Skill Matrix: 8-axis SVG radar at 3+ subjects; horizontal bar fallback below 3 subjects.
export function createSkillMatrixVisual(axes) {
  if (!axes || axes.length === 0) {
    return el('div', { className: 'empty-state empty-state--chart' }, [
      createEmptyChartGlyph(),
      el('p', { textContent: 'No skill XP recorded yet. Log your first mission to activate the Skill Matrix.' })
    ]);
  }

  if (axes.length < 3) {
    const maxXp = Math.max(20, ...axes.map((a) => a.xp));
    const list = el('div', { className: 'horiz-bars', dataset: { matrixMode: 'bars' } });
    for (const item of axes) {
      const pct = Math.min(100, Math.round((item.xp / maxXp) * 100));
      const dimmed = item.status.tier !== 'fresh';
      const fillClass =
        item.status.tier === 'rusty'
          ? 'progress-fill progress-fill--magenta'
          : item.status.tier === 'fading'
            ? 'progress-fill progress-fill--amber'
            : 'progress-fill';

      list.appendChild(
        el('div', { className: 'horiz-bar-row', style: dimmed ? 'opacity: 0.78' : '' }, [
          el('div', { className: 'horiz-bar-head' }, [
            el('span', { textContent: `${item.subject} (Lv.${item.levelInfo.level})` }),
            el('span', {
              className: 'mission-meta',
              textContent: `${item.xp} XP · ${item.status.label}`
            })
          ]),
          el('div', { className: 'progress-track' }, [
            el('div', { className: fillClass, style: `width: ${pct}%` })
          ])
        ])
      );
    }
    list.appendChild(
      el('p', {
        className: 'field-hint',
        textContent: 'Log missions across 3 or more subjects to unlock the full radar polygon.'
      })
    );
    return list;
  }

  // Improvement: Balanced 408x264 viewBox (maxR 86) fills card width cleanly at 360px
  // while keeping generous lateral margins so vertex labels never clip or overlap.
  const viewW = 408;
  const viewH = 264;
  const cx = viewW / 2;
  const cy = viewH / 2 + 6;
  const maxR = 86;
  const n = axes.length;
  const maxXp = Math.max(40, ...axes.map((a) => a.xp));

  const svg = svgEl('svg', {
    class: 'chart-svg',
    viewBox: `0 0 ${viewW} ${viewH}`,
    role: 'img',
    'aria-label': 'Skill Matrix radar chart',
    'data-matrix-mode': 'radar'
  });

  svg.appendChild(
    svgEl('defs', {}, [
      svgEl('radialGradient', { id: 'raidRadarFill', cx: '50%', cy: '50%', r: '55%' }, [
        svgEl('stop', { offset: '0%', 'stop-color': '#22D3EE', 'stop-opacity': '0.32' }),
        svgEl('stop', { offset: '100%', 'stop-color': '#38BDF8', 'stop-opacity': '0.09' })
      ])
    ])
  );

  // Concentric rings (faint dashed inner rings + clean outer ring)
  [0.33, 0.66, 1].forEach((ratio, idx) => {
    const pts = [];
    for (let i = 0; i < n; i += 1) {
      const angle = (Math.PI * 2 * i) / n - Math.PI / 2;
      const r = maxR * ratio;
      pts.push(`${(cx + Math.cos(angle) * r).toFixed(1)},${(cy + Math.sin(angle) * r).toFixed(1)}`);
    }
    svg.appendChild(
      svgEl('polygon', {
        points: pts.join(' '),
        fill: idx === 2 ? 'rgba(15,23,42,0.44)' : 'none',
        stroke: idx === 2 ? 'rgba(148,163,184,0.22)' : 'rgba(148,163,184,0.12)',
        'stroke-dasharray': idx < 2 ? '3 4' : null,
        'stroke-width': '1'
      })
    );
  });

  const dataPts = [];
  for (let i = 0; i < n; i += 1) {
    const item = axes[i];
    const angle = (Math.PI * 2 * i) / n - Math.PI / 2;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const outerX = cx + cos * maxR;
    const outerY = cy + sin * maxR;
    const dimmed = item.status.tier !== 'fresh';

    svg.appendChild(
      svgEl('line', {
        x1: cx,
        y1: cy,
        x2: outerX.toFixed(1),
        y2: outerY.toFixed(1),
        stroke: dimmed ? 'rgba(244,114,182,0.28)' : 'rgba(148,163,184,0.18)',
        'stroke-width': '1'
      })
    );

    const ratio = Math.max(0.14, item.xp / maxXp);
    const px = cx + cos * (maxR * ratio);
    const py = cy + sin * (maxR * ratio);
    dataPts.push({ px, py, item, dimmed });

    const labelR = maxR + 18;
    const lx = cx + cos * labelR;
    const ly = Math.max(18, Math.min(viewH - 12, cy + sin * labelR));
    const anchor = Math.abs(cos) < 0.22 ? 'middle' : cos > 0 ? 'start' : 'end';
    const maxLen = n >= 7 ? 8 : n >= 5 ? 10 : 12;
    const shortName = item.subject.length > maxLen ? `${item.subject.slice(0, maxLen - 1)}…` : item.subject;

    const labelEl = svgEl(
      'text',
      {
        x: lx.toFixed(1),
        y: (ly + 3).toFixed(1),
        fill: dimmed ? '#9DB0CA' : '#F8FAFC',
        'font-size': n >= 7 ? '10' : '11',
        'font-weight': dimmed ? '400' : '600',
        'text-anchor': anchor,
        opacity: dimmed ? '0.82' : '1'
      },
      [
        svgEl('tspan', { textContent: shortName }),
        svgEl('tspan', {
          textContent: ` ${item.xp}`,
          fill: dimmed ? '#94A3B8' : '#22D3EE',
          'font-family': 'JetBrains Mono, monospace',
          'font-size': '9.8'
        })
      ]
    );
    svg.appendChild(labelEl);
  }

  svg.appendChild(
    svgEl('polygon', {
      points: dataPts.map((p) => `${p.px.toFixed(1)},${p.py.toFixed(1)}`).join(' '),
      fill: 'url(#raidRadarFill)',
      stroke: '#22D3EE',
      'stroke-width': '2',
      'stroke-linejoin': 'round'
    })
  );

  for (const pt of dataPts) {
    const color =
      pt.item.status.tier === 'rusty'
        ? '#F472B6'
        : pt.item.status.tier === 'fading'
          ? '#FBBF24'
          : '#22D3EE';
    svg.appendChild(
      svgEl('circle', {
        cx: pt.px.toFixed(1),
        cy: pt.py.toFixed(1),
        r: '7',
        fill: color,
        opacity: pt.dimmed ? '0.16' : '0.24'
      })
    );
    svg.appendChild(
      svgEl('circle', {
        cx: pt.px.toFixed(1),
        cy: pt.py.toFixed(1),
        r: '4',
        fill: color,
        stroke: '#0F172A',
        'stroke-width': '1.4',
        opacity: pt.dimmed ? '0.85' : '1'
      })
    );
  }

  return el('div', { className: 'chart-wrap' }, svg);
}
