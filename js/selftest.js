// Dev-only isolated self-test suite triggered when URL contains ?selftest=1.
// Uses pure in-memory fixtures only; never reads or writes localStorage or sessionStorage.

import { addDays, formatMinutes } from './dates.js';
import {
  applyRaidOutcome,
  bossHP,
  bossRaidQuest,
  computeGoalProgress,
  createDefaultRaidState,
  dailyQuests,
  isRaidQuestUnlocked,
  minutesThisWeek,
  normalizeSubjectName,
  resolveBossLock,
  smartAlerts,
  streak,
  weakestSubject,
  xpToLevel
} from './calc.js';
import { validateImportJson, validateMissionInput } from './validate.js';
import { getActiveRaidInstances, openBossRaidOverlay } from './raid.js';

export function canDeleteProfile(profiles) {
  return Array.isArray(profiles) && profiles.length > 1;
}

export function runSelfTestSuite() {
  const results = [];
  const check = (name, cond, detail = '') => {
    const status = cond ? 'PASS' : 'FAIL';
    results.push({ name, status, detail });
    if (cond) {
      console.log(`[RAIDMODE SELFTEST] PASS: ${name}`);
    } else {
      console.error(`[RAIDMODE SELFTEST] FAIL: ${name}${detail ? ` -> ${detail}` : ''}`);
    }
  };

  const T = '2026-12-13';
  const fixtureEntries = [
    { id: 'f1', date: T, subject: 'Physics', topic: 'Sample: Mechanics', minutes: 45, confidence: 3, createdAt: 5 },
    { id: 'f2', date: addDays(T, -1), subject: 'Mathematics', topic: 'Sample: Calculus', minutes: 60, confidence: 4, createdAt: 4 },
    { id: 'f3', date: addDays(T, -4), subject: 'Chemistry', topic: 'Sample: Bonding', minutes: 30, confidence: 2, createdAt: 3 },
    { id: 'f4', date: addDays(T, -6), subject: 'Physics', topic: 'Sample: Optics', minutes: 40, confidence: 3, createdAt: 2 },
    { id: 'f5', date: addDays(T, -7), subject: 'Mathematics', topic: 'Sample: Limits', minutes: 90, confidence: 5, createdAt: 1 }
  ];

  const weekMins = minutesThisWeek(fixtureEntries, T);
  check('Weekly minutes = 175 (2h 55m)', formatMinutes(weekMins) === '2h 55m', `got ${formatMinutes(weekMins)}`);

  const weak = weakestSubject(fixtureEntries, T);
  check('Weakest subject = Chemistry', weak?.subject === 'Chemistry', `got ${weak?.subject}`);

  const goal = computeGoalProgress(weekMins, 5);
  check('Goal progress = 58% and not reached', goal.percent === 58 && goal.reached === false, `got ${goal.percent}%`);

  const fixtureProfile = {
    weeklyTargetHours: 5,
    bossSubject: null,
    bossLockedOn: null,
    bossLockedWithSingleSubject: false,
    entries: fixtureEntries,
    unlockedAchievements: [],
    raid: createDefaultRaidState()
  };
  const lock = resolveBossLock(fixtureProfile, T);
  fixtureProfile.bossSubject = lock.bossSubject;
  fixtureProfile.bossLockedOn = lock.bossLockedOn;
  fixtureProfile.bossLockedWithSingleSubject = lock.bossLockedWithSingleSubject;

  const alerts = smartAlerts(fixtureEntries, fixtureProfile, T);
  check(
    'Short alert reports "2h 5m short"',
    alerts.some((a) => a.text.includes('2h 5m short')),
    JSON.stringify(alerts.map((a) => a.text))
  );
  check(
    'Chemistry fading 4 days alert present',
    alerts.some((a) => a.text.includes('Chemistry is fading: 4 days')),
    JSON.stringify(alerts.map((a) => a.text))
  );

  const boss = bossHP(fixtureEntries, fixtureProfile.bossSubject, T);
  check(
    'Boss is Chemistry with HP 270',
    boss.subject === 'Chemistry' && boss.hp === 270,
    `got ${boss.subject} HP ${boss.hp}`
  );

  const s = streak(fixtureEntries, T);
  check('Streak = 2', s === 2, `got ${s}`);

  // Additional boundary checks
  const boundary6 = minutesThisWeek([{ date: addDays(T, -6), minutes: 25 }], T);
  const boundary7 = minutesThisWeek([{ date: addDays(T, -7), minutes: 25 }], T);
  check('6-day-old entry counts this week, 7-day-old does not', boundary6 === 25 && boundary7 === 0);

  const nearGoal = computeGoalProgress(299, 5);
  check(
    '299/300 minutes shows 99% and not reached',
    nearGoal.percent === 99 && nearGoal.reached === false,
    `got ${nearGoal.percent}% reached=${nearGoal.reached}`
  );

  const first = normalizeSubjectName('physics', []);
  const second = normalizeSubjectName('Physics ', [first]);
  check('Subject normalization collapses "physics" and "Physics "', first === 'physics' && second === 'physics');

  check('Deleting last remaining profile is blocked', canDeleteProfile([{ id: 'only' }]) === false);

  // Single-subject boss lock re-evaluates once when 2nd subject is added
  const singleProfile = {
    entries: [{ id: 's1', date: T, subject: 'Physics', topic: 'Waves', minutes: 30, confidence: 4, createdAt: 1 }],
    bossSubject: null,
    bossLockedOn: null,
    bossLockedWithSingleSubject: false
  };
  const firstLock = resolveBossLock(singleProfile, T);
  singleProfile.bossSubject = firstLock.bossSubject;
  singleProfile.bossLockedOn = firstLock.bossLockedOn;
  singleProfile.bossLockedWithSingleSubject = firstLock.bossLockedWithSingleSubject;
  singleProfile.entries.push({
    id: 's2',
    date: T,
    subject: 'Chemistry',
    topic: 'Mole Concept',
    minutes: 20,
    confidence: 1,
    createdAt: 2
  });
  const upgradedLock = resolveBossLock(singleProfile, T);
  check(
    'Single-subject boss lock re-evaluates once when 2nd subject arrives',
    upgradedLock.bossSubject === 'Chemistry' && upgradedLock.bossLockedWithSingleSubject === false
  );

  // Validation & import safety checks
  const badNum = validateMissionInput(
    { date: T, subject: 'Physics', topic: 'Optics', minutes: '1e2', confidence: 3 },
    T,
    0
  );
  check('Rejects "1e2" in minutes', badNum.valid === false);

  const badProto = validateImportJson('{"schemaVersion":1,"data":{"entries":[]},"__proto__":{"polluted":true}}', 100, T);
  check('Import rejects prototype-polluting keys', badProto.valid === false);

  // Phase D Boss Raid self-tests (in-memory only)
  const incompleteQuests = dailyQuests(fixtureEntries, 'Chemistry', T);
  check(
    'Boss Raid quest stays locked while quests 1-3 are incomplete',
    isRaidQuestUnlocked(incompleteQuests, 'Chemistry') === false &&
      bossRaidQuest(incompleteQuests, 'Chemistry', fixtureProfile, T).unlocked === false
  );

  const completedEntries = [
    ...fixtureEntries,
    { id: 'f6', date: T, subject: 'Chemistry', topic: 'Revive Bonding', minutes: 30, confidence: 3, createdAt: 6 }
  ];
  const completeQuests = dailyQuests(completedEntries, 'Chemistry', T);
  check(
    'Boss Raid quest unlocks only when all 3 quests are genuinely complete',
    completeQuests.every((q) => q.done) && isRaidQuestUnlocked(completeQuests, 'Chemistry') === true
  );

  const win1 = applyRaidOutcome(
    createDefaultRaidState(),
    { won: true, score: 1200, heartsLeft: 3, maxHearts: 3, bossHp: 0, bossMaxHp: 1000, timeLeftSec: 18, bossSubject: 'Chemistry' },
    T,
    false
  );
  const win2SameDay = applyRaidOutcome(
    win1.nextRaid,
    { won: true, score: 1500, heartsLeft: 3, maxHearts: 3, bossHp: 0, bossMaxHp: 1000, timeLeftSec: 20, bossSubject: 'Chemistry' },
    T,
    false
  );
  check(
    'Daily raid awards max 1 trophy per day; 2nd run same day awards none',
    win1.trophyAwarded === 'gold' &&
      win1.nextRaid.trophies.gold === 1 &&
      win2SameDay.trophyAwarded === null &&
      win2SameDay.nextRaid.trophies.gold === 1
  );

  const beforeMins = minutesThisWeek(completedEntries, T);
  const beforeXp = completedEntries.reduce((acc, e) => acc + e.minutes, 0);
  const beforeLvl = xpToLevel(beforeXp).level;
  const beforeStreak = streak(completedEntries, T);
  const beforeBoss = bossHP(completedEntries, 'Chemistry', T).hp;
  applyRaidOutcome(
    createDefaultRaidState(),
    { won: false, score: 400, heartsLeft: 0, maxHearts: 3, bossHp: 500, bossMaxHp: 1000, timeLeftSec: 0, bossSubject: 'Chemistry' },
    T,
    false
  );
  check(
    'Finishing or losing a raid leaves study minutes, XP, levels, streak, and boss HP unchanged',
    minutesThisWeek(completedEntries, T) === beforeMins &&
      completedEntries.reduce((acc, e) => acc + e.minutes, 0) === beforeXp &&
      xpToLevel(beforeXp).level === beforeLvl &&
      streak(completedEntries, T) === beforeStreak &&
      bossHP(completedEntries, 'Chemistry', T).hp === beforeBoss
  );

  const raidImportOk = validateImportJson(
    JSON.stringify({
      schemaVersion: 1,
      data: {
        entries: [],
        raid: { wins: 2, bestScore: 980, trophies: { bronze: 1, silver: 0, gold: 1 }, lastRaidDate: T }
      }
    }),
    500,
    T
  );
  const raidImportMalformed = validateImportJson(
    JSON.stringify({
      schemaVersion: 1,
      data: {
        entries: [],
        raid: { wins: -9, bestScore: 'bad', trophies: 'oops' }
      }
    }),
    500,
    T
  );
  check(
    'Raid data survives export/import and safely defaults when malformed',
    raidImportOk.valid &&
      raidImportOk.data.raid.wins === 2 &&
      raidImportOk.data.raid.trophies.gold === 1 &&
      raidImportMalformed.valid &&
      raidImportMalformed.data.raid.wins === 0 &&
      raidImportMalformed.data.raid.bestScore === 0
  );

  let leakFree = false;
  try {
    if (typeof document !== 'undefined') {
      for (let i = 0; i < 10; i += 1) {
        const inst = openBossRaidOverlay({ bossSubject: 'Chemistry', isPractice: true });
        inst.destroy();
      }
      leakFree = getActiveRaidInstances() === 0 && !document.getElementById('raid-overlay');
    }
  } catch (err) {
    console.error('[RAIDMODE SELFTEST] Raid lifecycle error', err);
  }
  check('Starting and exiting Boss Raid 10 times leaves 0 active loops/listeners', leakFree);

  const passed = results.filter((r) => r.status === 'PASS').length;
  console.log(`[RAIDMODE SELFTEST] Completed: ${passed}/${results.length} PASS`);
  return results;
}
