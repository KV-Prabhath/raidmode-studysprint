# RAIDMODE — Calculation & Rule Test Scenarios

Run these automated checks either in Node (`node --test tests/calc.test.mjs`) or directly in the browser console by appending `?selftest=1` to the URL (runs purely in-memory without touching `localStorage`).

## 1. Core Reference Scenario (Today = `T`)
Setup fixtures:
- `Physics`: `45 min`, confidence `3`, date `T`
- `Mathematics`: `60 min`, confidence `4`, date `T-1`
- `Chemistry`: `30 min`, confidence `2`, date `T-4`
- `Physics`: `40 min`, confidence `3`, date `T-6`
- `Mathematics`: `90 min`, confidence `5`, date `T-7`
- Weekly target: `5h` (`300 min`)

Expected results:
1. **Hours this week**: `2h 55m` (`45 + 60 + 30 + 40 = 175 min`; `T-7` is excluded).
2. **Weakest subject**: `Chemistry` (average confidence `2.0`).
3. **Goal progress**: `58%` (`floor(175 / 300 * 100)`), status `not reached`.
4. **Target alert**: `"You're 2h 5m short of this week's target."`
5. **Decay alert**: `"Chemistry is fading: 4 days without practice. Time to revise!"`
6. **Weekly Boss (locked)**: `Chemistry`, `270 / 300 HP`.
7. **Streak**: `2` (`T` and `T-1`; gap at `T-2`).

## 2. Boundary & Safeguard Scenarios
1. **Rolling 7-Day Window**: Entry at `T-6` counts toward this week; entry at `T-7` does not.
2. **Minute-Exact Goal Floor**: `299 / 300` minutes displays `99%` and `not reached`; `300 / 300` displays `100%` and `Reached`; `336 / 300` displays `112%` with bar capped at `100%`.
3. **Subject Normalization**: `"physics"` and `"Physics "` normalize to the same canonical subject preserving first-seen spelling.
4. **Boss Lock Re-evaluation**: Locking on a single subject re-evaluates once when a second distinct subject is logged; otherwise stays locked for 7 days unless all entries for that subject are deleted.
5. **Last Profile Protection**: Deleting the final remaining profile is blocked (`canDeleteProfile` returns `false`).
6. **Validation & Import Safety**: Rejects `"1e2"`, decimals, `0`, `601`, future dates, `2,001`st entry, files `> 1 MB`, `> 2,000` entries, and `__proto__` keys.

## 3. Boss Raid (Extra Minigame) Scenarios
1. **Quest Lock & Unlock**: Quest 4 (`Boss Raid: defeat [boss] in the arena`) stays locked until quests 1–3 are genuinely complete for today (never unlocked by sample data alone).
2. **Trophy Cap**: At most 1 daily trophy (Gold / Silver / Bronze) is awarded per calendar day; a 2nd run on the same day awards none (`isPracticeRun: true`).
3. **Zero Study Mutation**: Winning or losing a Boss Raid never alters study minutes, XP, levels, streak, weekly target progress, or weekly boss HP.
4. **Backup Import/Export**: `raid` state survives export/import (`validateImportJson`) and falls back safely to defaults when missing or malformed.
5. **Clean Loop Teardown**: Starting and exiting the Boss Raid overlay 10 times leaves `getActiveRaidInstances() === 0` with no lingering loops or listeners.
