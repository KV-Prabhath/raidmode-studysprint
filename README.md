# RAIDMODE — StudySprint

**Raid your syllabus.**

RAIDMODE is a zero-backend, local-first gamified study tracker built for Class 11–12 students preparing for Board Exams, JEE, NEET, and CUET. It turns daily revision into a tactical mission-control HUD with hand-drawn SVG charts, rule-based RPG progression, skill-decay alerts, a locked weekly boss, daily quests, a focus sprint timer, a smart welcome-back briefing, and an optional Boss Raid arena minigame—without logins, servers, or personal data collection.

> **All data stays in your browser.** No accounts, passwords, analytics trackers, or external API calls are used, and no real personal data is collected.

---

## Who It Helps

- **Class 11–12 Board, JEE, NEET, and CUET students** who want a fast, distraction-free study log that runs identically on phones (`320px+`) and laptops (`768px–1440px`).
- **Students balancing multiple subjects** who need early warning when a subject is fading (`3+` days without practice) or falling behind in confidence.

---

## The 6 Core Features (Where to Find Each)

| Feature | What It Does | Where to Find It |
| --- | --- | --- |
| **F1 · Log a Mission** | Validated mission logger (Date, Subject + `"Mathematics (Maths)"` + `"Add custom subject"`, Topic, Whole Minutes `1–600`, Confidence `1–5` tap buttons) with inline errors, `aria-invalid`, double-submit protection, `+X XP` toast, and level-up modal. | **Log** tab (`#log`) |
| **F2 · Saved History** | Newest-first Mission Log with date, subject, topic, minutes, and confidence; persists in `localStorage`; empty state with cyber-owl mascot, `"Load sample data"` (topics prefixed `"Sample:"`), `"Remove sample entries"`, and `"Reset this profile's data"`. | **Missions** tab (`#missions`) |
| **F3 · Edit & Delete** | Each mission card includes **Edit** (scrollable bottom-sheet/modal pre-filled with validated inputs) and **Delete** (in-page confirmation). Every metric, chart, XP level, alert, quest, streak, boss HP, and summary bar updates immediately. | **Missions** tab (`#missions`) |
| **F4 · Filter & Search** | Combined filters by Subject, From/To date range (`from <= to` validated), and trimmed case-insensitive Topic search, displaying `"Showing X of Y missions"` and `"Clear filters"`. Dashboard totals always reflect unfiltered data. | **Missions** tab (`#missions`) |
| **F5 · Goal & Dashboard** | Persistent slim summary bar (`This week: Xh Ym \| Goal: Y%`), `"Hours per subject, last 7 days"` SVG bar chart, `"Weakest subject (lowest average confidence)"` (`(all-time)` fallback), true-percentage weekly target bar, and `"SKILL MATRIX"` (8-axis SVG radar at `3+` subjects, horizontal bars below 3). | **HUD** tab (`#hud`) & top summary bar |
| **F6 · Smart Alerts** | Live `aria-live` Command Alerts for skill decay (`3–5` days Fading, `6+` days Rusty), weekly target deficit/celebration/unset prompt (with inline target input on the HUD), and `"No mission logged today yet."` | **HUD** tab (`#hud` → **COMMAND ALERTS**) |

### Additional Capabilities

- **Local Profiles (`#settings` / Header Profile Chip)**: Auto-creates `"Operator"` on first visit. Supports up to `5` browser-local profiles with `1–20` character nicknames, avatar emojis, HUD accent colors, rename, switch, and delete protection on the last remaining profile.
- **RPG Layer (`#hud` & `#skills`)**: Skill & Operator XP/levels, Ranks, Class Titles, 7-day locked Weekly Boss, Daily Quests, Streak flame counter, Achievements, and a `"How it works"` formula modal.
- **Focus Sprint Timer (`#log`)**: Per-profile timestamp-based countdown (`10m`, `25m`, `45m`) that survives refreshes and tab switches; counts toward your daily focus goal and offers one-tap `"Log this as a mission"` on completion.
- **Exam Countdown & Welcome-Back Pop-Up (`#settings`)**: Tracks upcoming exam days remaining (`"Exam in N days: focus on [skill]"` when `<= 30` days). When a profile with entries returns after `3+` hours away (once per browser session, never over open forms/modals, `Esc`-dismissible), a Welcome-Back Briefing summarizes exam countdown, daily focus timer goal, and fading skills.
- **JSON Backup & Restore (`#settings`)**: Export active profile JSON or import with strict schema, type, range, `1 MB` size, `2,000`-entry cap, and prototype-key validation.

---

## Boss Raid (extra)

Boss Raid is an optional 60 FPS HTML5 Canvas 3-lane arcade minigame built right into RAIDMODE with zero external assets:

- **How it unlocks**: Appears as the 4th daily quest (`"Boss Raid: defeat [boss subject] in the arena"`). It stays locked (`"Finish the other quests to unlock"`) until daily quests 1–3 are genuinely completed for today. Sample data never unlocks it unless the quests are completed.
- **Practice anytime**: Both the quest card and **Settings → BOSS RAID (EXTRA)** include a `"Practice raid"` button labelled `"Practice (no rewards)"` so anyone can jump into the arena immediately.
- **Controls & Accessibility**:
  - Tap left/right halves of the arena, swipe left/right, or press `ArrowLeft`/`A` and `ArrowRight`/`D` to switch lanes; your craft auto-fires bolts upward.
  - Collect falling Focus Orbs to fill the **SUPER STRIKE** meter; tap the glowing button or press `Space` when full to clear enemy projectiles and deal heavy damage.
  - Includes a **Calm raid** toggle (`40%` slower projectiles and `5` hearts instead of `3`), **Sound** toggle (off by default, WebAudio tones), auto-pause on tab hide/blur, and full `prefers-reduced-motion` safety.
- **Strict Study-Data Protection**: Boss Raid **never changes** your study minutes, XP, levels, streak, weekly target progress, weekly boss HP, or study alerts. Daily wins award cosmetic Gold/Silver/Bronze raid trophies (max `1` trophy per calendar day) and unlock `"First Raid Win"` / `"Flawless Raid"` achievements.

---

## Screenshots (Sample Data Only)

### Desktop Command HUD (`1440px`)
![RAIDMODE Desktop HUD showing sample data](docs/screenshots/hud-desktop.png)

### Desktop Skill Matrix & Achievements (`1440px`)
![RAIDMODE Desktop Skills and Achievements showing sample data](docs/screenshots/skills-desktop.png)

### Desktop Mission Log & Filters (`1440px`)
![RAIDMODE Desktop Mission Log showing sample data](docs/screenshots/missions-desktop.png)

### Mobile HUD (`360px`)
![RAIDMODE Mobile HUD at 360px showing sample data](docs/screenshots/hud-mobile.png)

---

## How the Formulas Work

- **Weekly Window ("This week")**: Today (`T`) plus the previous `6` local calendar days (`T-6` through `T`), computed using `"YYYY-MM-DD"` calendar parts and `Date.UTC(y, m - 1, d)` day differences.
- **XP & Levels**:
  - Skill XP = sum of logged minutes for that subject; Overall XP = sum of all logged minutes.
  - `Level = floor(sqrt(XP / 20)) + 1`.
  - Next level threshold = `20 * Level^2` XP.
- **Operator Ranks**: Lv `1–2` Recruit, Lv `3–4` Cadet, Lv `5–7` Specialist, Lv `8–11` Elite, Lv `12+` Legend.
- **Class Title**: `< 3` missions → `Rookie`; top subject `> 40%` of total XP → `[Subject] Specialist`; top subject `< 30%` → `All-Rounder`; otherwise `Operator`.
- **Skill Status**: `0–2` days since last session = `Fresh`; `3–5` days = `Fading`; `6+` days = `Rusty`.
- **Weakest Subject**: Lowest average confidence among entries in the last `7` days; falls back to all entries (`(all-time)`) if none exist this week. Tie-breakers: fewer total minutes in scope, then alphabetical.
- **Weekly Target Progress**:
  - `targetMinutes = round(targetHours * 60)`
  - `percent = floor((weeklyMinutes / targetMinutes) * 100)`
  - `Reached` only when `weeklyMinutes >= targetMinutes`; visual bar width is capped at `100%` while the label shows the true floored percentage (e.g., `112%`).
- **This Week's Boss (Locked)**:
  - When no valid lock exists, locks the weakest subject immediately (`bossSubject`, `bossLockedOn = today`) for `7` days; re-evaluates early only if the locked subject has `0` entries left, or once when a second distinct subject is first logged if locked under a single-subject profile.
  - `Boss HP = max(0, 300 - minutes logged on bossSubject in the last 7 days)`.
- **Daily Quests (Today's Entries)**:
  1. Study `bossSubject` for `30` minutes (`x/30`).
  2. Revive a fading or rusty skill (`3+` days old prior to today), or log any mission today if none are fading.
  3. Reach `60` total minutes today (`x/60`).
  4. *(Extra)* Boss Raid: defeat `bossSubject` in the arena (unlocked when Quests 1–3 are complete).
- **Streak**: Consecutive calendar days with at least one logged mission ending today or yesterday.
- **Focus Timer Separation**: Sprint timer minutes count toward the daily focus timer goal only; XP is awarded strictly when you log a mission.

---

## How to Run Locally

Because RAIDMODE uses standard HTML, CSS, and browser ES modules with relative paths, no build step is required. Serve the root folder over any static HTTP server (required for ES modules):

```bash
# Option 1: Python built-in static server
python3 -m http.server 3000

# Option 2: Node static server
npx serve . -l 3000
```

Then open `http://localhost:3000`.

### Automated Tests & Self-Test Mode

- **Node Unit Tests**:
  ```bash
  node --test tests/calc.test.mjs
  ```
- **Browser In-Memory Self-Test**: Open `http://localhost:3000/?selftest=1` and open the browser DevTools console to see `[RAIDMODE SELFTEST] PASS/FAIL` output (runs strictly on in-memory fixtures without touching `localStorage`).

---

## How to Deploy

RAIDMODE deploys as plain static files with `index.html` at the repository root:

- **GitHub Pages**: Push the repository (`index.html`, `css/`, `js/`, `tests/`, `docs/`, `README.md`) to GitHub and enable **Settings → Pages → Deploy from a branch (`main` / root)**.
- **Netlify / Cloudflare Pages**: Connect the repository with **no build command** and publish directory set to `.` (root) (or run `npm run build` to publish `dist/` if using the optional Vite static mirror).

---

## Tools Used

- **AI Development Tools**: Google AI Studio Build (Gemini coding assistant) used for architecture planning, code authoring, and verification.
- **Languages & Runtime Standards**: Plain HTML5, CSS3 (CSS Grid, Flexbox, Custom Properties, SVG), and vanilla JavaScript ES Modules (`js/*.js`).
- **Libraries & Frameworks**: None in the application runtime (`0` frontend frameworks, `0` charting libraries, `0` backend services). Node's built-in `node:test` and `node:assert/strict` are used for offline unit tests; Vite (`vite`) is included only for the optional local preview container build.
- **Fonts**: Optional Google Fonts (`Outfit`, `Plus Jakarta Sans`, `JetBrains Mono`) with offline system font fallbacks (`system-ui`, `-apple-system`, `Segoe UI`, `ui-monospace`).

---

## Privacy & Disclaimer

- **All data stays in your browser.** Profiles, missions, focus timer state, and exam settings are stored locally via `localStorage`.
- Sample data topics are prefixed `"Sample:"` and no real personal data is requested or stored. Tips and alerts are general study suggestions, not professional advice.
