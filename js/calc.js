// Pure calculation and RPG rules engine for RAIDMODE.
// No DOM access, no localStorage access, no side effects.

import { addDays, diffDays, formatMinutes, isInRollingWeek } from './dates.js';

export const BOSS_MAX_HP = 300;
export const AWAY_POPUP_THRESHOLD_MS = 3 * 60 * 60 * 1000;

export const TRACK_SUBJECTS = {
  PCM: ['Mathematics', 'Physics', 'Chemistry', 'English', 'Computer Science', 'Other'],
  PCB: ['Physics', 'Chemistry', 'Biology', 'English', 'Computer Science', 'Other'],
  Commerce: ['Accountancy', 'Business Studies', 'Economics', 'Mathematics', 'English', 'Computer Science', 'Other'],
  Custom: ['Mathematics', 'Physics', 'Chemistry', 'English', 'Computer Science', 'Other']
};

export const TOPIC_SUGGESTIONS = {
  Mathematics: ['Calculus — Integration', 'Vectors & 3D Geometry', 'Matrices & Determinants', 'Probability PYQs'],
  Physics: ['Electrostatics & Gauss Law', 'Rotational Dynamics', 'Current Electricity', 'Ray Optics'],
  Chemistry: ['Chemical Bonding', 'Electrochemistry', 'Aldehydes & Ketones', 'Thermodynamics'],
  Biology: ['Human Physiology', 'Genetics & Inheritance', 'Cell Cycle & Division', 'Ecology PYQs'],
  Accountancy: ['Partnership Accounting', 'Company Accounts', 'Cash Flow Statement', 'Ratio Analysis'],
  'Business Studies': ['Marketing Management', 'Financial Markets', 'Principles of Management', 'Directing & Controlling'],
  Economics: ['National Income', 'Money & Banking', 'Indian Economic Dev', 'Demand & Elasticity'],
  English: ['Reading Comprehension', 'Writing Skills', 'Literature Revision', 'Grammar Drill'],
  'Computer Science': ['SQL Queries', 'Python Stacks & Queues', 'Networking Concepts', 'File Handling'],
  Other: ['Mock Paper Review', 'Formula Sheet Revision', 'Error Log Practice']
};

export function normalizeSubjectWhitespace(raw) {
  return String(raw || '').trim().replace(/\s+/g, ' ');
}

// Normalizes subject name on save: trim, collapse spaces, and preserve first-seen spelling case-insensitively.
export function normalizeSubjectName(raw, existingSubjects = []) {
  const collapsed = normalizeSubjectWhitespace(raw);
  if (!collapsed) return '';
  const lower = collapsed.toLowerCase();
  for (const candidate of existingSubjects) {
    const cleanCandidate = normalizeSubjectWhitespace(candidate);
    if (cleanCandidate && cleanCandidate.toLowerCase() === lower) {
      return cleanCandidate;
    }
  }
  return collapsed;
}

export function sortEntriesStable(entries) {
  return [...(entries || [])].sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    const ca = Number(a.createdAt || 0);
    const cb = Number(b.createdAt || 0);
    if (ca !== cb) return cb - ca;
    return String(b.id || '').localeCompare(String(a.id || ''));
  });
}

export function minutesThisWeek(entries, todayStr) {
  let total = 0;
  for (const entry of entries || []) {
    if (isInRollingWeek(entry.date, todayStr)) {
      total += Number(entry.minutes) || 0;
    }
  }
  return total;
}

export function minutesToday(entries, todayStr) {
  let total = 0;
  for (const entry of entries || []) {
    if (entry.date === todayStr) {
      total += Number(entry.minutes) || 0;
    }
  }
  return total;
}

export function perSubjectThisWeek(entries, todayStr) {
  const map = new Map();
  for (const entry of entries || []) {
    if (!isInRollingWeek(entry.date, todayStr)) continue;
    const subj = entry.subject;
    map.set(subj, (map.get(subj) || 0) + (Number(entry.minutes) || 0));
  }
  return Array.from(map.entries())
    .map(([subject, minutes]) => ({ subject, minutes, hours: minutes / 60 }))
    .sort((a, b) => b.minutes - a.minutes || a.subject.localeCompare(b.subject));
}

export function perSubjectAllTime(entries) {
  const map = new Map();
  for (const entry of entries || []) {
    const subj = entry.subject;
    const existing = map.get(subj) || {
      subject: subj,
      minutes: 0,
      count: 0,
      confidenceSum: 0,
      lastDate: ''
    };
    existing.minutes += Number(entry.minutes) || 0;
    existing.count += 1;
    existing.confidenceSum += Number(entry.confidence) || 0;
    if (!existing.lastDate || entry.date > existing.lastDate) {
      existing.lastDate = entry.date;
    }
    map.set(subj, existing);
  }
  return map;
}

// Weakest subject = lowest average confidence among entries in this week;
// if none this week, falls back to all entries (isAllTimeFallback = true).
// Tie-break: fewer total minutes in that scope, then alphabetical.
export function weakestSubject(entries, todayStr) {
  if (!entries || entries.length === 0) return null;

  const weekEntries = entries.filter((e) => isInRollingWeek(e.date, todayStr));
  const isAllTimeFallback = weekEntries.length === 0;
  const scope = isAllTimeFallback ? entries : weekEntries;

  const stats = new Map();
  for (const entry of scope) {
    const cur = stats.get(entry.subject) || {
      subject: entry.subject,
      sumConf: 0,
      count: 0,
      minutes: 0
    };
    cur.sumConf += Number(entry.confidence) || 0;
    cur.count += 1;
    cur.minutes += Number(entry.minutes) || 0;
    stats.set(entry.subject, cur);
  }

  const list = Array.from(stats.values()).map((item) => ({
    subject: item.subject,
    avgConfidence: item.sumConf / item.count,
    minutes: item.minutes,
    count: item.count,
    isAllTimeFallback
  }));

  list.sort((a, b) => {
    if (Math.abs(a.avgConfidence - b.avgConfidence) > 1e-9) {
      return a.avgConfidence - b.avgConfidence;
    }
    if (a.minutes !== b.minutes) return a.minutes - b.minutes;
    return a.subject.localeCompare(b.subject);
  });

  return list[0] || null;
}

export function lastSessionDays(entries, subject, todayStr) {
  let latest = '';
  for (const entry of entries || []) {
    if (entry.subject === subject && (!latest || entry.date > latest)) {
      latest = entry.date;
    }
  }
  if (!latest) return null;
  const days = diffDays(todayStr, latest);
  return Number.isNaN(days) ? null : Math.max(0, days);
}

export function skillStatus(daysSinceLast) {
  if (daysSinceLast === null || daysSinceLast === undefined) {
    return { label: 'New', tier: 'fresh', days: 0 };
  }
  if (daysSinceLast <= 2) {
    return { label: 'Fresh', tier: 'fresh', days: daysSinceLast };
  }
  if (daysSinceLast <= 5) {
    return { label: 'Fading', tier: 'fading', days: daysSinceLast };
  }
  return { label: 'Rusty', tier: 'rusty', days: daysSinceLast };
}

export function xpToLevel(xp) {
  const safeXp = Math.max(0, Math.floor(Number(xp) || 0));
  const level = Math.floor(Math.sqrt(safeXp / 20)) + 1;
  const currentFloorXp = 20 * (level - 1) * (level - 1);
  const nextLevelXp = 20 * level * level;
  const span = Math.max(1, nextLevelXp - currentFloorXp);
  const xpIntoLevel = safeXp - currentFloorXp;
  const xpToNext = Math.max(0, nextLevelXp - safeXp);
  const progressPct = Math.min(100, Math.floor((xpIntoLevel / span) * 100));
  return {
    xp: safeXp,
    level,
    currentFloorXp,
    nextLevelXp,
    xpIntoLevel,
    xpToNext,
    progressPct
  };
}

export function rankTitle(level) {
  if (level <= 2) return 'Recruit';
  if (level <= 4) return 'Cadet';
  if (level <= 7) return 'Specialist';
  if (level <= 11) return 'Elite';
  return 'Legend';
}

export function classTitle(entries, subjectXPMap) {
  if (!entries || entries.length < 3) return 'Rookie';
  let totalXp = 0;
  let topSubject = '';
  let topXp = -1;
  for (const [subject, xp] of subjectXPMap.entries()) {
    totalXp += xp;
    if (xp > topXp) {
      topXp = xp;
      topSubject = subject;
    }
  }
  if (totalXp <= 0) return 'Rookie';
  const share = topXp / totalXp;
  if (share > 0.4) return `${topSubject} Specialist`;
  if (share < 0.3) return 'All-Rounder';
  return 'Operator';
}

// Goal maths in integer minutes.
export function computeGoalProgress(weeklyMinutes, weeklyTargetHours) {
  if (weeklyTargetHours === null || weeklyTargetHours === undefined || weeklyTargetHours === '') {
    return {
      hasTarget: false,
      targetHours: null,
      targetMinutes: 0,
      weeklyMinutes,
      percent: 0,
      barPercent: 0,
      reached: false,
      shortMinutes: 0
    };
  }
  const targetHours = Number(weeklyTargetHours);
  if (!Number.isFinite(targetHours) || targetHours <= 0) {
    return {
      hasTarget: false,
      targetHours: null,
      targetMinutes: 0,
      weeklyMinutes,
      percent: 0,
      barPercent: 0,
      reached: false,
      shortMinutes: 0
    };
  }
  const targetMinutes = Math.round(targetHours * 60);
  const percent = targetMinutes > 0 ? Math.floor((weeklyMinutes / targetMinutes) * 100) : 0;
  const barPercent = Math.min(100, Math.max(0, percent));
  const reached = weeklyMinutes >= targetMinutes;
  const shortMinutes = Math.max(0, targetMinutes - weeklyMinutes);
  return {
    hasTarget: true,
    targetHours,
    targetMinutes,
    weeklyMinutes,
    percent,
    barPercent,
    reached,
    shortMinutes
  };
}

// Resolves and updates locked weekly boss rules:
// - If no entries exist, clear boss lock.
// - If no valid lock exists (missing, >= 7 days old, or locked subject has 0 entries), lock weakestSubject immediately.
// - If lock was created when only 1 subject existed and now >= 2 subjects exist, re-evaluate once.
export function resolveBossLock(profileData, todayStr) {
  const entries = profileData?.entries || [];
  if (entries.length === 0) {
    return {
      bossSubject: null,
      bossLockedOn: null,
      bossLockedWithSingleSubject: false
    };
  }

  const subjectsPresent = new Set(entries.map((e) => e.subject));
  const curSubject = profileData.bossSubject || null;
  const curLockedOn = profileData.bossLockedOn || null;
  const wasSingle = Boolean(profileData.bossLockedWithSingleSubject);

  const lockAge = curLockedOn ? diffDays(todayStr, curLockedOn) : NaN;
  const hasCurSubjectEntries = curSubject ? subjectsPresent.has(curSubject) : false;
  const lockExpired = !curLockedOn || Number.isNaN(lockAge) || lockAge < 0 || lockAge >= 7;
  const shouldUpgradeSingle = wasSingle && subjectsPresent.size >= 2;

  if (!curSubject || !hasCurSubjectEntries || lockExpired || shouldUpgradeSingle) {
    const weakest = weakestSubject(entries, todayStr);
    return {
      bossSubject: weakest ? weakest.subject : null,
      bossLockedOn: weakest ? todayStr : null,
      bossLockedWithSingleSubject: subjectsPresent.size === 1
    };
  }

  return {
    bossSubject: curSubject,
    bossLockedOn: curLockedOn,
    bossLockedWithSingleSubject: wasSingle
  };
}

export function bossHP(entries, bossSubject, todayStr) {
  if (!bossSubject) {
    return {
      subject: null,
      maxHP: BOSS_MAX_HP,
      hp: BOSS_MAX_HP,
      dealtMinutes: 0,
      defeated: false
    };
  }
  let dealt = 0;
  for (const entry of entries || []) {
    if (entry.subject === bossSubject && isInRollingWeek(entry.date, todayStr)) {
      dealt += Number(entry.minutes) || 0;
    }
  }
  const hp = Math.max(0, BOSS_MAX_HP - dealt);
  return {
    subject: bossSubject,
    maxHP: BOSS_MAX_HP,
    hp,
    dealtMinutes: dealt,
    defeated: hp === 0
  };
}

export function getFadingSubjects(entries, todayStr) {
  const bySubject = perSubjectAllTime(entries);
  const fading = [];
  for (const [subject, info] of bySubject.entries()) {
    const days = diffDays(todayStr, info.lastDate);
    if (!Number.isNaN(days) && days >= 3) {
      fading.push({
        subject,
        days,
        status: skillStatus(days)
      });
    }
  }
  fading.sort((a, b) => b.days - a.days || a.subject.localeCompare(b.subject));
  return fading;
}

export function dailyQuests(entries, bossSubject, todayStr) {
  const todayEntries = (entries || []).filter((e) => e.date === todayStr);
  const todayTotalMins = todayEntries.reduce((acc, e) => acc + (Number(e.minutes) || 0), 0);

  // Quest 1: Study boss subject for 30 minutes
  const targetSkill = bossSubject || weakestSubject(entries, todayStr)?.subject || null;
  const bossTodayMins = targetSkill
    ? todayEntries
        .filter((e) => e.subject === targetSkill)
        .reduce((acc, e) => acc + (Number(e.minutes) || 0), 0)
    : 0;
  const q1Progress = Math.min(30, bossTodayMins);
  const q1 = {
    id: 'quest-boss',
    title: targetSkill
      ? `Study ${targetSkill} for 30 minutes`
      : 'Study your weakest skill for 30 minutes',
    progress: q1Progress,
    target: 30,
    unit: 'min',
    done: Boolean(targetSkill) && bossTodayMins >= 30
  };

  // Quest 2: Revive a fading or rusty skill (if one exists yesterday/earlier, or logged today after being 3+ days old)
  // Note: If a skill was fading (3+ days old before today) and logged today, count it as revived today.
  const priorEntries = (entries || []).filter((e) => e.date < todayStr);
  const priorFading = getFadingSubjects(priorEntries, todayStr);
  let q2;
  if (priorFading.length > 0) {
    const todaySubjects = new Set(todayEntries.map((e) => e.subject));
    const revived = priorFading.find((f) => todaySubjects.has(f.subject));
    q2 = {
      id: 'quest-revive',
      title: `Revive a fading or rusty skill (${priorFading[0].subject})`,
      progress: revived ? 1 : 0,
      target: 1,
      unit: 'done',
      done: Boolean(revived)
    };
  } else {
    q2 = {
      id: 'quest-any',
      title: 'Log any mission today',
      progress: todayEntries.length > 0 ? 1 : 0,
      target: 1,
      unit: 'mission',
      done: todayEntries.length > 0
    };
  }

  // Quest 3: Reach 60 minutes today
  const q3 = {
    id: 'quest-60',
    title: 'Reach 60 minutes today',
    progress: Math.min(60, todayTotalMins),
    target: 60,
    unit: 'min',
    done: todayTotalMins >= 60
  };

  return [q1, q2, q3];
}

// Streak: consecutive days with >= 1 mission, ending today or yesterday.
export function streak(entries, todayStr) {
  if (!entries || entries.length === 0) return 0;
  const activeDates = new Set(entries.map((e) => e.date));
  let cursor = activeDates.has(todayStr) ? todayStr : addDays(todayStr, -1);
  if (!cursor || !activeDates.has(cursor)) return 0;

  let count = 0;
  while (cursor && activeDates.has(cursor)) {
    count += 1;
    cursor = addDays(cursor, -1);
  }
  return count;
}

export function achievements(entries, profileData, todayStr) {
  const list = entries || [];
  const weekMins = minutesThisWeek(list, todayStr);
  const goal = computeGoalProgress(weekMins, profileData?.weeklyTargetHours);
  const lock = resolveBossLock(profileData, todayStr);
  const boss = bossHP(list, lock.bossSubject, todayStr);
  const curStreak = streak(list, todayStr);

  const bySubject = perSubjectAllTime(list);
  let hasLevel5Skill = false;
  for (const info of bySubject.values()) {
    if (xpToLevel(info.minutes).level >= 5) {
      hasLevel5Skill = true;
      break;
    }
  }

  const persisted = new Set(profileData?.unlockedAchievements || []);

  const defs = [
    {
      id: 'first-mission',
      title: 'First Mission',
      desc: 'Log your first study mission.',
      icon: '🚀',
      earnedNow: list.length >= 1
    },
    {
      id: 'streak-3',
      title: '3-Day Streak',
      desc: 'Log missions on 3 consecutive days.',
      icon: '🔥',
      earnedNow: curStreak >= 3
    },
    {
      id: 'week-5h',
      title: '5 Hours in a Week',
      desc: 'Log at least 300 minutes in the last 7 days.',
      icon: '⏱',
      earnedNow: weekMins >= 300
    },
    {
      id: 'target-reached',
      title: 'Weekly Target Reached',
      desc: 'Meet or exceed your weekly study goal.',
      icon: '🎯',
      earnedNow: goal.hasTarget && goal.reached
    },
    {
      id: 'boss-defeated',
      title: 'Boss Defeated',
      desc: "Drain the weekly boss's 300 HP to zero.",
      icon: '⚔',
      earnedNow: Boolean(boss.subject) && boss.defeated
    },
    {
      id: 'level-5-skill',
      title: 'Level 5 Skill',
      desc: 'Reach Level 5 (320 XP) in any subject.',
      icon: '★',
      earnedNow: hasLevel5Skill
    },
    {
      id: 'first-raid-win',
      title: 'First Raid Win',
      desc: 'Defeat a boss in the Boss Raid arena.',
      icon: '⚡',
      earnedNow: Number(profileData?.raid?.wins || 0) >= 1
    },
    {
      id: 'flawless-raid',
      title: 'Flawless Raid',
      desc: 'Win a daily Boss Raid with all hearts intact (Gold Trophy).',
      icon: '🏆',
      earnedNow: Number(profileData?.raid?.trophies?.gold || 0) >= 1
    }
  ];

  return defs.map((d) => ({
    ...d,
    unlocked: d.earnedNow || persisted.has(d.id)
  }));
}

export function smartAlerts(entries, profileData, todayStr) {
  const alerts = [];
  const list = entries || [];
  const weekMins = minutesThisWeek(list, todayStr);
  const goal = computeGoalProgress(weekMins, profileData?.weeklyTargetHours);

  // c) No mission logged today yet
  const loggedToday = list.some((e) => e.date === todayStr);
  if (!loggedToday) {
    alerts.push({
      id: 'alert-today',
      kind: 'today',
      severity: 'info',
      icon: '🕒',
      text: 'No mission logged today yet.'
    });
  }

  // b) Weekly target alert
  if (!goal.hasTarget) {
    alerts.push({
      id: 'alert-target-unset',
      kind: 'target-unset',
      severity: 'warn',
      icon: '🎯',
      text: 'Set a weekly target to track your progress.'
    });
  } else if (goal.reached) {
    alerts.push({
      id: 'alert-target-reached',
      kind: 'target-reached',
      severity: 'success',
      icon: '✓',
      text: `Weekly target reached! ${formatMinutes(weekMins)} logged (${goal.percent}%).`
    });
  } else {
    alerts.push({
      id: 'alert-target-short',
      kind: 'target-short',
      severity: 'warn',
      icon: '⚑',
      text: `You're ${formatMinutes(goal.shortMinutes)} short of this week's target.`
    });
  }

  // a) Skill decay (3+ days without practice; stronger rusty styling at 6+)
  const fading = getFadingSubjects(list, todayStr);
  for (const item of fading) {
    alerts.push({
      id: `alert-decay-${item.subject}`,
      kind: 'decay',
      subject: item.subject,
      days: item.days,
      severity: item.days >= 6 ? 'rusty' : 'warn',
      icon: item.days >= 6 ? '⚠' : '⏳',
      text: `${item.subject} is fading: ${item.days} days without practice. Time to revise!`
    });
  }

  return alerts;
}

// Radar axes: up to 8 axes (top 7 by total XP + "Other").
export function radarSubjects(entries, todayStr) {
  const bySubject = perSubjectAllTime(entries);
  const items = Array.from(bySubject.values()).map((info) => {
    const days = diffDays(todayStr, info.lastDate);
    return {
      subject: info.subject,
      xp: info.minutes,
      levelInfo: xpToLevel(info.minutes),
      status: skillStatus(days)
    };
  });

  items.sort((a, b) => b.xp - a.xp || a.subject.localeCompare(b.subject));
  if (items.length <= 8) return items;

  const top7 = items.slice(0, 7);
  const rest = items.slice(7);
  const otherXp = rest.reduce((acc, item) => acc + item.xp, 0);
  const otherDimmed = rest.every((item) => item.status.tier !== 'fresh');
  top7.push({
    subject: 'Other',
    xp: otherXp,
    levelInfo: xpToLevel(otherXp),
    status: otherDimmed ? { label: 'Fading', tier: 'fading', days: 3 } : { label: 'Fresh', tier: 'fresh', days: 0 }
  });
  return top7;
}

export function examCountdown(exam, todayStr) {
  if (!exam || !exam.date) return null;
  const daysLeft = diffDays(exam.date, todayStr);
  if (Number.isNaN(daysLeft) || daysLeft < 0) return null;
  return {
    name: exam.name || 'Target Exam',
    date: exam.date,
    daysLeft
  };
}

// Deterministic sample dataset matching Addendum 2b item 17 / item 13 relative to todayStr.
export function buildSampleEntries(todayStr, makeId) {
  const now = Date.now();
  const rows = [
    {
      date: todayStr,
      subject: 'Physics',
      topic: 'Sample: Rotational Dynamics — Torque & Equilibrium',
      minutes: 45,
      confidence: 3,
      createdAt: now - 1000
    },
    {
      date: addDays(todayStr, -1),
      subject: 'Mathematics',
      topic: 'Sample: Definite Integration — Properties & Area',
      minutes: 60,
      confidence: 4,
      createdAt: now - 2000
    },
    {
      date: addDays(todayStr, -4),
      subject: 'Chemistry',
      topic: 'Sample: Chemical Bonding — VSEPR & Hybridization',
      minutes: 30,
      confidence: 2,
      createdAt: now - 3000
    },
    {
      date: addDays(todayStr, -6),
      subject: 'Physics',
      topic: 'Sample: Electrostatics — Gauss Law Practice',
      minutes: 40,
      confidence: 3,
      createdAt: now - 4000
    },
    {
      date: addDays(todayStr, -7),
      subject: 'Mathematics',
      topic: 'Sample: Limits & Continuity — Indeterminate Forms',
      minutes: 90,
      confidence: 5,
      createdAt: now - 5000
    }
  ];

  return rows.map((row, idx) => ({
    id: makeId ? makeId() : `sample-${idx}-${now}`,
    date: row.date,
    subject: row.subject,
    topic: row.topic,
    minutes: row.minutes,
    confidence: row.confidence,
    isSample: true,
    createdAt: row.createdAt
  }));
}

export function computeWelcomeBackSummary(profileData, todayStr, nowMs) {
  const entries = profileData?.entries || [];
  if (entries.length === 0) return null;

  const lastSeen = Number(profileData?.lastSeenAt || 0);
  if (!lastSeen || nowMs - lastSeen < AWAY_POPUP_THRESHOLD_MS) {
    return null;
  }

  return buildReturnBriefing(profileData, todayStr, nowMs);
}

export function buildReturnBriefing(profileData, todayStr, nowMs) {
  const entries = profileData?.entries || [];
  const items = [];

  const exam = examCountdown(profileData?.exam, todayStr);
  const weak = weakestSubject(entries, todayStr);
  if (exam) {
    if (exam.daysLeft === 0) {
      items.push(`${exam.name} is today. Stay sharp with a short review.`);
    } else if (exam.daysLeft === 1) {
      items.push(`${exam.name} is tomorrow${weak ? ` — focus on ${weak.subject}` : ''}.`);
    } else {
      items.push(`${exam.name} is in ${exam.daysLeft} days${weak && exam.daysLeft <= 30 ? ` — focus on ${weak.subject}` : ''}.`);
    }
  }

  const focusGoal = Number(profileData?.dailyFocusGoalMins || 0);
  const completedToday =
    profileData?.sprintTimer?.completedTodayDate === todayStr
      ? Number(profileData?.sprintTimer?.completedTodayMins || 0)
      : 0;
  if (focusGoal > 0) {
    const remaining = Math.max(0, focusGoal - completedToday);
    if (remaining > 0) {
      items.push(`You have a ${focusGoal}-minute focus timer goal today (${remaining}m remaining).`);
    } else {
      items.push(`Daily focus timer goal complete (${completedToday}m / ${focusGoal}m).`);
    }
  }

  const timer = profileData?.sprintTimer;
  if (timer && timer.status === 'running' && Number(timer.endAt) <= nowMs) {
    items.push(`Your ${timer.durationMins}-minute focus sprint finished while you were away — ready to log as a mission.`);
  }

  const fading = getFadingSubjects(entries, todayStr);
  if (fading.length > 0) {
    items.push(`${fading[0].subject} has gone ${fading[0].days} days without practice.`);
  }

  const curStreak = streak(entries, todayStr);
  if (curStreak > 0 && !entries.some((e) => e.date === todayStr)) {
    items.push(`Your ${curStreak}-day streak is active — log a mission today to extend it.`);
  }

  if (items.length === 0) {
    items.push(`Welcome back! Ready to log your next study sprint.`);
  }

  return {
    items,
    hasFocusGoal: focusGoal > 0,
    focusGoalMins: focusGoal || 25
  };
}

// Per-subject visual accent palette (paired with icons and text labels).
const SUBJECT_ACCENT_PALETTE = [
  { color: '#22D3EE', icon: '⚛' },
  { color: '#F472B6', icon: '⚗' },
  { color: '#FBBF24', icon: '∑' },
  { color: '#34D399', icon: '🧬' },
  { color: '#60A5FA', icon: '📘' },
  { color: '#A78BFA', icon: '⌘' }
];

const KNOWN_SUBJECT_ACCENTS = {
  physics: { color: '#22D3EE', icon: '⚛' },
  chemistry: { color: '#F472B6', icon: '⚗' },
  mathematics: { color: '#FBBF24', icon: '∑' },
  biology: { color: '#34D399', icon: '🧬' },
  english: { color: '#60A5FA', icon: '📘' },
  'computer science': { color: '#A78BFA', icon: '⌘' },
  accountancy: { color: '#FBBF24', icon: '📊' },
  'business studies': { color: '#22D3EE', icon: '◈' },
  economics: { color: '#34D399', icon: '📈' }
};

export function subjectAccent(subject) {
  const clean = normalizeSubjectWhitespace(subject).toLowerCase();
  if (KNOWN_SUBJECT_ACCENTS[clean]) return KNOWN_SUBJECT_ACCENTS[clean];
  let hash = 0;
  for (let i = 0; i < clean.length; i += 1) {
    hash = (hash * 31 + clean.charCodeAt(i)) >>> 0;
  }
  return SUBJECT_ACCENT_PALETTE[hash % SUBJECT_ACCENT_PALETTE.length];
}

// Boss Raid pure state, quest unlock, trophy tier, and zero-study-mutation outcome helpers.
export function createDefaultRaidState() {
  return {
    wins: 0,
    bestScore: 0,
    trophies: { bronze: 0, silver: 0, gold: 0 },
    lastRaidDate: null,
    lastResult: null
  };
}

export function sanitizeRaidState(raw) {
  const base = createDefaultRaidState();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;

  const clampInt = (val, max = 1_000_000_000) => {
    const n = Math.floor(Number(val));
    return Number.isFinite(n) && n >= 0 ? Math.min(max, n) : 0;
  };

  const trophiesObj = raw.trophies && typeof raw.trophies === 'object' && !Array.isArray(raw.trophies) ? raw.trophies : {};
  const lastDate = typeof raw.lastRaidDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.lastRaidDate)
    ? raw.lastRaidDate
    : null;

  let lastResult = null;
  if (raw.lastResult && typeof raw.lastResult === 'object' && !Array.isArray(raw.lastResult)) {
    const tier = ['gold', 'silver', 'bronze', 'loss'].includes(raw.lastResult.tier) ? raw.lastResult.tier : 'loss';
    const resDate = typeof raw.lastResult.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.lastResult.date)
      ? raw.lastResult.date
      : lastDate;
    lastResult = {
      date: resDate,
      tier,
      score: clampInt(raw.lastResult.score),
      bossSubject: typeof raw.lastResult.bossSubject === 'string'
        ? normalizeSubjectWhitespace(raw.lastResult.bossSubject).slice(0, 30)
        : 'Syllabus',
      heartsLeft: clampInt(raw.lastResult.heartsLeft, 10),
      hpRemainingPct: clampInt(raw.lastResult.hpRemainingPct, 100)
    };
  }

  return {
    wins: clampInt(raw.wins),
    bestScore: clampInt(raw.bestScore),
    trophies: {
      bronze: clampInt(trophiesObj.bronze),
      silver: clampInt(trophiesObj.silver),
      gold: clampInt(trophiesObj.gold)
    },
    lastRaidDate: lastDate,
    lastResult
  };
}

export function isRaidQuestUnlocked(quests1to3, bossSubject) {
  if (!bossSubject) return false;
  return Array.isArray(quests1to3) && quests1to3.length >= 3 && quests1to3.every((q) => Boolean(q.done));
}

export function bossRaidQuest(quests1to3, bossSubject, profileData, todayStr) {
  const raid = sanitizeRaidState(profileData?.raid);
  const unlocked = isRaidQuestUnlocked(quests1to3, bossSubject);
  const completedToday = raid.lastRaidDate === todayStr && raid.lastResult?.date === todayStr;
  const labelSubject = bossSubject || 'weekly boss';

  let bestTodayText = '';
  if (completedToday && raid.lastResult) {
    const tierText =
      raid.lastResult.tier === 'loss'
        ? 'Attempted'
        : `${raid.lastResult.tier[0].toUpperCase()}${raid.lastResult.tier.slice(1)} Trophy`;
    bestTodayText = `${tierText} · ${raid.lastResult.score} pts`;
  }

  return {
    id: 'quest-boss-raid',
    title: `Boss Raid: defeat ${labelSubject} in the arena`,
    unlocked,
    completedToday,
    bestTodayText
  };
}

export function evaluateRaidTier({ won, timeLeftSec, heartsLeft, maxHearts, bossHp, bossMaxHp }) {
  const hpPct = bossMaxHp > 0 ? Math.max(0, Math.min(100, Math.round((bossHp / bossMaxHp) * 100))) : 100;
  if (won) {
    if (timeLeftSec <= 5) return { tier: 'bronze', won: true, hpRemainingPct: 0 };
    if (heartsLeft >= maxHearts) return { tier: 'gold', won: true, hpRemainingPct: 0 };
    return { tier: 'silver', won: true, hpRemainingPct: 0 };
  }
  if (bossMaxHp > 0 && bossHp / bossMaxHp < 0.25) {
    return { tier: 'bronze', won: false, hpRemainingPct: hpPct };
  }
  return { tier: 'loss', won: false, hpRemainingPct: hpPct };
}

// Applies raid outcome purely to the separate raid object. Never mutates study entries/XP/levels/streak/bossHP.
export function applyRaidOutcome(currentRaid, outcome, todayStr, isPractice = false) {
  const prev = sanitizeRaidState(currentRaid);
  const score = Math.max(0, Math.floor(Number(outcome?.score) || 0));
  const heartsLeft = Math.max(0, Math.floor(Number(outcome?.heartsLeft) || 0));
  const maxHearts = Math.max(1, Math.floor(Number(outcome?.maxHearts) || 3));
  const bossHp = Math.max(0, Number(outcome?.bossHp) || 0);
  const bossMaxHp = Math.max(1, Number(outcome?.bossMaxHp) || 1000);
  const timeLeftSec = Math.max(0, Number(outcome?.timeLeftSec) || 0);
  const won = Boolean(outcome?.won);
  const bossSubject = normalizeSubjectWhitespace(outcome?.bossSubject || 'Syllabus') || 'Syllabus';

  const evalRes = evaluateRaidTier({ won, timeLeftSec, heartsLeft, maxHearts, bossHp, bossMaxHp });
  const alreadyClaimedToday = prev.lastRaidDate === todayStr;

  if (isPractice || alreadyClaimedToday) {
    return {
      nextRaid: prev,
      trophyAwarded: null,
      tier: evalRes.tier,
      won: evalRes.won,
      hpRemainingPct: evalRes.hpRemainingPct,
      isPracticeRun: true,
      alreadyClaimedToday
    };
  }

  const nextTrophies = { ...prev.trophies };
  let trophyAwarded = null;
  if (evalRes.tier === 'gold' || evalRes.tier === 'silver' || evalRes.tier === 'bronze') {
    nextTrophies[evalRes.tier] += 1;
    trophyAwarded = evalRes.tier;
  }

  const nextRaid = {
    wins: prev.wins + (evalRes.won ? 1 : 0),
    bestScore: Math.max(prev.bestScore, score),
    trophies: nextTrophies,
    lastRaidDate: todayStr,
    lastResult: {
      date: todayStr,
      tier: evalRes.tier,
      score,
      bossSubject,
      heartsLeft,
      hpRemainingPct: evalRes.hpRemainingPct
    }
  };

  return {
    nextRaid,
    trophyAwarded,
    tier: evalRes.tier,
    won: evalRes.won,
    hpRemainingPct: evalRes.hpRemainingPct,
    isPracticeRun: false,
    alreadyClaimedToday: false
  };
}

export function buildReconHeatmapData(entries, todayStr, weeks = 18) {
  const totalDays = Math.max(7, Math.min(52, weeks)) * 7;
  const startDate = addDays(todayStr, -(totalDays - 1));

  const dateMap = new Map();
  for (const e of entries || []) {
    if (!e?.date) continue;
    const cur = dateMap.get(e.date) || { minutes: 0, count: 0, subjects: new Set() };
    cur.minutes += Math.max(0, Number(e.minutes) || 0);
    cur.count += 1;
    if (e.subject) cur.subjects.add(e.subject);
    dateMap.set(e.date, cur);
  }

  let totalMinutes = 0;
  let activeDaysCount = 0;
  let maxDailyMinutes = 0;

  const weeksList = [];
  let currentStreak = 0;
  let longestStreak = 0;

  for (let w = 0; w < weeks; w += 1) {
    const daysInWeek = [];
    for (let d = 0; d < 7; d += 1) {
      const dayOffset = w * 7 + d;
      const date = addDays(startDate, dayOffset);
      const data = dateMap.get(date);
      const minutes = data ? data.minutes : 0;
      const count = data ? data.count : 0;
      const subjects = data ? Array.from(data.subjects) : [];

      totalMinutes += minutes;
      if (minutes > 0) {
        activeDaysCount += 1;
        currentStreak += 1;
        if (currentStreak > longestStreak) longestStreak = currentStreak;
      } else {
        currentStreak = 0;
      }
      if (minutes > maxDailyMinutes) maxDailyMinutes = minutes;

      let level = 0;
      if (minutes >= 120) level = 4;
      else if (minutes >= 60) level = 3;
      else if (minutes >= 30) level = 2;
      else if (minutes > 0) level = 1;

      daysInWeek.push({
        date,
        dayOfWeek: d,
        minutes,
        hours: Number((minutes / 60).toFixed(1)),
        count,
        level,
        isToday: date === todayStr,
        isFuture: date > todayStr,
        subjects
      });
    }
    weeksList.push(daysInWeek);
  }

  return {
    weeks: weeksList,
    totalDays,
    totalMinutes,
    activeDaysCount,
    maxDailyMinutes,
    longestStreak,
    startDate,
    endDate: todayStr
  };
}

export function computeExamVelocity({ entries, exam, weeklyTargetHours, todayStr }) {
  const weekMins = minutesThisWeek(entries, todayStr);
  const currentDailyMins = Math.round(weekMins / 7);
  const targetDailyMins = weeklyTargetHours
    ? Math.max(10, Math.round((Number(weeklyTargetHours) * 60) / 7))
    : 43; // ~5 hours/week default

  const daysLeft = exam?.date ? Math.max(0, diffDays(exam.date, todayStr)) : null;
  const ratio = currentDailyMins / targetDailyMins;
  const mach = Number(Math.max(0.2, Math.min(3.5, ratio * 1.2)).toFixed(2));

  let status;
  if (mach >= 1.5) {
    status = {
      code: 'hypersonic',
      label: 'Hypersonic Velocity',
      badge: `Mach ${mach.toFixed(1)}`,
      tone: 'emerald',
      deltaMins: 0,
      message: 'Exceeding target flight path! Superb syllabus momentum.'
    };
  } else if (mach >= 1.0) {
    status = {
      code: 'supersonic',
      label: 'Supersonic Cruise',
      badge: `Mach ${mach.toFixed(1)}`,
      tone: 'cyan',
      deltaMins: 0,
      message: 'On track with mission syllabus flight path.'
    };
  } else if (mach >= 0.7) {
    status = {
      code: 'transonic',
      label: 'Transonic Drag',
      badge: `Mach ${mach.toFixed(1)}`,
      tone: 'amber',
      deltaMins: Math.max(5, targetDailyMins - currentDailyMins),
      message: 'Mild airspeed deficit. Add flight time to hold cruise altitude.'
    };
  } else {
    status = {
      code: 'subsonic',
      label: 'Subsonic Stall',
      badge: `Mach ${mach.toFixed(1)}`,
      tone: 'rose',
      deltaMins: Math.max(15, targetDailyMins - currentDailyMins),
      message: 'Airspeed warning! Increase daily revisions to avoid syllabus stall.'
    };
  }

  status.subtext = status.message;
  status.badgeClass = `badge-${status.code}`;
  status.color =
    status.code === 'hypersonic'
      ? '#34D399'
      : status.code === 'supersonic'
        ? '#22D3EE'
        : status.code === 'transonic'
          ? '#FBBF24'
          : '#F472B6';

  return {
    mach,
    ratio: Number(ratio.toFixed(2)),
    velocityRatio: Number(ratio.toFixed(2)),
    currentDailyMins,
    actualMinutesDaily: currentDailyMins,
    targetDailyMins,
    targetMinutesDaily: targetDailyMins,
    daysLeft,
    examName: exam?.name || null,
    isExamConfigured: Boolean(exam?.date),
    status
  };
}

export function evaluateArmoryGear(profileData, todayStr) {
  const entries = profileData?.entries || [];
  const overallXp = entries.reduce((sum, e) => sum + (Number(e.minutes) || 0), 0);
  const rank = xpToLevel(overallXp);
  const curStreak = streak(entries, todayStr);
  const missionCount = entries.length;
  const treesCount = (profileData?.focusForest?.trees || []).length;
  const hasTarget = Number(profileData?.weeklyTargetHours) > 0;
  const raidWins = Number(profileData?.raid?.wins) || 0;
  const quests = dailyQuests(entries, profileData?.bossSubject, todayStr);
  const questsDone = quests.slice(0, 3).filter((q) => q.done).length;

  const catalog = [
    {
      id: 'visor',
      name: 'HUD Target Visor',
      slot: 'Helmet Optics',
      rarity: 'Standard',
      rarityColor: '#22D3EE',
      iconGlyph: '🎯',
      lore: 'Polarized heads-up display projecting exam targets directly onto pilot vision.',
      bonusText: '+5% Target Acuity',
      requirementText: 'Set a weekly target in HUD or settings',
      progressPercent: hasTarget ? 100 : 0,
      unlocked: hasTarget,
      progressText: hasTarget ? '1/1 Target Set' : '0/1 Set weekly target'
    },
    {
      id: 'chrono',
      name: 'Titanium Chronometer',
      slot: 'Wrist Avionics',
      rarity: 'Rare',
      rarityColor: '#34D399',
      iconGlyph: '⏱️',
      lore: 'Precision aerospace chronometer that syncs deep-focus neural flow states.',
      bonusText: '+10% Flow Endurance',
      requirementText: 'Grow at least 1 Pomodoro focus tree',
      progressPercent: Math.min(100, Math.round((treesCount / 1) * 100)),
      unlocked: treesCount >= 1,
      progressText: `${Math.min(1, treesCount)}/1 Pomodoro tree grown`
    },
    {
      id: 'quill',
      name: 'Afterburner Quill',
      slot: 'Tactical Stylus',
      rarity: 'Spec-Ops',
      rarityColor: '#FBBF24',
      iconGlyph: '🚀',
      lore: 'Friction-forged stylus engineered for rapid-fire numerical problem solving.',
      bonusText: '+8% Numerical Velocity',
      requirementText: 'Maintain a 2-day study streak',
      progressPercent: Math.min(100, Math.round((curStreak / 2) * 100)),
      unlocked: curStreak >= 2,
      progressText: `${Math.min(2, curStreak)}/2 Day streak`
    },
    {
      id: 'suit',
      name: 'Mach-4 Flight Armor',
      slot: 'Flight Suit',
      rarity: 'Rare',
      rarityColor: '#60A5FA',
      iconGlyph: '🛡️',
      lore: 'Pressurized composite flight suit protecting pilots against syllabus fatigue.',
      bonusText: '+12% Fatigue Resistance',
      requirementText: 'Reach Operator Level 2 (Cadet)',
      progressPercent: Math.min(100, Math.round((rank.level / 2) * 100)),
      unlocked: rank.level >= 2,
      progressText: `Level ${rank.level}/2 Cadet required`
    },
    {
      id: 'cowl',
      name: 'Night-Vision Recon Cowl',
      slot: 'Stealth Optics',
      rarity: 'Spec-Ops',
      rarityColor: '#F472B6',
      iconGlyph: '🦉',
      lore: 'Low-light spectral lenses for nocturnal syllabus reconnaissance missions.',
      bonusText: '+15% Night Recon Accuracy',
      requirementText: 'Log at least 3 study missions',
      progressPercent: Math.min(100, Math.round((missionCount / 3) * 100)),
      unlocked: missionCount >= 3,
      progressText: `${Math.min(3, missionCount)}/3 Missions logged`
    },
    {
      id: 'aegis',
      name: 'Raid Arena Aegis',
      slot: 'Combat Shield',
      rarity: 'Legendary',
      rarityColor: '#FB7185',
      iconGlyph: '⚔️',
      lore: 'Forged from weekly boss alloy. Emits a resonant arena victory pulse.',
      bonusText: '+20% Boss Raid Armor',
      requirementText: 'Claim 1 Boss Raid victory',
      progressPercent: Math.min(100, Math.round((raidWins / 1) * 100)),
      unlocked: raidWins >= 1,
      progressText: `${Math.min(1, raidWins)}/1 Boss raid victories`
    },
    {
      id: 'reactor',
      name: 'Overdrive Core Reactor',
      slot: 'Power Cell',
      rarity: 'Legendary',
      rarityColor: '#C084FC',
      iconGlyph: '⚡',
      lore: 'Experimental antimatter reactor that charges all 3 daily study quests.',
      bonusText: '+25% Quest Momentum',
      requirementText: 'Complete all 3 daily study quests in a day',
      progressPercent: Math.min(100, Math.round((questsDone / 3) * 100)),
      unlocked: questsDone >= 3,
      progressText: `${questsDone}/3 Daily quests completed today`
    },
    {
      id: 'wings',
      name: 'Ace Squadron Wings',
      slot: 'Flight Insignia',
      rarity: 'Elite Gold',
      rarityColor: '#F59E0B',
      iconGlyph: '⭐',
      lore: 'Highest pilot commission awarded to elite syllabus strike commanders.',
      bonusText: '+30% Ace Mach Flight',
      requirementText: 'Earn 300 total study XP',
      progressPercent: Math.min(100, Math.round((overallXp / 300) * 100)),
      unlocked: overallXp >= 300,
      progressText: `${Math.min(300, overallXp)}/300 Total XP`
    }
  ];

  const equippedId = profileData?.equippedGear && catalog.some((g) => g.id === profileData.equippedGear && g.unlocked)
    ? profileData.equippedGear
    : catalog.find((g) => g.unlocked)?.id || 'visor';

  catalog.forEach((g) => {
    g.isEquipped = g.id === equippedId;
  });

  const equippedItem = catalog.find((g) => g.id === equippedId) || catalog[0];

  return {
    gearList: catalog,
    equippedId,
    equippedGear: equippedItem,
    equippedItem,
    unlockedCount: catalog.filter((g) => g.unlocked).length,
    totalCount: catalog.length
  };
}

/**
 * Resolve keyboard shortcuts on the Stage 0 pre-flight cockpit deck.
 * Supports 1/2/3 (top-row or numpad) for the 3 switches and Enter for launch.
 * Returns null if ignored (modifier keys, repeats, text inputs, or skip-button focus).
 */
export function resolvePreflightKeyAction(eventLike, { focusedId = '' } = {}) {
  if (!eventLike || eventLike.repeat || eventLike.ctrlKey || eventLike.metaKey || eventLike.altKey) {
    return null;
  }

  const targetTag = String(eventLike.targetTagName || '').toUpperCase();
  if (
    targetTag === 'INPUT' ||
    targetTag === 'TEXTAREA' ||
    targetTag === 'SELECT' ||
    targetTag === 'OPTION' ||
    eventLike.isContentEditable
  ) {
    return null;
  }

  const key = String(eventLike.key || '');
  const code = String(eventLike.code || '');

  if (key === '1' || code === 'Digit1' || code === 'Numpad1') {
    return { type: 'switch', index: 0 };
  }
  if (key === '2' || code === 'Digit2' || code === 'Numpad2') {
    return { type: 'switch', index: 1 };
  }
  if (key === '3' || code === 'Digit3' || code === 'Numpad3') {
    return { type: 'switch', index: 2 };
  }
  if (key === 'Enter' || code === 'Enter' || code === 'NumpadEnter') {
    if (focusedId === 'preflight-skip-btn') return null;
    return { type: 'launch' };
  }

  return null;
}
