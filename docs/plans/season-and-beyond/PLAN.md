# Season and beyond: new features after the redesign

Requested 2026-12-05/06 after a feature research pass. Order set by the user:

| # | Feature | Gate before it starts |
|---|---|---|
| 1 | **Season in review** (awards, every-race grid, teammate battles) on `/race-control/champions/[year]` | none |
| 2 | **Championship odds + title-race simulator** | M3 merged (done, c2865d6). Must handle `win_pct` etc. being `None` until a `calibration.json` ships |
| 5 | **2027 model readiness** (10 sprints, Portugal/Türkiye cold start, power-split confidence) | ask `f1-ai-dc` first: `ml/` and `predictions/` are busy until U1 lands |
| 6 | **Energy / clipping view** in Telemetry Lab, labelled "estimated from the speed trace" | none |
| 8 | **Ghost-car lap replay** on the circuit map (OpenF1 location) | none |
| 7 | **MCP server** over the AI Engineer tools | trust-and-insight S9 merged (it edits `backend/mcp_server.py`) |
| 4 | **Picks game** | design a7bd6ab, user approval |

Each feature gets its own section here (spec, then tasks) when it starts. Coordination with the trust-and-insight track: ping `f1-ai-dc` before each merge to dev, avoid the files its agents hold, heavy commands behind its lock (`nice -n 10 lockf -k /private/tmp/claude-501/s/445571892499/scratchpad/f1ai-heavy.lock <cmd>`, pytest at most `-n 2`).

---

## Feature 1: Season in review

Mockup: [`mockup.html`](mockup.html), built from real 2026 f1db data. The shipped page wins on anything the mockup leaves open (mobile layout, skeletons).

### What and why

The season page shows the champion, the round-by-round strip and the winners. Three new sections under it tell the rest of the season, for every year f1db covers (1950 on):

1. **Season awards**: eight computed superlatives, each with the winner(s), the figure, and the next best.
2. **Every race, every driver**: drivers × rounds grid of Grand Prix finishing positions, ordered by the championship.
3. **Teammate battles**: per team, qualifying and race head-to-head plus championship points.

### Decisions

- **Source:** f1db only (`race_data` type `RACE_RESULT`, `season_driver_standing`, `season_constructor_standing`). No OpenF1, no FIA: a finished season is f1db's job, and it covers every year.
- **Grands Prix only** for awards, the grid and race head-to-heads; sprints excluded and the section says so. **Points** shown are the championship table's (sprints included) and are labelled "championship points".
- **Unfinished season** (rounds in `race` without a classification, e.g. 2026 on 2026-12-06 with Abu Dhabi still to run): `provisional: true`, counts say "after 22 of 23 Grands Prix", the grid draws unrun rounds as empty columns with the round code in `--rc-blue` ("still to run"). Never infer a result.
- **Special states are labelled** in the grid with f1db's `position_text` (DNF, DNS, DSQ, NC …), never a number. "Did not take part" is its own mark (a dot), distinct from a retirement.
- **Places gained** = sum of f1db `race_positions_gained` over classified finishes that started from a grid slot. Pit-lane starts are excluded, because f1db scores them from P20, which is an assumption. The note says "grid to flag · classified finishes from a grid slot".
- **Pole** = f1db `race_pole_position` (not qualifying P1: penalties move pole).
- **Ties are shared**: every tied winner is listed (show 3, then "+n more").
- **An award with no qualifier is omitted**, not shown empty (e.g. nobody classified in every race, Driver of the Day before 2016 is not an award here at all).
- **Teammate pair** = the two drivers of a team who shared the most races; the left driver is the higher in the championship. Qualifying H2H uses `race_qualification_position_number` where both have one; race H2H counts only races both were classified in. Teams that ran more than two drivers are named in a footnote. A team with one driver all season has no card.
- **Colours** carry meaning: gold P1/most wins, silver P2, bronze P3, `--rc-gain` only on places gained, team colours as data (bar beside names, the teammate split). Points cells use `bg-rc-raised`; no new tokens needed.
- **Titles are computed:** the grid's title is e.g. "Antonelli won 10 of 22 so far" (champion or leader, wins, rounds run).
- **Names** via `DriverName` / `TeamName`: full name in award tiles, code + surname in the grid and cards.

### Awards (ids, order, rules)

| id | Label | Value | Unit | Note |
|---|---|---|---|---|
| `wins` | Most wins | count P1 | wins | figure in gold |
| `poles` | Most pole positions | count `race_pole_position` | poles | |
| `podiums` | Most podiums | count P1–P3 | podiums | |
| `points_finishes` | Points in most races | count `race_points > 0` | `of {rounds_run}` | |
| `places_gained` | Most places gained | see Decisions | places | figure in `--rc-gain`, shown with "+" |
| `average_finish` | Best average finish | mean classified position, lowest wins, 1 dp | avg | only drivers classified in at least half the rounds run |
| `classified_every_race` | Classified in every race | rounds run | `of {rounds_run}` | only drivers who started and were classified in every round run |
| `retirements` | Most retirements | count unclassified | races | "DNF, DNS or not classified" |

`next` = the best value below the winners' value (with its driver), or `null`.

### Contract

All three under the champions router, each its own section and request. Errors follow the router's existing `client_error` pattern. Driver objects are `{driver_id, name, last_name, code, team_id}` (canonical f1db, like the rest of the champions payloads).

`GET /api/champions/{year}/awards`
```json
{"year": 2026, "rounds_run": 22, "rounds_total": 23, "provisional": true,
 "awards": [{"id": "wins", "label": "Most wins", "value": 10, "unit": "wins",
             "winners": [{"driver_id": "kimi-antonelli", "name": "Kimi Antonelli", "last_name": "Antonelli", "code": "ANT", "team_id": "mercedes"}],
             "next": {"driver": {"driver_id": "max-verstappen", "...": "..."}, "value": 4},
             "note": null}]}
```
`value` is a number (`average_finish` is a float, lower is better; the frontend formats it to 1 dp).

`GET /api/champions/{year}/results-grid`
```json
{"year": 2026, "rounds_run": 22, "rounds_total": 23, "provisional": true,
 "rounds": [{"round": 1, "code": "AUS", "name": "Australian Grand Prix", "run": true}],
 "drivers": [{"driver": {"driver_id": "...", "team_id": "mercedes"}, "position": 1, "points": 427,
              "results": [{"round": 1, "position": 2, "text": "2", "points": 18, "team_id": "mercedes"}]}]}
```
`drivers` in championship order; `results` holds only rounds the driver took part in; `position` null means unclassified and `text` is f1db's `position_text`. `driver.team_id` = the team the driver raced for most that season. A shared drive (1950s) uses the row with the lowest `position_display_order`.

`GET /api/champions/{year}/teammates`
```json
{"year": 2026, "provisional": true,
 "teams": [{"team_id": "mercedes", "position": 1, "shared_races": 22,
            "drivers": [{"driver_id": "kimi-antonelli", "...": "..."}, {"driver_id": "george-russell", "...": "..."}],
            "qualifying": [12, 10], "race": [14, 6], "points": [427, 282],
            "others": [{"driver_id": "..."}]}]}
```
`teams` in constructors' championship order; `drivers[0]` is the higher in the drivers' championship; `others` lists anyone else who drove for the team.

### Task A: backend (worktree `feat/season-review-api`, one Sonnet agent)

- New `backend/app/data/season_review.py` (queries + pure computation, each function small; split into a package if it passes ~300 lines) using the f1db query helper already used by `app/data/champions.py`.
- Three routes in `backend/app/api/routers/champions.py`, next to `/champions/{year}`.
- TDD: tests first in `backend/tests/test_season_review.py` with a small in-memory f1db fixture (copy the pattern `test_champions*` uses): ties, an unrun round, DNF/DNS/NC text, pit-lane start excluded from places gained, pole ≠ qualifying P1, a team with three drivers, a one-driver team, a season with no qualifier for `classified_every_race`, and the route error path.
- Gates: `.venv/bin/python -m pytest -q` (100 %), Ruff lint + format, heavy commands behind the lock.

### Task B: frontend (worktree `feat/season-review-ui`, one Sonnet agent, starts from the contract above)

- In `frontend/app/race-control/champions/[year]/`: `seasonReviewModel.ts` (pure formatting: award figure/unit/sign, grid cell kind, computed grid title, teammate split widths), `SeasonAwards.tsx`, `ResultsGrid.tsx`, `TeammateBattles.tsx`, loaders in `useChampionsSections.ts` and types in `app/lib/server/champions.ts`, following the existing `useSeasonDetail` / `Section` pattern: each section its own fetch and skeleton, stale data kept on refresh failure.
- Add the three sections to `SeasonDetailView.tsx` after the existing content, under a "Season in review" eyebrow, using `SectionHead`.
- Kit first: `SectionHead`, `Section`/`SectionSkeleton`, `DriverName`, `TeamName`, `EYEBROW`/`DISPLAY`, `Tooltip` for grid cells, team colour from the existing team-colour helper. Layout: awards 2 columns on mobile, 4 from `lg`; grid scrolls horizontally inside its panel with the driver column sticky; teammate cards 1 column on mobile, 2 from `lg`.
- Accessibility: the grid is a real `<table>` with a caption naming the computed title; each cell's tooltip and `aria-label` say "Round 5, Canada: P3" / "Round 2, China: did not finish".
- TDD for the model and each component; gates: `npm run lint`, `typecheck`, `test:coverage` (100 % per file), `build`, Playwright (extend the champions spec with one check that the three sections render for a mocked season). Prettier on changed files only. Delete `frontend/AGENTS.md` after any `next dev`.

### Coordinator

Merges A then B into dev after pinging `f1-ai-dc`, runs the full gates and Playwright, renders the page against local backend data, compares with the mockup, runs `graphify update .`, and commits on dev (never pushes).

---

## Off-season Race Control (user request 2026-12-06, ahead of the queue)

Mockup: [`off-season-mockup.html`](off-season-mockup.html), real 2026 f1db data.

### What and why

Once the season is over, `/race-control` should stop showing a dead weekend. It shows the finished season and what's known about the next one.

### Decisions

- **Season of record** = the latest year with a Grand Prix classification in f1db, not the clock. On 1 January the clock says 2027, but f1db has no 2027 results.
- **Complete** = every round of that year in f1db's `race` table has a classification.
- **Mode (user, 2026-12-06):**
  - `off_season` while the season of record is complete, until 1 January of the next season (00:00 UTC).
  - It flips to `season` from then, but only if f1db has that season's calendar. The weekend Command Center reads f1db alone: on 2026-12-06 every 2027 overview segment failed with "f1db has no calendar for 2027 yet". A scratch f1db with a 2027 calendar served all five segments.
  - `switches_at` = 1 January when f1db has the calendar, otherwise null. `switch_waits_for: "f1db_calendar"` names the wait.
  - The earlier "7 days before testing / round 1" rules were replaced by this one.
- **Next season's calendar:** OpenF1 `meetings` + `sessions` first (OpenF1 already had all 24 rounds of 2027, plus testing in Sakhir, on 2026-12-06), then f1db, then Jolpica. Each remote source is cached for 24 h, and a failure for 5 min. `next.testing` gives the first pre-season test. **Nothing is typed in by hand.**
- **Venue flags** (only when the calendar comes from f1db, where circuit ids are canonical):
  - `new` = the circuit has never held a Grand Prix (`circuit.total_races_held` = 0).
  - `returning` = held one before, but not in the season of record.
  - Jolpica rows carry no flag.
- **Sprint weekends** = rounds with a sprint date (f1db `sprint_race_date`; Jolpica `Sprint`).
- **The off-season view** replaces the weekend hero and weekend panels. In order:
  - The hero: champion, constructors' champion, decided round, and four tiles.
  - The next-season panel: the unpublished state, or the published state with the countdown (`Countdown` kit), round and sprint count, and a calendar list with venue flags.
  - "{year} in review": four award tiles (`wins`, `poles`, `places_gained`, `classified_every_race`) from the season-review awards endpoint, linking to `/race-control/champions/{year}`.
  - Final standings: drivers' top 10 and every constructor (`RankBars`).
  - Then the existing glance boards (SeasonBoard, RecordBook …), unchanged.
- **Colours:** gold for the champion, decided round and P1. Silver and bronze for P2/P3 standings numbers. `--rc-blue` for the "Sprint" and venue tags (info). Team colours as data.
- **Loading:** the status is its own seeded segment. Until it resolves, the hero slot shows its skeleton. Each off-season section is its own `Section` with its own skeleton and request (status, champions season detail, awards, standings), reusing existing endpoints.

### Contract

`GET /api/race-control/season-status`

```json
{"mode": "off_season", "season": 2026, "complete": true, "switches_at": null,
 "next": {"year": 2027, "published": false, "source": null, "checked": ["f1db", "jolpica"],
          "rounds": 0, "sprints": 0, "first": null, "venues": []}}
```

Published:

```json
"next": {"year": 2027, "published": true, "source": "f1db", "checked": ["f1db"], "rounds": 24, "sprints": 10,
         "first": {"round": 1, "code": "AUS", "name": "Australian Grand Prix", "date": "2027-03-07", "start": "2027-03-05T01:30:00Z"},
         "venues": [{"round": 1, "code": "AUS", "name": "Australian Grand Prix", "date": "2027-03-07", "sprint": false, "flag": null}]}
```

- `start` is the first session's UTC start when known; otherwise null, and the countdown runs to the race date.
- Errors use `client_error`.
- The route sits in a new `backend/app/api/routers/season_status.py`, so it stays clear of `race_control.py`.

### Task OA: backend (worktree `feat/off-season-api`, one Sonnet agent)

- `app/data/season_status.py` (pure decisions plus f1db queries), a Jolpica `schedule(year)` in `app/data/jolpica.py`, the router, and registration in `app/api/routes.py`.
- TDD covers: the season of record vs the clock, a complete vs incomplete season, unpublished, published by f1db, published by Jolpica (no flags), new vs returning venues, the 7-day switch, a Jolpica failure (unpublished, with `checked` still listed), and the cache.
- Gates: full pytest at 100 %, Ruff.

### Task OB: frontend (worktree `feat/off-season-ui`, one Sonnet agent, against the contract)

- `frontend/app/race-control/offseason/`: `OffSeasonView.tsx`, `OffSeasonHero.tsx`, `NextSeasonPanel.tsx`, `ReviewHighlights.tsx` (reuses the champions `SeasonAwards` through an `only` prop rather than a copy), `FinalStandings.tsx`, `offSeasonModel.ts`.
- `page.tsx` adds the status seed. `CommandCenterView.tsx` chooses between the off-season view and today's view from the status. While the status is pending, it shows the hero skeleton and doesn't render the weekend panels.
- Kit first: `PageHero`, `StatTile(s)`, `Countdown`, `RankBars`, `SectionHead`, `Section`, names kit.
- TDD and all frontend gates, including Playwright: off-season unpublished, off-season published (mocked 2027), status in `season` mode renders today's view, and status failure falls back to today's view.

### Coordinator

Ping `f1-ai-dc` (CommandCenterView was its U6), merge OA and OB in a combined worktree, run all gates, render against real f1db, fast-forward dev, and update STATUS.

### Decided: no change to other pages (user, 2026-12-06)

Every other page uses `currentSeason()` = the clock year. On 1 January, Standings, Teams & Drivers and the rest will ask for 2027, which has no data. The user chose to leave them on the clock year: by then the 2027 calendar should be out. Until round 1, those pages show 2027 without results.

## Feature 2: Title odds

Mockup: [`odds-mockup.html`](odds-mockup.html), real 2026 standings with odds from the prototype model.

### What and why

The Standings page shows the points race. A new **Title odds** section shows how often each driver (and constructor) wins the title when the rest of the season is simulated from current form, after every round so far: who was favourite when, and when the title was decided.

### Why its own model

The race model's probabilities (M3) stay `None` until a `calibration.json` ships, and they exist only for a weekend someone computed. Title odds need every remaining round, so they use a separate, season-level model that is fitted and gated against baselines.

Prototype (2026-12-06), walk-forward over 240 rounds of 2014–2025, Brier summed over drivers, lower is better: "leader wins" 0.546; model with form over the last 10 Grands Prix and tau ≈ 12: 0.346.

### Decisions

- **Model** (`backend/app/ml/season_odds.py`). For each driver, a form score = mean finishing position over their last `K` Grands Prix (any season; unclassified counts as 20), shrunk towards 11 with weight n/(n+3). DNF chance = (unclassified + 1.5) / (n + 10). Each remaining Grand Prix and sprint is drawn with the M1 Plackett–Luce sampler (`app/ml/simulate.py`: make `_finishing_positions` public as `finishing_positions` and update `calibration.py`), and the points table maps positions to points. Constants are named in the module.
- **Fit and gate** (`backend/scripts/fit_season_odds.py`, writes `backend/models/season_odds.json`). Grid: `K` ∈ {6, 8, 10, 12}, tau ∈ {4, 6, 8, 12, 16, 20}.
  - Walk-forward: for each test season from 2016, pick the best (K, tau) on earlier seasons from 2014, and score that season. Report the mean held-out Brier against two baselines: leader wins, and odds in proportion to points.
  - The final parameters are fitted on all complete seasons.
  - The artifact records tau, K, simulations, seasons, the three Brier scores and `generated_at`.
  - **Gate:** the endpoint serves odds only if the artifact exists and the model's held-out Brier beats both baselines. Otherwise it returns `available: false` with the reason.
- **Starting points** = f1db `race_driver_standing` / `race_constructor_standing` after the round, which already includes sprints, fastest-lap points and penalties.
- **Remaining events** = rounds of the year without a Grand Prix classification. A round has a sprint if f1db gives it a `sprint_race_date` or a sprint result.
- **Points tables:**
  - Grand Prix: 25-18-15-12-10-8-6-4-2-1.
  - Sprint: 8…1 from 2022, 3-2-1 in 2021.
  - Fastest-lap points (2019–2024) are not simulated; the code says so with `shortcut:`.
- **Who races:** drivers in the latest round's classification. Anyone else keeps their points and scores nothing more. A team's simulated points are the sum of its racing drivers'.
- **Ties** are broken by count-back on wins (real plus simulated), then at random.
- **Decided:** when `app/data/title_rule.decided` says no rival can catch the leader, that round and every later one read 100 % for the leader, with no simulation. `decided` gives the first such round. The model's own 99.9…% never reads 100 %: show ">99.9 %", and "<0.1 %" for tiny non-zero odds.
- **Starts after round 1:** with no round run, the response says "Odds start after round 1". Carrying last season's form across car and driver changes would mislead.
- **Determinism and cost:** the seed is fixed per (year, round). The latest round uses 10,000 simulated seasons; each earlier round uses 4,000. The whole response is cached per year, kind and f1db version, using the champions `_cache` pattern, and computed in `asyncio.to_thread`.
- **Chart:** the title is computed, e.g. "Antonelli favourite from round 4, decided in round 19" (favourite = most likely, unbroken to the latest round), or "Verstappen 62 % after round 14" while open. The lines are entrants who reached 10 % at any point. Teammates share the team colour, so the second driver's line is dashed. Gold marks the decided round and the champion only once decided.
- **What-if** ("if Hamilton wins Monaco") is a later task, 2C, after 2A and 2B land.

### Contract

`GET /api/standings/{year}/title-odds?kind=drivers|constructors` (default `drivers`; any other kind → 422). New router `backend/app/api/routers/title_odds.py`, registered in `app/api/routes.py`; errors use `client_error`.

```json
{"year": 2026, "kind": "drivers", "available": true, "reason": null,
 "model": {"form_races": 10, "tau": 12.0, "simulations": 10000,
           "backtest": {"model": 0.346, "leader": 0.546, "points": 0.41, "seasons": [2016, 2025]}},
 "decided": {"round": 19, "entrant": {"id": "kimi-antonelli", "name": "Kimi Antonelli", "last_name": "Antonelli", "code": "ANT", "team_id": "mercedes", "team_name": "Mercedes"}},
 "rounds": [{"round": 1, "code": "AUS", "decided": false,
             "odds": [{"entrant": {"id": "george-russell", "...": "..."}, "pct": 32.8, "points": 25}]}]}
```

- `odds` lists entrants with `pct > 0`, highest first; `pct` has one decimal and is 100.0 only when that round is `decided`.
- For constructors, `entrant` is `{id: team_id, name: team_name}`, with no code or last name.
- With nothing run yet, or no artifact, or a failed gate: `available: false`, `rounds: []`, and a plain `reason`.

### Task 2A: backend (worktree `feat/title-odds-api`, one Sonnet agent)

- `app/ml/season_odds.py` (form, the season simulation, count-back, decided handling: pure and small), `app/data/title_odds.py` (f1db queries, cache, assembling the response), the router, and `scripts/fit_season_odds.py`.
- Run the fit behind the heavy lock and commit `models/season_odds.json`. Report the walk-forward table.
- TDD covers:
  - form shrinkage
  - DNF chance
  - points tables by year
  - a tie broken by count-back
  - a driver who stopped racing keeps their points
  - a decided round reads 100 %
  - before round 1
  - a missing artifact, and an artifact that fails the gate
  - constructors summing their drivers
  - the 422 on a bad kind
  - determinism (same seed, same odds)
- Gates: full pytest at 100 %, Ruff.

### Task 2B: frontend (worktree `feat/title-odds-ui`, one Sonnet agent, against the contract)

- In `frontend/app/race-control/standings/`:
  - `titleOddsModel.ts`: computed title, formatting <0.1 / >99.9, which lines to draw, which line is dashed.
  - `TitleOdds.tsx`: a Recharts line chart using `chartTheme` and `useChartAnimation`, plus the side panel for the selected round.
  - The loader in `useStandingsSections.ts`, as its own `useSection` with its own skeleton.
- Add the section to `StandingsView.tsx` after the title-race chart, as its own `SectionHead` index.
- Drivers/Constructors uses the kit `Segmented`.
- Round selection: hovering or focusing the chart selects a round, plus a labelled native range input for the keyboard. Default is the latest round.
- The footnote says it is a model estimate, does not know about upgrades, penalties or driver changes, and gives the backtest figures.
- Unavailable state: the reason in plain text, never a blank chart.
- TDD and all frontend gates, including Playwright: the section renders for a mocked season, the unavailable state, and the Segmented switch.

### Coordinator

Before merging, ping `f1-ai-dc`. Then merge 2A and 2B in a combined worktree, run all gates, render against real f1db (backend `ALLOWED_ORIGINS` set to the dev port), compare with the mockup, fast-forward dev, and update STATUS.

---

## Feature 2C: Title-odds what-if

**Removed 2026-12-06:** the user found it confusing. See `docs/REMOVED_FEATURES.md`; the section below is kept as history.

Mockup: `what-if-mockup.html` (deleted; in git history). The what-if figures are from the real model on 2026 data. The chart and side panel above it are the older prototype, so their round-9 numbers differ from the table's; in the build the two **must** match (see Decisions).

### What and why

Under the title-odds chart, pick a driver and a finish for the **Grand Prix of the round after the selected one**. The section shows each contender's odds before and with that result.

Real example, after round 9 of 2026: if Hamilton won round 10, Antonelli goes 62.1 → 52.3 % and Hamilton 18.0 → 32.4 %. If Antonelli retired: 54.5 / 21.1 / 23.1 %. If Antonelli won (what happened): 79.6 %.

### Decisions

- **Scenario:** one fixed result, driver D finishes P(n) or DNF, in the next round's Grand Prix. The sprint of that weekend and every later event are simulated as usual.
- **Fixing the result:** for that event only, after `finishing_positions` draws a run:
  - take D out (cars behind D's drawn place move up one);
  - if D retires, D is NaN;
  - otherwise D goes to `min(n, classified others + 1)`, and the others at or behind that place move down one.
  - Points tables, count-back and ties are as in the base model.
- **Common random numbers:** the scenario uses exactly the seed and draws of the served odds for that round. "Before" is the served value for the round, identical to the side panel's numbers, and every difference comes from the scenario, not noise.
- **Allowed rounds:** `after_round` must be a run round before the last round of the season, and before the decided round for this kind (after it, every result reads 100 %, and the request returns the reason). D must be in the field of `after_round + 1` (its classification if run, else the latest round's field). `n` is from 1 to the field size, or `dnf`.
- **Actual:** if round `after_round + 1` has been run, also return the real odds after it and D's real result, so the UI can say what happened.
- **Kinds:** drivers and constructors. The fixed result is always a driver's; constructor odds follow from their drivers' points.
- **Colours:** changes in odds are neutral signed numbers. They are not `--rc-gain` (which means positions gained) and not red. Extend the `DeltaChip` kit part with a neutral tone rather than copying it. Team colours mark entrants, as elsewhere.

### Contract

`GET /api/standings/{year}/title-odds/what-if?kind=drivers&after_round=9&driver=lewis-hamilton&finish=1` (`finish` = 1…N or `dnf`). Under `limit_heavy`, with an LRU cache of 256 keyed by (year, kind, f1db version, after_round, driver, finish).

```json
{"year": 2026, "kind": "drivers", "available": true, "reason": null,
 "after_round": 9, "at": {"round": 10, "code": "BEL", "name": "Belgian Grand Prix", "sprint": false},
 "fixed": {"driver": {"id": "lewis-hamilton", "name": "Lewis Hamilton", "last_name": "Hamilton", "code": "HAM", "team_id": "ferrari", "team_name": "Ferrari"}, "finish": "P1"},
 "field": [{"id": "kimi-antonelli", "code": "ANT", "...": "..."}],
 "rows": [{"entrant": {"...": "..."}, "before": 62.1, "after": 52.3}],
 "actual": {"result": "P1", "driver_result": "P4", "odds": [{"entrant": {"...": "..."}, "pct": 81.8}]},
 "simulations": 10000}
```

- `rows` lists every entrant with `before` or `after` above 0, sorted by `after`, highest first.
- `field` is the drivers selectable for that round (for the picker), in championship order.
- `actual` is null when the round isn't run yet. In `actual`, `driver_result` is D's real result in that round ("P4", "DNF").
- A bad round, driver or finish → 422 with a plain `detail`. A decided round → 200 with `available: false` and the reason.

### Task WA: backend (worktree `feat/what-if-api`, one Sonnet agent)

- In `app/ml/season_odds.py`, an optional fixed result on `Scenario`, applied to event 0, as a pure helper `fix_result(positions, car, finish)`.
- In `app/data/title_odds.py`, `get_what_if(...)`, reusing `round_inputs` and the served seed (split the file if it passes ~400 lines). The route goes in `routers/title_odds.py`.
- TDD covers:
  - `fix_result`: P1, mid-field, last, DNF, a requested place beyond the classified field, and D retiring in the draw
  - common random numbers: before == served
  - each validation error, and a decided round
  - actual present or absent
  - constructors
  - the cache
- Gates: full pytest at 100 %, Ruff.

### Task WB: frontend (worktree `feat/what-if-ui`, one Sonnet agent, against the contract)

- `WhatIf.tsx` and `whatIfModel.ts` in `frontend/app/race-control/standings/`, under the title-odds panel, following the selected round.
  - Native `<select>`s styled like the kit (the driver from `field`, the finish P1…PN and DNF).
  - It defaults to the selected round's second-placed contender finishing P1.
  - Its own `useSection` fetch per scenario, with a skeleton, keeping the previous table dimmed while the next loads if the kit allows, otherwise a skeleton.
  - A computed title ("If Hamilton won round 10, Belgium" / "If Antonelli retired in round 10, Belgium").
  - The table: before, with this result, and change, using the neutral `DeltaChip`.
  - The "What actually happened" line.
  - Unavailable after the decided round, with the reason.
  - Hidden for the latest run round when it is the season's last.
- Responsive: the table scrolls horizontally on phones. Accessible: labelled selects, a table caption equal to the title, and a polite `aria-live` on the result.
- TDD, plus a Playwright spec: change the driver and finish, see the table update, and see the decided state.

## Feature 5: 2027 model readiness

Findings: [`model-2027-findings.md`](model-2027-findings.md), commit ee5de12. Summary:
- **Accuracy:** the model beats the grid in every part of the season. Sprint weekends and returning circuits need no change.
- **Two real problems:**
  1. A training leak at round 1.
  2. Round 1 of a new season cannot be predicted at all.

### Task 5A: fix the round-1 standings leak, retrain, recalibrate (worktree `feat/model-2027-leak`)

- **The bug:** `train.py` `_get_driver_standings` / `_get_constructor_standings` use `max(1, round - 1)`. For round 1 that reads the standings after round 1 of the same season, which include the race being predicted. Serving uses the previous season's final table.
  - **Fix:** for round 1, training reads the previous season's final table, exactly as serving does: one shared helper used by both, not two copies.
- **TDD:** round 1 reads `(year - 1, last round)`; round N > 1 reads `(year, N - 1)`.
- **Measure before and after** with `app/ml/evaluate.py`, paired per race:
  - R2+ Spearman and MAE, against the grid baseline and the current artifact.
  - Round 1, now honest.
  - The findings expect +0.004 Spearman on R2+ and about −0.03 MAE.
  - **Gate:** the retrained model must not be worse on R2+, and must still beat the grid overall. Otherwise stop and report.
- If it passes the gate:
  - Retrain with the project's own pipeline, and update `models/race_predictor.joblib` and `model.sha256`.
  - Rebuild `models/calibration.json` with the M2 calibration fit, keeping its coverage gate (whole-number-aware coverage inside [0.75, 0.85]; if outside, stop and report).
  - Record the before and after numbers in the findings file.
- **Note:** `TRAIN_YEARS` stays 2018–2026 in this task.

### Task 5B: round 1 of a new season can be predicted (worktree `feat/model-2027-round1`)

- **Calendar:** when f1db has no calendar for the year, `compute.py` falls back to the next-season calendar that `app/data/season_status` / `app/data/openf1/calendar.py` already read (OpenF1 first, then Jolpica).
  - It uses that calendar's circuit and date, so circuit history and OpenF1 meeting lookup work.
  - No circuit key is invented: if neither source has the round, it returns the current "unavailable" reason.
- **Roster:** when the season has no standings, seats or earlier round, the grid falls back to the previous season's last-weekend classified entry list (22 cars).
  - Each driver is labelled with a provisional note: "line-up from {year-1} {last GP}; 2027 seats not confirmed".
  - The weekend entry list (FIA/OpenF1) still overrides as soon as it exists, as today. `roster_violation` must pass.
- **Dry run:** the findings' stubbed round-1 run for 2027 Bahrain must produce a full prediction with the provisional label. Unit-test each fallback.
- **Don't** call production write endpoints. Predictions compute is owner-only.


---

## Feature 6: Full-throttle speed loss (energy view) in Telemetry Lab

Mockup: [`energy-mockup.html`](energy-mockup.html), from real OpenF1 car_data: Monza 2026 race, Antonelli's L53 (1:23.504) vs Verstappen's L37 (1:24.242).

### What and why

2026 cars run out of battery on long straights: speed falls with the throttle flat. Telemetry Lab's head-to-head already has both laps' speed, throttle, brake and gear on one distance axis (`/api/analysis/{year}/{round}/compare`, the `TraceRow` channels), so this is a **frontend-only** calculation and panel.

Real finding at Monza:
- Antonelli faded over 1,212 m of the lap, Verstappen over 369 m.
- Main straight: ANT −23 km/h over 399 m, VER −11 over 84 m.
- The straight from ~1,000 m: ANT −13, VER none.
- The straight from ~4,000 m: ANT −6, VER −22.

### Decisions

- **Run:** consecutive trace rows with throttle ≥ 99 and brake 0, at least 150 m long.
  - A run that touches the lap's end joins one that starts at distance 0 (the main straight crosses the line), so the start/finish straight is one run.
- **Fade:** from the run's top speed to its end. **Loss** = top speed − speed at the end, in whole km/h. **Length** = metres from the top speed to the end.
  - It counts only if loss ≥ 5 km/h. Name the constants: `MIN_RUN_M = 150`, `MIN_LOSS_KMH = 5`, `FULL_THROTTLE = 99`.
- **Pairing:** pair the two drivers' runs by overlapping distance.
  - Name each straight by the corner it leads into ("into T1"), using the corner positions the track map already has (`trackMapGeometry` / the MultiViewer corners in the compare or track-map payload).
  - Fall back to "from {m} m" when corners are missing.
- **Chart:** the existing head-to-head speed trace gets two thin lanes under the plot area, one per driver in team colour (the second driver dashed or hatched, as head-to-head already marks driver B), showing each driver's fade zones. Don't recolour the traces.
- **Title, computed:** "{A} faded at full throttle over {m} m, {B} over {m} m", or "Neither car faded at full throttle" when both are 0.
- **Table:** straight · A top · A loss · B top · B loss. "—" when there's no fade.
- **Honesty:** the meta and footnote say it is estimated from the speed trace, that F1 publishes no energy data, and that drag from active aero or a tow can look the same. Show it for every season, worded the same way.
- **Colours:** team colours as data; neutral for the rest. No gain green, no red text.

### Task E: frontend (worktree `feat/energy-ui`, one Sonnet agent)

- `frontend/app/race-control/telemetry/energyModel.ts` (pure: runs, wrap join, fades, pairing, naming, title) and `EnergyPanel.tsx`, rendered in `HeadToHeadPanel.tsx` under `TelemetryTraces`, with the lanes added to the speed trace (extend `TelemetryTraces` with an optional `fades` prop rather than copying it).
- TDD covers:
  - a run under 150 m
  - brake inside a run
  - a loss under 5 km/h
  - the lap-wrap join
  - pairing with one driver having no fade
  - naming with and without corners
  - both zero
- Plus a Playwright check on the telemetry spec's mocked comparison.
- Gates: lint, typecheck, vitest 100 % for touched files, full Playwright.

---

## Feature 8: Ghost lap replay in Telemetry Lab

Mockup: [`ghost-mockup.html`](ghost-mockup.html). It is a working player built from the real Monza 2026 laps (ANT L53 vs VER L37); open it and press Play.

### What and why

Two dots run the two selected laps on the circuit map, both starting at the line, with a live gap in seconds and metres and each car's speed. It is **frontend only**: the head-to-head `/compare` payload already has `trace.distance`, `speed_a`/`speed_b` and `delta`, plus `map {distance, x, y}`.

### Decisions

- **Time at distance, per car:** integrate distance over speed, then scale each lap to its official time. This is the same modelling the head-to-head already labels MODELLED, so reuse that `SourceBadge`.
  - Position at time t = the inverse of that curve, then `map` interpolated by distance (each car by its own fraction of the lap).
  - Gap in seconds = B's time at A's distance minus A's time there. Gap in metres = the distance difference.
- **Controls:**
  - Play/Pause, 1× / 4× / 8×, and a scrubber (a labelled native range input).
  - It starts **paused**: never autoplay. Under `prefers-reduced-motion`, the dots jump with the scrubber with no tweening.
  - Playback stops at the end of the lap.
  - Use requestAnimationFrame and cancel it on unmount. Nothing loops (CLAUDE.md motion rule: this is user-started playback, not a decorative loop).
- **Colours:** dots use `pairColours`, like the traces and the energy lanes. The track is `--rc-dim`. The leader title is computed: "{CODE} ahead".
- **Placement:** a "Replay" panel in `HeadToHeadPanel` after the energy panel. Reuse the existing track map geometry (`trackMapGeometry.ts`, the TrackMap scaling) rather than a new projection.
- **Accessibility:** the readout is in an `aria-live="polite"` region, updated at most every 500 ms, not every frame.

### Task G: frontend (worktree `feat/ghost-ui`, from dev)

- `ghostModel.ts` (pure: time curves, inverse, position, gaps), `GhostReplay.tsx` and `useReplayClock.ts` (rAF clock; testable with fake timers).
- TDD covers: equal laps keep a gap of 0, scaling to official times, the inverse at both ends, different lap lengths, reduced motion, pause/resume, end of lap, and unmount cancelling rAF. Plus a Playwright check: press Play, the clock advances, Pause stops it, and the scrubber moves the dots.
- Gates: lint, typecheck, touched files at 100 %, full Playwright.

---

## Feature 7: MCP server

User decisions (2026-12-07): **local stdio only** (no hosted endpoint: it would publish the SQL tool and need auth and rate limits) and **replace** the old FastF1/Ergast tools rather than keep both.

- `backend/mcp_server.py` registers every tool in `app.api.tools.TOOL_LIST` with FastMCP: same name, same description (the f1db schema travels with `query_f1_database`), same function. Adding a chat tool adds it to MCP.
- `main()` changes into `backend/` (f1db and the caches use relative paths, and clients start servers elsewhere), loads `backend/.env`, sets logging up on stderr, and only then imports the tools: importing them logs, and stdout is the protocol channel.
- No chat-router extras: no tool timeout, single-flight or per-IP rate limit. The client is the owner's own machine.
