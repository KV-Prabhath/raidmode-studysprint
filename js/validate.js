// Pure input and JSON import validators for RAIDMODE.

import { diffDays, isFutureDate, isValidDateString } from './dates.js';
import { normalizeSubjectWhitespace, sanitizeRaidState } from './calc.js';
import { sanitizeFocusForest } from './focus.js';

export const MAX_PROFILES = 5;
export const MAX_ENTRIES_PER_PROFILE = 2000;
export const MAX_IMPORT_BYTES = 1048576; // 1 MB

export const ALLOWED_TRACKS = new Set(['PCM', 'PCB', 'Commerce', 'Custom']);
export const ALLOWED_AVATARS = ['🦉', '⚡', '🛰️', '🧠', '🎯', '🚀', '🛡️', '📘'];
export const ALLOWED_ACCENTS = ['#22D3EE', '#34D399', '#FBBF24', '#F472B6', '#60A5FA'];

export function isValidHexAccent(value) {
  return typeof value === 'string' && /^#[0-9A-Fa-f]{6}$/.test(value.trim());
}

export function normalizeHexAccent(value, fallback = ALLOWED_ACCENTS[0]) {
  return isValidHexAccent(value) ? value.trim().toUpperCase() : fallback;
}

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const ALLOWED_TOP_IMPORT_KEYS = new Set(['schemaVersion', 'exportedAt', 'profile', 'data']);
const ALLOWED_PROFILE_IMPORT_KEYS = new Set(['id', 'nickname', 'avatar', 'accent', 'createdAt']);
const ALLOWED_DATA_IMPORT_KEYS = new Set([
  'schemaVersion',
  'track',
  'trackBannerDismissed',
  'weeklyTargetHours',
  'bossSubject',
  'bossLockedOn',
  'bossLockedWithSingleSubject',
  'exam',
  'dailyFocusGoalMins',
  'sprintTimer',
  'focusForest',
  'entries',
  'unlockedAchievements',
  'raid',
  'lastSeenAt',
  'equippedGear'
]);
const ALLOWED_ENTRY_IMPORT_KEYS = new Set([
  'id',
  'date',
  'subject',
  'topic',
  'minutes',
  'confidence',
  'isSample',
  'createdAt'
]);

export function validateMissionInput(input, todayStr, existingCount = 0, isEdit = false) {
  const errors = {};

  if (!isEdit && existingCount >= MAX_ENTRIES_PER_PROFILE) {
    errors.form = `Entry limit reached (${MAX_ENTRIES_PER_PROFILE}). Export your backup or delete older missions before adding another.`;
  }

  const date = String(input?.date || '').trim();
  if (!date) {
    errors.date = 'Please choose a date.';
  } else if (!isValidDateString(date)) {
    errors.date = 'Please enter a valid date (YYYY-MM-DD).';
  } else if (isFutureDate(date, todayStr)) {
    errors.date = 'Date cannot be in the future.';
  }

  const rawSubject = String(input?.subject || '');
  const isCustom = rawSubject === '__custom__';
  const subjectText = normalizeSubjectWhitespace(isCustom ? input?.customSubject : rawSubject);
  if (!subjectText) {
    errors[isCustom ? 'customSubject' : 'subject'] = 'Please select or enter a subject.';
  } else if (subjectText.length > 30) {
    errors[isCustom ? 'customSubject' : 'subject'] = 'Subject must be 30 characters or fewer.';
  }

  const topic = String(input?.topic || '').trim();
  if (!topic) {
    errors.topic = 'Please enter a topic.';
  } else if (topic.length > 60) {
    errors.topic = 'Topic must be 60 characters or fewer.';
  }

  const rawMinutes = String(input?.minutes ?? '').trim();
  let minutes = NaN;
  if (!rawMinutes) {
    errors.minutes = 'Please enter a valid number.';
  } else if (!/^\d+$/.test(rawMinutes)) {
    errors.minutes = 'Minutes must be a whole number (1 to 600).';
  } else {
    minutes = Number(rawMinutes);
    if (!Number.isSafeInteger(minutes) || minutes < 1 || minutes > 600) {
      errors.minutes = 'Minutes must be between 1 and 600.';
    }
  }

  const confidence = Number(input?.confidence);
  if (!Number.isInteger(confidence) || confidence < 1 || confidence > 5) {
    errors.confidence = 'Please select a confidence rating (1 to 5).';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    cleaned: {
      date,
      subject: subjectText,
      topic,
      minutes,
      confidence
    }
  };
}

export function validateWeeklyTarget(raw, allowEmpty = false) {
  const str = String(raw ?? '').trim();
  if (!str) {
    if (allowEmpty) return { valid: true, value: null, error: '' };
    return { valid: false, value: null, error: 'Enter weekly hours between 0.5 and 100.' };
  }
  if (!/^\d+(\.\d)?$/.test(str)) {
    return { valid: false, value: null, error: 'Use a number from 0.5 to 100 with at most 1 decimal.' };
  }
  const num = Number(str);
  if (!Number.isFinite(num) || num < 0.5 || num > 100) {
    return { valid: false, value: null, error: 'Weekly target must be between 0.5 and 100 hours.' };
  }
  return { valid: true, value: num, error: '' };
}

export function validateDateFilterRange(fromDate, toDate) {
  const from = String(fromDate || '').trim();
  const to = String(toDate || '').trim();
  if (from && !isValidDateString(from)) {
    return { valid: false, error: 'From date is invalid.' };
  }
  if (to && !isValidDateString(to)) {
    return { valid: false, error: 'To date is invalid.' };
  }
  if (from && to && diffDays(to, from) < 0) {
    return { valid: false, error: '"From" date cannot be after "To" date.' };
  }
  return { valid: true, error: '' };
}

export function validateProfileInput(input, existingProfiles = [], editingId = null) {
  const errors = {};
  if (!editingId && existingProfiles.length >= MAX_PROFILES) {
    errors.form = `Maximum ${MAX_PROFILES} profiles allowed in this browser.`;
  }

  const nickname = normalizeSubjectWhitespace(input?.nickname);
  if (!nickname) {
    errors.nickname = 'Please enter a nickname (1 to 20 characters).';
  } else if (nickname.length > 20) {
    errors.nickname = 'Nickname must be 20 characters or fewer.';
  }

  const avatar = ALLOWED_AVATARS.includes(input?.avatar) ? input.avatar : ALLOWED_AVATARS[0];
  const accent = normalizeHexAccent(input?.accent, ALLOWED_ACCENTS[0]);

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    cleaned: { nickname, avatar, accent }
  };
}

export function validateOnboardingInput(input) {
  const errors = {};
  const nickname = normalizeSubjectWhitespace(input?.nickname);
  if (!nickname) {
    errors.nickname = 'Please enter your name (1 to 20 characters).';
  } else if (nickname.length > 20) {
    errors.nickname = 'Name must be 20 characters or fewer.';
  }

  const rawTrack = String(input?.track || 'PCM');
  const track = ALLOWED_TRACKS.has(rawTrack) ? rawTrack : 'PCM';
  const avatar = ALLOWED_AVATARS.includes(input?.avatar) ? input.avatar : ALLOWED_AVATARS[0];

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    cleaned: { nickname, track, avatar }
  };
}

export function validateExamInput(nameRaw, dateRaw, todayStr) {
  const name = normalizeSubjectWhitespace(nameRaw);
  const date = String(dateRaw || '').trim();

  if (!name && !date) {
    return { valid: true, errors: {}, cleaned: null };
  }

  const errors = {};
  if (!name) {
    errors.examName = 'Please enter an exam name (e.g. JEE Main Mock).';
  } else if (name.length > 40) {
    errors.examName = 'Exam name must be 40 characters or fewer.';
  }

  if (!date) {
    errors.examDate = 'Please choose an exam date.';
  } else if (!isValidDateString(date)) {
    errors.examDate = 'Please enter a valid date.';
  } else if (diffDays(date, todayStr) < 0) {
    errors.examDate = 'Exam date must be today or later.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    cleaned: Object.keys(errors).length === 0 ? { name, date } : null
  };
}

export function validateFocusGoal(raw) {
  const str = String(raw ?? '').trim();
  if (!str) {
    return { valid: true, value: null, error: '' };
  }
  if (!/^\d+$/.test(str)) {
    return { valid: false, value: null, error: 'Enter a whole number of minutes (1 to 300).' };
  }
  const num = Number(str);
  if (!Number.isSafeInteger(num) || num < 1 || num > 300) {
    return { valid: false, value: null, error: 'Daily focus goal must be between 1 and 300 minutes.' };
  }
  return { valid: true, value: num, error: '' };
}

function isPlainObject(val) {
  if (!val || typeof val !== 'object' || Array.isArray(val)) return false;
  const proto = Object.getPrototypeOf(val);
  return proto === Object.prototype || proto === null;
}

function hasForbiddenKeysDeep(value, depth = 0) {
  if (depth > 8) return true;
  if (Array.isArray(value)) {
    return value.some((item) => hasForbiddenKeysDeep(item, depth + 1));
  }
  if (value && typeof value === 'object') {
    for (const key of Object.getOwnPropertyNames(value)) {
      if (FORBIDDEN_KEYS.has(key)) return true;
      if (hasForbiddenKeysDeep(value[key], depth + 1)) return true;
    }
  }
  return false;
}

function hasUnexpectedKeys(obj, allowedSet) {
  for (const key of Object.keys(obj)) {
    if (!allowedSet.has(key)) return key;
  }
  return null;
}

export function validateImportJson(rawText, fileSizeBytes, todayStr) {
  if (typeof fileSizeBytes === 'number' && fileSizeBytes > MAX_IMPORT_BYTES) {
    return { valid: false, error: 'Import file exceeds the 1 MB size limit.' };
  }
  if (typeof rawText !== 'string' || !rawText.trim()) {
    return { valid: false, error: 'Import file is empty.' };
  }
  if (new Blob([rawText]).size > MAX_IMPORT_BYTES) {
    return { valid: false, error: 'Import file exceeds the 1 MB size limit.' };
  }

  // Reject raw prototype pollution literals early before parsing.
  if (/"(__proto__|constructor|prototype)"\s*:/.test(rawText)) {
    return { valid: false, error: 'Import rejected: unsafe object keys detected.' };
  }

  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { valid: false, error: 'Invalid JSON file. Could not parse contents.' };
  }

  if (!isPlainObject(parsed) || hasForbiddenKeysDeep(parsed)) {
    return { valid: false, error: 'Invalid backup structure.' };
  }

  const badTopKey = hasUnexpectedKeys(parsed, ALLOWED_TOP_IMPORT_KEYS);
  if (badTopKey) {
    return { valid: false, error: `Unexpected field "${badTopKey}" in backup file.` };
  }

  if (parsed.schemaVersion !== 1 || !isPlainObject(parsed.data)) {
    return { valid: false, error: 'Backup file must contain schemaVersion 1 and a valid data object.' };
  }

  if (parsed.profile !== undefined) {
    if (!isPlainObject(parsed.profile)) {
      return { valid: false, error: 'Invalid profile metadata in backup.' };
    }
    const badProfKey = hasUnexpectedKeys(parsed.profile, ALLOWED_PROFILE_IMPORT_KEYS);
    if (badProfKey) {
      return { valid: false, error: `Unexpected profile field "${badProfKey}".` };
    }
  }

  const data = parsed.data;
  const badDataKey = hasUnexpectedKeys(data, ALLOWED_DATA_IMPORT_KEYS);
  if (badDataKey) {
    return { valid: false, error: `Unexpected data field "${badDataKey}".` };
  }

  if (!Array.isArray(data.entries)) {
    return { valid: false, error: 'Backup must include an entries array.' };
  }
  if (data.entries.length > MAX_ENTRIES_PER_PROFILE) {
    return {
      valid: false,
      error: `Import rejected: ${data.entries.length} entries exceeds the ${MAX_ENTRIES_PER_PROFILE}-entry limit.`
    };
  }

  const track = data.track || 'PCM';
  if (!ALLOWED_TRACKS.has(track)) {
    return { valid: false, error: 'Invalid track in backup file.' };
  }

  const targetRes = validateWeeklyTarget(data.weeklyTargetHours ?? '', true);
  if (!targetRes.valid) {
    return { valid: false, error: `Invalid weekly target in backup: ${targetRes.error}` };
  }

  let cleanedExam = null;
  if (data.exam !== null && data.exam !== undefined) {
    if (!isPlainObject(data.exam)) {
      return { valid: false, error: 'Invalid exam object in backup.' };
    }
    const examKeys = new Set(['name', 'date']);
    const badExamKey = hasUnexpectedKeys(data.exam, examKeys);
    if (badExamKey) {
      return { valid: false, error: `Unexpected exam field "${badExamKey}".` };
    }
    const name = normalizeSubjectWhitespace(data.exam.name);
    const date = String(data.exam.date || '').trim();
    if (!name || name.length > 40 || !isValidDateString(date)) {
      return { valid: false, error: 'Invalid exam name or date in backup.' };
    }
    cleanedExam = { name, date };
  }

  let cleanedFocusGoal = null;
  if (data.dailyFocusGoalMins !== null && data.dailyFocusGoalMins !== undefined) {
    if (!Number.isInteger(data.dailyFocusGoalMins) || data.dailyFocusGoalMins < 1 || data.dailyFocusGoalMins > 300) {
      return { valid: false, error: 'Invalid dailyFocusGoalMins in backup.' };
    }
    cleanedFocusGoal = data.dailyFocusGoalMins;
  }

  const cleanedEntries = [];
  for (let i = 0; i < data.entries.length; i += 1) {
    const item = data.entries[i];
    if (!isPlainObject(item)) {
      return { valid: false, error: `Entry #${i + 1} is not a valid object.` };
    }
    const badEntryKey = hasUnexpectedKeys(item, ALLOWED_ENTRY_IMPORT_KEYS);
    if (badEntryKey) {
      return { valid: false, error: `Entry #${i + 1} has unexpected field "${badEntryKey}".` };
    }
    const check = validateMissionInput(
      {
        date: item.date,
        subject: item.subject,
        topic: item.topic,
        minutes: item.minutes,
        confidence: item.confidence
      },
      todayStr,
      i,
      true
    );
    if (!check.valid) {
      const firstErr = Object.values(check.errors)[0];
      return { valid: false, error: `Entry #${i + 1}: ${firstErr}` };
    }
    cleanedEntries.push({
      id: typeof item.id === 'string' && item.id.trim() ? item.id.trim().slice(0, 64) : `imp-${i}`,
      date: check.cleaned.date,
      subject: check.cleaned.subject,
      topic: check.cleaned.topic,
      minutes: check.cleaned.minutes,
      confidence: check.cleaned.confidence,
      isSample: Boolean(item.isSample),
      createdAt: Number.isFinite(Number(item.createdAt)) ? Number(item.createdAt) : Date.now() - i
    });
  }

  return {
    valid: true,
    data: {
      schemaVersion: 1,
      track,
      trackBannerDismissed: Boolean(data.trackBannerDismissed),
      weeklyTargetHours: targetRes.value,
      bossSubject: typeof data.bossSubject === 'string' ? data.bossSubject : null,
      bossLockedOn: isValidDateString(data.bossLockedOn) ? data.bossLockedOn : null,
      bossLockedWithSingleSubject: Boolean(data.bossLockedWithSingleSubject),
      exam: cleanedExam,
      dailyFocusGoalMins: cleanedFocusGoal,
      entries: cleanedEntries,
      unlockedAchievements: Array.isArray(data.unlockedAchievements)
        ? data.unlockedAchievements.filter((a) => typeof a === 'string').slice(0, 20)
        : [],
      raid: sanitizeRaidState(data.raid),
      focusForest: sanitizeFocusForest(data.focusForest),
      equippedGear: typeof data.equippedGear === 'string' && data.equippedGear ? data.equippedGear.slice(0, 32) : null
    }
  };
}
