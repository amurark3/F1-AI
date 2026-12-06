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
