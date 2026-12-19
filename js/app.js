// Main RAIDMODE application controller, hash router, reactive renderer, and event wiring.

import { addDays, diffDays, formatMinutes, formatShortDate, getTodayLocal } from './dates.js';
import {
  TOPIC_SUGGESTIONS,
  TRACK_SUBJECTS,
  achievements,
  applyRaidOutcome,
  bossHP,
  bossRaidQuest,
  buildReturnBriefing,
  buildSampleEntries,
  classTitle,
  computeGoalProgress,
  computeWelcomeBackSummary,
  dailyQuests,
  examCountdown,
  minutesThisWeek,
  minutesToday,
  normalizeSubjectName,
  perSubjectAllTime,
  perSubjectThisWeek,
  radarSubjects,
  rankTitle,
  resolveBossLock,
  resolvePreflightKeyAction,
  sanitizeRaidState,
  skillStatus,
  smartAlerts,
  sortEntriesStable,
  streak,
  subjectAccent,
  weakestSubject,
  xpToLevel,
  buildReconHeatmapData,
  computeExamVelocity,
  evaluateArmoryGear
} from './calc.js';
import {
  ALLOWED_ACCENTS,
  ALLOWED_AVATARS,
  MAX_ENTRIES_PER_PROFILE,
  MAX_IMPORT_BYTES,
  MAX_PROFILES,
  normalizeHexAccent,
  validateDateFilterRange,
  validateExamInput,
  validateFocusGoal,
  validateImportJson,
  validateMissionInput,
  validateOnboardingInput,
  validateProfileInput,
  validateWeeklyTarget
} from './validate.js';
import {
  clearStorageFullFlag,
  createDefaultSprintTimer,
  createEmptyProfileData,
  deleteProfileStorage,
  generateId,
  getStorageFlags,
  hasCompletedOnboarding,
  hasWelcomeShownInSession,
  loadProfileData,
  loadProfilesRegistry,
  markOnboardingCompleted,
  markWelcomeShownInSession,
  resetCorruptedKey,
  saveProfileData,
  saveProfilesRegistry
} from './storage.js';
import {
  animateCounter,
  clear,
  closeModal,
  confirmModal,
  createCyberOwlSvg,
  createFlightVelocityGaugeSvg,
  createGearIconSvg,
  createReconHeatmapElement,
  createSkillMatrixVisual,
  createTargetProgressRingSvg,
  createWeeklyBarChartSvg,
  dismissWelcomePopup,
  el,
  isModalOpen,
  openModal,
  showLevelUpModal,
  showToast,
  showWelcomeBackPopup,
  wireGlobalModalEvents
} from './ui.js';
import { openBossRaidOverlay } from './raid.js';
import {
  getActiveAmbientFocus,
  isAudioRunning,
  isSoundEnabled,
  playAchievement,
  playBossDefeated,
  playCockpitChargeLocked,
  playCockpitChargeStart,
  playCockpitLaunchIgnition,
  playCockpitSwitch,
  playDelete,
  playError,
  playIntroHudReady,
  playIntroJetFlyBy,
  playIntroLogoReveal,
  playMissionLogged,
  playTargetSaved,
  playTimerComplete,
  playTimerStart,
  playToggle,
  playTreeGrown,
  playUiTap,
  startAmbientFocus,
  stopAmbientFocus,
  stopIntroAudio,
  subscribeSoundChange,
  toggleSoundEnabled,
  unlockAudio
} from './sfx.js';
import {
  BREAK_PRESETS,
  FOCUS_PRESETS,
  MAX_FOREST_TREES,
  computeRingDashOffset,
  computeRingTipCoords,
  createDefaultFocusForest,
  createFocusTreeSvg,
  createMiniTreeBadgeSvg,
  sanitizeFocusForest,
  treeSpeciesForDuration,
  treeStageForProgress
} from './focus.js';
import { runSelfTestSuite } from './selftest.js';

const TABS = ['hud', 'skills', 'log', 'missions', 'focus', 'settings'];
const TAB_TITLES = {
  hud: { title: 'COMMAND HUD', sub: 'Raid your syllabus.' },
  skills: { title: 'SKILL MATRIX', sub: 'Mastery levels, rank, and achievements.' },
  log: { title: 'LOG A MISSION', sub: 'Record study sprints and update mastery.' },
  missions: { title: 'MISSION LOG', sub: 'Search, filter, edit, and review all sessions.' },
  focus: { title: 'FOCUS GROVE', sub: 'Grow a Pomodoro study tree and lock in with Focus Mode.' },
  settings: { title: 'SYSTEM SETTINGS', sub: 'Local profiles, targets, backups, and exam countdown.' }
};

const CONF_LABELS = ['Shaky', 'Rough', 'Okay', 'Solid', 'Mastered'];
const SKIP_PREFLIGHT_KEY = 'raidmode:v1:skipPreflight';

const appState = {
  todayStr: getTodayLocal(),
  activeTab: 'hud',
  registry: null,
  profileData: null,
  filters: {
    subject: '',
    from: '',
    to: '',
    search: '',
    rangeError: ''
  },
  logDraft: {
    date: getTodayLocal(),
    subject: 'Mathematics',
    customSubject: '',
    topic: '',
    minutes: '',
    confidence: 0,
    errors: {},
    dirty: false
  },
  isSubmittingMission: false,
  timerIntervalId: null,
  lastRenderedTab: null,
  focusZenOpen: false,
  focusAmbientKind: 'off',
  focusGiveUpConfirm: false,
  focusWitheredFlash: false
};

function getActiveProfile() {
  return appState.registry.profiles.find((p) => p.id === appState.registry.activeProfileId) || appState.registry.profiles[0];
}

const ACCENT_PRESETS = [
  { hex: '#22D3EE', name: 'Cyan' },
  { hex: '#34D399', name: 'Emerald' },
  { hex: '#FBBF24', name: 'Amber' },
  { hex: '#F472B6', name: 'Magenta' },
  { hex: '#60A5FA', name: 'Sky Blue' },
  { hex: '#A78BFA', name: 'Violet' },
  { hex: '#FB7185', name: 'Coral Red' },
  { hex: '#A3E635', name: 'Lime' }
];

function applyAccentColor(rawHex) {
  const hex = normalizeHexAccent(rawHex, ALLOWED_ACCENTS[0]);
  const r = Number.parseInt(hex.slice(1, 3), 16);
  const g = Number.parseInt(hex.slice(3, 5), 16);
  const b = Number.parseInt(hex.slice(5, 7), 16);
  const rootStyle = document.documentElement.style;
  rootStyle.setProperty('--accent', hex);
  rootStyle.setProperty('--accent-soft', `rgba(${r}, ${g}, ${b}, 0.14)`);
  rootStyle.setProperty('--border-glow', `rgba(${r}, ${g}, ${b}, 0.42)`);
  rootStyle.setProperty('--border-glass-cyan', `rgba(${r}, ${g}, ${b}, 0.22)`);
  return hex;
}

function applyProfileAccent() {
  const profile = getActiveProfile();
  if (profile?.accent) {
    applyAccentColor(profile.accent);
  }
}

function saveActiveProfileAccent(hex, { announce = true } = {}) {
  const cleanedHex = applyAccentColor(hex);
  const active = getActiveProfile();
  if (!active) return cleanedHex;
  appState.registry.profiles = appState.registry.profiles.map((p) =>
    p.id === active.id ? { ...p, accent: cleanedHex } : p
  );
  saveProfilesRegistry(appState.registry);
  if (announce) {
    playToggle(true);
    showToast(`HUD accent updated to ${cleanedHex}.`, 'success');
  }
  return cleanedHex;
}

function getAvailableSubjects() {
  const track = appState.profileData.track || 'PCM';
  const base = TRACK_SUBJECTS[track] || TRACK_SUBJECTS.PCM;
  const seen = new Set(base.map((s) => s.toLowerCase()));
  const extras = [];
  for (const entry of appState.profileData.entries) {
    const lower = entry.subject.toLowerCase();
    if (!seen.has(lower)) {
      seen.add(lower);
      extras.push(entry.subject);
    }
  }
  return [...base, ...extras.sort((a, b) => a.localeCompare(b))];
}

function syncBossLockAndAchievements(silent = false) {
  const lock = resolveBossLock(appState.profileData, appState.todayStr);
  appState.profileData.bossSubject = lock.bossSubject;
  appState.profileData.bossLockedOn = lock.bossLockedOn;
  appState.profileData.bossLockedWithSingleSubject = lock.bossLockedWithSingleSubject;

  const list = achievements(appState.profileData.entries, appState.profileData, appState.todayStr);
  const existing = new Set(appState.profileData.unlockedAchievements || []);
  const newlyUnlocked = [];
  for (const item of list) {
    if (item.unlocked && !existing.has(item.id)) {
      existing.add(item.id);
      newlyUnlocked.push(item);
    }
  }
  appState.profileData.unlockedAchievements = Array.from(existing);
  if (!silent) {
    if (newlyUnlocked.length > 0) {
      playAchievement();
    }
    for (const ach of newlyUnlocked) {
      showToast(`Achievement Unlocked: ${ach.title}!`, 'success', 4200);
    }
  }
}

function persistActiveProfileData() {
  const profile = getActiveProfile();
  saveProfileData(profile.id, appState.profileData);
}

function updateLastSeenNow() {
  if (!appState.profileData) return;
  appState.profileData.lastSeenAt = Date.now();
  persistActiveProfileData();
}

function launchBossRaid(isPractice = false) {
  const bossSubject =
    appState.profileData.bossSubject ||
    weakestSubject(appState.profileData.entries, appState.todayStr)?.subject ||
    getAvailableSubjects()[0] ||
    'Physics';
  const raidState = sanitizeRaidState(appState.profileData.raid);
  const dailyAlreadyClaimed = raidState.lastRaidDate === appState.todayStr;

  openBossRaidOverlay({
    bossSubject,
    isPractice,
    dailyAlreadyClaimed,
    bestScore: raidState.bestScore,
    onComplete: (outcome, runWasPractice) => {
      const result = applyRaidOutcome(appState.profileData.raid, outcome, appState.todayStr, runWasPractice);
      appState.profileData.raid = result.nextRaid;
      syncBossLockAndAchievements(false);
      persistActiveProfileData();
      return result;
    },
    onExit: () => {
      renderAll();
    }
  });
}

function getTabFromHash() {
  const raw = window.location.hash.replace(/^#/, '').toLowerCase();
  return TABS.includes(raw) ? raw : 'hud';
}

function navigateToTab(tab) {
  const target = TABS.includes(tab) ? tab : 'hud';
  if (window.location.hash !== `#${target}`) {
    window.location.hash = `#${target}`;
  } else {
    appState.activeTab = target;
    renderAll();
  }
}

function renderChrome() {
  const profile = getActiveProfile();
  const entries = appState.profileData.entries;
  const totalXp = entries.reduce((acc, e) => acc + (Number(e.minutes) || 0), 0);
  const overall = xpToLevel(totalXp);
  const rank = rankTitle(overall.level);

  document.getElementById('header-profile-avatar').textContent = profile.avatar;
  document.getElementById('header-profile-name').textContent = profile.nickname;
  document.getElementById('header-profile-rank').textContent = `Lv.${overall.level} ${rank}`;

  const armoryBtn = document.getElementById('header-armory-btn');
  if (armoryBtn) {
    const armory = evaluateArmoryGear(appState.profileData, appState.todayStr);
    const item = armory?.equippedItem || armory?.equippedGear || armory?.gearList?.[0];
    const armoryName = document.getElementById('header-armory-name');
    const armoryIcon = document.getElementById('header-armory-icon');
    const shortLabels = {
      visor: 'Visor',
      chrono: 'Chrono',
      quill: 'Quill',
      suit: 'Armor',
      cowl: 'Cowl',
      aegis: 'Aegis',
      reactor: 'Reactor',
      wings: 'Wings'
    };
    if (armoryName && item) armoryName.textContent = shortLabels[item.id] || 'Armory';
    if (item) {
      armoryBtn.title = `Equipped: ${item.name} — Manage Flight Gear`;
      armoryBtn.setAttribute('aria-label', `Operator Armory (${item.name})`);
    }
    if (armoryIcon && item) {
      clear(armoryIcon);
      const color =
        item.rarityColor ||
        (item.rarity === 'Legendary' || item.rarity === 'Elite Gold'
          ? '#FBBF24'
          : item.rarity === 'Spec-Ops' || item.rarity === 'Epic'
            ? '#F472B6'
            : item.rarity === 'Rare'
              ? '#34D399'
              : '#22D3EE');
      armoryIcon.appendChild(createGearIconSvg(item.id, color, 16));
    }
    armoryBtn.onclick = () => {
      playUiTap();
      openArmoryModal();
    };
  }

  const weekMins = minutesThisWeek(entries, appState.todayStr);
  const goal = computeGoalProgress(weekMins, appState.profileData.weeklyTargetHours);
  const goalText = goal.hasTarget ? `${goal.percent}%` : 'Not set';
  document.getElementById('summary-bar-text').textContent = `This week: ${formatMinutes(weekMins)} | Goal: ${goalText}`;

  const curStreak = streak(entries, appState.todayStr);
  document.getElementById('summary-bar-streak').textContent = `Streak: ${curStreak}d`;

  const meta = TAB_TITLES[appState.activeTab] || TAB_TITLES.hud;
  document.getElementById('view-title').textContent = meta.title;
  document.getElementById('view-subtitle').textContent = meta.sub;

  document.querySelectorAll('[data-tab]').forEach((link) => {
    const isCurrent = link.getAttribute('data-tab') === appState.activeTab;
    if (isCurrent) {
      link.setAttribute('aria-current', 'page');
    } else {
      link.removeAttribute('aria-current');
    }
  });

  const tabChanged = appState.lastRenderedTab !== appState.activeTab;
  appState.lastRenderedTab = appState.activeTab;

  document.querySelectorAll('[data-panel]').forEach((panel) => {
    const isCurrent = panel.getAttribute('data-panel') === appState.activeTab;
    panel.hidden = !isCurrent;
    if (isCurrent && tabChanged) {
      panel.classList.remove('tab-entering');
      void panel.offsetWidth;
      panel.classList.add('tab-entering');
    } else if (!isCurrent) {
      panel.classList.remove('tab-entering');
    }
  });
}

function renderSystemBanners() {
  const container = document.getElementById('system-banners');
  if (!container) return;
  clear(container);

  const flags = getStorageFlags();
  if (flags.storageBlocked) {
    container.appendChild(
      el('div', { className: 'banner banner--warn', role: 'status' }, [
        el('span', {
          textContent: 'Saving is disabled in this browser mode. Data will be lost when you close this tab.'
        })
      ])
    );
  }

  if (flags.storageFull) {
    container.appendChild(
      el('div', { className: 'banner banner--danger', role: 'alert' }, [
        el('span', {
          textContent: 'Browser storage is full. Export a backup or delete older missions to free space.'
        }),
        el('div', { className: 'banner-actions' }, [
          el(
            'button',
            {
              type: 'button',
              className: 'btn btn-secondary btn-sm',
              onClick: () => exportActiveProfileJson()
            },
            'Export Backup'
          ),
          el(
            'button',
            {
              type: 'button',
              className: 'btn btn-ghost btn-sm',
              onClick: () => {
                clearStorageFullFlag();
                navigateToTab('missions');
              }
            },
            'Manage Missions'
          )
        ])
      ])
    );
  }

  if (flags.corrupted) {
    container.appendChild(
      el('div', { className: 'banner banner--danger', role: 'alert' }, [
        el('span', { textContent: flags.corrupted.message }),
        el('div', { className: 'banner-actions' }, [
          el(
            'button',
            {
              type: 'button',
              className: 'btn btn-secondary btn-sm',
              onClick: () => downloadTextFile('raidmode-corrupted-raw.txt', flags.corrupted.raw || '')
            },
            'Export raw data'
          ),
          el(
            'button',
            {
              type: 'button',
              className: 'btn btn-danger btn-sm',
              onClick: async () => {
                const ok = await confirmModal({
                  title: 'Reset corrupted storage',
                  message: 'This clears the unreadable storage slot so RAIDMODE can save normally again. Export raw data first if needed.',
                  confirmLabel: 'Reset',
                  danger: true
                });
                if (!ok) return;
                resetCorruptedKey(flags.corrupted.key);
                appState.registry = loadProfilesRegistry();
                appState.profileData = loadProfileData(getActiveProfile().id);
                syncBossLockAndAchievements(true);
                renderAll();
                showToast('Storage recovered and reset.', 'success');
              }
            },
            'Reset'
          )
        ])
      ])
    );
  }

  if (!appState.profileData.trackBannerDismissed && hasCompletedOnboarding()) {
    const trackSelect = el(
      'select',
      { className: 'select', 'aria-label': 'Select study track', style: 'width: auto; min-width: 150px;' },
      ['PCM', 'PCB', 'Commerce', 'Custom'].map((t) =>
        el('option', { value: t, selected: appState.profileData.track === t }, t)
      )
    );

    container.appendChild(
      el('div', { className: 'banner', role: 'region', 'aria-label': 'First-run track setup' }, [
        el('div', {}, [
          el('strong', { textContent: 'Track Setup (Optional): ' }),
          el('span', {
            textContent: 'Pick your exam stream to tailor subject presets, or skip and add custom subjects anytime.'
          })
        ]),
        el('div', { className: 'banner-actions' }, [
          trackSelect,
          el(
            'button',
            {
              type: 'button',
              className: 'btn btn-primary btn-sm',
              onClick: () => {
                appState.profileData.track = trackSelect.value;
                appState.profileData.trackBannerDismissed = true;
                appState.logDraft.subject = TRACK_SUBJECTS[trackSelect.value]?.[0] || 'Mathematics';
                persistActiveProfileData();
                renderAll();
                showToast(`Track set to ${trackSelect.value}.`, 'success');
              }
            },
            'Apply Track'
          ),
          el(
            'button',
            {
              type: 'button',
              className: 'btn btn-ghost btn-sm',
              onClick: () => {
                appState.profileData.trackBannerDismissed = true;
                persistActiveProfileData();
                renderSystemBanners();
              }
            },
            'Skip'
          )
        ])
      ])
    );
  }
}

function loadSampleDatasetIntoProfile() {
  const existing = appState.profileData.entries || [];
  if (existing.some((e) => e.isSample)) {
    showToast('Sample entries are already loaded in this profile.', 'info');
    return;
  }
  if (existing.length + 5 > MAX_ENTRIES_PER_PROFILE) {
    showToast(`Cannot add sample entries: ${MAX_ENTRIES_PER_PROFILE} entry cap reached.`, 'error');
    return;
  }
  const samples = buildSampleEntries(appState.todayStr, generateId);
  appState.profileData.entries = sortEntriesStable([...samples, ...existing]);
  appState.profileData.bossSubject = null;
  appState.profileData.bossLockedOn = null;
  syncBossLockAndAchievements(false);
  persistActiveProfileData();
  renderAll();
  playTargetSaved();
  showToast('Sample missions loaded (topics prefixed "Sample:").', 'success');
}

function removeSampleEntriesFromProfile() {
  const before = appState.profileData.entries.length;
  appState.profileData.entries = appState.profileData.entries.filter((e) => !e.isSample);
  if (appState.profileData.entries.length === before) return;
  syncBossLockAndAchievements(true);
  persistActiveProfileData();
  renderAll();
  showToast('Sample entries removed.', 'info');
}

function renderHudView() {
  const root = document.getElementById('view-hud');
  if (!root) return;
  clear(root);

  const entries = appState.profileData.entries;
  const weekMins = minutesThisWeek(entries, appState.todayStr);
  const goal = computeGoalProgress(weekMins, appState.profileData.weeklyTargetHours);
  const weak = weakestSubject(entries, appState.todayStr);
  const perWeek = perSubjectThisWeek(entries, appState.todayStr);
  const alerts = smartAlerts(entries, appState.profileData, appState.todayStr);
  const totalXp = entries.reduce((acc, e) => acc + (Number(e.minutes) || 0), 0);
  const overall = xpToLevel(totalXp);
  const curStreak = streak(entries, appState.todayStr);
  const boss = bossHP(entries, appState.profileData.bossSubject, appState.todayStr);
  const quests = dailyQuests(entries, appState.profileData.bossSubject, appState.todayStr);
  const exam = examCountdown(appState.profileData.exam, appState.todayStr);
  const radarAxes = radarSubjects(entries, appState.todayStr);

  const stack = el('div', { className: 'stack' });

  // 1. Command Alerts (aria-live) + Inline Weekly Target input when unset
  const alertsContainer = el('div', { className: 'alerts-list', 'aria-live': 'polite' });
  for (const alert of alerts) {
    const severityClass =
      alert.severity === 'rusty'
        ? 'alert-card--rusty'
        : alert.severity === 'warn'
          ? 'alert-card--warn'
          : alert.severity === 'success'
            ? 'alert-card--success'
            : 'alert-card--info';

    const cardChildren = [
      el('div', { className: 'alert-row' }, [
        el('span', { className: 'alert-icon', 'aria-hidden': 'true', textContent: alert.icon }),
        el('p', { className: 'alert-text', textContent: alert.text })
      ])
    ];

    if (alert.kind === 'target-unset') {
      const targetErrEl = el('p', { className: 'field-error', hidden: true });
      const targetInput = el('input', {
        type: 'text',
        inputmode: 'decimal',
        className: 'input',
        placeholder: 'Weekly target hours (e.g. 5 or 14.5)',
        'aria-label': 'Set weekly target hours'
      });

      const inlineForm = el(
        'form',
        {
          className: 'inline-target-form',
          onSubmit: (e) => {
            e.preventDefault();
            const res = validateWeeklyTarget(targetInput.value, false);
            if (!res.valid) {
              targetInput.setAttribute('aria-invalid', 'true');
              targetErrEl.textContent = res.error;
              targetErrEl.hidden = false;
              playError();
              return;
            }
            appState.profileData.weeklyTargetHours = res.value;
            syncBossLockAndAchievements(false);
            persistActiveProfileData();
            renderAll();
            playTargetSaved();
            showToast(`Weekly target set to ${res.value}h.`, 'success');
          }
        },
        [
          el('div', { className: 'inline-target-field' }, [targetInput, targetErrEl]),
          el('button', { type: 'submit', className: 'btn btn-primary btn-sm' }, 'Save Target')
        ]
      );
      cardChildren.push(inlineForm);
    }

    alertsContainer.appendChild(el('div', { className: `alert-card ${severityClass}` }, cardChildren));
  }

  stack.appendChild(
    el('section', { className: 'hud-panel hud-panel--primary', 'aria-label': 'Command alerts' }, [
      el('div', { className: 'panel-header' }, [
        el('h2', { className: 'panel-title', textContent: 'COMMAND ALERTS' }),
        el('span', { className: 'panel-sub', textContent: `${alerts.length} active` })
      ]),
      alertsContainer
    ])
  );

  // Empty State with Cyber-Owl Mascot when 0 entries
  if (entries.length === 0) {
    const hasSamples = false;
    stack.appendChild(
      el('section', { className: 'hud-panel' }, [
        el('div', { className: 'empty-state' }, [
          createCyberOwlSvg(),
          el('h2', { className: 'panel-title', textContent: 'READY FOR YOUR FIRST STUDY SPRINT' }),
          el('p', {
            textContent:
              'Log a focused study mission or load sample missions to preview the Skill Matrix, weekly boss, and decay alerts.'
          }),
          el('div', { className: 'empty-actions' }, [
            el(
              'button',
              {
                type: 'button',
                className: 'btn btn-secondary',
                disabled: hasSamples,
                onClick: loadSampleDatasetIntoProfile
              },
              'Load sample data'
            ),
            el(
              'button',
              {
                type: 'button',
                className: 'btn btn-primary',
                onClick: () => navigateToTab('log')
              },
              'Log my first mission'
            )
          ])
        ])
      ])
    );
  }

  // 2. KPI Strip
  const weekHoursValEl = el('p', { className: 'kpi-value', textContent: formatMinutes(weekMins) });
  animateCounter(weekHoursValEl, weekMins, (m) => formatMinutes(m), 460);
  const kpiCards = [
    el('div', { className: 'kpi-card' }, [
      el('p', { className: 'kpi-label', textContent: 'Hours this week' }),
      weekHoursValEl,
      el('p', { className: 'kpi-note', textContent: 'Today + previous 6 days' })
    ]),
    el('div', { className: 'kpi-card' }, [
      el('p', { className: 'kpi-label', textContent: 'Weakest subject (lowest average confidence)' }),
      el('p', {
        className: 'kpi-value',
        textContent: weak ? `${weak.subject}${weak.isAllTimeFallback ? ' (all-time)' : ''}` : 'No data yet'
      }),
      el('p', {
        className: 'kpi-note',
        textContent: weak ? `Avg confidence ${weak.avgConfidence.toFixed(1)}/5` : 'Log a mission to analyze'
      })
    ]),
    el('div', { className: 'kpi-card' }, [
      el('p', { className: 'kpi-label', textContent: 'Daily streak' }),
      el(
        'p',
        { className: 'kpi-value streak-badge', style: `--flame-boost: ${Math.min(6, curStreak)}` },
        [
          el('span', { className: 'flame-glyph', 'aria-hidden': 'true', textContent: '🔥' }),
          el('span', { textContent: `${curStreak} ${curStreak === 1 ? 'day' : 'days'}` })
        ]
      ),
      el('p', {
        className: 'kpi-note',
        textContent: curStreak > 0 ? 'Keep the streak alive today' : 'Log today to start a streak'
      })
    ]),
    el('div', { className: 'kpi-card' }, [
      el('p', { className: 'kpi-label', textContent: exam ? exam.name : 'Operator rank' }),
      el('p', {
        className: 'kpi-value',
        textContent: exam ? `${exam.daysLeft} ${exam.daysLeft === 1 ? 'day' : 'days'} left` : `Lv.${overall.level} ${rankTitle(overall.level)}`
      }),
      el('p', {
        className: 'kpi-note',
        textContent: exam && exam.daysLeft <= 30 && weak
          ? `Exam in ${exam.daysLeft} days: focus on ${weak.subject}`
          : exam
            ? `Exam date: ${formatShortDate(exam.date)}`
            : `${overall.xp} total XP`
      })
    ])
  ];
  stack.appendChild(el('section', { className: 'kpi-grid', 'aria-label': 'Key metrics' }, kpiCards));

  // 3. Two-column HUD main panels
  const hudGrid = el('div', { className: 'hud-grid' });

  // Left Column: Weekly Target + Weekly Bar Chart + Daily Quests
  const leftCol = el('div', { className: 'stack' });

  // Weekly Target Panel (animated circular progress ring + progress bar glow)
  const targetFillClass = goal.reached
    ? 'progress-fill progress-fill--green progress-fill--target'
    : 'progress-fill progress-fill--target';
  leftCol.appendChild(
    el('section', { className: `hud-panel hud-panel--primary ${goal.reached ? 'hud-panel--green' : ''}` }, [
      el('div', { className: 'panel-header' }, [
        el('h2', { className: 'panel-title', textContent: 'WEEKLY TARGET' }),
        el('span', {
          className: 'panel-sub',
          textContent: goal.hasTarget ? `${goal.targetHours}h (${goal.targetMinutes}m)` : 'Not set'
        })
      ]),
      el('div', { className: 'target-ring-layout' }, [
        createTargetProgressRingSvg({
          barPercent: goal.barPercent,
          percent: goal.percent,
          reached: goal.reached,
          hasTarget: goal.hasTarget
        }),
        el('div', { className: 'target-ring-bars' }, [
          el(
            'div',
            {
              className: 'progress-track progress-track--target',
              role: 'progressbar',
              'aria-valuenow': goal.barPercent,
              'aria-valuemin': 0,
              'aria-valuemax': 100
            },
            [el('div', { className: targetFillClass, style: `width: ${goal.barPercent}%` })]
          ),
          el('div', { className: 'progress-meta' }, [
            el('span', {
              textContent: goal.hasTarget
                ? `${formatMinutes(weekMins)} / ${formatMinutes(goal.targetMinutes)}`
                : `${formatMinutes(weekMins)} logged this week`
            }),
            el('span', {
              textContent: goal.hasTarget
                ? `${goal.percent}%${goal.reached ? ' · Reached' : ''}`
                : 'No target set'
            })
          ])
        ])
      ])
    ])
  );

  // Flight Path & Exam Velocity Estimator
  const velocity = computeExamVelocity({
    entries,
    exam: appState.profileData.exam,
    weeklyTargetHours: appState.profileData.weeklyTargetHours,
    todayStr: appState.todayStr
  });

  const velColorClass =
    velocity.status.code === 'hypersonic'
      ? 'hud-panel--green'
      : velocity.status.code === 'supersonic'
        ? 'hud-panel--primary'
        : velocity.status.code === 'transonic'
          ? 'hud-panel--amber'
          : 'hud-panel--magenta';

  leftCol.appendChild(
    el('section', { className: `hud-panel ${velColorClass}` }, [
      el('div', { className: 'panel-header' }, [
        el('h2', { className: 'panel-title', textContent: 'FLIGHT PATH & EXAM VELOCITY' }),
        el('span', {
          className: 'panel-sub',
          textContent: velocity.isExamConfigured
            ? `${velocity.examName} (${velocity.daysLeft}d left)`
            : 'Target Trajectory'
        })
      ]),
      el('div', { className: 'velocity-panel-body' }, [
        createFlightVelocityGaugeSvg(velocity),
        el('div', { className: 'velocity-telemetry' }, [
          el('div', { className: 'velocity-status-row' }, [
            el('span', { className: `velocity-badge ${velocity.status.badgeClass}`, textContent: velocity.status.label }),
            el('p', { className: 'velocity-subtext', textContent: velocity.status.subtext })
          ]),
          el('div', { className: 'velocity-stats-grid' }, [
            el('div', { className: 'velocity-stat-box' }, [
              el('span', { className: 'v-label', textContent: 'Target Sortie Pace' }),
              el('span', { className: 'v-val', textContent: `${velocity.targetMinutesDaily} min/day` })
            ]),
            el('div', { className: 'velocity-stat-box' }, [
              el('span', { className: 'v-label', textContent: 'Actual 7d Velocity' }),
              el('span', { className: 'v-val', textContent: `${velocity.actualMinutesDaily} min/day` })
            ]),
            el('div', { className: 'velocity-stat-box' }, [
              el('span', { className: 'v-label', textContent: 'Trajectory Delta' }),
              el('span', {
                className: `v-val ${velocity.status.deltaMins <= 0 ? 'text-green' : 'text-magenta'}`,
                textContent:
                  velocity.status.deltaMins <= 0
                    ? `On Track (${Math.abs(velocity.status.deltaMins)}m/d ahead)`
                    : `+${velocity.status.deltaMins} min/day needed`
              })
            ])
          ])
        ])
      ])
    ])
  );

  // Weekly Hours Bar Chart
  leftCol.appendChild(
    el('section', { className: 'hud-panel' }, [
      el('div', { className: 'panel-header' }, [
        el('h2', { className: 'panel-title', textContent: 'Hours per subject, last 7 days' }),
        el('span', { className: 'panel-sub', textContent: formatMinutes(weekMins) })
      ]),
      createWeeklyBarChartSvg(perWeek)
    ])
  );

  // Daily Quests (3 study quests + 4th Boss Raid extra quest)
  const questList = el('div', { className: 'quest-list' });
  for (const q of quests) {
    questList.appendChild(
      el('div', { className: `quest-item ${q.done ? 'quest-item--done' : ''}` }, [
        el('div', { className: 'quest-head' }, [
          el('div', { className: 'quest-title-wrap' }, [
            el('span', { className: 'quest-title', textContent: q.title })
          ]),
          el('span', {
            className: 'quest-status',
            textContent: q.done ? '✓ Complete' : `${q.progress}/${q.target} ${q.unit}`
          })
        ]),
        el('div', { className: 'progress-track' }, [
          el('div', {
            className: `progress-fill ${q.done ? 'progress-fill--green' : 'progress-fill--amber'}`,
            style: `width: ${Math.min(100, Math.round((q.progress / q.target) * 100))}%`
          })
        ])
      ])
    );
  }

  const raidQuest = bossRaidQuest(quests, appState.profileData.bossSubject, appState.profileData, appState.todayStr);
  const raidItemClass = raidQuest.completedToday
    ? 'quest-item quest-item--done quest-item--raid'
    : raidQuest.unlocked
      ? 'quest-item quest-item--raid'
      : 'quest-item quest-item--locked';

  const raidActions = [];
  if (raidQuest.unlocked) {
    raidActions.push(
      el(
        'button',
        {
          type: 'button',
          className: 'btn btn-primary btn-sm',
          id: 'hud-start-raid-btn',
          onClick: () => {
            playUiTap();
            launchBossRaid(false);
          }
        },
        raidQuest.completedToday ? 'Replay Raid (practice)' : 'Start Raid'
      )
    );
  }
  raidActions.push(
    el(
      'button',
      {
        type: 'button',
        className: 'btn btn-secondary btn-sm',
        id: 'hud-practice-raid-btn',
        onClick: () => {
          playUiTap();
          launchBossRaid(true);
        }
      },
      'Practice raid'
    ),
    el('span', { className: 'field-hint', textContent: 'Practice (no rewards)' })
  );

  questList.appendChild(
    el('div', { className: raidItemClass, id: 'quest-boss-raid-card' }, [
      el('div', { className: 'quest-head' }, [
        el('div', { className: 'quest-title-wrap' }, [
          el('span', { className: 'quest-title', textContent: raidQuest.title })
        ]),
        el('span', {
          className: 'quest-status',
          textContent: raidQuest.completedToday
            ? `✓ ${raidQuest.bestTodayText}`
            : raidQuest.unlocked
              ? '⚡ Unlocked'
              : '🔒 Locked'
        })
      ]),
      !raidQuest.unlocked
        ? el('p', { className: 'field-hint', textContent: 'Finish the other quests to unlock' })
        : null,
      el('div', { className: 'quest-raid-actions' }, raidActions)
    ])
  );

  const studyDoneCount = quests.filter((q) => q.done).length;
  leftCol.appendChild(
    el('section', { className: 'hud-panel hud-panel--amber' }, [
      el('div', { className: 'panel-header' }, [
        el('h2', { className: 'panel-title', textContent: 'DAILY QUESTS' }),
        el('span', {
          className: 'panel-sub',
          textContent: `${studyDoneCount + (raidQuest.completedToday ? 1 : 0)}/4 complete`
        })
      ]),
      questList
    ])
  );

  // Right Column: Weekly Boss + Skill Matrix Radar
  const rightCol = el('div', { className: 'stack' });

  // Locked Weekly Boss
  const bossPanelClass = boss.defeated ? 'hud-panel hud-panel--green' : 'hud-panel hud-panel--magenta';
  const bossContent = [];
  if (!boss.subject) {
    bossContent.push(
      el('p', {
        className: 'panel-sub',
        textContent: 'Log a mission to spawn and lock this week’s boss encounter.'
      })
    );
  } else {
    const hpPct = Math.round((boss.hp / boss.maxHP) * 100);
    if (boss.defeated) {
      bossContent.push(
        el('div', { className: 'confetti-stage' }, [
          el(
            'div',
            { className: 'confetti-bits', 'aria-hidden': 'true' },
            Array.from({ length: 10 }, () => el('span', { className: 'confetti-bit' }))
          ),
          el('strong', { textContent: `Boss defeated! ${boss.subject} conquered for this week.` }),
          el('p', {
            className: 'panel-sub',
            textContent: `${boss.dealtMinutes}m studied in the last 7 days (0 / ${boss.maxHP} HP left).`
          })
        ])
      );
    } else {
      bossContent.push(
        el('p', {
          className: 'alert-text',
          textContent:
            exam && exam.daysLeft <= 30
              ? `Exam in ${exam.daysLeft} days: focus on ${boss.subject}`
              : `Target Boss: ${boss.subject}`
        }),
        el('div', { className: 'progress-track' }, [
          el('div', { className: 'progress-fill progress-fill--magenta', style: `width: ${hpPct}%` })
        ]),
        el('div', { className: 'progress-meta' }, [
          el('span', { textContent: `${boss.hp} / ${boss.maxHP} HP remaining` }),
          el('span', { textContent: `${boss.dealtMinutes}m damage dealt` })
        ])
      );
    }
    bossContent.push(
      el('p', {
        className: 'field-hint',
        textContent:
          "Locked for 7 days from the week's first mission (re-evaluates early only if deleted); can differ from the weakest-subject card."
      })
    );
  }

  rightCol.appendChild(
    el('section', { className: bossPanelClass }, [
      el('div', { className: 'panel-header' }, [
        el('h2', { className: 'panel-title', textContent: "THIS WEEK'S BOSS (LOCKED)" }),
        el('span', {
          className: 'panel-sub',
          textContent: appState.profileData.bossLockedOn
            ? `Locked ${formatShortDate(appState.profileData.bossLockedOn)}`
            : 'Inactive'
        })
      ]),
      el('div', { className: 'stack' }, bossContent)
    ])
  );

  // Skill Matrix Radar (or bar fallback < 3 subjects)
  rightCol.appendChild(
    el('section', { className: 'hud-panel' }, [
      el('div', { className: 'panel-header' }, [
        el('h2', { className: 'panel-title', textContent: 'SKILL MATRIX' }),
        el('span', {
          className: 'panel-sub',
          textContent: `${radarAxes.length} ${radarAxes.length === 1 ? 'axis' : 'axes'} (max 8)`
        })
      ]),
      createSkillMatrixVisual(radarAxes)
    ])
  );

  // Operator Armory & Flight Loadout
  const armory = evaluateArmoryGear(appState.profileData, appState.todayStr);
  const equipped = armory.equippedItem || armory.equippedGear || armory.gearList[0];
  const eqRarityColor =
    equipped.rarityColor ||
    (equipped.rarity === 'Legendary' || equipped.rarity === 'Elite Gold'
      ? '#FBBF24'
      : equipped.rarity === 'Spec-Ops' || equipped.rarity === 'Epic'
        ? '#F472B6'
        : equipped.rarity === 'Rare'
          ? '#34D399'
          : '#22D3EE');
  const eqRaritySlug = equipped.rarity.toLowerCase().replace(/[^a-z0-9]+/g, '-');

  rightCol.appendChild(
    el('section', { className: 'hud-panel' }, [
      el('div', { className: 'panel-header' }, [
        el('h2', { className: 'panel-title', textContent: 'OPERATOR ARMORY & LOADOUT' }),
        el('span', {
          className: 'panel-sub',
          textContent: `${armory.unlockedCount}/${armory.totalCount} discovered`
        })
      ]),
      el('div', { className: 'hud-armory-card' }, [
        el('div', { className: 'hud-armory-badge-wrap', style: `border-color: ${eqRarityColor}` }, [
          createGearIconSvg(equipped.id, eqRarityColor, 36)
        ]),
        el('div', { className: 'hud-armory-info' }, [
          el('div', { className: 'hud-armory-title-row' }, [
            el('h3', { className: 'hud-armory-name', textContent: equipped.name }),
            el('span', { className: `armory-rarity-badge rarity-${eqRaritySlug}`, textContent: equipped.rarity })
          ]),
          el('p', { className: 'hud-armory-lore', textContent: equipped.lore }),
          el('div', { className: 'hud-armory-buff' }, [
            el('span', { className: 'buff-icon', 'aria-hidden': 'true', textContent: '⚡' }),
            el('span', { className: 'buff-text', textContent: equipped.bonusText })
          ])
        ])
      ]),
      el('div', { className: 'hud-armory-actions' }, [
        el(
          'button',
          {
            type: 'button',
            className: 'btn btn-secondary btn-sm',
            onClick: () => {
              playUiTap();
              openArmoryModal();
            }
          },
          'Manage Flight Gear'
        )
      ])
    ])
  );

  hudGrid.appendChild(leftCol);
  hudGrid.appendChild(rightCol);
  stack.appendChild(hudGrid);

  root.appendChild(stack);
}

function renderSkillsView() {
  const root = document.getElementById('view-skills');
  if (!root) return;
  clear(root);

  const entries = appState.profileData.entries;
  const bySubject = perSubjectAllTime(entries);
  const subjectXPMap = new Map();
  for (const [subj, info] of bySubject.entries()) {
    subjectXPMap.set(subj, info.minutes);
  }

  const totalXp = entries.reduce((acc, e) => acc + (Number(e.minutes) || 0), 0);
  const overall = xpToLevel(totalXp);
  const rank = rankTitle(overall.level);
  const cls = classTitle(entries, subjectXPMap);
  const achList = achievements(entries, appState.profileData, appState.todayStr);

  const stack = el('div', { className: 'stack' });

  // Operator Card
  stack.appendChild(
    el('section', { className: 'hud-panel' }, [
      el('div', { className: 'panel-header' }, [
        el('h2', { className: 'panel-title', textContent: 'OPERATOR STATUS' }),
        el('button', { type: 'button', className: 'btn btn-ghost btn-sm', onClick: openHowItWorksModal }, 'How it works')
      ]),
      el('div', { className: 'kpi-grid' }, [
        el('div', { className: 'kpi-card' }, [
          el('p', { className: 'kpi-label', textContent: 'Operator Level' }),
          el('p', { className: 'kpi-value', textContent: `Level ${overall.level}` }),
          el('p', { className: 'kpi-note', textContent: `${overall.xpToNext} XP to Lv.${overall.level + 1}` })
        ]),
        el('div', { className: 'kpi-card' }, [
          el('p', { className: 'kpi-label', textContent: 'Rank Title' }),
          el('p', { className: 'kpi-value', textContent: rank }),
          el('p', { className: 'kpi-note', textContent: `${overall.xp} total XP` })
        ]),
        el('div', { className: 'kpi-card' }, [
          el('p', { className: 'kpi-label', textContent: 'Class Title' }),
          el('p', { className: 'kpi-value', textContent: cls }),
          el('p', { className: 'kpi-note', textContent: 'Based on XP distribution' })
        ]),
        el('div', { className: 'kpi-card' }, [
          el('p', { className: 'kpi-label', textContent: 'Next Level Progress' }),
          el('p', { className: 'kpi-value', textContent: `${overall.progressPct}%` }),
          el('div', { className: 'progress-track', style: 'margin-top: 6px' }, [
            el('div', { className: 'progress-fill progress-fill--amber', style: `width: ${overall.progressPct}%` })
          ])
        ])
      ])
    ])
  );

  // Skill Cards
  const skillNodes = [];
  const sortedSkills = Array.from(bySubject.values()).sort((a, b) => b.minutes - a.minutes || a.subject.localeCompare(b.subject));

  if (sortedSkills.length === 0) {
    skillNodes.push(
      el('section', { className: 'hud-panel' }, [
        el('div', { className: 'empty-state' }, [
          createCyberOwlSvg(),
          el('h2', { className: 'panel-title', textContent: 'NO SUBJECT SKILLS UNLOCKED YET' }),
          el('p', { textContent: 'Log a focused study mission to earn XP and start leveling your subjects.' }),
          el('button', { type: 'button', className: 'btn btn-primary', onClick: () => navigateToTab('log') }, 'Log my first mission')
        ])
      ])
    );
  } else {
    const grid = el('div', { className: 'skills-grid' });
    for (const info of sortedSkills) {
      const lv = xpToLevel(info.minutes);
      const days = Math.max(0, diffDays(appState.todayStr, info.lastDate));
      const status = skillStatus(days);
      const statusIcon = status.tier === 'rusty' ? '⚠' : status.tier === 'fading' ? '⏳' : '✓';
      const accentInfo = subjectAccent(info.subject);

      grid.appendChild(
        el(
          'article',
          {
            className: `hud-panel skill-card ${status.tier === 'rusty' ? 'hud-panel--magenta' : status.tier === 'fading' ? 'hud-panel--amber' : ''}`,
            style: `--subject-color: ${accentInfo.color}`
          },
          [
            el('div', { className: 'panel-header' }, [
              el('h3', { className: 'panel-title subject-badge' }, [
                el('span', { className: 'subject-icon', 'aria-hidden': 'true', textContent: accentInfo.icon }),
                el('span', { textContent: info.subject })
              ]),
              el('span', { className: `status-inline status-inline--${status.tier}` }, [
                el('span', { 'aria-hidden': 'true', textContent: statusIcon }),
                el('span', { textContent: `${status.label} (${days}d ago)` })
              ])
            ]),
            el('div', { className: 'progress-track' }, [
              el('div', {
                className: 'progress-fill',
                style: `width: ${lv.progressPct}%; background: ${accentInfo.color};`
              })
            ]),
            el('div', { className: 'progress-meta' }, [
              el('span', { textContent: `Lv.${lv.level} · ${lv.xp} XP` }),
              el('span', { textContent: `${lv.xpToNext} XP to next` })
            ]),
            el('p', {
              className: 'kpi-note',
              textContent: `${info.count} missions · Avg conf ${(info.confidenceSum / info.count).toFixed(1)}/5`
            })
          ]
        )
      );
    }
    skillNodes.push(grid);
  }

  stack.append(...skillNodes);

  // Tactical Recon Heatmap (18-Week Sortie Density Grid)
  const heatmapData = buildReconHeatmapData(entries, appState.todayStr, 18);
  stack.appendChild(
    el('section', { className: 'hud-panel' }, [
      el('div', { className: 'panel-header' }, [
        el('h2', { className: 'panel-title', textContent: 'TACTICAL RECON HEATMAP' }),
        el('span', {
          className: 'panel-sub',
          textContent: '18-week sortie density grid'
        })
      ]),
      createReconHeatmapElement(heatmapData)
    ])
  );

  // Achievements
  const achGrid = el('div', { className: 'achievements-grid' });
  for (const a of achList) {
    achGrid.appendChild(
      el('div', { className: `achievement-card ${a.unlocked ? 'achievement-card--unlocked' : ''}` }, [
        el('span', { className: 'achievement-icon', 'aria-hidden': 'true', textContent: a.unlocked ? a.icon : '🔒' }),
        el('div', {}, [
          el('strong', { textContent: a.title }),
          el('p', { className: 'kpi-note', textContent: `${a.desc} (${a.unlocked ? 'Unlocked' : 'Locked'})` })
        ])
      ])
    );
  }

  stack.appendChild(
    el('section', { className: 'hud-panel hud-panel--green' }, [
      el('div', { className: 'panel-header' }, [
        el('h2', { className: 'panel-title', textContent: 'ACHIEVEMENTS' }),
        el('span', { className: 'panel-sub', textContent: `${achList.filter((a) => a.unlocked).length}/${achList.length} unlocked` })
      ]),
      achGrid
    ])
  );

  root.appendChild(stack);
}

function buildMissionForm({ initialValues, submitLabel, existingCount, isEdit, onSubmit, onCancel }) {
  const subjects = getAvailableSubjects();
  const draft = {
    date: initialValues.date ?? appState.todayStr,
    subject: initialValues.subject ?? subjects[0] ?? 'Mathematics',
    customSubject: initialValues.customSubject ?? '',
    topic: initialValues.topic ?? '',
    minutes: initialValues.minutes !== undefined && initialValues.minutes !== null ? String(initialValues.minutes) : '',
    confidence: Number(initialValues.confidence) || 0
  };

  if (draft.subject && draft.subject !== '__custom__' && !subjects.some((s) => s.toLowerCase() === draft.subject.toLowerCase())) {
    subjects.push(draft.subject);
  }

  const errors = { ...(initialValues.errors || {}) };

  const idPrefix = isEdit ? 'edit' : 'add';
  const form = el('form', { className: 'form-grid', novalidate: true });
  const formErrEl = el('p', { className: 'field-error', hidden: !errors.form, textContent: errors.form || '' });

  // Date
  const dateErrEl = el('p', { className: 'field-error', hidden: !errors.date, textContent: errors.date || '' });
  const dateInput = el('input', {
    id: `${idPrefix}-date`,
    type: 'date',
    className: 'input',
    max: appState.todayStr,
    value: draft.date,
    'aria-invalid': errors.date ? 'true' : null,
    onInput: () => {
      draft.date = dateInput.value;
      if (!isEdit) {
        appState.logDraft.date = draft.date;
        appState.logDraft.dirty = true;
      }
    }
  });

  // Subject
  const subjErrEl = el('p', { className: 'field-error', hidden: !errors.subject, textContent: errors.subject || '' });
  const customSubjErrEl = el('p', {
    className: 'field-error',
    hidden: !errors.customSubject,
    textContent: errors.customSubject || ''
  });

  const subjectOptions = subjects.map((s) => {
    const label = s === 'Mathematics' ? 'Mathematics (Maths)' : s;
    return el('option', { value: s, selected: draft.subject.toLowerCase() === s.toLowerCase() }, label);
  });
  subjectOptions.push(el('option', { value: '__custom__', selected: draft.subject === '__custom__' }, 'Add custom subject...'));

  const customSubjectInput = el('input', {
    id: `${idPrefix}-custom-subject`,
    type: 'text',
    className: 'input',
    maxlength: '30',
    placeholder: 'Custom subject name (max 30 chars)',
    value: draft.customSubject,
    'aria-invalid': errors.customSubject ? 'true' : null,
    onInput: () => {
      draft.customSubject = customSubjectInput.value;
      if (!isEdit) {
        appState.logDraft.customSubject = draft.customSubject;
        appState.logDraft.dirty = true;
      }
    }
  });

  const customSubjGroup = el('div', { className: 'field-group', hidden: draft.subject !== '__custom__' }, [
    el('label', { className: 'field-label', for: `${idPrefix}-custom-subject`, textContent: 'Custom Subject' }),
    customSubjectInput,
    customSubjErrEl
  ]);

  const topicSuggestionsBox = el('div', { className: 'topic-suggestions' });
  const topicInput = el('input', {
    id: `${idPrefix}-topic`,
    type: 'text',
    className: 'input',
    maxlength: '60',
    placeholder: 'e.g. Electrostatics — Gauss Law numericals',
    value: draft.topic,
    'aria-invalid': errors.topic ? 'true' : null,
    onInput: () => {
      draft.topic = topicInput.value;
      if (!isEdit) {
        appState.logDraft.topic = draft.topic;
        appState.logDraft.dirty = true;
      }
    }
  });

  const refreshTopicSuggestions = (subj) => {
    clear(topicSuggestionsBox);
    const list = TOPIC_SUGGESTIONS[subj] || TOPIC_SUGGESTIONS.Other;
    for (const hint of list) {
      topicSuggestionsBox.appendChild(
        el(
          'button',
          {
            type: 'button',
            className: 'topic-hint-btn',
            onClick: () => {
              topicInput.value = hint;
              draft.topic = hint;
              if (!isEdit) {
                appState.logDraft.topic = hint;
                appState.logDraft.dirty = true;
              }
              topicInput.focus();
            }
          },
          hint
        )
      );
    }
  };
  refreshTopicSuggestions(draft.subject);

  const subjectSelect = el(
    'select',
    {
      id: `${idPrefix}-subject`,
      className: 'select',
      'aria-invalid': errors.subject ? 'true' : null,
      onChange: () => {
        draft.subject = subjectSelect.value;
        customSubjGroup.hidden = draft.subject !== '__custom__';
        refreshTopicSuggestions(draft.subject);
        if (!isEdit) {
          appState.logDraft.subject = draft.subject;
          appState.logDraft.dirty = true;
        }
      }
    },
    subjectOptions
  );

  // Topic error
  const topicErrEl = el('p', { className: 'field-error', hidden: !errors.topic, textContent: errors.topic || '' });

  // Minutes
  const minsErrEl = el('p', { className: 'field-error', hidden: !errors.minutes, textContent: errors.minutes || '' });
  const minsInput = el('input', {
    id: `${idPrefix}-minutes`,
    type: 'text',
    inputmode: 'numeric',
    className: 'input',
    placeholder: '1 to 600',
    value: draft.minutes,
    'aria-invalid': errors.minutes ? 'true' : null,
    onInput: () => {
      draft.minutes = minsInput.value;
      if (!isEdit) {
        appState.logDraft.minutes = draft.minutes;
        appState.logDraft.dirty = true;
      }
    }
  });

  // Confidence
  const confErrEl = el('p', { className: 'field-error', hidden: !errors.confidence, textContent: errors.confidence || '' });
  const confButtons = [1, 2, 3, 4, 5].map((val) => {
    const btn = el(
      'button',
      {
        type: 'button',
        className: 'conf-btn',
        'aria-pressed': draft.confidence === val ? 'true' : 'false',
        onClick: () => {
          draft.confidence = val;
          if (!isEdit) {
            appState.logDraft.confidence = val;
            appState.logDraft.dirty = true;
          }
          confButtons.forEach((b, idx) => b.setAttribute('aria-pressed', idx + 1 === val ? 'true' : 'false'));
        }
      },
      [String(val), el('span', { textContent: CONF_LABELS[val - 1] })]
    );
    return btn;
  });

  const submitBtn = el('button', { type: 'submit', className: 'btn btn-primary' }, submitLabel);

  form.appendChild(formErrEl);
  form.appendChild(
    el('div', { className: 'field-group' }, [
      el('label', { className: 'field-label', for: `${idPrefix}-date`, textContent: 'Date' }),
      dateInput,
      dateErrEl
    ])
  );
  form.appendChild(
    el('div', { className: 'field-group' }, [
      el('label', { className: 'field-label', for: `${idPrefix}-subject`, textContent: 'Subject' }),
      subjectSelect,
      subjErrEl
    ])
  );
  form.appendChild(customSubjGroup);
  form.appendChild(
    el('div', { className: 'field-group' }, [
      el('label', { className: 'field-label', for: `${idPrefix}-topic`, textContent: 'Topic' }),
      topicInput,
      topicErrEl,
      el('p', { className: 'field-hint', textContent: 'Quick topic hints (optional — type anything up to 60 chars):' }),
      topicSuggestionsBox
    ])
  );
  form.appendChild(
    el('div', { className: 'field-group' }, [
      el('label', { className: 'field-label', for: `${idPrefix}-minutes`, textContent: 'Minutes (1–600)' }),
      minsInput,
      minsErrEl
    ])
  );
  form.appendChild(
    el('div', { className: 'field-group' }, [
      el('span', { className: 'field-label', textContent: 'Confidence (1 = Shaky, 5 = Mastered)' }),
      el('div', { className: 'confidence-group', role: 'group', 'aria-label': 'Confidence rating 1 to 5' }, confButtons),
      confErrEl
    ])
  );

  const btnRow = [submitBtn];
  if (onCancel) {
    btnRow.push(el('button', { type: 'button', className: 'btn btn-ghost', onClick: onCancel }, 'Cancel'));
  }
  form.appendChild(el('div', { className: 'banner-actions' }, btnRow));

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (appState.isSubmittingMission) return;

    const result = validateMissionInput(draft, appState.todayStr, existingCount, isEdit);
    const showErr = (errEl, inputEl, msg) => {
      if (msg) {
        errEl.textContent = msg;
        errEl.hidden = false;
        if (inputEl) inputEl.setAttribute('aria-invalid', 'true');
      } else {
        errEl.textContent = '';
        errEl.hidden = true;
        if (inputEl) inputEl.removeAttribute('aria-invalid');
      }
    };

    showErr(formErrEl, null, result.errors.form);
    showErr(dateErrEl, dateInput, result.errors.date);
    showErr(subjErrEl, subjectSelect, result.errors.subject);
    showErr(customSubjErrEl, customSubjectInput, result.errors.customSubject);
    showErr(topicErrEl, topicInput, result.errors.topic);
    showErr(minsErrEl, minsInput, result.errors.minutes);
    showErr(confErrEl, null, result.errors.confidence);

    if (!result.valid) {
      if (!isEdit) appState.logDraft.errors = result.errors;
      playError();
      const firstBad = form.querySelector('[aria-invalid="true"]');
      if (firstBad && typeof firstBad.focus === 'function') firstBad.focus();
      return;
    }

    appState.isSubmittingMission = true;
    submitBtn.disabled = true;
    try {
      onSubmit(result.cleaned);
    } finally {
      appState.isSubmittingMission = false;
      submitBtn.disabled = false;
    }
  });

  return form;
}

function commitNewMission(cleaned) {
  const existingSubjects = appState.profileData.entries.map((e) => e.subject);
  const canonicalSubject = normalizeSubjectName(cleaned.subject, [
    ...getAvailableSubjects(),
    ...existingSubjects
  ]);

  const prevTotalXp = appState.profileData.entries.reduce((acc, e) => acc + (Number(e.minutes) || 0), 0);
  const prevOverallLv = xpToLevel(prevTotalXp).level;
  const prevSkillXp = appState.profileData.entries
    .filter((e) => e.subject === canonicalSubject)
    .reduce((acc, e) => acc + (Number(e.minutes) || 0), 0);
  const prevSkillLv = xpToLevel(prevSkillXp).level;
  const prevBoss = bossHP(appState.profileData.entries, appState.profileData.bossSubject, appState.todayStr);

  const entry = {
    id: generateId(),
    date: cleaned.date,
    subject: canonicalSubject,
    topic: cleaned.topic,
    minutes: cleaned.minutes,
    confidence: cleaned.confidence,
    isSample: false,
    createdAt: Date.now()
  };

  appState.profileData.entries = sortEntriesStable([entry, ...appState.profileData.entries]);
  appState.logDraft = {
    date: appState.todayStr,
    subject: getAvailableSubjects()[0] || 'Mathematics',
    customSubject: '',
    topic: '',
    minutes: '',
    confidence: 0,
    errors: {},
    dirty: false
  };

  syncBossLockAndAchievements(false);
  persistActiveProfileData();
  renderAll();

  showToast(`+${cleaned.minutes} XP logged in ${canonicalSubject}!`, 'xp');

  const newTotalXp = prevTotalXp + cleaned.minutes;
  const newOverallLv = xpToLevel(newTotalXp).level;
  const newSkillLv = xpToLevel(prevSkillXp + cleaned.minutes).level;
  const newBoss = bossHP(appState.profileData.entries, appState.profileData.bossSubject, appState.todayStr);

  if (newOverallLv > prevOverallLv) {
    showLevelUpModal({
      heading: 'OPERATOR LEVEL UP!',
      title: `Level ${newOverallLv} · ${rankTitle(newOverallLv)}`,
      detail: `Your overall XP reached ${newTotalXp} XP. ${canonicalSubject} is now Lv.${newSkillLv}.`
    });
  } else if (newSkillLv > prevSkillLv) {
    showLevelUpModal({
      heading: 'SKILL LEVEL UP!',
      title: `${canonicalSubject} reached Level ${newSkillLv}`,
      detail: `You earned +${cleaned.minutes} XP in ${canonicalSubject}.`
    });
  } else if (!prevBoss.defeated && newBoss.defeated) {
    playBossDefeated();
  } else {
    playMissionLogged();
  }
}

function getRemainingTimerMs(timer, nowMs = Date.now()) {
  if (!timer) return 25 * 60 * 1000;
  if (timer.status === 'running' && timer.endAt) {
    return Math.max(0, Number(timer.endAt) - nowMs);
  }
  return Math.max(0, Number(timer.remainingMs ?? timer.durationMins * 60 * 1000));
}

function formatClockMs(ms) {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function completeFocusSprintIfDue(nowMs = Date.now()) {
  const timer = appState.profileData?.sprintTimer;
  if (!timer || timer.status !== 'running' || !timer.endAt) return false;
  if (nowMs < Number(timer.endAt)) return false;

  const isBreak = timer.mode === 'break';
  const durationMins = Number(timer.durationMins) || 25;

  if (!isBreak) {
    if (timer.completedTodayDate !== appState.todayStr) {
      timer.completedTodayDate = appState.todayStr;
      timer.completedTodayMins = 0;
    }
    timer.completedTodayMins += durationMins;

    if (!appState.profileData.focusForest || !Array.isArray(appState.profileData.focusForest.trees)) {
      appState.profileData.focusForest = createDefaultFocusForest();
    }
    const species = treeSpeciesForDuration(durationMins);
    appState.profileData.focusForest.trees.unshift({
      id: generateId(),
      date: appState.todayStr,
      minutes: durationMins,
      species,
      subject: typeof timer.subject === 'string' ? timer.subject.trim().slice(0, 30) : '',
      createdAt: Date.now()
    });
    if (appState.profileData.focusForest.trees.length > MAX_FOREST_TREES) {
      appState.profileData.focusForest.trees.length = MAX_FOREST_TREES;
    }
  }

  timer.status = 'completed';
  timer.endAt = null;
  timer.remainingMs = 0;
  appState.focusGiveUpConfirm = false;
  stopAmbientFocus();
  persistActiveProfileData();

  if (isBreak) {
    showToast(`Break (${durationMins}m) complete! Ready to grow another focus tree.`, 'info', 4500);
    playTimerComplete();
  } else {
    const species = treeSpeciesForDuration(durationMins);
    showToast(
      `Your ${species} (${durationMins}m) grew in Focus Grove! Tap "Log this as a mission" for +${durationMins} XP.`,
      'success',
      5500
    );
    playTreeGrown();
  }
  return true;
}

function startFocusSprintWithDuration(mins) {
  const duration = Math.max(1, Math.min(180, Math.round(Number(mins) || 25)));
  const ms = duration * 60 * 1000;
  appState.focusWitheredFlash = false;
  appState.focusGiveUpConfirm = false;
  appState.profileData.sprintTimer = {
    ...(appState.profileData.sprintTimer || createDefaultSprintTimer()),
    mode: 'focus',
    status: 'running',
    durationMins: duration,
    endAt: Date.now() + ms,
    remainingMs: ms
  };
  persistActiveProfileData();
  navigateToTab('focus');
  playTimerStart();
  showToast(`${duration}-minute Pomodoro tree planted.`, 'info');
}

function getFocusProgressAndStage(timer) {
  const totalMs = Math.max(60000, (Number(timer.durationMins) || 25) * 60 * 1000);
  const remMs = getRemainingTimerMs(timer);
  const isBreak = timer.mode === 'break';
  const progress =
    timer.status === 'completed'
      ? 1
      : timer.status === 'idle' && remMs >= totalMs
        ? 0
        : Math.max(0, Math.min(1, 1 - remMs / totalMs));
  const stageStatus = appState.focusWitheredFlash ? 'withered' : timer.status;
  const stage = treeStageForProgress(progress, stageStatus);
  const species = treeSpeciesForDuration(timer.durationMins);
  return { remMs, progress, stage, species, isBreak };
}

function updateTreeVisualContainer(container, { stageId, species, progress, isBreak, size, isRunning }) {
  if (!container) return;
  const pct = isBreak ? 1 - Math.max(0, Math.min(1, progress)) : Math.max(0, Math.min(1, progress));
  const r = 98;
  const targetOffset = computeRingDashOffset(pct, r);
  const tip = computeRingTipCoords(pct, 110, 110, r);
  const existing = container.querySelector('.focus-tree-svg');

  if (
    existing &&
    existing.getAttribute('data-stage') === stageId &&
    existing.getAttribute('data-species') === species
  ) {
    existing.classList.toggle('is-running', Boolean(isRunning));
    const ring = existing.querySelector('[data-progress-ring="1"]');
    if (ring) {
      ring.setAttribute('stroke-dashoffset', String(targetOffset));
    }
    const tipEl = existing.querySelector('[data-progress-tip="1"]');
    if (tipEl) {
      tipEl.setAttribute('cx', String(tip.cx));
      tipEl.setAttribute('cy', String(tip.cy));
      tipEl.setAttribute('r', pct > 0.005 && pct < 0.998 ? '4.5' : '0');
    }
    const haloEl = existing.querySelector('[data-progress-halo="1"]');
    if (haloEl) {
      haloEl.setAttribute('opacity', isRunning ? '0.55' : '0.22');
    }
    return;
  }

  clear(container);
  const svg = createFocusTreeSvg({
    stage: stageId,
    species,
    progress,
    mode: isBreak ? 'break' : 'focus',
    size,
    isRunning
  });
  const ring = svg.querySelector('[data-progress-ring="1"]');
  const prefersReduced =
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (ring && pct > 0.005 && !prefersReduced && typeof window.requestAnimationFrame === 'function') {
    const startOffset = computeRingDashOffset(0, r);
    ring.setAttribute('stroke-dashoffset', String(startOffset));
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        ring.setAttribute('stroke-dashoffset', String(targetOffset));
      });
    });
  }
  container.appendChild(svg);
}

function refreshLiveFocusUi() {
  const timer = appState.profileData?.sprintTimer;
  if (!timer) return;
  const { remMs, progress, stage, species, isBreak } = getFocusProgressAndStage(timer);
  const clockStr = formatClockMs(remMs);

  const clockEl = document.getElementById('focus-timer-clock');
  if (clockEl) clockEl.textContent = clockStr;

  const treeWrap = document.getElementById('focus-tree-visual');
  updateTreeVisualContainer(treeWrap, {
    stageId: stage.id,
    species,
    progress,
    isBreak,
    size: 196,
    isRunning: timer.status === 'running'
  });
  const stageLabelEl = document.getElementById('focus-stage-label');
  if (stageLabelEl) {
    stageLabelEl.textContent = isBreak ? 'Break sanctuary' : `${species} · ${stage.label}`;
  }

  if (appState.focusZenOpen) {
    const zenClock = document.getElementById('focus-zen-clock');
    if (zenClock) zenClock.textContent = clockStr;
    const zenTree = document.getElementById('focus-zen-tree');
    updateTreeVisualContainer(zenTree, {
      stageId: stage.id,
      species,
      progress,
      isBreak,
      size: 230,
      isRunning: timer.status === 'running'
    });
    const zenStage = document.getElementById('focus-zen-stage');
    if (zenStage) {
      zenStage.textContent = isBreak ? 'Recharging before your next Pomodoro' : `${species} · ${stage.label}`;
    }
  }
}

function renderLogView() {
  const root = document.getElementById('view-log');
  if (!root) return;
  clear(root);

  const grid = el('div', { className: 'hud-grid' });

  // Left: Add Mission Form
  const formPanel = el('section', { className: 'hud-panel' }, [
    el('div', { className: 'panel-header' }, [
      el('h2', { className: 'panel-title', textContent: 'LOG A MISSION' }),
      el('span', {
        className: 'panel-sub',
        textContent: `${appState.profileData.entries.length}/${MAX_ENTRIES_PER_PROFILE} saved`
      })
    ]),
    buildMissionForm({
      initialValues: appState.logDraft,
      submitLabel: 'Log Mission (+XP)',
      existingCount: appState.profileData.entries.length,
      isEdit: false,
      onSubmit: (cleaned) => commitNewMission(cleaned)
    })
  ]);

  // Right: Compact link card to the dedicated Focus Grove tab (under Missions)
  const timer = appState.profileData.sprintTimer || createDefaultSprintTimer();
  const forest = appState.profileData.focusForest || createDefaultFocusForest();
  const completedToday =
    timer.completedTodayDate === appState.todayStr ? Number(timer.completedTodayMins || 0) : 0;

  const focusBridgePanel = el('section', { className: 'hud-panel hud-panel--amber' }, [
    el('div', { className: 'stack' }, [
      el('div', { className: 'panel-header' }, [
        el('h2', { className: 'panel-title', textContent: 'POMODORO FOCUS GROVE' }),
        el('span', {
          className: 'panel-sub',
          textContent: `${forest.trees.length} ${forest.trees.length === 1 ? 'tree' : 'trees'} grown`
        })
      ]),
      el('p', {
        className: 'panel-sub',
        textContent:
          timer.status === 'running'
            ? `Active ${timer.durationMins}m session running (${formatClockMs(getRemainingTimerMs(timer))} left).`
            : `Today's focus sprints: ${completedToday}m. Plant a Pomodoro tree or launch distraction-free Focus Mode in the Focus tab.`
      }),
      el('div', { className: 'banner-actions' }, [
        el(
          'button',
          {
            type: 'button',
            className: 'btn btn-primary',
            id: 'log-open-focus-btn',
            onClick: () => {
              playUiTap();
              navigateToTab('focus');
            }
          },
          timer.status === 'running' ? 'View Running Tree ->' : 'Open Focus Timer ->'
        )
      ])
    ])
  ]);

  grid.appendChild(formPanel);
  grid.appendChild(focusBridgePanel);
  root.appendChild(grid);
}

function renderFocusZenOverlay() {
  const overlay = document.getElementById('focus-zen-overlay');
  if (!overlay) return;

  if (!appState.focusZenOpen) {
    overlay.hidden = true;
    clear(overlay);
    return;
  }

  overlay.hidden = false;
  clear(overlay);

  const timer = appState.profileData.sprintTimer || createDefaultSprintTimer();
  const { remMs, progress, stage, species, isBreak } = getFocusProgressAndStage(timer);

  const treeContainer = el('div', { id: 'focus-zen-tree' }, [
    createFocusTreeSvg({
      stage: stage.id,
      species,
      progress,
      mode: isBreak ? 'break' : 'focus',
      size: 230,
      isRunning: timer.status === 'running'
    })
  ]);

  const ambientChoices = [
    { id: 'off', label: 'Silence' },
    { id: 'rain', label: 'Soft Rain' },
    { id: 'cabin', label: 'Cabin Hum' }
  ];
  const currentAmbient = getActiveAmbientFocus();

  const ambientRow = el(
    'div',
    { className: 'focus-zen-ambient', role: 'group', ariaLabel: 'Ambient focus sound' },
    ambientChoices.map((choice) =>
      el(
        'button',
        {
          type: 'button',
          className: 'preset-btn',
          'aria-pressed': currentAmbient === choice.id ? 'true' : 'false',
          onClick: () => {
            if (choice.id === 'off') {
              stopAmbientFocus();
              appState.focusAmbientKind = 'off';
            } else {
              if (!isSoundEnabled()) {
                showToast('Enable sound effects in the header to play ambient audio.', 'info');
                return;
              }
              appState.focusAmbientKind = startAmbientFocus(choice.id);
            }
            renderFocusZenOverlay();
          }
        },
        choice.label
      )
    )
  );

  const zenButtons = [];
  if (timer.status === 'running') {
    zenButtons.push(
      el(
        'button',
        {
          type: 'button',
          className: 'btn btn-secondary',
          onClick: () => {
            timer.remainingMs = getRemainingTimerMs(timer);
            timer.status = 'paused';
            timer.endAt = null;
            stopAmbientFocus();
            persistActiveProfileData();
            playUiTap();
            renderFocusZenOverlay();
            if (appState.activeTab === 'focus') renderFocusView();
          }
        },
        'Pause'
      )
    );
  } else if (timer.status === 'completed' && !isBreak) {
    zenButtons.push(
      el(
        'button',
        {
          type: 'button',
          className: 'btn btn-primary',
          onClick: () => {
            appState.logDraft.date = appState.todayStr;
            appState.logDraft.minutes = String(timer.durationMins);
            if (timer.subject) appState.logDraft.subject = timer.subject;
            appState.logDraft.dirty = true;
            timer.status = 'idle';
            timer.remainingMs = timer.durationMins * 60 * 1000;
            persistActiveProfileData();
            closeFocusZenMode();
            navigateToTab('log');
          }
        },
        `Log as mission (+${timer.durationMins} XP)`
      )
    );
  } else {
    zenButtons.push(
      el(
        'button',
        {
          type: 'button',
          className: 'btn btn-primary',
          onClick: () => {
            const ms =
              timer.status === 'paused' && timer.remainingMs > 0
                ? timer.remainingMs
                : (Number(timer.durationMins) || 25) * 60 * 1000;
            appState.focusWitheredFlash = false;
            timer.status = 'running';
            timer.endAt = Date.now() + ms;
            timer.remainingMs = ms;
            persistActiveProfileData();
            playTimerStart();
            if (appState.focusAmbientKind !== 'off' && isSoundEnabled()) {
              startAmbientFocus(appState.focusAmbientKind);
            }
            renderFocusZenOverlay();
            if (appState.activeTab === 'focus') renderFocusView();
          }
        },
        timer.status === 'paused' ? 'Resume' : 'Start Focus'
      )
    );
  }

  zenButtons.push(
    el(
      'button',
      {
        type: 'button',
        className: 'btn btn-ghost',
        id: 'focus-zen-exit-btn',
        onClick: () => {
          playUiTap();
          closeFocusZenMode();
        }
      },
      'Exit Focus Mode'
    )
  );

  overlay.appendChild(
    el('div', { className: 'focus-zen-card' }, [
      el('div', { className: 'focus-zen-topbar' }, [
        el('span', {
          className: 'focus-zen-subject',
          textContent: isBreak
            ? 'Break Mode'
            : timer.subject
              ? `Focus · ${timer.subject}`
              : 'Pomodoro Focus Mode'
        }),
        el(
          'button',
          {
            type: 'button',
            className: 'icon-close-btn',
            ariaLabel: 'Exit Focus Mode',
            onClick: () => {
              playUiTap();
              closeFocusZenMode();
            }
          },
          '✕'
        )
      ]),
      treeContainer,
      el('div', { className: 'focus-zen-clock', id: 'focus-zen-clock', textContent: formatClockMs(remMs) }),
      el('p', {
        className: 'panel-sub',
        id: 'focus-zen-stage',
        textContent: isBreak ? 'Recharging before your next Pomodoro' : `${species} · ${stage.label}`
      }),
      ambientRow,
      el('div', { className: 'focus-zen-actions' }, zenButtons)
    ])
  );
}

function openFocusZenMode() {
  appState.focusZenOpen = true;
  if (appState.focusAmbientKind !== 'off' && isSoundEnabled()) {
    startAmbientFocus(appState.focusAmbientKind);
  }
  renderFocusZenOverlay();
}

function closeFocusZenMode() {
  if (!appState.focusZenOpen) return;
  appState.focusZenOpen = false;
  stopAmbientFocus();
  renderFocusZenOverlay();
  if (appState.activeTab === 'focus') renderFocusView();
}

function renderFocusView() {
  const root = document.getElementById('view-focus');
  if (!root) return;
  clear(root);

  const timer = appState.profileData.sprintTimer || createDefaultSprintTimer();
  const forest = appState.profileData.focusForest || createDefaultFocusForest();
  const { remMs, progress, stage, species, isBreak } = getFocusProgressAndStage(timer);
  const completedToday =
    timer.completedTodayDate === appState.todayStr ? Number(timer.completedTodayMins || 0) : 0;
  const focusGoal = appState.profileData.dailyFocusGoalMins;

  const grid = el('div', { className: 'hud-grid' });

  // Left Panel: Pomodoro Tree Studio & Focus Mode launcher
  const modeTabs = el(
    'div',
    { className: 'focus-mode-tabs', role: 'group', ariaLabel: 'Timer mode' },
    [
      { mode: 'focus', label: 'Focus Tree' },
      { mode: 'break', label: 'Break' }
    ].map((m) =>
      el(
        'button',
        {
          type: 'button',
          className: 'focus-mode-tab',
          'aria-pressed': (timer.mode === 'break' ? 'break' : 'focus') === m.mode ? 'true' : 'false',
          disabled: timer.status === 'running',
          onClick: () => {
            appState.focusWitheredFlash = false;
            appState.focusGiveUpConfirm = false;
            timer.mode = m.mode;
            timer.status = 'idle';
            timer.endAt = null;
            timer.durationMins = m.mode === 'break' ? 5 : 25;
            timer.remainingMs = timer.durationMins * 60 * 1000;
            persistActiveProfileData();
            playUiTap();
            renderFocusView();
          }
        },
        m.label
      )
    )
  );

  const treeVisual = el('div', { id: 'focus-tree-visual' }, [
    createFocusTreeSvg({
      stage: stage.id,
      species,
      progress,
      mode: isBreak ? 'break' : 'focus',
      size: 196,
      isRunning: timer.status === 'running'
    })
  ]);

  const treeStageWrap = el('div', { className: 'focus-tree-stage' }, [
    treeVisual,
    el('div', { className: 'focus-stage-caption' }, [
      el('span', {
        className: 'focus-stage-label',
        id: 'focus-stage-label',
        textContent: isBreak ? 'Break sanctuary' : `${species} · ${stage.label}`
      }),
      el('span', { className: 'focus-stage-hint', textContent: isBreak ? 'Rest your eyes, stretch, and hydrate.' : stage.hint })
    ])
  ]);

  const timerClockEl = el('div', {
    className: 'timer-display',
    id: 'focus-timer-clock',
    textContent: formatClockMs(remMs)
  });

  const presets = isBreak ? BREAK_PRESETS : FOCUS_PRESETS;
  const presetRow = el(
    'div',
    { className: 'preset-row' },
    presets.map((p) =>
      el(
        'button',
        {
          type: 'button',
          className: 'preset-btn',
          'aria-pressed': Number(timer.durationMins) === p.mins ? 'true' : 'false',
          disabled: timer.status === 'running',
          onClick: () => {
            appState.focusWitheredFlash = false;
            appState.focusGiveUpConfirm = false;
            timer.durationMins = p.mins;
            timer.remainingMs = p.mins * 60 * 1000;
            timer.status = 'idle';
            timer.endAt = null;
            persistActiveProfileData();
            playUiTap();
            renderFocusView();
          }
        },
        p.label
      )
    )
  );

  // Subject tag selector for Focus sessions
  const availableSubjects = getAvailableSubjects();
  const subjectSelect = el('select', {
    className: 'field-select',
    id: 'focus-subject-select',
    disabled: timer.status === 'running',
    onChange: (e) => {
      timer.subject = e.target.value;
      persistActiveProfileData();
    }
  });
  subjectSelect.appendChild(el('option', { value: '', textContent: 'Any subject (optional)' }));
  availableSubjects.forEach((subj) => {
    subjectSelect.appendChild(el('option', { value: subj, textContent: subj }));
  });
  if (timer.subject && !availableSubjects.includes(timer.subject)) {
    subjectSelect.appendChild(el('option', { value: timer.subject, textContent: timer.subject }));
  }
  subjectSelect.value = timer.subject || '';

  const timerButtons = [];
  if (timer.status === 'running') {
    timerButtons.push(
      el(
        'button',
        {
          type: 'button',
          className: 'btn btn-secondary',
          id: 'focus-pause-btn',
          onClick: () => {
            timer.remainingMs = getRemainingTimerMs(timer);
            timer.status = 'paused';
            timer.endAt = null;
            stopAmbientFocus();
            persistActiveProfileData();
            playUiTap();
            renderFocusView();
          }
        },
        'Pause'
      )
    );
  } else {
    timerButtons.push(
      el(
        'button',
        {
          type: 'button',
          className: 'btn btn-primary',
          id: 'focus-start-btn',
          onClick: () => {
            const ms =
              timer.status === 'paused' && timer.remainingMs > 0
                ? timer.remainingMs
                : (Number(timer.durationMins) || 25) * 60 * 1000;
            appState.focusWitheredFlash = false;
            appState.focusGiveUpConfirm = false;
            timer.status = 'running';
            timer.endAt = Date.now() + ms;
            timer.remainingMs = ms;
            persistActiveProfileData();
            playTimerStart();
            renderFocusView();
          }
        },
        timer.status === 'paused' ? 'Resume' : isBreak ? 'Start Break' : 'Plant & Start'
      )
    );
  }

  timerButtons.push(
    el(
      'button',
      {
        type: 'button',
        className: 'btn btn-secondary',
        id: 'focus-zen-mode-btn',
        onClick: () => {
          playUiTap();
          openFocusZenMode();
        }
      },
      'Enter Focus Mode'
    )
  );

  const isMidFocus = !isBreak && (timer.status === 'running' || timer.status === 'paused') && progress > 0.02;
  timerButtons.push(
    el(
      'button',
      {
        type: 'button',
        className: isMidFocus && appState.focusGiveUpConfirm ? 'btn btn-danger' : 'btn btn-ghost',
        id: 'focus-reset-btn',
        onClick: () => {
          if (isMidFocus && !appState.focusGiveUpConfirm) {
            appState.focusGiveUpConfirm = true;
            playUiTap();
            renderFocusView();
            return;
          }
          if (isMidFocus) {
            if (!appState.profileData.focusForest) appState.profileData.focusForest = createDefaultFocusForest();
            appState.profileData.focusForest.witheredCount =
              (Number(appState.profileData.focusForest.witheredCount) || 0) + 1;
            appState.focusWitheredFlash = true;
            playDelete();
            showToast('Session ended early — your tree withered.', 'warn');
          } else {
            appState.focusWitheredFlash = false;
            playUiTap();
          }
          appState.focusGiveUpConfirm = false;
          timer.status = 'idle';
          timer.endAt = null;
          timer.remainingMs = (Number(timer.durationMins) || 25) * 60 * 1000;
          stopAmbientFocus();
          persistActiveProfileData();
          renderFocusView();
        }
      },
      isMidFocus
        ? appState.focusGiveUpConfirm
          ? 'Confirm Give Up (Withers Tree)'
          : 'Give Up'
        : 'Reset'
    )
  );

  const studioChildren = [
    el('div', { className: 'panel-header' }, [
      el('h2', { className: 'panel-title', textContent: 'POMODORO FOCUS TREE' }),
      modeTabs
    ]),
    treeStageWrap,
    timerClockEl,
    presetRow,
    !isBreak
      ? el('div', { className: 'focus-subject-row' }, [
          el('label', { className: 'field-label', for: 'focus-subject-select', textContent: 'Focus Subject' }),
          subjectSelect
        ])
      : null,
    el('div', { className: 'banner-actions' }, timerButtons)
  ].filter(Boolean);

  if (timer.status === 'completed' && !isBreak) {
    studioChildren.push(
      el('div', { className: 'alert-card alert-card--success' }, [
        el('p', {
          className: 'alert-text',
          textContent: `Your ${species} (${timer.durationMins}m) grew! Log it now to claim +${timer.durationMins} XP.`
        }),
        el(
          'button',
          {
            type: 'button',
            className: 'btn btn-primary btn-sm',
            id: 'focus-log-mission-btn',
            onClick: () => {
              appState.logDraft.date = appState.todayStr;
              appState.logDraft.minutes = String(timer.durationMins);
              if (timer.subject) appState.logDraft.subject = timer.subject;
              appState.logDraft.dirty = true;
              timer.status = 'idle';
              timer.remainingMs = timer.durationMins * 60 * 1000;
              persistActiveProfileData();
              navigateToTab('log');
              document.getElementById('add-topic')?.focus();
            }
          },
          'Log this as a mission'
        )
      ])
    );
  }

  const studioPanel = el('section', { className: 'hud-panel hud-panel--emerald' }, [
    el('div', { className: 'stack' }, studioChildren)
  ]);

  // Right Panel: Focus Grove (Grown Forest & Daily Goal)
  const grownTrees = Array.isArray(forest.trees) ? forest.trees : [];
  const totalFocusMins = grownTrees.reduce((sum, t) => sum + (Number(t.minutes) || 0), 0);
  const forestHeaderSub = focusGoal
    ? `Today: ${completedToday}m / ${focusGoal}m goal`
    : `Today: ${completedToday}m focused`;

  const grovePanelChildren = [
    el('div', { className: 'panel-header' }, [
      el('h2', { className: 'panel-title', textContent: 'YOUR FOCUS GROVE' }),
      el('span', { className: 'panel-sub', textContent: forestHeaderSub })
    ]),
    el('div', { className: 'forest-stats-row' }, [
      el('div', { className: 'forest-stat' }, [
        el('span', { className: 'forest-stat-val', id: 'forest-grown-count', textContent: String(grownTrees.length) }),
        el('span', { className: 'forest-stat-label', textContent: 'Trees Grown' })
      ]),
      el('div', { className: 'forest-stat' }, [
        el('span', { className: 'forest-stat-val', textContent: formatMinutes(totalFocusMins) }),
        el('span', { className: 'forest-stat-label', textContent: 'Total Harvested' })
      ]),
      el('div', { className: 'forest-stat' }, [
        el('span', { className: 'forest-stat-val', textContent: String(Number(forest.witheredCount) || 0) }),
        el('span', { className: 'forest-stat-label', textContent: 'Withered' })
      ])
    ])
  ];

  if (focusGoal) {
    const goalPct = Math.min(100, Math.floor((completedToday / focusGoal) * 100));
    grovePanelChildren.push(
      el('div', { className: 'stack' }, [
        el('div', { className: 'panel-header' }, [
          el('span', { className: 'field-label', textContent: 'Daily Focus Goal' }),
          el('span', { className: 'panel-sub', textContent: `${goalPct}% (${completedToday}m / ${focusGoal}m)` })
        ]),
        el('div', { className: 'progress-track' }, [
          el('div', {
            className: 'progress-fill',
            style: { width: `${goalPct}%` }
          })
        ])
      ])
    );
  }

  if (grownTrees.length === 0) {
    grovePanelChildren.push(
      el('div', { className: 'empty-state' }, [
        el('p', {
          textContent: 'No trees planted yet. Start a 25-minute Pomodoro on the left to grow your first Pine tree.'
        })
      ])
    );
  } else {
    const recentTrees = grownTrees.slice(0, 24);
    grovePanelChildren.push(
      el(
        'div',
        { className: 'forest-grid', id: 'focus-forest-grid' },
        recentTrees.map((tree) =>
          el('div', { className: 'forest-tree-card' }, [
            createMiniTreeBadgeSvg(tree.species),
            el('span', { className: 'forest-tree-species', textContent: tree.species }),
            el('span', {
              className: 'forest-tree-meta',
              textContent: tree.subject ? `${tree.minutes}m · ${tree.subject}` : `${tree.minutes}m`
            })
          ])
        )
      )
    );
  }

  const grovePanel = el('section', { className: 'hud-panel' }, [
    el('div', { className: 'stack' }, grovePanelChildren)
  ]);

  grid.appendChild(studioPanel);
  grid.appendChild(grovePanel);
  root.appendChild(grid);
}

function openEditMissionModal(entry) {
  openModal({
    title: 'Edit Mission',
    renderContent: (body, close) => {
      body.appendChild(
        buildMissionForm({
          initialValues: {
            date: entry.date,
            subject: entry.subject,
            topic: entry.topic,
            minutes: entry.minutes,
            confidence: entry.confidence
          },
          submitLabel: 'Save Changes',
          existingCount: appState.profileData.entries.length,
          isEdit: true,
          onCancel: close,
          onSubmit: (cleaned) => {
            const otherSubjects = appState.profileData.entries
              .filter((e) => e.id !== entry.id)
              .map((e) => e.subject);
            const canonicalSubject = normalizeSubjectName(cleaned.subject, [
              ...getAvailableSubjects(),
              ...otherSubjects
            ]);
            appState.profileData.entries = sortEntriesStable(
              appState.profileData.entries.map((item) =>
                item.id === entry.id
                  ? {
                      ...item,
                      date: cleaned.date,
                      subject: canonicalSubject,
                      topic: cleaned.topic,
                      minutes: cleaned.minutes,
                      confidence: cleaned.confidence
                    }
                  : item
              )
            );
            syncBossLockAndAchievements(false);
            persistActiveProfileData();
            close();
            renderAll();
            playTargetSaved();
            showToast('Mission updated.', 'success');
          }
        })
      );
    }
  });
}

function renderMissionsView() {
  const root = document.getElementById('view-missions');
  if (!root) return;
  clear(root);

  const allEntries = sortEntriesStable(appState.profileData.entries);
  const usedSubjects = Array.from(new Set(allEntries.map((e) => e.subject))).sort((a, b) => a.localeCompare(b));
  const hasSamples = allEntries.some((e) => e.isSample);

  const stack = el('div', { className: 'stack' });

  // Filter Panel
  const rangeCheck = validateDateFilterRange(appState.filters.from, appState.filters.to);
  appState.filters.rangeError = rangeCheck.valid ? '' : rangeCheck.error;

  const subjectFilter = el(
    'select',
    {
      id: 'filter-subject',
      className: 'select',
      onChange: () => {
        appState.filters.subject = subjectFilter.value;
        renderMissionsView();
      }
    },
    [
      el('option', { value: '', selected: appState.filters.subject === '' }, 'All subjects'),
      ...usedSubjects.map((s) => el('option', { value: s, selected: appState.filters.subject === s }, s))
    ]
  );

  const fromInput = el('input', {
    id: 'filter-from',
    type: 'date',
    className: 'input',
    value: appState.filters.from,
    onChange: () => {
      appState.filters.from = fromInput.value;
      renderMissionsView();
    }
  });

  const toInput = el('input', {
    id: 'filter-to',
    type: 'date',
    className: 'input',
    value: appState.filters.to,
    onChange: () => {
      appState.filters.to = toInput.value;
      renderMissionsView();
    }
  });

  const searchInput = el('input', {
    id: 'filter-search',
    type: 'search',
    className: 'input',
    placeholder: 'Search topic...',
    value: appState.filters.search,
    onInput: () => {
      appState.filters.search = searchInput.value;
      renderMissionsListOnly();
    }
  });

  const filterPanel = el('section', { className: 'hud-panel' }, [
    el('div', { className: 'panel-header' }, [
      el('h2', { className: 'panel-title', textContent: 'FILTER & SEARCH' }),
      el(
        'button',
        {
          type: 'button',
          className: 'btn btn-ghost btn-sm',
          onClick: () => {
            appState.filters = { subject: '', from: '', to: '', search: '', rangeError: '' };
            renderMissionsView();
          }
        },
        'Clear filters'
      )
    ]),
    el('div', { className: 'filter-grid' }, [
      el('div', { className: 'field-group' }, [
        el('label', { className: 'field-label', for: 'filter-subject', textContent: 'Subject' }),
        subjectFilter
      ]),
      el('div', { className: 'field-group' }, [
        el('label', { className: 'field-label', for: 'filter-from', textContent: 'From date' }),
        fromInput
      ]),
      el('div', { className: 'field-group' }, [
        el('label', { className: 'field-label', for: 'filter-to', textContent: 'To date' }),
        toInput
      ]),
      el('div', { className: 'field-group' }, [
        el('label', { className: 'field-label', for: 'filter-search', textContent: 'Topic search' }),
        searchInput
      ])
    ]),
    appState.filters.rangeError
      ? el('p', { className: 'field-error', style: 'margin-top: 8px', textContent: appState.filters.rangeError })
      : null
  ]);

  const listPanel = el('section', { className: 'hud-panel', id: 'mission-log-panel' });
  stack.appendChild(filterPanel);
  stack.appendChild(listPanel);

  // Sample & Reset Actions
  stack.appendChild(
    el('section', { className: 'hud-panel' }, [
      el('div', { className: 'panel-header' }, [
        el('h2', { className: 'panel-title', textContent: 'PROFILE DATA CONTROLS' })
      ]),
      el('div', { className: 'banner-actions' }, [
        el(
          'button',
          {
            type: 'button',
            className: 'btn btn-secondary',
            disabled: hasSamples,
            onClick: loadSampleDatasetIntoProfile
          },
          hasSamples ? 'Sample data loaded' : 'Load sample data'
        ),
        hasSamples
          ? el(
              'button',
              {
                type: 'button',
                className: 'btn btn-ghost',
                onClick: removeSampleEntriesFromProfile
              },
              'Remove sample entries'
            )
          : null,
        el(
          'button',
          {
            type: 'button',
            className: 'btn btn-danger',
            onClick: handleResetProfileData
          },
          "Reset this profile's data"
        )
      ])
    ])
  );

  root.appendChild(stack);
  renderMissionsListOnly();
}

function getFilteredMissions(allEntries) {
  const rangeCheck = validateDateFilterRange(appState.filters.from, appState.filters.to);
  if (!rangeCheck.valid) return [];

  const q = appState.filters.search.trim().toLowerCase();
  const subj = appState.filters.subject;
  const from = appState.filters.from;
  const to = appState.filters.to;

  return allEntries.filter((entry) => {
    if (subj && entry.subject !== subj) return false;
    if (from && entry.date < from) return false;
    if (to && entry.date > to) return false;
    if (q && !entry.topic.toLowerCase().includes(q)) return false;
    return true;
  });
}

function renderMissionsListOnly() {
  const listPanel = document.getElementById('mission-log-panel');
  if (!listPanel) return;
  clear(listPanel);

  const allEntries = sortEntriesStable(appState.profileData.entries);
  const filtered = getFilteredMissions(allEntries);
  const hasSamples = allEntries.some((e) => e.isSample);

  listPanel.appendChild(
    el('div', { className: 'panel-header' }, [
      el('h2', { className: 'panel-title', textContent: 'MISSION LOG' }),
      el('span', {
        className: 'panel-sub',
        textContent: `Showing ${filtered.length} of ${allEntries.length} missions`
      })
    ])
  );

  if (allEntries.length === 0) {
    listPanel.appendChild(
      el('div', { className: 'empty-state' }, [
        createCyberOwlSvg(),
        el('p', { textContent: 'No missions logged for this profile yet.' }),
        el('div', { className: 'empty-actions' }, [
          el(
            'button',
            {
              type: 'button',
              className: 'btn btn-secondary',
              disabled: hasSamples,
              onClick: loadSampleDatasetIntoProfile
            },
            'Load sample data'
          ),
          el(
            'button',
            {
              type: 'button',
              className: 'btn btn-primary',
              onClick: () => navigateToTab('log')
            },
            'Log my first mission'
          )
        ])
      ])
    );
    return;
  }

  if (filtered.length === 0) {
    listPanel.appendChild(
      el('div', { className: 'empty-state' }, [
        el('p', { textContent: 'No missions match your current filters.' }),
        el(
          'button',
          {
            type: 'button',
            className: 'btn btn-secondary',
            onClick: () => {
              appState.filters = { subject: '', from: '', to: '', search: '', rangeError: '' };
              renderMissionsView();
            }
          },
          'Clear filters'
        )
      ])
    );
    return;
  }

  const list = el('div', { className: 'mission-list' });
  for (const entry of filtered) {
    list.appendChild(
      el('article', { className: 'mission-card' }, [
        el('div', { className: 'mission-top' }, [
          el('span', { className: 'mission-subject', textContent: entry.subject }),
          el('span', {
            className: 'mission-meta',
            textContent: `${formatShortDate(entry.date)} · ${entry.minutes} min`
          })
        ]),
        el('p', { className: 'mission-topic', textContent: entry.topic }),
        el('div', { className: 'mission-bottom' }, [
          el('span', {
            className: 'mission-meta',
            textContent: `Confidence: ${entry.confidence}/5 (${CONF_LABELS[entry.confidence - 1] || ''})`
          }),
          el('div', { className: 'mission-actions' }, [
            el(
              'button',
              {
                type: 'button',
                className: 'btn btn-secondary btn-sm',
                'aria-label': `Edit ${entry.subject} mission "${entry.topic}"`,
                onClick: () => openEditMissionModal(entry)
              },
              'Edit'
            ),
            el(
              'button',
              {
                type: 'button',
                className: 'btn btn-danger btn-sm',
                'aria-label': `Delete ${entry.subject} mission "${entry.topic}"`,
                onClick: async () => {
                  const ok = await confirmModal({
                    title: 'Delete mission',
                    message: `Delete "${entry.topic}" (${entry.subject}, ${entry.minutes}m)?`,
                    confirmLabel: 'Delete',
                    danger: true
                  });
                  if (!ok) return;
                  appState.profileData.entries = appState.profileData.entries.filter((item) => item.id !== entry.id);
                  syncBossLockAndAchievements(true);
                  persistActiveProfileData();
                  renderAll();
                  playDelete();
                  showToast('Mission deleted.', 'info');
                }
              },
              'Delete'
            )
          ])
        ])
      ])
    );
  }
  listPanel.appendChild(list);
}

async function handleResetProfileData() {
  const profile = getActiveProfile();
  const ok = await confirmModal({
    title: 'Reset profile data',
    message: `Reset all logged missions, goals, exam countdown, and achievements for "${profile.nickname}"?`,
    confirmLabel: 'Reset Data',
    danger: true
  });
  if (!ok) return;

  appState.profileData = createEmptyProfileData();
  persistActiveProfileData();
  renderAll();
  showToast(`Data reset for ${profile.nickname}.`, 'info');
}

function downloadTextFile(filename, contents) {
  const blob = new Blob([contents], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function exportActiveProfileJson() {
  const profile = getActiveProfile();
  const payload = {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    profile: {
      id: profile.id,
      nickname: profile.nickname,
      avatar: profile.avatar,
      accent: profile.accent,
      createdAt: profile.createdAt
    },
    data: {
      schemaVersion: 1,
      track: appState.profileData.track,
      trackBannerDismissed: appState.profileData.trackBannerDismissed,
      weeklyTargetHours: appState.profileData.weeklyTargetHours,
      bossSubject: appState.profileData.bossSubject,
      bossLockedOn: appState.profileData.bossLockedOn,
      bossLockedWithSingleSubject: appState.profileData.bossLockedWithSingleSubject,
      exam: appState.profileData.exam,
      dailyFocusGoalMins: appState.profileData.dailyFocusGoalMins,
      entries: appState.profileData.entries,
      unlockedAchievements: appState.profileData.unlockedAchievements,
      raid: sanitizeRaidState(appState.profileData.raid),
      focusForest: sanitizeFocusForest(appState.profileData.focusForest)
    }
  };
  const safeName = profile.nickname.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'operator';
  downloadTextFile(`raidmode-${safeName}-backup.json`, JSON.stringify(payload, null, 2));
  showToast('Profile backup JSON exported.', 'success');
}

function renderSettingsView() {
  const root = document.getElementById('view-settings');
  if (!root) return;
  clear(root);

  const stack = el('div', { className: 'stack' });
  const hasSamples = appState.profileData.entries.some((e) => e.isSample);

  // 1. Local Profiles Panel
  stack.appendChild(
    el('section', { className: 'hud-panel' }, [
      el('div', { className: 'panel-header' }, [
        el('h2', { className: 'panel-title', textContent: 'LOCAL PROFILES' }),
        el('span', { className: 'panel-sub', textContent: `${appState.registry.profiles.length}/${MAX_PROFILES} profiles` })
      ]),
      el('p', {
        className: 'alert-text',
        style: 'margin-bottom: 12px',
        textContent:
          "Use a nickname. Don't enter real personal details. Profiles live only in this browser. There are no passwords."
      }),
      el('div', { className: 'banner-actions' }, [
        el(
          'button',
          {
            type: 'button',
            className: 'btn btn-primary',
            onClick: openProfileSwitcherModal
          },
          'Manage & Switch Profiles'
        )
      ])
    ])
  );

  // 2. Track & Weekly Target
  const trackSelect = el(
    'select',
    {
      id: 'settings-track',
      className: 'select',
      onChange: () => {
        appState.profileData.track = trackSelect.value;
        appState.profileData.trackBannerDismissed = true;
        if (!appState.logDraft.dirty) {
          appState.logDraft.subject = TRACK_SUBJECTS[trackSelect.value]?.[0] || 'Mathematics';
        }
        persistActiveProfileData();
        renderAll();
        showToast(`Track updated to ${trackSelect.value}.`, 'success');
      }
    },
    ['PCM', 'PCB', 'Commerce', 'Custom'].map((t) =>
      el('option', { value: t, selected: appState.profileData.track === t }, t)
    )
  );

  const targetErrEl = el('p', { className: 'field-error', hidden: true });
  const targetInput = el('input', {
    id: 'settings-target',
    type: 'text',
    inputmode: 'decimal',
    className: 'input',
    placeholder: '0.5 to 100 (leave blank to clear)',
    value: appState.profileData.weeklyTargetHours ?? ''
  });

  const targetForm = el(
    'form',
    {
      className: 'form-grid',
      onSubmit: (e) => {
        e.preventDefault();
        const res = validateWeeklyTarget(targetInput.value, true);
        if (!res.valid) {
          targetInput.setAttribute('aria-invalid', 'true');
          targetErrEl.textContent = res.error;
          targetErrEl.hidden = false;
          playError();
          return;
        }
        targetInput.removeAttribute('aria-invalid');
        targetErrEl.hidden = true;
        appState.profileData.weeklyTargetHours = res.value;
        syncBossLockAndAchievements(false);
        persistActiveProfileData();
        renderAll();
        playTargetSaved();
        showToast(res.value ? `Weekly target saved (${res.value}h).` : 'Weekly target cleared.', 'success');
      }
    },
    [
      el('div', { className: 'field-group' }, [
        el('label', { className: 'field-label', for: 'settings-track', textContent: 'Exam Track' }),
        trackSelect
      ]),
      el('div', { className: 'field-group' }, [
        el('label', { className: 'field-label', for: 'settings-target', textContent: 'Weekly Target (hours, 0.5–100)' }),
        targetInput,
        targetErrEl
      ]),
      el('div', { className: 'banner-actions' }, [
        el('button', { type: 'submit', className: 'btn btn-primary btn-sm' }, 'Save Target'),
        el(
          'button',
          {
            type: 'button',
            className: 'btn btn-ghost btn-sm',
            onClick: () => {
              targetInput.value = '';
              appState.profileData.weeklyTargetHours = null;
              syncBossLockAndAchievements(true);
              persistActiveProfileData();
              renderAll();
              showToast('Weekly target cleared.', 'info');
            }
          },
          'Clear Target'
        )
      ])
    ]
  );

  // 3. Exam Countdown & Daily Focus Goal + Welcome-Back Preview
  const examNameErr = el('p', { className: 'field-error', hidden: true });
  const examDateErr = el('p', { className: 'field-error', hidden: true });
  const examNameInput = el('input', {
    id: 'settings-exam-name',
    type: 'text',
    className: 'input',
    maxlength: '40',
    placeholder: 'e.g. JEE Main Mock / Board Physics',
    value: appState.profileData.exam?.name ?? ''
  });
  const examDateInput = el('input', {
    id: 'settings-exam-date',
    type: 'date',
    className: 'input',
    min: appState.todayStr,
    value: appState.profileData.exam?.date ?? ''
  });

  const focusErr = el('p', { className: 'field-error', hidden: true });
  const focusGoalInput = el('input', {
    id: 'settings-focus-goal',
    type: 'text',
    inputmode: 'numeric',
    className: 'input',
    placeholder: 'e.g. 10 or 25 (minutes per day)',
    value: appState.profileData.dailyFocusGoalMins ?? ''
  });

  const extrasForm = el(
    'form',
    {
      className: 'form-grid',
      onSubmit: (e) => {
        e.preventDefault();
        const examRes = validateExamInput(examNameInput.value, examDateInput.value, appState.todayStr);
        const focusRes = validateFocusGoal(focusGoalInput.value);

        examNameErr.hidden = !examRes.errors.examName;
        examNameErr.textContent = examRes.errors.examName || '';
        if (examRes.errors.examName) examNameInput.setAttribute('aria-invalid', 'true');
        else examNameInput.removeAttribute('aria-invalid');

        examDateErr.hidden = !examRes.errors.examDate;
        examDateErr.textContent = examRes.errors.examDate || '';
        if (examRes.errors.examDate) examDateInput.setAttribute('aria-invalid', 'true');
        else examDateInput.removeAttribute('aria-invalid');

        focusErr.hidden = focusRes.valid;
        focusErr.textContent = focusRes.error || '';
        if (!focusRes.valid) focusGoalInput.setAttribute('aria-invalid', 'true');
        else focusGoalInput.removeAttribute('aria-invalid');

        if (!examRes.valid || !focusRes.valid) {
          playError();
          return;
        }

        appState.profileData.exam = examRes.cleaned;
        appState.profileData.dailyFocusGoalMins = focusRes.value;
        persistActiveProfileData();
        renderAll();
        playTargetSaved();
        showToast('Exam countdown and focus goal saved.', 'success');
      }
    },
    [
      el('div', { className: 'field-group' }, [
        el('label', { className: 'field-label', for: 'settings-exam-name', textContent: 'Exam Name' }),
        examNameInput,
        examNameErr
      ]),
      el('div', { className: 'field-group' }, [
        el('label', { className: 'field-label', for: 'settings-exam-date', textContent: 'Exam Date (today or later)' }),
        examDateInput,
        examDateErr
      ]),
      el('div', { className: 'field-group' }, [
        el('label', { className: 'field-label', for: 'settings-focus-goal', textContent: 'Daily Focus Timer Goal (minutes)' }),
        focusGoalInput,
        focusErr
      ]),
      el('div', { className: 'banner-actions' }, [
        el('button', { type: 'submit', className: 'btn btn-primary btn-sm' }, 'Save Exam & Focus Goal'),
        el(
          'button',
          {
            type: 'button',
            className: 'btn btn-secondary btn-sm',
            onClick: () => {
              const briefing = buildReturnBriefing(appState.profileData, appState.todayStr, Date.now());
              showWelcomeBackPopup({
                briefing,
                onStartFocus: startFocusSprintWithDuration,
                onLogMission: () => navigateToTab('log')
              });
            }
          },
          'Preview Welcome-Back Pop-Up'
        )
      ])
    ]
  );

  const settingsGrid = el('div', { className: 'hud-grid' }, [
    el('section', { className: 'hud-panel' }, [
      el('div', { className: 'panel-header' }, [
        el('h2', { className: 'panel-title', textContent: 'TRACK & WEEKLY TARGET' })
      ]),
      targetForm
    ]),
    el('section', { className: 'hud-panel hud-panel--amber' }, [
      el('div', { className: 'panel-header' }, [
        el('h2', { className: 'panel-title', textContent: 'EXAM COUNTDOWN & FOCUS REMINDER' })
      ]),
      extrasForm
    ])
  ]);
  stack.appendChild(settingsGrid);

  // 4. Backup & Restore + Sample Data + Reset
  const importErrEl = el('p', { className: 'field-error', hidden: true });
  const fileInput = el('input', {
    id: 'import-json-input',
    type: 'file',
    accept: '.json,application/json',
    className: 'input'
  });

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    importErrEl.hidden = true;

    if (file.size > MAX_IMPORT_BYTES) {
      importErrEl.textContent = 'File rejected: exceeds the 1 MB limit.';
      importErrEl.hidden = false;
      fileInput.value = '';
      return;
    }

    const rawText = await file.text();
    const check = validateImportJson(rawText, file.size, appState.todayStr);
    if (!check.valid) {
      importErrEl.textContent = check.error;
      importErrEl.hidden = false;
      fileInput.value = '';
      return;
    }

    const profile = getActiveProfile();
    const ok = await confirmModal({
      title: 'Overwrite active profile?',
      message: `Import ${check.data.entries.length} missions into "${profile.nickname}"? This replaces the current profile data.`,
      confirmLabel: 'Overwrite & Import',
      danger: true
    });
    if (!ok) {
      fileInput.value = '';
      return;
    }

    appState.profileData = {
      ...createEmptyProfileData(),
      ...check.data,
      entries: sortEntriesStable(check.data.entries),
      lastSeenAt: Date.now()
    };
    appState.profileData.bossSubject = null;
    appState.profileData.bossLockedOn = null;
    syncBossLockAndAchievements(true);
    persistActiveProfileData();
    fileInput.value = '';
    renderAll();
    showToast(`Imported ${appState.profileData.entries.length} missions.`, 'success');
  });

  stack.appendChild(
    el('section', { className: 'hud-panel' }, [
      el('div', { className: 'panel-header' }, [
        el('h2', { className: 'panel-title', textContent: 'BACKUP, RESTORE & SAMPLE DATA' })
      ]),
      el('div', { className: 'stack' }, [
        el('div', { className: 'banner-actions' }, [
          el(
            'button',
            { type: 'button', className: 'btn btn-secondary', onClick: exportActiveProfileJson },
            'Export Profile JSON'
          ),
          el(
            'button',
            {
              type: 'button',
              className: 'btn btn-secondary',
              disabled: hasSamples,
              onClick: loadSampleDatasetIntoProfile
            },
            hasSamples ? 'Sample data loaded' : 'Load sample data'
          ),
          hasSamples
            ? el(
                'button',
                { type: 'button', className: 'btn btn-ghost', onClick: removeSampleEntriesFromProfile },
                'Remove sample entries'
              )
            : null,
          el(
            'button',
            { type: 'button', className: 'btn btn-danger', onClick: handleResetProfileData },
            "Reset this profile's data"
          )
        ]),
        el('div', { className: 'field-group' }, [
          el('label', {
            className: 'field-label',
            for: 'import-json-input',
            textContent: `Import Backup JSON (max 1 MB, ${MAX_ENTRIES_PER_PROFILE} entries)`
          }),
          fileInput,
          importErrEl
        ])
      ])
    ])
  );

  // 5. Boss Raid (Extra Minigame)
  const raidStats = sanitizeRaidState(appState.profileData.raid);
  stack.appendChild(
    el('section', { className: 'hud-panel hud-panel--amber' }, [
      el('div', { className: 'panel-header' }, [
        el('h2', { className: 'panel-title', textContent: 'BOSS RAID (EXTRA)' }),
        el('span', { className: 'panel-sub', textContent: 'Practice (no rewards)' })
      ]),
      el('p', {
        className: 'panel-sub',
        style: 'margin-bottom: 10px',
        textContent:
          'Play the arena minigame anytime to sharpen focus. Raid runs never alter your study minutes, XP, levels, streak, or weekly boss HP.'
      }),
      el('div', { className: 'raid-trophy-strip', style: 'margin-bottom: 12px' }, [
        el('span', { textContent: `Wins: ${raidStats.wins}` }),
        el('span', { textContent: `Best: ${raidStats.bestScore} pts` }),
        el('span', { textContent: `🥇 ${raidStats.trophies.gold}` }),
        el('span', { textContent: `🥈 ${raidStats.trophies.silver}` }),
        el('span', { textContent: `🥉 ${raidStats.trophies.bronze}` })
      ]),
      el('div', { className: 'banner-actions' }, [
        el(
          'button',
          {
            type: 'button',
            className: 'btn btn-secondary',
            id: 'settings-practice-raid-btn',
            onClick: () => {
              playUiTap();
              launchBossRaid(true);
            }
          },
          'Practice raid'
        ),
        el(
          'button',
          {
            type: 'button',
            className: 'btn btn-ghost',
            id: 'settings-sound-toggle',
            'aria-pressed': isSoundEnabled() ? 'true' : 'false',
            onClick: () => {
              const next = toggleSoundEnabled();
              renderSettingsView();
              showToast(next ? 'Sound effects enabled.' : 'Sound effects muted.', 'info');
            }
          },
          isSoundEnabled() ? 'Sound Effects: On' : 'Sound Effects: Muted'
        ),
        el(
          'button',
          {
            type: 'button',
            className: 'btn btn-ghost',
            id: 'settings-replay-intro-btn',
            onClick: () => {
              const startReplay = () => initIntroSequence({ forceReplay: true });
              if (isSoundEnabled() && !isAudioRunning()) {
                unlockAudio().then(startReplay);
              } else {
                startReplay();
              }
            }
          },
          'Replay Launch Intro'
        ),
        el(
          'button',
          {
            type: 'button',
            className: 'btn btn-ghost',
            id: 'settings-preflight-toggle-btn',
            'aria-pressed': readSkipPreflightPref() ? 'true' : 'false',
            onClick: () => {
              const nextSkip = !readSkipPreflightPref();
              writeSkipPreflightPref(nextSkip);
              playUiTap();
              renderSettingsView();
              showToast(
                nextSkip
                  ? 'Pre-flight cockpit disabled on startup. Use Replay Launch Intro anytime.'
                  : 'Jet cockpit startup enabled on load.',
                'info'
              );
            }
          },
          readSkipPreflightPref() ? 'Cockpit Startup: Skipped' : 'Cockpit Startup: Required'
        ),
        el('span', { className: 'field-hint', textContent: 'Practice (no rewards)' })
      ])
    ])
  );

  // 6. HUD Accent & Custom Theme Color (last option in Settings)
  const activeProfile = getActiveProfile();
  const currentAccent = normalizeHexAccent(activeProfile?.accent, ALLOWED_ACCENTS[0]);
  const accentHexBadgeText = el('span', { id: 'settings-accent-hex-text', textContent: currentAccent });
  const customPickerInput = el('input', {
    id: 'settings-custom-accent-input',
    type: 'color',
    className: 'accent-color-input',
    value: currentAccent.toLowerCase(),
    'aria-label': 'Pick a custom HUD accent color'
  });

  let presetButtons = [];
  const syncAccentControls = (hex) => {
    const normalized = normalizeHexAccent(hex, ALLOWED_ACCENTS[0]);
    accentHexBadgeText.textContent = normalized;
    customPickerInput.value = normalized.toLowerCase();
    presetButtons.forEach((btn, idx) => {
      btn.setAttribute('aria-pressed', ACCENT_PRESETS[idx].hex === normalized ? 'true' : 'false');
    });
  };

  presetButtons = ACCENT_PRESETS.map((preset) =>
    el(
      'button',
      {
        type: 'button',
        className: 'swatch-btn',
        style: `background-color: ${preset.hex}`,
        title: `${preset.name} (${preset.hex})`,
        'aria-label': `${preset.name} accent ${preset.hex}`,
        'aria-pressed': currentAccent === preset.hex ? 'true' : 'false',
        onClick: () => {
          const saved = saveActiveProfileAccent(preset.hex, { announce: true });
          syncAccentControls(saved);
        }
      },
      ''
    )
  );

  customPickerInput.addEventListener('input', (e) => {
    const previewHex = applyAccentColor(e.target.value);
    accentHexBadgeText.textContent = previewHex;
    presetButtons.forEach((btn, idx) => {
      btn.setAttribute('aria-pressed', ACCENT_PRESETS[idx].hex === previewHex ? 'true' : 'false');
    });
  });

  customPickerInput.addEventListener('change', (e) => {
    const saved = saveActiveProfileAccent(e.target.value, { announce: true });
    syncAccentControls(saved);
  });

  stack.appendChild(
    el('section', { className: 'hud-panel', id: 'settings-accent-panel' }, [
      el('div', { className: 'panel-header' }, [
        el('h2', { className: 'panel-title', textContent: 'HUD ACCENT THEME' }),
        el('span', { className: 'panel-sub', textContent: `Profile: ${activeProfile.nickname}` })
      ]),
      el('p', {
        className: 'panel-sub',
        style: 'margin-bottom: 12px',
        textContent: 'Choose a preset cockpit accent color or customize your own hue. Saved to your active profile.'
      }),
      el('div', { className: 'swatch-row', role: 'group', 'aria-label': 'Preset HUD accent colors' }, presetButtons),
      el('div', { className: 'accent-custom-row' }, [
        el('label', { className: 'accent-picker-label', for: 'settings-custom-accent-input' }, [
          customPickerInput,
          el('span', { textContent: 'Custom Color' })
        ]),
        el('span', { className: 'accent-hex-badge' }, [
          el('span', { className: 'accent-hex-dot', 'aria-hidden': 'true' }),
          accentHexBadgeText
        ]),
        el(
          'button',
          {
            type: 'button',
            className: 'btn btn-ghost btn-sm',
            id: 'settings-accent-reset-btn',
            onClick: () => {
              const saved = saveActiveProfileAccent(ALLOWED_ACCENTS[0], { announce: true });
              syncAccentControls(saved);
            }
          },
          'Reset Default'
        )
      ])
    ])
  );

  root.appendChild(stack);
}

function openProfileSwitcherModal() {
  openModal({
    title: 'Local Profiles',
    renderContent: (body, close) => {
      const renderInner = () => {
        clear(body);
        const profiles = appState.registry.profiles;
        const activeId = appState.registry.activeProfileId;

        const container = el('div', { className: 'stack' }, [
          el('p', {
            className: 'panel-sub',
            textContent:
              "Use a nickname. Don't enter real personal details. Profiles live only in this browser. There are no passwords."
          })
        ]);

        // List profiles
        const list = el('div', { className: 'stack' });
        for (const prof of profiles) {
          const isActive = prof.id === activeId;
          const canDelete = profiles.length > 1;

          list.appendChild(
            el('div', { className: `profile-row ${isActive ? 'profile-row--active' : ''}` }, [
              el('div', { className: 'banner-actions' }, [
                el('span', { style: 'font-size: 1.3rem', 'aria-hidden': 'true', textContent: prof.avatar }),
                el('div', {}, [
                  el('strong', { textContent: prof.nickname }),
                  el('p', {
                    className: 'kpi-note',
                    textContent: isActive ? 'Active profile' : 'Stored locally'
                  })
                ])
              ]),
              el('div', { className: 'banner-actions' }, [
                !isActive
                  ? el(
                      'button',
                      {
                        type: 'button',
                        className: 'btn btn-primary btn-sm',
                        onClick: () => {
                          appState.registry.activeProfileId = prof.id;
                          saveProfilesRegistry(appState.registry);
                          appState.profileData = loadProfileData(prof.id);
                          syncBossLockAndAchievements(true);
                          completeFocusSprintIfDue(Date.now());
                          applyProfileAccent();
                          appState.filters = { subject: '', from: '', to: '', search: '', rangeError: '' };
                          appState.logDraft = {
                            date: appState.todayStr,
                            subject: getAvailableSubjects()[0] || 'Mathematics',
                            customSubject: '',
                            topic: '',
                            minutes: '',
                            confidence: 0,
                            errors: {},
                            dirty: false
                          };
                          close();
                          renderAll();
                          showToast(`Switched to ${prof.nickname}.`, 'info');
                        }
                      },
                      'Switch'
                    )
                  : null,
                el(
                  'button',
                  {
                    type: 'button',
                    className: 'btn btn-secondary btn-sm',
                    'aria-label': `Rename ${prof.nickname}`,
                    onClick: () => openProfileFormModal(prof)
                  },
                  'Rename'
                ),
                el(
                  'button',
                  {
                    type: 'button',
                    className: 'btn btn-danger btn-sm',
                    disabled: !canDelete,
                    title: canDelete ? 'Delete profile' : 'Cannot delete the last remaining profile',
                    'aria-label': `Delete ${prof.nickname}`,
                    onClick: async () => {
                      if (appState.registry.profiles.length <= 1) return;
                      const ok = await confirmModal({
                        title: 'Delete profile',
                        message: `Delete profile "${prof.nickname}" and all its saved missions?`,
                        confirmLabel: 'Delete Profile',
                        danger: true
                      });
                      if (!ok) {
                        openProfileSwitcherModal();
                        return;
                      }
                      appState.registry.profiles = appState.registry.profiles.filter((p) => p.id !== prof.id);
                      if (appState.registry.activeProfileId === prof.id) {
                        appState.registry.activeProfileId = appState.registry.profiles[0].id;
                      }
                      deleteProfileStorage(prof.id);
                      saveProfilesRegistry(appState.registry);
                      appState.profileData = loadProfileData(appState.registry.activeProfileId);
                      syncBossLockAndAchievements(true);
                      applyProfileAccent();
                      renderAll();
                      openProfileSwitcherModal();
                      showToast(`Deleted profile "${prof.nickname}".`, 'info');
                    }
                  },
                  'Delete'
                )
              ])
            ])
          );
        }

        container.appendChild(list);

        if (profiles.length < MAX_PROFILES) {
          container.appendChild(
            el(
              'button',
              {
                type: 'button',
                className: 'btn btn-primary',
                onClick: () => openProfileFormModal(null)
              },
              `Create Profile (${profiles.length}/${MAX_PROFILES})`
            )
          );
        } else {
          container.appendChild(
            el('p', {
              className: 'field-hint',
              textContent: `Maximum of ${MAX_PROFILES} profiles reached. Delete an unused profile to add another.`
            })
          );
        }

        body.appendChild(container);
      };

      renderInner();
    }
  });
}

function openProfileFormModal(editingProfile) {
  const isEdit = Boolean(editingProfile);
  let selectedAvatar = editingProfile?.avatar || ALLOWED_AVATARS[0];
  let selectedAccent = editingProfile?.accent || ALLOWED_ACCENTS[0];

  openModal({
    title: isEdit ? `Rename "${editingProfile.nickname}"` : 'Create Local Profile',
    renderContent: (body) => {
      const errEl = el('p', { className: 'field-error', hidden: true });
      const nameInput = el('input', {
        id: 'profile-nickname-input',
        type: 'text',
        className: 'input',
        maxlength: '20',
        placeholder: 'Nickname (1–20 chars)',
        value: editingProfile?.nickname || ''
      });

      const avatarBtns = ALLOWED_AVATARS.map((emoji) => {
        const btn = el(
          'button',
          {
            type: 'button',
            className: 'swatch-btn',
            'aria-pressed': selectedAvatar === emoji ? 'true' : 'false',
            onClick: () => {
              selectedAvatar = emoji;
              avatarBtns.forEach((b, idx) =>
                b.setAttribute('aria-pressed', ALLOWED_AVATARS[idx] === emoji ? 'true' : 'false')
              );
            }
          },
          emoji
        );
        return btn;
      });

      const customAccentInput = el('input', {
        id: 'profile-custom-accent-input',
        type: 'color',
        className: 'accent-color-input',
        value: normalizeHexAccent(selectedAccent, ALLOWED_ACCENTS[0]).toLowerCase(),
        'aria-label': 'Custom HUD accent color'
      });

      const accentBtns = ALLOWED_ACCENTS.map((hex) => {
        const btn = el(
          'button',
          {
            type: 'button',
            className: 'swatch-btn',
            style: `background-color: ${hex}`,
            'aria-label': `Accent color ${hex}`,
            'aria-pressed': selectedAccent.toUpperCase() === hex ? 'true' : 'false',
            onClick: () => {
              selectedAccent = hex;
              customAccentInput.value = hex.toLowerCase();
              accentBtns.forEach((b, idx) =>
                b.setAttribute('aria-pressed', ALLOWED_ACCENTS[idx] === hex ? 'true' : 'false')
              );
            }
          },
          ''
        );
        return btn;
      });

      customAccentInput.addEventListener('input', (e) => {
        selectedAccent = normalizeHexAccent(e.target.value, ALLOWED_ACCENTS[0]);
        accentBtns.forEach((b, idx) =>
          b.setAttribute('aria-pressed', ALLOWED_ACCENTS[idx] === selectedAccent ? 'true' : 'false')
        );
      });

      const form = el(
        'form',
        {
          className: 'form-grid',
          onSubmit: (e) => {
            e.preventDefault();
            const res = validateProfileInput(
              { nickname: nameInput.value, avatar: selectedAvatar, accent: selectedAccent },
              appState.registry.profiles,
              editingProfile?.id || null
            );
            if (!res.valid) {
              nameInput.setAttribute('aria-invalid', 'true');
              errEl.textContent = res.errors.nickname || res.errors.form;
              errEl.hidden = false;
              return;
            }

            if (isEdit) {
              appState.registry.profiles = appState.registry.profiles.map((p) =>
                p.id === editingProfile.id ? { ...p, ...res.cleaned } : p
              );
              saveProfilesRegistry(appState.registry);
              applyProfileAccent();
              renderAll();
              openProfileSwitcherModal();
              showToast(`Updated profile "${res.cleaned.nickname}".`, 'success');
            } else {
              const newId = generateId();
              appState.registry.profiles.push({
                id: newId,
                ...res.cleaned,
                createdAt: Date.now()
              });
              appState.registry.activeProfileId = newId;
              saveProfilesRegistry(appState.registry);
              const fresh = createEmptyProfileData();
              saveProfileData(newId, fresh);
              appState.profileData = fresh;
              applyProfileAccent();
              renderAll();
              closeModal();
              showToast(`Created profile "${res.cleaned.nickname}".`, 'success');
            }
          }
        },
        [
          el('p', {
            className: 'field-hint',
            textContent: "Use a nickname. Don't enter real personal details. Profiles live only in this browser."
          }),
          el('div', { className: 'field-group' }, [
            el('label', { className: 'field-label', for: 'profile-nickname-input', textContent: 'Nickname' }),
            nameInput,
            errEl
          ]),
          el('div', { className: 'field-group' }, [
            el('span', { className: 'field-label', textContent: 'Avatar Emoji' }),
            el('div', { className: 'swatch-row' }, avatarBtns)
          ]),
          el('div', { className: 'field-group' }, [
            el('span', { className: 'field-label', textContent: 'HUD Accent Colour' }),
            el('div', { className: 'swatch-row', style: 'align-items: center;' }, [
              ...accentBtns,
              el('label', { className: 'accent-picker-label', for: 'profile-custom-accent-input', style: 'min-height: 44px; padding: 4px 10px;' }, [
                customAccentInput,
                el('span', { textContent: 'Custom' })
              ])
            ])
          ]),
          el('div', { className: 'banner-actions' }, [
            el('button', { type: 'submit', className: 'btn btn-primary' }, isEdit ? 'Save Profile' : 'Create & Switch'),
            el('button', { type: 'button', className: 'btn btn-ghost', onClick: openProfileSwitcherModal }, 'Back')
          ])
        ]
      );

      body.appendChild(form);
    }
  });
}

function openFirstTimeOnboardingModal({ onDone } = {}) {
  openModal({
    title: 'PILOT & STREAM SETUP',
    onClose: () => {
      markOnboardingCompleted();
      renderSystemBanners();
      if (typeof onDone === 'function') onDone();
    },
    renderContent: (body, close) => {
      const activeProfile = getActiveProfile();
      let selectedTrack = ['PCM', 'PCB', 'Commerce', 'Custom'].includes(appState.profileData?.track)
        ? appState.profileData.track
        : 'PCM';
      let selectedAvatar = ALLOWED_AVATARS.includes(activeProfile?.avatar)
        ? activeProfile.avatar
        : ALLOWED_AVATARS[0];

      const nameInput = el('input', {
        id: 'onboarding-name-input',
        type: 'text',
        className: 'input',
        maxlength: '20',
        placeholder: 'Enter your name or callsign',
        value: activeProfile?.nickname && activeProfile.nickname !== 'Operator' ? activeProfile.nickname : ''
      });
      const errEl = el('div', { id: 'onboarding-name-error', className: 'field-error', hidden: true });

      const streamMeta = [
        { id: 'PCM', title: 'PCM', sub: 'Physics · Chemistry · Mathematics' },
        { id: 'PCB', title: 'PCB', sub: 'Physics · Chemistry · Biology' },
        { id: 'Commerce', title: 'Commerce', sub: 'Accountancy · Business Studies · Economics' },
        { id: 'Custom', title: 'Custom', sub: 'Set up your own subjects anytime' }
      ];

      const streamBtns = streamMeta.map((s) =>
        el(
          'button',
          {
            type: 'button',
            className: 'onboarding-stream-card',
            'data-stream': s.id,
            'aria-pressed': selectedTrack === s.id ? 'true' : 'false',
            onClick: () => {
              selectedTrack = s.id;
              playUiTap();
              streamBtns.forEach((b) =>
                b.setAttribute('aria-pressed', b.getAttribute('data-stream') === selectedTrack ? 'true' : 'false')
              );
            }
          },
          [
            el('span', { className: 'onboarding-stream-title', textContent: s.title }),
            el('span', { className: 'onboarding-stream-sub', textContent: s.sub })
          ]
        )
      );

      const avatarBtns = ALLOWED_AVATARS.map((av) =>
        el(
          'button',
          {
            type: 'button',
            className: 'onboarding-avatar-btn',
            'data-avatar': av,
            'aria-label': `Choose profile picture ${av}`,
            'aria-pressed': selectedAvatar === av ? 'true' : 'false',
            onClick: () => {
              selectedAvatar = av;
              playUiTap();
              avatarBtns.forEach((b) =>
                b.setAttribute('aria-pressed', b.getAttribute('data-avatar') === selectedAvatar ? 'true' : 'false')
              );
            }
          },
          av
        )
      );

      const form = el(
        'form',
        {
          id: 'onboarding-form',
          className: 'form-grid',
          onSubmit: (e) => {
            e.preventDefault();
            const res = validateOnboardingInput({
              nickname: nameInput.value,
              track: selectedTrack,
              avatar: selectedAvatar
            });
            if (!res.valid) {
              nameInput.setAttribute('aria-invalid', 'true');
              errEl.textContent = res.errors.nickname;
              errEl.hidden = false;
              playError();
              nameInput.focus();
              return;
            }

            const currentId = getActiveProfile().id;
            appState.registry.profiles = appState.registry.profiles.map((p) =>
              p.id === currentId
                ? { ...p, nickname: res.cleaned.nickname, avatar: res.cleaned.avatar }
                : p
            );
            saveProfilesRegistry(appState.registry);

            appState.profileData.track = res.cleaned.track;
            appState.profileData.trackBannerDismissed = true;
            if (!appState.logDraft.dirty) {
              appState.logDraft.subject = TRACK_SUBJECTS[res.cleaned.track]?.[0] || 'Mathematics';
            }
            persistActiveProfileData();
            markOnboardingCompleted();

            playTargetSaved();
            close();
            renderAll();
            showToast(`Welcome aboard, ${res.cleaned.nickname} (${res.cleaned.track})!`, 'success');
          }
        },
        [
          el('p', {
            className: 'field-hint',
            textContent: 'Set up your pilot callsign, study stream, and profile picture to personalize your HUD.'
          }),
          el('div', { className: 'field-group' }, [
            el('label', { className: 'field-label', for: 'onboarding-name-input', textContent: '1. Your Name' }),
            nameInput,
            errEl
          ]),
          el('div', { className: 'field-group' }, [
            el('span', { className: 'field-label', textContent: '2. Selected Stream' }),
            el('div', { className: 'onboarding-stream-grid', role: 'group', 'aria-label': 'Selected Stream' }, streamBtns)
          ]),
          el('div', { className: 'field-group' }, [
            el('span', { className: 'field-label', textContent: '3. Profile Pic' }),
            el('div', { className: 'onboarding-avatar-grid', role: 'group', 'aria-label': 'Profile Pic' }, avatarBtns)
          ]),
          el('div', { className: 'banner-actions' }, [
            el('button', { type: 'submit', id: 'onboarding-submit-btn', className: 'btn btn-primary' }, 'Enter Command HUD'),
            el(
              'button',
              {
                type: 'button',
                id: 'onboarding-skip-btn',
                className: 'btn btn-ghost',
                onClick: () => {
                  playUiTap();
                  close();
                }
              },
              'Skip for now'
            )
          ])
        ]
      );

      body.appendChild(form);
      window.setTimeout(() => nameInput.focus(), 40);
    }
  });
}

function openArmoryModal() {
  openModal({
    title: 'OPERATOR ARMORY & FLIGHT LOADOUT',
    renderContent: (body, close) => {
      const armory = evaluateArmoryGear(appState.profileData, appState.todayStr);

      const head = el('div', { className: 'armory-modal-header' }, [
        el('p', {
          className: 'panel-sub',
          textContent:
            'Equip tactical aerospace gear earned through study consistency, boss raids, focus sprints, and level milestones.'
        }),
        el('div', { className: 'armory-progress-pill' }, [
          el('span', { textContent: `Flight Readiness: ${armory.unlockedCount} / ${armory.totalCount} Discovered` })
        ])
      ]);
      body.appendChild(head);

      const grid = el('div', { className: 'armory-grid' });
      for (const gear of armory.gearList) {
        const isEquipped = gear.isEquipped;
        const isUnlocked = gear.unlocked;
        const rarityColor =
          gear.rarityColor ||
          (gear.rarity === 'Legendary' || gear.rarity === 'Elite Gold'
            ? '#FBBF24'
            : gear.rarity === 'Spec-Ops' || gear.rarity === 'Epic'
              ? '#F472B6'
              : gear.rarity === 'Rare'
                ? '#34D399'
                : '#22D3EE');
        const raritySlug = gear.rarity.toLowerCase().replace(/[^a-z0-9]+/g, '-');

        const card = el(
          'div',
          {
            className: `armory-card ${isEquipped ? 'is-equipped' : ''} ${!isUnlocked ? 'is-locked' : ''}`,
            dataset: { gearId: gear.id }
          },
          [
            el('div', { className: 'armory-card-top' }, [
              el(
                'div',
                {
                  className: 'armory-card-icon-wrap',
                  style: `border-color: ${isUnlocked ? rarityColor : 'rgba(148,163,184,0.2)'}`
                },
                [createGearIconSvg(gear.id, isUnlocked ? rarityColor : '#64748B', 32)]
              ),
              el('div', { className: 'armory-card-meta' }, [
                el('div', { className: 'armory-card-title-row' }, [
                  el('h4', { className: 'armory-gear-name', textContent: gear.name }),
                  el('span', {
                    className: `armory-rarity-badge rarity-${raritySlug}`,
                    textContent: gear.rarity
                  })
                ]),
                el('span', { className: 'armory-gear-slot', textContent: `Slot: ${gear.slot}` })
              ])
            ]),
            el('p', { className: 'armory-gear-lore', textContent: gear.lore }),
            el('div', { className: 'armory-gear-buff' }, [
              el('span', { className: 'buff-icon', 'aria-hidden': 'true', textContent: '⚡' }),
              el('span', { className: 'buff-text', textContent: gear.bonusText })
            ]),
            el('div', { className: 'armory-card-footer' }, [
              !isUnlocked
                ? el('div', { className: 'armory-lock-info' }, [
                    el('span', { className: 'armory-req-text', textContent: `🔒 ${gear.requirementText}` }),
                    el('div', { className: 'progress-track' }, [
                      el('div', {
                        className: 'progress-fill progress-fill--amber',
                        style: `width: ${gear.progressPercent}%`
                      })
                    ])
                  ])
                : isEquipped
                  ? el('button', { type: 'button', className: 'btn btn-secondary btn-sm', disabled: true }, '✓ Active Loadout')
                  : el(
                      'button',
                      {
                        type: 'button',
                        className: 'btn btn-primary btn-sm',
                        onClick: () => {
                          appState.profileData.equippedGear = gear.id;
                          persistActiveProfileData();
                          playAchievement();
                          showToast(`Equipped ${gear.name} to active loadout!`, 'success');
                          close();
                          renderAll();
                        }
                      },
                      'Equip Flight Gear'
                    )
            ])
          ]
        );
        grid.appendChild(card);
      }
      body.appendChild(grid);

      body.appendChild(
        el('div', { className: 'modal-footer-action', style: 'margin-top: 16px; text-align: right;' }, [
          el('button', { type: 'button', className: 'btn btn-ghost', onClick: close }, 'Return to Flight Line')
        ])
      );
    }
  });
}

function openHowItWorksModal() {
  openModal({
    title: 'How RAIDMODE Formulas Work',
    renderContent: (body, close) => {
      const rules = [
        'XP & Levels: Each logged minute grants 1 XP to that subject and overall XP. Level = floor(sqrt(XP / 20)) + 1.',
        'Ranks: Lv 1–2 Recruit, Lv 3–4 Cadet, Lv 5–7 Specialist, Lv 8–11 Elite, Lv 12+ Legend.',
        'Class Title: <3 missions → Rookie; >40% XP in one subject → [Subject] Specialist; <30% max share → All-Rounder; else Operator.',
        'Skill Status: 0–2 days since last session = Fresh, 3–5 days = Fading, 6+ days = Rusty.',
        'Weekly Window: "This week" = today plus the previous 6 calendar days (last 7 days).',
        'Weekly Target: targetMinutes = round(hours × 60). Label = floor(logged / targetMinutes × 100)%. Bar caps at 100%.',
        'Weekly Boss: Locked on the weakest subject for 7 days. Boss HP = max(0, 300 − weekly minutes on that subject).',
        'Streak: Consecutive days with at least 1 mission, ending today or yesterday.',
        'Focus Timer: Sprint minutes count toward your daily focus goal; XP is added only when you log the mission.'
      ];
      body.appendChild(
        el('div', { className: 'stack' }, [
          el('ul', { className: 'welcome-list' }, rules.map((r) => el('li', { textContent: r }))),
          el('button', { type: 'button', className: 'btn btn-primary', onClick: close }, 'Got it')
        ])
      );
    }
  });
}

function maybeShowWelcomeBackPopup() {
  if (isModalOpen()) return;
  if (appState.activeTab === 'log') return;
  if (appState.logDraft.dirty) return;
  if (document.activeElement && document.activeElement.closest('form')) return;
  if (hasWelcomeShownInSession()) return;

  const briefing = computeWelcomeBackSummary(appState.profileData, appState.todayStr, Date.now());
  if (!briefing) return;

  markWelcomeShownInSession();
  showWelcomeBackPopup({
    briefing,
    onStartFocus: startFocusSprintWithDuration,
    onLogMission: () => navigateToTab('log')
  });
}

function renderAll() {
  renderChrome();
  renderSystemBanners();
  if (appState.activeTab === 'hud') renderHudView();
  else if (appState.activeTab === 'skills') renderSkillsView();
  else if (appState.activeTab === 'log') renderLogView();
  else if (appState.activeTab === 'missions') renderMissionsView();
  else if (appState.activeTab === 'focus') renderFocusView();
  else if (appState.activeTab === 'settings') renderSettingsView();
  if (appState.focusZenOpen) renderFocusZenOverlay();
}

function startTimersAndWatchers() {
  // 1-second focus sprint tick
  if (appState.timerIntervalId) window.clearInterval(appState.timerIntervalId);
  appState.timerIntervalId = window.setInterval(() => {
    const timer = appState.profileData?.sprintTimer;
    if (!timer || timer.status !== 'running') return;
    const finished = completeFocusSprintIfDue(Date.now());
    if (finished) {
      if (appState.activeTab === 'focus') renderFocusView();
      else if (appState.activeTab === 'log') renderLogView();
      if (appState.focusZenOpen) renderFocusZenOverlay();
      return;
    }
    refreshLiveFocusUi();
  }, 1000);

  // Midnight rollover watcher (on focus + every 60s)
  const checkMidnight = () => {
    const latestToday = getTodayLocal();
    if (latestToday !== appState.todayStr) {
      appState.todayStr = latestToday;
      if (!appState.logDraft.dirty) {
        appState.logDraft.date = latestToday;
      }
      syncBossLockAndAchievements(true);
      renderAll();
    }
  };
  window.addEventListener('focus', checkMidnight);
  window.setInterval(checkMidnight, 60000);

  // Activity tracking for welcome-back detection (hidden, pagehide, every 2 mins active)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      updateLastSeenNow();
    } else if (document.visibilityState === 'visible') {
      checkMidnight();
      const completedAway = completeFocusSprintIfDue(Date.now());
      maybeShowWelcomeBackPopup();
      if (completedAway) renderAll();
    }
  });
  window.addEventListener('pagehide', updateLastSeenNow);
  window.setInterval(() => {
    if (document.visibilityState === 'visible') {
      updateLastSeenNow();
    }
  }, 120000);
}

const SIDEBAR_COLLAPSED_KEY = 'raidmode:v1:sidebarCollapsed';

function applySidebarCollapsedState(collapsed) {
  const rail = document.getElementById('side-rail');
  const toggleBtn = document.getElementById('rail-collapse-btn');
  if (!rail || !toggleBtn) return;

  rail.classList.toggle('is-collapsed', collapsed);
  toggleBtn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
  toggleBtn.setAttribute('aria-label', collapsed ? 'Expand navigation sidebar' : 'Collapse navigation sidebar');
  toggleBtn.setAttribute('title', collapsed ? 'Expand sidebar' : 'Collapse sidebar');
}

function initSidebarCollapse() {
  let collapsed = false;
  try {
    collapsed = window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === '1';
  } catch {
    collapsed = false;
  }
  applySidebarCollapsedState(collapsed);

  const toggleBtn = document.getElementById('rail-collapse-btn');
  if (!toggleBtn) return;

  toggleBtn.addEventListener('click', () => {
    const rail = document.getElementById('side-rail');
    const nextCollapsed = !rail?.classList.contains('is-collapsed');
    applySidebarCollapsedState(nextCollapsed);
    try {
      window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, nextCollapsed ? '1' : '0');
    } catch {
      // Ignore storage errors cleanly in restricted browsing modes
    }
  });
}

function syncHeaderSoundButton(enabled) {
  const btn = document.getElementById('sound-toggle-btn');
  const label = document.getElementById('sound-toggle-label');
  if (!btn) return;
  const onIcon = btn.querySelector('.sound-icon--on');
  const offIcon = btn.querySelector('.sound-icon--off');
  btn.setAttribute('aria-pressed', enabled ? 'true' : 'false');
  btn.setAttribute('aria-label', enabled ? 'Mute sound effects' : 'Enable sound effects');
  btn.setAttribute('title', enabled ? 'Sound effects on' : 'Sound effects muted');
  if (label) label.textContent = enabled ? 'SFX On' : 'Muted';
  if (onIcon) onIcon.hidden = !enabled;
  if (offIcon) offIcon.hidden = enabled;

  const settingsBtn = document.getElementById('settings-sound-toggle');
  if (settingsBtn) {
    settingsBtn.setAttribute('aria-pressed', enabled ? 'true' : 'false');
    settingsBtn.textContent = enabled ? 'Sound Effects: On' : 'Sound Effects: Muted';
  }
}

/**
 * Sequences the 3-stage product-launch intro:
 * Stage 1 (0–3.15s): Supersonic jet overhead fly-by
 * Stage 2 (3.15–5.2s): RAIDMODE logo lock-on & light sweep
 * Stage 3 (5.2–5.9s): Smooth overlay exit + HUD reveal + DOM cleanup
 */
let cancelActiveIntro = null;

function readSkipPreflightPref() {
  try {
    return typeof window !== 'undefined' && window.localStorage?.getItem(SKIP_PREFLIGHT_KEY) === '1';
  } catch {
    return false;
  }
}

function writeSkipPreflightPref(skip) {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(SKIP_PREFLIGHT_KEY, skip ? '1' : '0');
    }
  } catch {
    // Ignore storage errors cleanly
  }
}

/**
 * Sequences the 4-stage product-launch flow:
 * Stage 0: Fighter-jet cockpit switches + "Launch Mission" gate (unlocks Web Audio naturally on mobile)
 * Stage 1 (0–3.2s): Supersonic jet overhead fly-by
 * Stage 2 (3.2–5.25s): RAIDMODE logo lock-on & light sweep
 * Stage 3 (5.25–5.95s): Smooth overlay exit + HUD reveal + DOM cleanup
 */
function initIntroSequence({ forceReplay = false, onComplete = null } = {}) {
  const overlay = document.getElementById('intro-overlay');
  if (!overlay) {
    document.body.classList.add('hud-ready');
    if (typeof onComplete === 'function') onComplete();
    return;
  }

  if (typeof cancelActiveIntro === 'function') {
    cancelActiveIntro();
    cancelActiveIntro = null;
  }

  const reducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const params = new URLSearchParams(window.location.search);
  if (!forceReplay && (reducedMotion || params.get('autostart') === '1' || readSkipPreflightPref())) {
    overlay.hidden = true;
    overlay.classList.remove('preflight-pending');
    document.body.classList.remove('intro-playing');
    document.body.classList.add('hud-ready');
    if (typeof onComplete === 'function') onComplete();
    return;
  }

  if (forceReplay && reducedMotion) {
    showToast('Reduced motion is enabled on your device.', 'info');
    if (typeof onComplete === 'function') onComplete();
    return;
  }

  const preflightStage = document.getElementById('preflight-stage');
  const launchBezel = document.getElementById('cockpit-launch-bezel');
  const launchBtn = document.getElementById('launch-mission-btn');
  const launchKicker = document.getElementById('launch-mission-kicker');
  const launchCount = document.getElementById('launch-mission-count');
  const reactorBox = document.querySelector('.cockpit-reactor');
  const reactorPctEl = document.getElementById('cockpit-reactor-pct');
  const reactorFillEl = document.getElementById('cockpit-reactor-fill');
  const skipBtn = document.getElementById('preflight-skip-btn');
  const hintEl = document.getElementById('preflight-hint');
  const promptBtn = document.getElementById('intro-sound-prompt');
  const switches = Array.from(document.querySelectorAll('[data-cockpit-switch]'));

  const resetOverlayAnimations = () => {
    overlay.classList.remove('stage-logo', 'stage-exit', 'hidden');
    overlay.hidden = false;
    overlay.classList.add('intro-reset');
    void overlay.offsetWidth;
    overlay.classList.remove('intro-reset');
  };

  resetOverlayAnimations();
  document.body.classList.remove('hud-ready');
  document.body.classList.add('intro-playing');

  let tLogo = null;
  let tReveal = null;
  let tCleanup = null;
  let tShake = null;
  const chargeRafIds = [0, 0, 0];

  const hidePrompt = () => {
    if (promptBtn) promptBtn.hidden = true;
  };
  hidePrompt();

  const introAudioState = {
    stage: 0,
    stage1Played: false,
    stage2Played: false,
    stage3Played: false,
    done: false
  };
  let introStartMs = 0;
  const gestureEvents = ['touchstart', 'touchend', 'pointerdown', 'click', 'keydown'];

  const onIntroGesture = () => {
    if (introAudioState.done || introAudioState.stage === 0 || !isSoundEnabled()) {
      hidePrompt();
      return;
    }
    unlockAudio().then((running) => {
      if (!running || introAudioState.done || !isSoundEnabled()) return;
      hidePrompt();
      const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const elapsedSec = Math.max(0, (nowMs - introStartMs) / 1000);
      if (introAudioState.stage === 1 && !introAudioState.stage1Played) {
        introAudioState.stage1Played = playIntroJetFlyBy({ elapsedSec });
      } else if (introAudioState.stage === 2 && !introAudioState.stage2Played) {
        introAudioState.stage2Played = playIntroLogoReveal();
      } else if (introAudioState.stage === 3 && !introAudioState.stage3Played) {
        introAudioState.stage3Played = playIntroHudReady();
      }
    });
  };

  const cleanupFlybyListeners = () => {
    gestureEvents.forEach((evt) => {
      document.removeEventListener(evt, onIntroGesture);
    });
  };

  const stopChargeAnimations = () => {
    chargeRafIds.forEach((id, idx) => {
      if (id) {
        window.cancelAnimationFrame(id);
        chargeRafIds[idx] = 0;
      }
    });
  };

  const startFlightAnimation = () => {
    if (introAudioState.done || introAudioState.stage >= 1) return;
    introAudioState.stage = 1;
    stopChargeAnimations();
    cleanupPreflightListeners();
    if (preflightStage) preflightStage.hidden = true;
    overlay.classList.remove('preflight-pending');
    resetOverlayAnimations();

    introStartMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    introAudioState.stage1Played = playIntroJetFlyBy({ elapsedSec: 0 });
    if (promptBtn) {
      promptBtn.hidden = introAudioState.stage1Played || !isSoundEnabled();
    }

    gestureEvents.forEach((evt) => {
      document.addEventListener(evt, onIntroGesture, { passive: true });
    });

    tLogo = window.setTimeout(() => {
      introAudioState.stage = 2;
      overlay.classList.add('stage-logo');
      introAudioState.stage2Played = playIntroLogoReveal();
      if (introAudioState.stage2Played) hidePrompt();
    }, 3200);

    tReveal = window.setTimeout(() => {
      introAudioState.stage = 3;
      hidePrompt();
      overlay.classList.add('stage-exit', 'hidden');
      document.body.classList.remove('intro-playing');
      document.body.classList.add('hud-ready');
      introAudioState.stage3Played = playIntroHudReady();
    }, 5250);

    tCleanup = window.setTimeout(() => {
      introAudioState.done = true;
      hidePrompt();
      overlay.hidden = true;
      overlay.classList.remove('stage-logo', 'stage-exit');
      cleanupFlybyListeners();
      cancelActiveIntro = null;
      if (typeof onComplete === 'function') onComplete();
    }, 5950);
  };

  // Stage 0: Charging-up cockpit switches + big red Launch Mission button
  const CHARGE_DURATION_MS = 620;
  const switchStates = ['off', 'off', 'off']; // 'off' | 'charging' | 'charged'
  const chargePcts = [0, 0, 0];

  const syncCockpitUi = () => {
    const armedCount = switchStates.filter((s) => s === 'charged').length;
    const chargingCount = switchStates.filter((s) => s === 'charging').length;
    const totalPct = Math.round((chargePcts[0] + chargePcts[1] + chargePcts[2]) / 3);

    switches.forEach((btn, idx) => {
      const state = switchStates[idx];
      const pct = Math.round(chargePcts[idx]);
      const isCharged = state === 'charged';
      const isCharging = state === 'charging';

      btn.setAttribute('aria-pressed', isCharged ? 'true' : 'false');
      btn.classList.toggle('is-charging', isCharging);
      btn.classList.toggle('is-charged', isCharged);
      btn.style.setProperty('--charge-pct', `${pct}%`);
      if (isCharged || isCharging) btn.classList.remove('is-needed');

      const pctEl = btn.querySelector('.switch-pct');
      if (pctEl) pctEl.textContent = `${pct}%`;

      const stateEl = btn.querySelector('.switch-state');
      if (stateEl) {
        stateEl.textContent = isCharged
          ? stateEl.dataset.on || 'On'
          : isCharging
            ? stateEl.dataset.charging || 'Charging'
            : stateEl.dataset.off || 'Off';
      }
    });

    if (reactorPctEl) reactorPctEl.textContent = `${totalPct}%`;
    if (reactorFillEl) reactorFillEl.style.width = `${totalPct}%`;
    const allArmed = armedCount === switches.length;
    if (reactorBox) reactorBox.classList.toggle('is-full', allArmed);

    if (launchCount) {
      launchCount.textContent = allArmed ? '3/3 ARMED' : `${armedCount}/3`;
    }
    if (launchKicker) {
      launchKicker.textContent = allArmed
        ? 'ARMED · SYSTEMS GO'
        : chargingCount > 0
          ? `CHARGING · ${totalPct}%`
          : 'SAFE · CHARGE 3 SYSTEMS';
    }
    if (launchBezel) launchBezel.classList.toggle('is-armed', allArmed);
    if (launchBtn) {
      launchBtn.classList.toggle('is-armed', allArmed);
      launchBtn.setAttribute('data-armed', allArmed ? 'true' : 'false');
    }
    if (hintEl) {
      hintEl.classList.toggle('is-ready', allArmed);
      hintEl.classList.remove('is-warn');
      hintEl.textContent = allArmed
        ? 'Reactor at 100%. Hit LAUNCH MISSION or press Enter!'
        : chargingCount > 0
          ? `Charging cockpit capacitors (${totalPct}%)...`
          : 'Tap switches or press 1, 2, 3 — then Enter to launch.';
    }
  };

  overlay.classList.add('preflight-pending');
  if (preflightStage) preflightStage.hidden = false;
  syncCockpitUi();

  const flashKeyTarget = (el) => {
    if (!el) return;
    el.classList.remove('is-key-flash');
    void el.offsetWidth;
    el.classList.add('is-key-flash');
    window.setTimeout(() => el.classList.remove('is-key-flash'), 180);
  };

  const toggleCockpitSwitch = (idx) => {
    if (!Number.isInteger(idx) || idx < 0 || idx > 2) return;

    if (chargeRafIds[idx]) {
      window.cancelAnimationFrame(chargeRafIds[idx]);
      chargeRafIds[idx] = 0;
    }

    if (switchStates[idx] === 'off') {
      switchStates[idx] = 'charging';
      chargePcts[idx] = 4;
      syncCockpitUi();

      unlockAudio().then(() => {
        playCockpitChargeStart(idx, CHARGE_DURATION_MS / 1000);
      });

      const startTime = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const stepCharge = (nowTs) => {
        if (introAudioState.done || introAudioState.stage >= 1 || switchStates[idx] !== 'charging') {
          chargeRafIds[idx] = 0;
          return;
        }
        const elapsed = (typeof nowTs === 'number' ? nowTs : Date.now()) - startTime;
        const t = Math.max(0, Math.min(1, elapsed / CHARGE_DURATION_MS));
        // Smooth ease-out curve for capacitor buildup
        const eased = 1 - Math.pow(1 - t, 2);
        chargePcts[idx] = Math.round(4 + eased * 96);

        if (t >= 1) {
          switchStates[idx] = 'charged';
          chargePcts[idx] = 100;
          chargeRafIds[idx] = 0;
          syncCockpitUi();
          const allReadyNow = switchStates.every((s) => s === 'charged');
          unlockAudio().then(() => playCockpitChargeLocked(idx, allReadyNow));
        } else {
          syncCockpitUi();
          chargeRafIds[idx] = window.requestAnimationFrame(stepCharge);
        }
      };
      chargeRafIds[idx] = window.requestAnimationFrame(stepCharge);
    } else {
      switchStates[idx] = 'off';
      chargePcts[idx] = 0;
      syncCockpitUi();
      unlockAudio().then(() => playCockpitSwitch(idx, false));
    }
  };

  const onSwitchClick = (e) => {
    const btn = e.currentTarget;
    const idx = Number(btn.getAttribute('data-cockpit-switch'));
    toggleCockpitSwitch(idx);
  };

  const onLaunchClick = () => {
    const allArmed = switchStates.every((s) => s === 'charged');
    if (!allArmed) {
      const anyCharging = switchStates.some((s) => s === 'charging');
      switches.forEach((btn, idx) => {
        btn.classList.toggle('is-needed', switchStates[idx] === 'off');
      });
      if (hintEl) {
        hintEl.classList.remove('is-ready');
        hintEl.classList.add('is-warn');
        hintEl.textContent = anyCharging
          ? 'Hold on — systems are still charging to 100%!'
          : 'Charge all 3 cockpit switches (1, 2, 3) to 100% before hitting launch!';
      }
      if (launchBtn) {
        launchBtn.classList.remove('is-shake');
        void launchBtn.offsetWidth;
        launchBtn.classList.add('is-shake');
        window.clearTimeout(tShake);
        tShake = window.setTimeout(() => launchBtn.classList.remove('is-shake'), 360);
      }
      unlockAudio().then(() => playError());
      return;
    }

    const triggerTakeoff = () => {
      playCockpitLaunchIgnition();
      startFlightAnimation();
    };
    if (isSoundEnabled() && !isAudioRunning()) {
      unlockAudio().then(triggerTakeoff);
    } else {
      triggerTakeoff();
    }
  };

  const onSkipClick = () => {
    playUiTap();
    cancel();
    overlay.hidden = true;
    overlay.classList.remove('preflight-pending', 'stage-logo', 'stage-exit');
    overlay.classList.add('hidden');
    document.body.classList.remove('intro-playing');
    document.body.classList.add('hud-ready');
    cancelActiveIntro = null;
    if (typeof onComplete === 'function') onComplete();
  };

  const onPreflightKeyDown = (e) => {
    if (introAudioState.done || introAudioState.stage !== 0 || !preflightStage || preflightStage.hidden) {
      return;
    }
    const modalBackdrop = document.getElementById('modal-backdrop');
    if (modalBackdrop && !modalBackdrop.hidden) return;

    const action = resolvePreflightKeyAction(
      {
        key: e.key,
        code: e.code,
        repeat: e.repeat,
        ctrlKey: e.ctrlKey,
        metaKey: e.metaKey,
        altKey: e.altKey,
        targetTagName: e.target?.tagName,
        isContentEditable: Boolean(e.target?.isContentEditable)
      },
      { focusedId: document.activeElement?.id || '' }
    );
    if (!action) return;

    e.preventDefault();
    if (action.type === 'switch') {
      flashKeyTarget(switches[action.index]);
      toggleCockpitSwitch(action.index);
    } else if (action.type === 'launch') {
      flashKeyTarget(launchBtn);
      onLaunchClick();
    }
  };

  switches.forEach((btn) => btn.addEventListener('click', onSwitchClick));
  launchBtn?.addEventListener('click', onLaunchClick);
  skipBtn?.addEventListener('click', onSkipClick);
  document.addEventListener('keydown', onPreflightKeyDown);

  function cleanupPreflightListeners() {
    switches.forEach((btn) => btn.removeEventListener('click', onSwitchClick));
    launchBtn?.removeEventListener('click', onLaunchClick);
    skipBtn?.removeEventListener('click', onSkipClick);
    document.removeEventListener('keydown', onPreflightKeyDown);
  }

  const cancel = () => {
    introAudioState.done = true;
    hidePrompt();
    stopChargeAnimations();
    window.clearTimeout(tLogo);
    window.clearTimeout(tReveal);
    window.clearTimeout(tCleanup);
    window.clearTimeout(tShake);
    cleanupPreflightListeners();
    cleanupFlybyListeners();
    stopIntroAudio();
  };

  cancelActiveIntro = cancel;
  window.addEventListener('pagehide', cancel, { once: true });
}

function bootstrap() {
  const params = new URLSearchParams(window.location.search);
  const selftestMode = params.get('selftest') === '1';
  const autostartMode = params.get('autostart') === '1';
  const forceOnboarding = params.get('onboarding') === '1';

  if (selftestMode) {
    runSelfTestSuite();
  }

  wireGlobalModalEvents();
  initSidebarCollapse();

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && appState.focusZenOpen) {
      closeFocusZenMode();
    }
  });

  const unlockEvents = ['touchstart', 'touchend', 'pointerdown', 'click', 'keydown'];
  const handleGlobalUnlock = () => {
    unlockAudio().then((running) => {
      if (!running) return;
      unlockEvents.forEach((evt) => {
        document.removeEventListener(evt, handleGlobalUnlock);
      });
    });
  };
  unlockEvents.forEach((evt) => {
    document.addEventListener(evt, handleGlobalUnlock, { passive: true });
  });

  syncHeaderSoundButton(isSoundEnabled());
  subscribeSoundChange(syncHeaderSoundButton);
  document.getElementById('sound-toggle-btn')?.addEventListener('click', () => {
    const next = toggleSoundEnabled();
    showToast(next ? 'Sound effects enabled.' : 'Sound effects muted.', 'info');
  });

  appState.registry = loadProfilesRegistry();
  appState.profileData = loadProfileData(getActiveProfile().id);
  syncBossLockAndAchievements(true);
  applyProfileAccent();

  completeFocusSprintIfDue(Date.now());

  if (!window.location.hash) {
    appState.activeTab = 'hud';
  } else {
    appState.activeTab = getTabFromHash();
  }

  window.addEventListener('hashchange', () => {
    appState.activeTab = getTabFromHash();
    playUiTap();
    renderAll();
  });

  document.getElementById('profile-chip-btn')?.addEventListener('click', () => {
    playUiTap();
    openProfileSwitcherModal();
  });
  document.getElementById('rail-how-btn')?.addEventListener('click', () => {
    playUiTap();
    openHowItWorksModal();
  });

  renderAll();
  startTimersAndWatchers();

  const continueAfterIntro = () => {
    renderAll();
    const shouldOnboard = forceOnboarding || (!hasCompletedOnboarding() && !selftestMode && !autostartMode);
    if (shouldOnboard) {
      openFirstTimeOnboardingModal({ onDone: maybeShowWelcomeBackPopup });
    } else {
      maybeShowWelcomeBackPopup();
    }
  };

  initIntroSequence({ onComplete: continueAfterIntro });
}

bootstrap();
