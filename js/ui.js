// Safe DOM helpers, toasts, modals/bottom-sheets, welcome-back pop-up, and hand-drawn SVG charts/mascot.
// Strictly avoids innerHTML with any user-supplied text.

import { formatMinutes } from './dates.js';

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
    } else {
      node.setAttribute(k, String(v));
    }
  }
  const list = Array.isArray(children) ? children : [children];
  for (const child of list) {
    if (child) node.appendChild(child);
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

export function animateCounter(elNode, targetNumber, formatter, durationMs = 280) {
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
    const eased = 1 - (1 - t) * (1 - t);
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
        fill: '#0E1627',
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
  openModal({
    title: heading,
    renderContent: (body, close) => {
      const confettiBits = el(
        'div',
        { className: 'confetti-bits', 'aria-hidden': 'true' },
        [0, 1, 2, 3, 4, 5, 6, 7].map(() => el('span', { className: 'confetti-bit' }))
      );

      const emblem = svgEl('svg', { viewBox: '0 0 80 80', width: '68', height: '68', 'aria-hidden': 'true', style: 'margin: 0 auto 6px; display: block;' }, [
        svgEl('polygon', { points: '40,4 72,22 72,58 40,76 8,58 8,22', fill: '#0E1627', stroke: '#FBBF24', 'stroke-width': '3' }),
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

// Upgraded tactical cyber-owl mascot with visor optics and armored crest
export function createCyberOwlSvg() {
  return svgEl(
    'svg',
    {
      viewBox: '0 0 120 120',
      width: '96',
      height: '96',
      role: 'img',
      'aria-label': 'RAIDMODE cyber-owl mascot'
    },
    [
      svgEl('polygon', {
        points: '60,6 104,30 104,90 60,114 16,90 16,30',
        fill: '#0A1222',
        stroke: '#22D3EE',
        'stroke-width': '2.5'
      }),
      svgEl('polygon', {
        points: '26,34 46,20 54,38',
        fill: '#131D33',
        stroke: '#22D3EE',
        'stroke-width': '2'
      }),
      svgEl('polygon', {
        points: '94,34 74,20 66,38',
        fill: '#131D33',
        stroke: '#22D3EE',
        'stroke-width': '2'
      }),
      // Tactical visor band
      svgEl('rect', {
        x: '28',
        y: '44',
        width: '64',
        height: '22',
        rx: '6',
        fill: '#070B14',
        stroke: '#22D3EE',
        'stroke-width': '2'
      }),
      svgEl('circle', { cx: '45', cy: '55', r: '5', fill: '#22D3EE' }),
      svgEl('circle', { cx: '75', cy: '55', r: '5', fill: '#22D3EE' }),
      svgEl('line', { x1: '52', y1: '55', x2: '68', y2: '55', stroke: '#FBBF24', 'stroke-width': '2' }),
      svgEl('polygon', { points: '54,68 66,68 60,79', fill: '#FBBF24' }),
      svgEl('path', {
        d: 'M34 88 L60 98 L86 88',
        fill: 'none',
        stroke: '#34D399',
        'stroke-width': '2.5',
        'stroke-linecap': 'round'
      })
    ]
  );
}

// Hand-drawn SVG vertical bar chart: "Hours per subject, last 7 days"
export function createWeeklyBarChartSvg(perSubjectWeek) {
  if (!perSubjectWeek || perSubjectWeek.length === 0) {
    return el('div', { className: 'empty-state' }, [
      el('p', { textContent: 'No sessions logged in the last 7 days yet. Log a mission to populate this chart.' })
    ]);
  }

  const width = 460;
  const height = 240;
  const padLeft = 36;
  const padRight = 14;
  const padTop = 26;
  const padBottom = 56;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const maxMinutes = Math.max(60, ...perSubjectWeek.map((s) => s.minutes));
  const count = perSubjectWeek.length;
  const slotW = plotW / count;
  const barW = Math.min(44, Math.max(18, slotW * 0.56));

  const svg = svgEl('svg', {
    class: 'chart-svg',
    viewBox: `0 0 ${width} ${height}`,
    role: 'img',
    'aria-label': 'Hours per subject, last 7 days'
  });

  // Grid lines
  for (let i = 0; i <= 2; i += 1) {
    const y = padTop + (plotH * i) / 2;
    svg.appendChild(
      svgEl('line', {
        x1: padLeft,
        y1: y,
        x2: width - padRight,
        y2: y,
        stroke: 'rgba(148,163,184,0.18)',
        'stroke-width': '1'
      })
    );
  }

  // Baseline
  const baseY = padTop + plotH;
  svg.appendChild(
    svgEl('line', {
      x1: padLeft,
      y1: baseY,
      x2: width - padRight,
      y2: baseY,
      stroke: 'rgba(34,211,238,0.45)',
      'stroke-width': '1.5'
    })
  );

  // Max axis label
  const maxHrsLabel = `${(maxMinutes / 60).toFixed(1)}h`;
  svg.appendChild(
    svgEl('text', {
      x: padLeft - 6,
      y: padTop + 4,
      fill: '#8A9BB5',
      'font-size': '10',
      'font-family': 'JetBrains Mono, monospace',
      'text-anchor': 'end',
      textContent: maxHrsLabel
    })
  );
  svg.appendChild(
    svgEl('text', {
      x: padLeft - 6,
      y: baseY,
      fill: '#8A9BB5',
      'font-size': '10',
      'font-family': 'JetBrains Mono, monospace',
      'text-anchor': 'end',
      textContent: '0h'
    })
  );

  perSubjectWeek.forEach((item, idx) => {
    const cx = padLeft + slotW * idx + slotW / 2;
    const barH = Math.max(4, Math.round((item.minutes / maxMinutes) * plotH));
    const x = cx - barW / 2;
    const y = baseY - barH;

    svg.appendChild(
      svgEl('rect', {
        x,
        y,
        width: barW,
        height: barH,
        rx: '4',
        fill: idx === 0 ? '#22D3EE' : '#38BDF8',
        opacity: '0.9'
      })
    );

    const valLabel = item.minutes >= 60 ? formatMinutes(item.minutes) : `${item.minutes}m`;
    svg.appendChild(
      svgEl('text', {
        x: cx,
        y: Math.max(14, y - 6),
        fill: '#F1F5F9',
        'font-size': '10.5',
        'font-weight': '600',
        'font-family': 'JetBrains Mono, monospace',
        'text-anchor': 'middle',
        textContent: valLabel
      })
    );

    const shortName = item.subject.length > 9 ? `${item.subject.slice(0, 8)}…` : item.subject;
    svg.appendChild(
      svgEl('text', {
        x: cx,
        y: baseY + 18,
        fill: '#B5C3D9',
        'font-size': '10.5',
        'text-anchor': 'middle',
        textContent: shortName
      })
    );
  });

  return el('div', { className: 'chart-wrap' }, svg);
}

// Skill Matrix: 8-axis SVG radar at 3+ subjects; horizontal bar fallback below 3 subjects.
export function createSkillMatrixVisual(axes) {
  if (!axes || axes.length === 0) {
    return el('div', { className: 'empty-state' }, [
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

  const viewW = 410;
  const viewH = 330;
  const cx = viewW / 2;
  const cy = viewH / 2;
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

  // Concentric rings
  [0.33, 0.66, 1].forEach((ratio) => {
    const pts = [];
    for (let i = 0; i < n; i += 1) {
      const angle = (Math.PI * 2 * i) / n - Math.PI / 2;
      const r = maxR * ratio;
      pts.push(`${(cx + Math.cos(angle) * r).toFixed(1)},${(cy + Math.sin(angle) * r).toFixed(1)}`);
    }
    svg.appendChild(
      svgEl('polygon', {
        points: pts.join(' '),
        fill: 'none',
        stroke: 'rgba(148,163,184,0.22)',
        'stroke-width': '1'
      })
    );
  });

  // Spokes and vertex labels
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
        stroke: dimmed ? 'rgba(244,114,182,0.35)' : 'rgba(34,211,238,0.28)',
        'stroke-width': '1'
      })
    );

    const ratio = Math.max(0.14, item.xp / maxXp);
    const px = cx + cos * (maxR * ratio);
    const py = cy + sin * (maxR * ratio);
    dataPts.push({ px, py, item, dimmed });

    const labelR = maxR + 24;
    const lx = cx + cos * labelR;
    const ly = cy + sin * labelR;
    const anchor = Math.abs(cos) < 0.2 ? 'middle' : cos > 0 ? 'start' : 'end';
    const shortName = item.subject.length > 10 ? `${item.subject.slice(0, 9)}…` : item.subject;

    svg.appendChild(
      svgEl('text', {
        x: lx.toFixed(1),
        y: (ly + 3).toFixed(1),
        fill: dimmed ? '#8A9BB5' : '#F1F5F9',
        'font-size': '10.5',
        'font-weight': dimmed ? '400' : '600',
        'text-anchor': anchor,
        opacity: dimmed ? '0.68' : '1',
        textContent: `${shortName} (${item.xp})`
      })
    );
  }

  svg.appendChild(
    svgEl('polygon', {
      points: dataPts.map((p) => `${p.px.toFixed(1)},${p.py.toFixed(1)}`).join(' '),
      fill: 'rgba(34,211,238,0.22)',
      stroke: '#22D3EE',
      'stroke-width': '2'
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
        r: '4',
        fill: color,
        opacity: pt.dimmed ? '0.75' : '1'
      })
    );
  }

  return el('div', { className: 'chart-wrap' }, svg);
}
