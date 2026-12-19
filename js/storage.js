// Browser-only localStorage persistence with memory fallback, schema migration, and raw recovery.

import { ALLOWED_ACCENTS, ALLOWED_AVATARS, ALLOWED_TRACKS, MAX_PROFILES, normalizeHexAccent } from './validate.js';
import { getTodayLocal } from './dates.js';
import { createDefaultRaidState, sanitizeRaidState } from './calc.js';
import { createDefaultFocusForest, sanitizeFocusForest } from './focus.js';

export const PROFILES_KEY = 'raidmode:v1:profiles';
export const DATA_KEY_PREFIX = 'raidmode:v1:data:';
export const SESSION_WELCOME_KEY = 'raidmode:v1:welcomeShown';
export const ONBOARDED_KEY = 'raidmode:v1:onboarded';
export const SCHEMA_VERSION = 1;

const memoryStore = new Map();

const runtimeFlags = {
  storageBlocked: false,
  storageFull: false,
  corrupted: null, // { key, raw, message }
  sessionWelcomeShown: false
};

export function generateId() {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch {
    // Fallback below
  }
  const rand = Math.random().toString(36).slice(2, 10);
  return `rm-${Date.now().toString(36)}-${rand}`;
}

export function getStorageFlags() {
  return { ...runtimeFlags };
}

export function clearStorageFullFlag() {
  runtimeFlags.storageFull = false;
}

function isQuotaError(err) {
  if (!err) return false;
  return (
    err.name === 'QuotaExceededError' ||
    err.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    err.code === 22 ||
    err.code === 1014
  );
}

function safeReadRaw(key) {
  try {
    const val = window.localStorage.getItem(key);
    return { ok: true, value: val };
  } catch {
    runtimeFlags.storageBlocked = true;
    return {
      ok: false,
      value: memoryStore.has(key) ? memoryStore.get(key) : null
    };
  }
}

function safeWriteRaw(key, value) {
  memoryStore.set(key, value);
  try {
    window.localStorage.setItem(key, value);
    runtimeFlags.storageFull = false;
    return { ok: true };
  } catch (err) {
    if (isQuotaError(err)) {
      runtimeFlags.storageFull = true;
      return { ok: false, reason: 'quota' };
    }
    runtimeFlags.storageBlocked = true;
    return { ok: false, reason: 'blocked' };
  }
}

function safeRemoveRaw(key) {
  memoryStore.delete(key);
  try {
    window.localStorage.removeItem(key);
  } catch {
    runtimeFlags.storageBlocked = true;
  }
}

export function hasWelcomeShownInSession() {
  if (runtimeFlags.sessionWelcomeShown) return true;
  try {
    const flag = window.sessionStorage.getItem(SESSION_WELCOME_KEY);
    return flag === '1';
  } catch {
    // Per Addendum 2 #8: if sessionStorage fails, treat pop-up as already shown.
    return true;
  }
}

export function markWelcomeShownInSession() {
  runtimeFlags.sessionWelcomeShown = true;
  try {
    window.sessionStorage.setItem(SESSION_WELCOME_KEY, '1');
  } catch {
    // Ignore cleanly
  }
}

export function createDefaultSprintTimer() {
  return {
    status: 'idle', // 'idle' | 'running' | 'paused' | 'completed'
    mode: 'focus', // 'focus' | 'break'
    durationMins: 25,
    endAt: null,
    remainingMs: 25 * 60 * 1000,
    completedTodayMins: 0,
    completedTodayDate: getTodayLocal(),
    subject: '',
    topic: ''
  };
}

export function createEmptyProfileData() {
  return {
    schemaVersion: SCHEMA_VERSION,
    track: 'PCM',
    trackBannerDismissed: false,
    weeklyTargetHours: null,
    bossSubject: null,
    bossLockedOn: null,
    bossLockedWithSingleSubject: false,
    exam: null,
    dailyFocusGoalMins: null,
    sprintTimer: createDefaultSprintTimer(),
    focusForest: createDefaultFocusForest(),
    entries: [],
    unlockedAchievements: [],
    raid: createDefaultRaidState(),
    equippedGear: 'visor',
    lastSeenAt: Date.now()
  };
}

export function migrateProfilesRegistry(rawObj) {
  if (!rawObj || typeof rawObj !== 'object') return null;
  const profiles = Array.isArray(rawObj.profiles)
    ? rawObj.profiles
        .filter((p) => p && typeof p.id === 'string' && typeof p.nickname === 'string')
        .slice(0, MAX_PROFILES)
        .map((p) => ({
          id: p.id,
          nickname: p.nickname.trim().slice(0, 20) || 'Operator',
          avatar: ALLOWED_AVATARS.includes(p.avatar) ? p.avatar : ALLOWED_AVATARS[0],
          accent: normalizeHexAccent(p.accent, ALLOWED_ACCENTS[0]),
          createdAt: Number(p.createdAt) || Date.now()
        }))
    : [];

  if (profiles.length === 0) return null;
  const activeProfileId = profiles.some((p) => p.id === rawObj.activeProfileId)
    ? rawObj.activeProfileId
    : profiles[0].id;

  return {
    schemaVersion: SCHEMA_VERSION,
    activeProfileId,
    profiles
  };
}

export function migrateProfileData(rawObj) {
  if (!rawObj || typeof rawObj !== 'object') return createEmptyProfileData();
  const base = createEmptyProfileData();

  const timer = rawObj.sprintTimer && typeof rawObj.sprintTimer === 'object'
    ? {
        status: ['idle', 'running', 'paused', 'completed'].includes(rawObj.sprintTimer.status)
          ? rawObj.sprintTimer.status
          : 'idle',
        mode: rawObj.sprintTimer.mode === 'break' ? 'break' : 'focus',
        durationMins: Number(rawObj.sprintTimer.durationMins) > 0 ? Number(rawObj.sprintTimer.durationMins) : 25,
        endAt: rawObj.sprintTimer.endAt ? Number(rawObj.sprintTimer.endAt) : null,
        remainingMs: Number.isFinite(Number(rawObj.sprintTimer.remainingMs))
          ? Math.max(0, Number(rawObj.sprintTimer.remainingMs))
          : 25 * 60 * 1000,
        completedTodayMins: Number(rawObj.sprintTimer.completedTodayMins) || 0,
        completedTodayDate: typeof rawObj.sprintTimer.completedTodayDate === 'string'
          ? rawObj.sprintTimer.completedTodayDate
          : getTodayLocal(),
        subject: typeof rawObj.sprintTimer.subject === 'string' ? rawObj.sprintTimer.subject.slice(0, 30) : '',
        topic: typeof rawObj.sprintTimer.topic === 'string' ? rawObj.sprintTimer.topic.slice(0, 60) : ''
      }
    : base.sprintTimer;

  return {
    schemaVersion: SCHEMA_VERSION,
    track: ALLOWED_TRACKS.has(rawObj.track) ? rawObj.track : 'PCM',
    trackBannerDismissed: Boolean(rawObj.trackBannerDismissed),
    weeklyTargetHours:
      rawObj.weeklyTargetHours === null || rawObj.weeklyTargetHours === undefined
        ? null
        : Number(rawObj.weeklyTargetHours) || null,
    bossSubject: typeof rawObj.bossSubject === 'string' ? rawObj.bossSubject : null,
    bossLockedOn: typeof rawObj.bossLockedOn === 'string' ? rawObj.bossLockedOn : null,
    bossLockedWithSingleSubject: Boolean(rawObj.bossLockedWithSingleSubject),
    exam:
      rawObj.exam && typeof rawObj.exam === 'object' && rawObj.exam.name && rawObj.exam.date
        ? { name: String(rawObj.exam.name), date: String(rawObj.exam.date) }
        : null,
    dailyFocusGoalMins:
      Number.isInteger(rawObj.dailyFocusGoalMins) && rawObj.dailyFocusGoalMins > 0
        ? rawObj.dailyFocusGoalMins
        : null,
    sprintTimer: timer,
    focusForest: sanitizeFocusForest(rawObj.focusForest),
    entries: Array.isArray(rawObj.entries) ? rawObj.entries : [],
    unlockedAchievements: Array.isArray(rawObj.unlockedAchievements) ? rawObj.unlockedAchievements : [],
    raid: sanitizeRaidState(rawObj.raid),
    equippedGear: typeof rawObj.equippedGear === 'string' && rawObj.equippedGear ? rawObj.equippedGear.slice(0, 32) : 'visor',
    lastSeenAt: Number(rawObj.lastSeenAt) || Date.now()
  };
}

export function loadProfilesRegistry() {
  const read = safeReadRaw(PROFILES_KEY);
  if (!read.value) {
    const initialId = generateId();
    const fresh = {
      schemaVersion: SCHEMA_VERSION,
      activeProfileId: initialId,
      profiles: [
        {
          id: initialId,
          nickname: 'Operator',
          avatar: ALLOWED_AVATARS[0],
          accent: ALLOWED_ACCENTS[0],
          createdAt: Date.now()
        }
      ]
    };
    safeWriteRaw(PROFILES_KEY, JSON.stringify(fresh));
    safeWriteRaw(`${DATA_KEY_PREFIX}${initialId}`, JSON.stringify(createEmptyProfileData()));
    return fresh;
  }

  try {
    const parsed = JSON.parse(read.value);
    const migrated = migrateProfilesRegistry(parsed);
    if (!migrated) throw new Error('Invalid profile registry');
    return migrated;
  } catch {
    runtimeFlags.corrupted = {
      key: PROFILES_KEY,
      raw: read.value,
      message: 'Your saved profile list could not be read cleanly. Export the raw backup or reset to recover.'
    };
    const fallbackId = generateId();
    return {
      schemaVersion: SCHEMA_VERSION,
      activeProfileId: fallbackId,
      profiles: [
        {
          id: fallbackId,
          nickname: 'Operator',
          avatar: ALLOWED_AVATARS[0],
          accent: ALLOWED_ACCENTS[0],
          createdAt: Date.now()
        }
      ]
    };
  }
}

export function saveProfilesRegistry(registry) {
  if (runtimeFlags.corrupted?.key === PROFILES_KEY) {
    return { ok: false, reason: 'corrupted' };
  }
  return safeWriteRaw(PROFILES_KEY, JSON.stringify(registry));
}

export function loadProfileData(profileId) {
  const key = `${DATA_KEY_PREFIX}${profileId}`;
  const read = safeReadRaw(key);
  if (!read.value) {
    const fresh = createEmptyProfileData();
    safeWriteRaw(key, JSON.stringify(fresh));
    return fresh;
  }

  try {
    const parsed = JSON.parse(read.value);
    return migrateProfileData(parsed);
  } catch {
    runtimeFlags.corrupted = {
      key,
      raw: read.value,
      message: 'Saved data for this profile is corrupted. Export the raw data or reset to continue safely.'
    };
    return createEmptyProfileData();
  }
}

export function saveProfileData(profileId, data) {
  const key = `${DATA_KEY_PREFIX}${profileId}`;
  if (runtimeFlags.corrupted?.key === key) {
    return { ok: false, reason: 'corrupted' };
  }
  return safeWriteRaw(key, JSON.stringify(data));
}

export function deleteProfileStorage(profileId) {
  safeRemoveRaw(`${DATA_KEY_PREFIX}${profileId}`);
}

export function resetCorruptedKey(key) {
  if (!key) return;
  if (key === PROFILES_KEY) {
    safeRemoveRaw(PROFILES_KEY);
  } else if (key.startsWith(DATA_KEY_PREFIX)) {
    safeWriteRaw(key, JSON.stringify(createEmptyProfileData()));
  }
  runtimeFlags.corrupted = null;
}

export function hasCompletedOnboarding() {
  const read = safeReadRaw(ONBOARDED_KEY);
  return read.value === '1';
}

export function markOnboardingCompleted() {
  safeWriteRaw(ONBOARDED_KEY, '1');
}
