# Removed Features

Features that used to exist in this codebase and have since been taken out. If you
find one of these described in the old `.planning/` folder (deleted 2026-11-13; it
lives on in git history before that date), an old README or a commit message, it is
**not** a current feature. Don't go looking for it in the code.

## Legacy MCP tools (removed 2026-12-07)

`backend/mcp_server.py` had its own copies of 10 tools on FastF1 and Ergast (schedule, race, qualifying, sprint,
sprint qualifying results, driver comparison, both standings, rulebook, web search) plus `health_check`. They
duplicated the AI Engineer's tools under the same names, read sources that now fail (Ergast is gone, the F1
livetiming archive 401s), and gave answers without source lines. The server now registers the AI Engineer's
`TOOL_LIST` instead. `health_check` has no replacement: the MCP client shows whether the server started, and each
tool reports its own source failures.

| Area    | Removed |
| ------- | ------- |
| Backend | the 10 tool bodies and `health_check` in `backend/mcp_server.py`, their FastF1/Ergast mocks in `tests/test_mcp_server.py`, the `mcp_server.py` argument-count allowance in `ruff.toml` |

## Title-odds what-if (removed 2026-12-06)

**What it was.** A panel under the Title odds chart on the standings page (feature 2C of
season and beyond, archived: `git show 122138e:docs/plans/season-and-beyond/PLAN.md`). You picked a driver and a finish (P1…PN or DNF) for
the Grand Prix after the selected round, and it showed each contender's title odds
before and with that result, simulated with the same draws as the served odds.

**Why it went.** The user found it confusing. It was built and merged (`3dd595a`) on
2026-12-06 and removed the same day.

**What was removed.**

| Area     | Removed |
| -------- | ------- |
| Backend  | `backend/app/data/title_odds_what_if.py`, the `GET /api/standings/{year}/title-odds/what-if` route in `routers/title_odds.py`, the fixed-result option on `Scenario` (`fix_result`) in `app/ml/season_odds.py`, and their tests |
| Frontend | `standings/WhatIf.tsx`, `whatIfModel.ts`, `EntrantName.tsx` (folded back into `TitleOdds.tsx`), `useWhatIf`, the `what-if-2026` fixture, the e2e checks, and `DeltaChip`'s `neutral` tone and `unit` prop |

**What still works.** Title odds themselves (the chart, the round slider and the side
panel) are unchanged.

## Pit window calculator (removed 2026-12-06)

**What it was.** A panel in the Grand Prix hub's Weekend tab (plan task U3 of
trust and insight, archived: `git show 855578d:docs/plans/trust-and-insight/PLAN.md`). The backend served pit-lane loss (median green-flag
stop from the previous edition here), per-compound tyre wear rates (from this
weekend's practice long runs, or last year's race) and the race length; the browser
then modelled an undercut for two chosen cars from typed-in lap, gap, tyre age and
compound values. Where an input could not be read it asked for a manual value.

**Why it went.** The user did not want the feature. It was built and merged
(`436b210`) on 2026-12-06 and removed the same day.

**What was removed.**

| Area     | Removed |
| -------- | ------- |
| Backend  | `backend/app/services/pit_window.py`, the `GET /api/race-control/pit-window/{year}/{round}` route in `routers/race_control.py`, and their tests |
| Frontend | `grand-prix/PitWindow.tsx`, `PitInputs.tsx`, `PitChart.tsx`, `pitWindowModel.ts`, `pitWindowScenario.ts` and their tests; the panel's mount in `WeekendPanels.tsx` |

**What still works.** The older strategy features that talk about pit windows are
unrelated and stay: undercut/overcut detection in `app/data/strategy/analysis.py`,
the battles advice, and the risk register's street-circuit note.

## Live AI race commentary (removed 2026-09-29)

**What it was.** During a live session, the backend compared successive timing
snapshots and picked the most newsworthy change: a safety car or red flag, a
position change, or a pit stop. It then asked the LLM to narrate that change in
two or three sentences, with a 30-second cooldown and a template fallback. Each
entry went out over the live-timing WebSocket as a `{"type": "commentary"}`
message. The web live page (itself removed on 2026-09-30, see below) showed entries in a "Strategy Commentary" panel, and
the iOS Live tab showed them on a separate "Commentary" segment.

**What was removed.**

| Area    | Removed                                                                                                                                                                                                                        |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Backend | `backend/app/services/live_commentary.py` (event detection, LLM narration, per-room cooldown), its call from `_run_live_loop` in `backend/app/api/routes.py`, and `backend/tests/test_live_commentary.py`                      |
| Web     | `frontend/app/components/CommentaryPanel.tsx`, the `commentary` message and state in `frontend/app/hooks/useLiveTiming.ts`, the commentary column in `LiveView.tsx`, and the commentary starter prompt in the AI Engineer chat |
| iOS     | `ios/F1AI/Views/Live/CommentaryFeedView.swift`, the `CommentaryEntry` model, `commentaryEntries` on `LiveTimingService` and `LiveTimingViewModel`, and the Timing/Commentary picker in `LiveTab.swift`                         |

**What still works.** The live-timing WebSocket (`/api/live/{year}/{round_num}`)
still streams `session_status` and `positions`. The timing tower on web and iOS
and the Dynamic Island Live Activity are unaffected. The socket simply never
sends a `commentary` message any more.

**Planning docs that still describe it.** Phase 4 of the old `.planning/` folder
built this feature: requirements LIVE-03, LIVE-04 and LIVE-05, delivered by plans
04-04, 04-05 and 04-06. The folder was deleted on 2026-11-13 and survives only in
git history (`git log -- .planning`). Each of its docs that mentions commentary
carries a banner pointing here, and its `ROADMAP.md`, `REQUIREMENTS.md`,
`PROJECT.md` and `STATE.md` mark the affected items as removed.

**Phase 5 push notifications depend on it.** Phase 5 hasn't started, but it was
planned on top of the commentary engine. `05-CONTEXT.md` decides that push
notification bodies reuse the commentary text, and `05-03-PLAN.md` hooks push
dispatch into the commentary event detection. Neither exists now, so event
detection and notification text for PUSH-02 need re-planning before Phase 5 is
executed.

**Finding the old code.** Commit `2ea4835` is the last one that contains the
feature:

```bash
git show 2ea4835:backend/app/services/live_commentary.py
git show 2ea4835:frontend/app/components/CommentaryPanel.tsx
git show 2ea4835:ios/F1AI/Views/Live/CommentaryFeedView.swift
```

## Standalone Live Timing page (removed 2026-09-30)

**What it was.** A web page at `/race-control/live` (also reached from `/live`)
with a "Live Timing" entry in the Race Control sidebar and a tile on the landing
page. While a session ran it showed the timing tower. The rest of the time,
which is almost all of it, it showed a weekend countdown, a "Control Room Idle"
notice and a link to the AI Engineer. The landing tile promised "sector deltas",
which never existed.

**What was removed.**

| Area | Removed                                                                                                                                                      |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Web  | `frontend/app/race-control/live/` (`page.tsx`, `LiveView.tsx`, `WeekendCountdown.tsx`), `frontend/app/live/page.tsx`, the sidebar entry and the landing tile |

**Where live timing is now.** The Command Center (`/race-control`) renders
`LiveTimingPanel`, which shows the same timing tower only while the socket
reports a `live` session and renders nothing otherwise. The header LIVE pill
links there, and so does the "Live Control" workstream. `/live` and
`/race-control/live` redirect to `/race-control` through `frontend/next.config.ts`.

**What still works.** Everything outside that web page: the live-timing
WebSocket, `LiveTimingTower`, `useLiveTiming`, the iOS Live tab and the Dynamic
Island Live Activity.

**Finding the old code.** Commit `abb924c` is the last one that contains the page:

```bash
git show abb924c:frontend/app/race-control/live/LiveView.tsx
git show abb924c:frontend/app/race-control/live/WeekendCountdown.tsx
```

## Command Center strategy-memo panels (removed 2026-11-01)

**What they were.** Before the Command Center became a race-weekend showcase,
it carried several panels that read more like a strategy memo than a weekend
view:

- **Call Sheet** listed decision gates (trigger, owner, decision).
- **Stint Plan** was a table of stints that repeated the stint-window bar.
- **Competitor Matrix** gave each top constructor a threat label and an
  "operating read".
- **Data Assumptions** listed the strategy model's assumptions.
- **Race Weekend Clock** showed each session's start time.
- The **Weather & Risk** panel showed OpenWeatherMap's current conditions.

**What was removed.**

| Area | Removed                                                                                                                                                                                                                                                                                                                       |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Web  | `CallSheetPanel`, `StintPlanPanel`, `CompetitorMatrixPanel` and `RaceWeekendClock` from `frontend/app/race-control/components/CommandCenterPanels.tsx`; `WeatherRiskPanel`, `ChampionshipControlPanel`, `DataAssumptionsPanel` and `ProjectedPodiumPanel` (redrawn as `weekend/PodiumPanel.tsx`) from `CommandCenterView.tsx` |

**What replaced them.**

- The session forecast panel shows each session's time alongside its weather.
- The risk register now has its own panel, graded from the race-day forecast.
- The title-stakes panel replaces both the championship leader cards and the
  competitor matrix.
- The model's assumptions are listed under "Sources & assumptions" at the
  bottom of the page.

**What still works.** The backend is unchanged here. `/overview/{year}/strategy`
still returns `decision_gates`, `stint_plan`, `competitors` and `assumptions`
in `strategy_context`, and the composite `/overview/{year}` still returns every
field, so nothing that reads the API lost data.

**Finding the old code.** Commit `beb77b7` is the last one that contains the panels:

```bash
git show beb77b7:frontend/app/race-control/components/CommandCenterPanels.tsx
git show beb77b7:frontend/app/race-control/CommandCenterView.tsx
```
