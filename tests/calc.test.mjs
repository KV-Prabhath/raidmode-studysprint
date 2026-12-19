import test from 'node:test';
import assert from 'node:assert/strict';
import { addDays, diffDays, formatMinutes, isInRollingWeek, isValidDateString } from '../js/dates.js';
import {
  applyRaidOutcome,
  bossHP,
  bossRaidQuest,
  buildReconHeatmapData,
  buildSampleEntries,
  classTitle,
  computeExamVelocity,
  computeGoalProgress,
  computeWelcomeBackSummary,
  createDefaultRaidState,
  dailyQuests,
  evaluateArmoryGear,
  evaluateRaidTier,
  isRaidQuestUnlocked,
  minutesThisWeek,
  normalizeSubjectName,
  radarSubjects,
  rankTitle,
  resolveBossLock,
  resolvePreflightKeyAction,
  skillStatus,
  smartAlerts,
  streak,
  weakestSubject,
  xpToLevel
} from '../js/calc.js';
import {
  validateExamInput,
  validateImportJson,
  validateMissionInput,
  validateOnboardingInput,
  validateProfileInput,
  validateWeeklyTarget
} from '../js/validate.js';
import { canDeleteProfile } from '../js/selftest.js';

test('Addendum 2 #13 & Addendum 2b #17 reference scenario (T..T-7)', () => {
  const T = '2026-12-13';
  const entries = buildSampleEntries(T);

  const weekMins = minutesThisWeek(entries, T);
  assert.equal(weekMins, 175);
  assert.equal(formatMinutes(weekMins), '2h 55m');

  const weak = weakestSubject(entries, T);
  assert.equal(weak?.subject, 'Chemistry');
  assert.equal(weak?.isAllTimeFallback, false);

  const goal = computeGoalProgress(weekMins, 5);
  assert.equal(goal.targetMinutes, 300);
  assert.equal(goal.percent, 58);
  assert.equal(goal.reached, false);
  assert.equal(goal.shortMinutes, 125);

  const profileData = {
    weeklyTargetHours: 5,
    bossSubject: null,
    bossLockedOn: null,
    bossLockedWithSingleSubject: false,
    entries,
    unlockedAchievements: []
  };
  const lock = resolveBossLock(profileData, T);
  profileData.bossSubject = lock.bossSubject;
  profileData.bossLockedOn = lock.bossLockedOn;
  profileData.bossLockedWithSingleSubject = lock.bossLockedWithSingleSubject;

  assert.equal(lock.bossSubject, 'Chemistry');
  assert.equal(lock.bossLockedOn, T);

  const boss = bossHP(entries, lock.bossSubject, T);
  assert.equal(boss.hp, 270);
  assert.equal(boss.defeated, false);

  const alerts = smartAlerts(entries, profileData, T);
  assert.ok(alerts.some((a) => a.text.includes("You're 2h 5m short of this week's target.")));
  assert.ok(alerts.some((a) => a.text.includes('Chemistry is fading: 4 days without practice. Time to revise!')));

  assert.equal(streak(entries, T), 2);
});

test('Rolling week boundaries (6 days counts, 7 days does not)', () => {
  const T = '2026-12-13';
  assert.equal(isInRollingWeek(T, T), true);
  assert.equal(isInRollingWeek(addDays(T, -6), T), true);
  assert.equal(isInRollingWeek(addDays(T, -7), T), false);
  assert.equal(isInRollingWeek(addDays(T, 1), T), false);
  assert.equal(diffDays('2026-03-01', '2026-02-28'), 1);
  assert.equal(isValidDateString('2026-02-29'), false);
});

test('Goal progress floor(percent) and 299/300 boundary', () => {
  const near = computeGoalProgress(299, 5);
  assert.equal(near.percent, 99);
  assert.equal(near.reached, false);

  const exact = computeGoalProgress(300, 5);
  assert.equal(exact.percent, 100);
  assert.equal(exact.reached, true);

  const over = computeGoalProgress(336, 5);
  assert.equal(over.percent, 112);
  assert.equal(over.barPercent, 100);
  assert.equal(over.reached, true);
});

test('Subject normalization and weakest-subject all-time fallback', () => {
  const s1 = normalizeSubjectName('physics', []);
  const s2 = normalizeSubjectName('  Physics  ', [s1]);
  assert.equal(s1, 'physics');
  assert.equal(s2, 'physics');

  const oldEntries = [
    { id: '1', date: '2026-11-01', subject: 'Biology', topic: 'Cells', minutes: 40, confidence: 2, createdAt: 1 }
  ];
  const weak = weakestSubject(oldEntries, '2026-12-13');
  assert.equal(weak?.subject, 'Biology');
  assert.equal(weak?.isAllTimeFallback, true);
});

test('RPG formulas, locked boss rules, quests, and radar grouping', () => {
  assert.equal(xpToLevel(0).level, 1);
  assert.equal(xpToLevel(20).level, 2);
  assert.equal(xpToLevel(320).level, 5);
  assert.equal(rankTitle(1), 'Recruit');
  assert.equal(rankTitle(5), 'Specialist');
  assert.equal(rankTitle(12), 'Legend');

  assert.equal(skillStatus(2).label, 'Fresh');
  assert.equal(skillStatus(3).label, 'Fading');
  assert.equal(skillStatus(6).label, 'Rusty');

  const xpMap = new Map([
    ['Physics', 100],
    ['Chemistry', 50],
    ['Maths', 50]
  ]);
  assert.equal(classTitle([{ id: '1' }, { id: '2' }, { id: '3' }], xpMap), 'Physics Specialist');

  const T = '2026-12-13';
  const manyEntries = Array.from({ length: 10 }, (_, idx) => ({
    id: `m-${idx}`,
    date: T,
    subject: `Subj${idx + 1}`,
    topic: 'Topic',
    minutes: (10 - idx) * 10,
    confidence: 4,
    createdAt: idx
  }));
  const axes = radarSubjects(manyEntries, T);
  assert.equal(axes.length, 8);
  assert.equal(axes[7].subject, 'Other');

  const q = dailyQuests(
    [{ id: '1', date: addDays(T, -4), subject: 'Chemistry', topic: 'Aldehydes', minutes: 30, confidence: 2 }],
    'Chemistry',
    T
  );
  assert.equal(q[0].title, 'Study Chemistry for 30 minutes');
  assert.equal(q[1].title.includes('Revive a fading or rusty skill'), true);
});

test('Validators, import security, profile guard, and welcome-back threshold', () => {
  const T = '2026-12-13';
  assert.equal(validateMissionInput({ date: T, subject: 'Physics', topic: 'Optics', minutes: '1e2', confidence: 3 }, T, 0).valid, false);
  assert.equal(validateMissionInput({ date: T, subject: 'Physics', topic: 'Optics', minutes: '12.5', confidence: 3 }, T, 0).valid, false);
  assert.equal(validateMissionInput({ date: T, subject: 'Physics', topic: 'Optics', minutes: '0', confidence: 3 }, T, 0).valid, false);
  assert.equal(validateMissionInput({ date: T, subject: 'Physics', topic: 'Optics', minutes: '601', confidence: 3 }, T, 0).valid, false);
  assert.equal(validateMissionInput({ date: addDays(T, 1), subject: 'Physics', topic: 'Optics', minutes: '30', confidence: 3 }, T, 0).valid, false);
  assert.equal(validateMissionInput({ date: T, subject: 'Physics', topic: 'Optics', minutes: '30', confidence: 3 }, T, 2000, false).valid, false);

  assert.equal(validateWeeklyTarget('5.5').valid, true);
  assert.equal(validateWeeklyTarget('5.55').valid, false);
  assert.equal(validateProfileInput({ nickname: '  ', avatar: '🦉', accent: '#22D3EE' }, []).valid, false);
  assert.equal(validateOnboardingInput({ nickname: '   ', track: 'PCB', avatar: '🚀' }).valid, false);
  assert.equal(validateOnboardingInput({ nickname: 'A'.repeat(21), track: 'PCB', avatar: '🚀' }).valid, false);
  const onboardingValid = validateOnboardingInput({ nickname: '  Aarav  ', track: 'PCB', avatar: '🚀' });
  assert.equal(onboardingValid.valid, true);
  assert.deepEqual(onboardingValid.cleaned, { nickname: 'Aarav', track: 'PCB', avatar: '🚀' });
  const onboardingFallback = validateOnboardingInput({ nickname: 'Ria', track: 'UNKNOWN', avatar: 'INVALID' });
  assert.equal(onboardingFallback.valid, true);
  assert.deepEqual(onboardingFallback.cleaned, { nickname: 'Ria', track: 'PCM', avatar: '🦉' });
  const customAccentProfile = validateProfileInput({ nickname: 'Ace', avatar: '🚀', accent: '#ff5500' }, []);
  assert.equal(customAccentProfile.valid, true);
  assert.equal(customAccentProfile.cleaned.accent, '#FF5500');
  const badAccentProfile = validateProfileInput({ nickname: 'Ace', avatar: '🚀', accent: 'not-a-color' }, []);
  assert.equal(badAccentProfile.cleaned.accent, '#22D3EE');
  assert.equal(validateExamInput('JEE', addDays(T, -1), T).valid, false);
  assert.equal(canDeleteProfile([{ id: 'only' }]), false);

  const badProto = validateImportJson('{"schemaVersion":1,"data":{"entries":[]},"__proto__":{}}', 120, T);
  assert.equal(badProto.valid, false);

  const big = validateImportJson('{}', 1048577, T);
  assert.equal(big.valid, false);

  const now = Date.now();
  const profileWithEntries = {
    entries: [{ id: '1', date: T, subject: 'Physics', topic: 'Test', minutes: 30, confidence: 3 }],
    exam: { name: 'Physics Mock', date: addDays(T, 2) },
    dailyFocusGoalMins: 10,
    sprintTimer: { completedTodayDate: T, completedTodayMins: 0 },
    lastSeenAt: now - 3 * 60 * 60 * 1000 - 1000
  };
  const briefing = computeWelcomeBackSummary(profileWithEntries, T, now);
  assert.ok(briefing);
  assert.ok(briefing.items.some((t) => t.includes('in 2 days')));
  assert.ok(briefing.items.some((t) => t.includes('10-minute focus timer goal today')));
});

test('Phase D Boss Raid: unlock gating, 1/day trophy cap, zero study mutation, and backup sanitization', () => {
  const T = '2026-12-13';
  const baseEntries = buildSampleEntries(T);
  const qIncomplete = dailyQuests(baseEntries, 'Chemistry', T);
  assert.equal(isRaidQuestUnlocked(qIncomplete, 'Chemistry'), false);
  assert.equal(bossRaidQuest(qIncomplete, 'Chemistry', {}, T).unlocked, false);

  const completedEntries = [
    ...baseEntries,
    { id: 'c-revive', date: T, subject: 'Chemistry', topic: 'Revive', minutes: 30, confidence: 3, createdAt: 9 }
  ];
  const qComplete = dailyQuests(completedEntries, 'Chemistry', T);
  assert.equal(qComplete.every((q) => q.done), true);
  assert.equal(isRaidQuestUnlocked(qComplete, 'Chemistry'), true);

  assert.equal(evaluateRaidTier({ won: true, timeLeftSec: 12, heartsLeft: 3, maxHearts: 3, bossHp: 0, bossMaxHp: 1000 }).tier, 'gold');
  assert.equal(evaluateRaidTier({ won: true, timeLeftSec: 12, heartsLeft: 2, maxHearts: 3, bossHp: 0, bossMaxHp: 1000 }).tier, 'silver');
  assert.equal(evaluateRaidTier({ won: true, timeLeftSec: 4, heartsLeft: 3, maxHearts: 3, bossHp: 0, bossMaxHp: 1000 }).tier, 'bronze');
  assert.equal(evaluateRaidTier({ won: false, timeLeftSec: 0, heartsLeft: 0, maxHearts: 3, bossHp: 200, bossMaxHp: 1000 }).tier, 'bronze');
  assert.equal(evaluateRaidTier({ won: false, timeLeftSec: 0, heartsLeft: 0, maxHearts: 3, bossHp: 500, bossMaxHp: 1000 }).tier, 'loss');

  const firstWin = applyRaidOutcome(
    createDefaultRaidState(),
    { won: true, score: 1350, heartsLeft: 3, maxHearts: 3, bossHp: 0, bossMaxHp: 1000, timeLeftSec: 15, bossSubject: 'Chemistry' },
    T,
    false
  );
  assert.equal(firstWin.trophyAwarded, 'gold');
  assert.equal(firstWin.nextRaid.trophies.gold, 1);
  assert.equal(firstWin.nextRaid.wins, 1);

  const secondSameDay = applyRaidOutcome(
    firstWin.nextRaid,
    { won: true, score: 1999, heartsLeft: 3, maxHearts: 3, bossHp: 0, bossMaxHp: 1000, timeLeftSec: 25, bossSubject: 'Chemistry' },
    T,
    false
  );
  assert.equal(secondSameDay.trophyAwarded, null);
  assert.equal(secondSameDay.nextRaid.trophies.gold, 1);
  assert.equal(secondSameDay.nextRaid.bestScore, 1350);

  const impValid = validateImportJson(
    JSON.stringify({
      schemaVersion: 1,
      data: {
        entries: [],
        raid: { wins: 3, bestScore: 1600, trophies: { bronze: 1, silver: 1, gold: 1 }, lastRaidDate: T }
      }
    }),
    500,
    T
  );
  assert.equal(impValid.valid, true);
  assert.equal(impValid.data.raid.wins, 3);
  assert.equal(impValid.data.raid.trophies.gold, 1);

  const impMalformed = validateImportJson(
    JSON.stringify({
      schemaVersion: 1,
      data: {
        entries: [],
        raid: { wins: -5, bestScore: 'NaN', trophies: null }
      }
    }),
    500,
    T
  );
  assert.equal(impMalformed.valid, true);
  assert.equal(impMalformed.data.raid.wins, 0);
  assert.equal(impMalformed.data.raid.trophies.bronze, 0);
});

test('Tactical Recon Heatmap, Flight Velocity Estimator, and Operator Armory calculations', () => {
  const T = '2026-12-13';
  const sampleEntries = buildSampleEntries(T);

  // 1. Heatmap calculation
  const heatmap = buildReconHeatmapData(sampleEntries, T, 18);
  assert.equal(heatmap.weeks.length, 18);
  assert.equal(heatmap.weeks[0].length, 7);
  assert.equal(heatmap.totalMinutes >= 175, true);
  assert.equal(heatmap.activeDaysCount >= 3, true);
  assert.equal(heatmap.maxDailyMinutes >= 40, true);
  const todayCell = heatmap.weeks[17][6];
  assert.equal(todayCell.date, T);

  // 2. Flight Velocity / Mach calculation
  const velHypersonic = computeExamVelocity({
    entries: [{ id: '1', date: T, minutes: 300, subject: 'Maths' }],
    exam: { name: 'JEE Main', date: addDays(T, 30) },
    weeklyTargetHours: 5,
    todayStr: T
  });
  assert.equal(velHypersonic.mach >= 1.2, true);
  assert.equal(velHypersonic.daysLeft, 30);
  assert.equal(velHypersonic.examName, 'JEE Main');

  const velStall = computeExamVelocity({
    entries: [],
    exam: { name: 'Finals', date: addDays(T, 5) },
    weeklyTargetHours: 10,
    todayStr: T
  });
  assert.equal(velStall.status.code, 'subsonic');
  assert.equal(velStall.status.deltaMins > 0, true);

  // 3. Operator Armory Gear unlocking
  const armoryNew = evaluateArmoryGear({ entries: [], weeklyTargetHours: null }, T);
  assert.equal(armoryNew.totalCount, 8);
  assert.equal(armoryNew.unlockedCount >= 0, true);

  const armoryExperienced = evaluateArmoryGear(
    {
      entries: sampleEntries,
      weeklyTargetHours: 5,
      focusForest: { trees: [{ id: 't1', date: T, minutes: 25 }] },
      raid: { wins: 2 }
    },
    T
  );
  assert.equal(armoryExperienced.gearList.find((g) => g.id === 'visor').unlocked, true); // Weekly target set
  assert.equal(armoryExperienced.gearList.find((g) => g.id === 'chrono').unlocked, true); // 1 Tree grown
  assert.equal(armoryExperienced.gearList.find((g) => g.id === 'quill').unlocked, true); // 2-day streak
  assert.equal(armoryExperienced.gearList.find((g) => g.id === 'aegis').unlocked, true); // Raid win
  assert.equal(armoryExperienced.unlockedCount >= 4, true);
});

test('resolvePreflightKeyAction maps 1/2/3 and Enter while ignoring inputs, modifiers, and skip focus', () => {
  assert.deepEqual(resolvePreflightKeyAction({ key: '1', code: 'Digit1' }), { type: 'switch', index: 0 });
  assert.deepEqual(resolvePreflightKeyAction({ key: '2', code: 'Digit2' }), { type: 'switch', index: 1 });
  assert.deepEqual(resolvePreflightKeyAction({ key: '3', code: 'Digit3' }), { type: 'switch', index: 2 });
  assert.deepEqual(resolvePreflightKeyAction({ key: '1', code: 'Numpad1' }), { type: 'switch', index: 0 });
  assert.deepEqual(resolvePreflightKeyAction({ key: '2', code: 'Numpad2' }), { type: 'switch', index: 1 });
  assert.deepEqual(resolvePreflightKeyAction({ key: '3', code: 'Numpad3' }), { type: 'switch', index: 2 });
  assert.deepEqual(resolvePreflightKeyAction({ key: 'Enter', code: 'Enter' }), { type: 'launch' });
  assert.deepEqual(resolvePreflightKeyAction({ key: 'Enter', code: 'NumpadEnter' }), { type: 'launch' });

  // Ignored cases
  assert.equal(resolvePreflightKeyAction({ key: 'Enter', code: 'Enter' }, { focusedId: 'preflight-skip-btn' }), null);
  assert.equal(resolvePreflightKeyAction({ key: '1', code: 'Digit1', repeat: true }), null);
  assert.equal(resolvePreflightKeyAction({ key: '1', code: 'Digit1', ctrlKey: true }), null);
  assert.equal(resolvePreflightKeyAction({ key: '2', code: 'Digit2', metaKey: true }), null);
  assert.equal(resolvePreflightKeyAction({ key: '3', code: 'Digit3', altKey: true }), null);
  assert.equal(resolvePreflightKeyAction({ key: '1', code: 'Digit1', targetTagName: 'INPUT' }), null);
  assert.equal(resolvePreflightKeyAction({ key: 'Enter', code: 'Enter', targetTagName: 'TEXTAREA' }), null);
  assert.equal(resolvePreflightKeyAction({ key: '4', code: 'Digit4' }), null);
  assert.equal(resolvePreflightKeyAction({ key: ' ', code: 'Space' }), null);
});
