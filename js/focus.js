// Pure Pomodoro tree helpers, forest state sanitization, and multi-stage SVG tree builder.

import { isValidDateString } from './dates.js';

export const FOCUS_PRESETS = [
  { mins: 15, species: 'Sprout', label: '15m Sprout' },
  { mins: 25, species: 'Pine', label: '25m Pine' },
  { mins: 45, species: 'Cedar', label: '45m Cedar' },
  { mins: 60, species: 'Oak', label: '60m Oak' }
];

export const BREAK_PRESETS = [
  { mins: 5, label: '5m Short Break' },
  { mins: 15, label: '15m Long Break' }
];

export const MAX_FOREST_TREES = 240;

export function createDefaultFocusForest() {
  return {
    trees: [],
    witheredCount: 0
  };
}

export function treeSpeciesForDuration(mins) {
  const n = Number(mins) || 25;
  if (n < 20) return 'Sprout';
  if (n < 35) return 'Pine';
  if (n < 55) return 'Cedar';
  return 'Oak';
}

export function treeStageForProgress(progress, status = 'idle') {
  if (status === 'withered') {
    return { id: 'withered', index: -1, label: 'Tree withered', hint: 'Ended early before harvest' };
  }
  if (status === 'completed' || progress >= 1) {
    return { id: 'grown', index: 4, label: 'Full canopy grown', hint: 'Pomodoro complete — ready to harvest' };
  }
  if (status === 'idle' && progress <= 0) {
    return { id: 'seed', index: 0, label: 'Seed ready', hint: 'Start the timer to plant your focus tree' };
  }
  const p = Math.max(0, Math.min(1, Number(progress) || 0));
  if (p < 0.2) {
    return { id: 'seed', index: 0, label: 'Seed planted', hint: 'Rooting into deep focus' };
  }
  if (p < 0.45) {
    return { id: 'sprout', index: 1, label: 'Tender sprout', hint: 'First leaves breaking soil' };
  }
  if (p < 0.75) {
    return { id: 'sapling', index: 2, label: 'Young sapling', hint: 'Branches steadily strengthening' };
  }
  return { id: 'young', index: 3, label: 'Tall crown', hint: 'Almost at full bloom — stay locked in' };
}

export function sanitizeFocusForest(raw) {
  const base = createDefaultFocusForest();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;

  const rawTrees = Array.isArray(raw.trees) ? raw.trees : [];
  const trees = [];
  for (let i = 0; i < rawTrees.length && trees.length < MAX_FOREST_TREES; i += 1) {
    const t = rawTrees[i];
    if (!t || typeof t !== 'object' || Array.isArray(t)) continue;
    const mins = Number(t.minutes);
    if (!Number.isFinite(mins) || mins < 1 || mins > 180) continue;
    const date = isValidDateString(t.date) ? t.date : null;
    if (!date) continue;
    trees.push({
      id: typeof t.id === 'string' && t.id.trim() ? t.id.trim().slice(0, 64) : `tree-${i}`,
      date,
      minutes: Math.round(mins),
      species: ['Sprout', 'Pine', 'Cedar', 'Oak'].includes(t.species) ? t.species : treeSpeciesForDuration(mins),
      subject: typeof t.subject === 'string' ? t.subject.trim().slice(0, 30) : '',
      createdAt: Number.isFinite(Number(t.createdAt)) ? Number(t.createdAt) : Date.now() - i
    });
  }

  const withered = Number(raw.witheredCount);
  return {
    trees,
    witheredCount: Number.isFinite(withered) && withered > 0 ? Math.min(9999, Math.floor(withered)) : 0
  };
}

export function computeRingDashOffset(progress, radius = 98) {
  const clamped = Math.max(0, Math.min(1, Number(progress) || 0));
  const circ = 2 * Math.PI * radius;
  return Number((circ * (1 - clamped)).toFixed(2));
}

export function computeRingTipCoords(progress, cx = 110, cy = 110, radius = 98) {
  const clamped = Math.max(0, Math.min(1, Number(progress) || 0));
  const angle = clamped * Math.PI * 2 - Math.PI / 2;
  return {
    cx: Number((cx + Math.cos(angle) * radius).toFixed(2)),
    cy: Number((cy + Math.sin(angle) * radius).toFixed(2))
  };
}

export function createFocusTreeSvg({
  stage = 'seed',
  species = 'Pine',
  progress = 0,
  mode = 'focus',
  size = 200,
  isRunning = false
} = {}) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 220 220');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('data-stage', stage);
  svg.setAttribute('data-species', species);
  svg.classList.add('focus-tree-svg');
  if (isRunning) svg.classList.add('is-running');

  const node = (tag, attrs = {}) => {
    const el = document.createElementNS(ns, tag);
    Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, String(v)));
    return el;
  };

  // Circular progress ring
  const pct = mode === 'break' ? 1 - Math.max(0, Math.min(1, progress)) : Math.max(0, Math.min(1, progress));
  const r = 98;
  const circ = 2 * Math.PI * r;
  const ringColor =
    stage === 'withered' ? '#FB7185' : mode === 'break' ? '#22D3EE' : stage === 'grown' ? '#FBBF24' : '#34D399';
  const targetOffset = computeRingDashOffset(pct, r);
  const tip = computeRingTipCoords(pct, 110, 110, r);

  // Outer dashed orbital halo (rotates gently while timer is running)
  svg.appendChild(
    node('circle', {
      'data-progress-halo': '1',
      class: 'focus-progress-halo',
      cx: 110,
      cy: 110,
      r: 105,
      fill: 'none',
      stroke: ringColor,
      'stroke-width': 1.5,
      'stroke-dasharray': '4 10',
      opacity: isRunning ? '0.55' : '0.22'
    })
  );

  svg.appendChild(
    node('circle', {
      cx: 110,
      cy: 110,
      r,
      fill: 'rgba(11, 18, 34, 0.72)',
      stroke: 'rgba(148, 163, 184, 0.16)',
      'stroke-width': 6
    })
  );

  svg.appendChild(
    node('circle', {
      'data-progress-ring': '1',
      class: 'focus-progress-ring',
      cx: 110,
      cy: 110,
      r,
      fill: 'none',
      stroke: ringColor,
      'stroke-width': 6,
      'stroke-linecap': 'round',
      'stroke-dasharray': circ.toFixed(2),
      'stroke-dashoffset': targetOffset.toFixed(2),
      transform: 'rotate(-90 110 110)',
      style: `color: ${ringColor}`
    })
  );

  // Glowing arc tip dot
  svg.appendChild(
    node('circle', {
      'data-progress-tip': '1',
      class: 'focus-progress-tip',
      cx: tip.cx,
      cy: tip.cy,
      r: pct > 0.005 && pct < 0.998 ? 4.5 : 0,
      fill: '#F8FAFC',
      stroke: ringColor,
      'stroke-width': 2
    })
  );

  // Subtle ambient halo inside habitat circle
  svg.appendChild(
    node('circle', {
      cx: 110,
      cy: 120,
      r: 58,
      fill: stage === 'withered' ? 'rgba(251, 113, 133, 0.08)' : mode === 'break' ? 'rgba(34, 211, 238, 0.1)' : 'rgba(52, 211, 153, 0.1)'
    })
  );

  // Soil / earth mound
  svg.appendChild(
    node('path', {
      d: 'M 48 166 Q 110 148 172 166 Q 160 184 110 186 Q 60 184 48 166 Z',
      fill: stage === 'withered' ? '#29202A' : '#1E293B',
      stroke: stage === 'withered' ? 'rgba(251, 113, 133, 0.35)' : 'rgba(52, 211, 153, 0.28)',
      'stroke-width': 1.5
    })
  );

  if (mode === 'break') {
    // Calm cyan tea/breeze sanctuary icon during break mode
    svg.appendChild(
      node('path', {
        d: 'M 110 160 L 110 118',
        stroke: '#22D3EE',
        'stroke-width': 4,
        'stroke-linecap': 'round'
      })
    );
    svg.appendChild(
      node('path', {
        d: 'M 110 134 C 90 132 82 116 94 108 C 104 112 108 122 110 134 Z',
        fill: '#67E8F9'
      })
    );
    svg.appendChild(
      node('path', {
        d: 'M 110 124 C 130 122 138 106 126 98 C 116 102 112 112 110 124 Z',
        fill: '#22D3EE'
      })
    );
    svg.appendChild(
      node('circle', {
        cx: 110,
        cy: 86,
        r: 9,
        fill: '#FBBF24',
        opacity: '0.85'
      })
    );
    return svg;
  }

  if (stage === 'withered') {
    svg.appendChild(
      node('path', {
        d: 'M 110 162 Q 108 134 116 112 Q 124 94 134 88',
        fill: 'none',
        stroke: '#78716C',
        'stroke-width': 5,
        'stroke-linecap': 'round'
      })
    );
    svg.appendChild(
      node('path', {
        d: 'M 111 132 Q 94 128 84 136',
        fill: 'none',
        stroke: '#78716C',
        'stroke-width': 3.5,
        'stroke-linecap': 'round'
      })
    );
    svg.appendChild(
      node('path', {
        d: 'M 86 138 C 78 144 80 154 88 150 Z',
        fill: '#A8A29E'
      })
    );
    svg.appendChild(
      node('path', {
        d: 'M 134 90 C 142 96 140 106 130 102 Z',
        fill: '#A8A29E'
      })
    );
    return svg;
  }

  if (stage === 'seed') {
    svg.appendChild(
      node('path', {
        d: 'M 110 138 C 118 144 120 157 110 162 C 100 157 102 144 110 138 Z',
        fill: '#FBBF24',
        stroke: '#FDE68A',
        'stroke-width': 1.5
      })
    );
    svg.appendChild(
      node('circle', {
        cx: 110,
        cy: 150,
        r: 18,
        fill: 'none',
        stroke: 'rgba(52, 211, 153, 0.35)',
        'stroke-width': 1.5,
        'stroke-dasharray': '4 4'
      })
    );
    return svg;
  }

  if (stage === 'sprout') {
    svg.appendChild(
      node('path', {
        d: 'M 110 162 Q 109 138 110 120',
        fill: 'none',
        stroke: '#34D399',
        'stroke-width': 4.5,
        'stroke-linecap': 'round'
      })
    );
    svg.appendChild(
      node('path', {
        d: 'M 110 134 C 88 130 82 112 96 106 C 106 112 108 124 110 134 Z',
        fill: '#34D399'
      })
    );
    svg.appendChild(
      node('path', {
        d: 'M 110 126 C 130 120 136 104 122 98 C 114 104 112 116 110 126 Z',
        fill: '#6EE7B7'
      })
    );
    return svg;
  }

  if (stage === 'sapling') {
    svg.appendChild(
      node('path', {
        d: 'M 110 164 L 110 98',
        stroke: '#92400E',
        'stroke-width': 7,
        'stroke-linecap': 'round'
      })
    );
    svg.appendChild(
      node('path', {
        d: 'M 110 128 L 90 112',
        stroke: '#92400E',
        'stroke-width': 4,
        'stroke-linecap': 'round'
      })
    );
    svg.appendChild(
      node('path', {
        d: 'M 110 120 L 128 106',
        stroke: '#92400E',
        'stroke-width': 4,
        'stroke-linecap': 'round'
      })
    );
    svg.appendChild(node('circle', { cx: 88, cy: 106, r: 17, fill: '#10B981' }));
    svg.appendChild(node('circle', { cx: 130, cy: 102, r: 18, fill: '#10B981' }));
    svg.appendChild(node('circle', { cx: 110, cy: 84, r: 24, fill: '#34D399' }));
    return svg;
  }

  // Young & Grown Trees (distinct silhouette for Pine/Cedar vs Oak/Sprout)
  const isConifer = species === 'Pine' || species === 'Cedar';
  svg.appendChild(
    node('path', {
      d: 'M 103 164 L 106 96 L 114 96 L 117 164 Z',
      fill: '#78350F'
    })
  );

  if (isConifer) {
    svg.appendChild(
      node('polygon', {
        points: '110,50 66,112 154,112',
        fill: '#059669'
      })
    );
    svg.appendChild(
      node('polygon', {
        points: '110,72 60,136 160,136',
        fill: '#10B981'
      })
    );
    svg.appendChild(
      node('polygon', {
        points: '110,38 78,88 142,88',
        fill: '#34D399'
      })
    );
  } else {
    svg.appendChild(node('circle', { cx: 82, cy: 96, r: 24, fill: '#059669' }));
    svg.appendChild(node('circle', { cx: 138, cy: 96, r: 24, fill: '#059669' }));
    svg.appendChild(node('circle', { cx: 96, cy: 74, r: 26, fill: '#10B981' }));
    svg.appendChild(node('circle', { cx: 124, cy: 74, r: 26, fill: '#10B981' }));
    svg.appendChild(node('circle', { cx: 110, cy: 62, r: 28, fill: '#34D399' }));
  }

  if (stage === 'grown') {
    // Golden completion blossoms / fireflies
    const blossoms = [
      [88, 86, 4.2, '#FBBF24'],
      [130, 82, 4.2, '#FBBF24'],
      [110, 58, 4.6, '#FDE68A'],
      [74, 114, 3.6, '#22D3EE'],
      [146, 114, 3.6, '#22D3EE']
    ];
    blossoms.forEach(([cx, cy, radius, fill]) => {
      svg.appendChild(node('circle', { cx, cy, r: radius, fill }));
    });
  } else {
    // Young tree subtle cyan/emerald spark
    svg.appendChild(node('circle', { cx: 84, cy: 66, r: 2.5, fill: '#67E8F9' }));
    svg.appendChild(node('circle', { cx: 140, cy: 74, r: 2.5, fill: '#6EE7B7' }));
  }

  return svg;
}

export function createMiniTreeBadgeSvg(species = 'Pine') {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 40 40');
  svg.setAttribute('width', '34');
  svg.setAttribute('height', '34');
  svg.setAttribute('aria-hidden', 'true');

  const node = (tag, attrs = {}) => {
    const el = document.createElementNS(ns, tag);
    Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, String(v)));
    return el;
  };

  svg.appendChild(node('rect', { x: 18, y: 24, width: 4, height: 11, rx: 1.5, fill: '#92400E' }));
  if (species === 'Sprout') {
    svg.appendChild(node('circle', { cx: 15, cy: 20, r: 6, fill: '#34D399' }));
    svg.appendChild(node('circle', { cx: 25, cy: 19, r: 6, fill: '#6EE7B7' }));
  } else if (species === 'Pine' || species === 'Cedar') {
    svg.appendChild(node('polygon', { points: '20,6 9,26 31,26', fill: '#10B981' }));
    svg.appendChild(node('polygon', { points: '20,3 12,18 28,18', fill: '#34D399' }));
    svg.appendChild(node('circle', { cx: 20, cy: 12, r: 1.8, fill: '#FBBF24' }));
  } else {
    svg.appendChild(node('circle', { cx: 14, cy: 18, r: 8, fill: '#059669' }));
    svg.appendChild(node('circle', { cx: 26, cy: 18, r: 8, fill: '#059669' }));
    svg.appendChild(node('circle', { cx: 20, cy: 13, r: 9, fill: '#34D399' }));
    svg.appendChild(node('circle', { cx: 22, cy: 11, r: 2, fill: '#FBBF24' }));
  }
  return svg;
}
