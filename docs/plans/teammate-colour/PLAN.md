# Teammates apart, panels that fit

Written 2026-12-06. The original plan is followed by the local implementation notes.

Two user requests in one plan:

1. **Teammate colour.** A driver's colour is their team's colour, so wherever colour is the only clue to *who* a mark is,
   teammates look identical (HAD and VER both blue in Telemetry head-to-head), and close team colours collide (three blues,
   three reds).
2. **Panel fit.** The design-director rule now offers three fixes when two side-by-side panels hold very different amounts:
   **scroll** (cap the long panel at its partner's height, sticky header; for scan-and-look-up rows), **stack** (full width),
   **shrink** (long panel takes the main column, the short one becomes a strip, hero line or narrow aside). Stacking is no
   longer the default.

## The colour rule

Colour may tag a team; it never identifies a driver on its own. Every mark that stands for a driver carries its code (or
sits on a row next to the name). Team colour alone is used only where one mark = one team. No per-driver palette: at most
~4 coloured driver series per chart, everything else `rc.dim`.

**Decided (user, 2026-12-06): option A for two-driver comparisons.** Each driver keeps their team colour; when both are in
the same team, or the two colours are too close, driver B switches to `--rc-ink` (white). Driver B is also dashed in line
charts, and every number carries a code chip, so colour is never the only carrier.
Open for the mockup: the light-team case (Haas `#B6BABD`, Cadillac `#E0D4B8`) where white is itself close to A. Choose
the fallback that passes the distinctness test below.

## Audit

Read from the code (66 files that use team colour). Heights not yet measured in a browser.

### Colour: broken (colour is the only identity)

| Screen | Files | Problem |
|---|---|---|
| Telemetry → Head-to-head | `telemetry/headToHeadModel.ts` (`pairColours`), `HeadToHeadCards.tsx`, `HeadToHeadCard.tsx`, `TelemetryTraces.tsx` | Both drivers in team colour; sector times have no code; "HAD +0.021" doesn't say who was faster; mini-sector map is solid vs dashed in one colour (dashes read as gaps) |
| Season rail + all-races popover | `ui/race-picker/railModel.ts`, `SeasonRail.tsx`, `AllRacesPopover.tsx` | Tick colour = winning team, winner only in the tooltip |
| Champions → season → Round by round | `champions/[year]/RoundByRound.tsx`, `seasonDetailModel.ts` | Same; pre-palette teams all fall to `NEUTRAL_TEAM_COLOR` grey |
| Debrief → Lap leaders | `debriefs/LapLeaders.tsx` | Laps coloured by team, legend lists drivers; two McLaren leaders merge into one orange run |

### Colour: weaker (end labels exist, same-colour lines cross mid-chart)

- Rewind lap chart leaders: `rewind/lapChartModel.ts`
- Debrief race trace podium: `debriefs/raceTraceModel.ts`
- Debrief grid-to-finish highlighted lines: `debriefs/debriefModel.ts` (`SlopeChart` items)

### Colour: already solved (the pattern to reuse)

- Title odds: second driver of a team dashed + legend note (`standings/titleOddsModel.ts`)
- Tyre degradation: same idea, its own copy (`telemetry/DegradationCharts.tsx` `paceStyles`)

### Colour: fine (name beside the swatch)

Tables, timing tower, starting grid, rank bars (overtakes, race pace, reach), Call chart, teammate battle cards, circuit
history, podium, power-unit pages.

### Palette collisions (`lib/teamColors.ts`)

- Reds: Ferrari `#E8002D`, Audi `#FF0000`, brand `--f1-red` `#e10600` (Audi breaks "red is the brand accent only")
- Blues: Red Bull `#3671C6`, Racing Bulls `#6692FF`, Williams `#64C4FF`
- Near-white: Haas `#B6BABD`, Cadillac `#E0D4B8`, both close to `--rc-ink`
- Greens: Mercedes `#27F4D2`, Aston Martin `#229971` (Kick Sauber kept for history)

### Panel fit

The panel-fit pass (d8a12b7, 7188cbb) already fixed Title odds, the Rewind order tower and the off-season calendar with
`app/ui/FitAside.tsx`. Remaining candidates under the new three-way rule:

| Section | Files | Holds | Fix |
|---|---|---|---|
| Rewind → What changed | `rewind/RewindView.tsx` (`items-start lg:grid-cols-[7fr_5fr]`), `LapChanges.tsx`, `FlagToFinal.tsx` | ~5 position changes (0–15 by lap) vs a 19–22-row classification | **Scroll**: classification in `FitAside` at the changes panel's height, sticky column header, `frameClassName` minimum so 0–1 changes don't leave a 2-row window |
| Power units → grid places | `power-units/GridPlacesRanking.tsx` | 22-car ranking vs one short car card, `items-start` | **Shrink**: car card becomes a sticky aside, as Standings already does (`lg:sticky lg:top-21`) |
| Debrief → Who moved, who paid | `debriefs/DebriefSections.tsx` | 560 px slope chart vs penalties + overtakes (penalties 0 → many) | Measure the worst case first; **scroll** the penalties list only if it outgrows the chart |
| Telemetry → Head-to-head | `telemetry/HeadToHeadPanel.tsx` (`lg:grid-cols-2`) | mini-sector map is much taller than the delta chart | Decide in the H2H mockup (phase 0), built in phase 2 |

Fine as they are: Grand Prix Results / Grid / Sessions / Prediction review (`3fr_1fr` narrow aside, already the shrink
pattern), Standings (sticky aside), weekend schedule vs circuit history, final standings (top N vs 11 is comparable),
Command Center row, Title leaderboard, driver page pair.

## Phases

Each model, hook and resolver change starts with a failing test (project TDD rule). Gates per `CLAUDE.md`.

**0. Mockups (design-director, coordinator, no build).**
- Head-to-head: sector tile with code chips, faster time bold and bright, slower muted, delta phrased "HAD 0.021 s faster";
  mini-sector map in A/B colours, both solid; delta chart with shaded halves labelled "VER ahead" / "HAD ahead"; the
  map/delta layout under the panel-fit rule.
- Lap leaders as merged runs with the code inside each run (per run, not per lap).
- Season rail and Round by round with the winner's code above each tick (desktop; tooltip on mobile).
- Rewind "What changed" with the scrolling classification.
- New values for the colliding team colours.

**1. Palette and pair colours (models).**
- `lib/teamColors.ts`: new values from the mockup; a test that fails when two current-season teams, or a team and
  `--f1-red` / `--rc-ink`, are closer than a set colour distance.
- `headToHeadModel.ts` `pairColours`: option A with the fallback; tests for same team, close colours, light team.
  Ghost replay (`GhostReplay.tsx`, on dev since c9d2d4e) also uses `pairColours`: A is a solid dot, B a hollow ring one
  size larger, labels on opposite sides, because the cars can run metres apart (Monza). Run its tests and check that a
  white B ring still reads on the `--rc-dim` track, including when it overlaps A.

**2. Head-to-head page.** `HeadToHeadCards.tsx`, `HeadToHeadCard.tsx`, `TelemetryTraces.tsx`, `HeadToHeadPanel.tsx`.
Waits for `feat/energy-ui` (f1-ai-7a), which edits `HeadToHeadPanel.tsx` and `TelemetryTraces.tsx` and adds a `fades`
prop: per-driver lanes under the speed trace in team colours, second driver dashed. Once it lands, the lanes take the
same option-A `pairColours` as the traces, so the two never disagree; the phase-0 mockup includes the lanes.

**3. Strips.** `LapLeaders.tsx`; `railModel.ts`, `SeasonRail.tsx`, `AllRacesPopover.tsx`; `RoundByRound.tsx` +
`seasonDetailModel.ts`.

**4. Multi-line charts.** Move "second driver of a team is dashed" into one `app/ui/` helper (from `titleOddsModel.ts`
and `paceStyles`), apply it to `lapChartModel.ts`, `raceTraceModel.ts`, `debriefModel.ts`, and move `DegradationCharts`
onto it. Title odds moves onto it too: the what-if was dropped (`chore/remove-what-if`, 52d7db8), so read the standings
files fresh from dev before editing them.

**5. Panel fit.** Rewind "What changed" (scroll), power-units ranking (shrink), debrief "Who moved" (measure, then scroll
if needed). Measure rendered heights at 1440 px with Playwright on real data before and after.

Phases 2–5 touch disjoint files and can run in parallel worktrees once 0 and 1 are done (4 and 5 both reach into
`rewind/` and `debriefs/`, but different files).

## Coordination

- The season-and-beyond coordinator (f1-ai-d3 since 2026-12-06, before that f1-ai-7a) merges into local dev; check
  `ListAgents` for the current one and ping it before any merge to dev.
- Pushing dev to PR #127 is the user's call; nothing gets pushed without it.
- In flight elsewhere (as of 2026-12-06): `feat/energy-ui` (telemetry head-to-head, see phase 2). Ghost replay (uses
  `pairColours`, see phase 1) is already on dev. `feat/model-2027-*` (backend ML). Nothing else in this plan overlaps.

## Local implementation

[Desktop and phone mockup](mockup.html)

Driver A keeps their team colour. For teammates and visually close liveries, driver B uses primary ink, with `--rc-comparison` (magenta `#f800b8`, the colour furthest from every team and timing colour) reserved for a near-white A such as Cadillac. The palette checks use a minimum Oklab distance of 0.11 between current teams, brand red and primary ink. The comparison checks use 0.13 for the smaller marks and adjacent track segments.

**Palette (user, 2026-12-07): real liveries first.** Ferrari stays `#E8002D` and Racing Bulls `#6692FF`; Ferrari is the one team exempt from the brand-red distance check. Only Audi (`#FF0000` → `#AC509C`: the whole red family is taken by Ferrari, brand red, red text and Alpine, and burgundies fall under 3:1 on `--surface`), Haas (`#B6BABD` → `#9CA3AF`, off white) and Cadillac (`#E0D4B8` → `#DFCEA5`) moved. A review on 2026-12-07 rejected the first pass's coral Ferrari, lavender Racing Bulls and indigo fallback (the indigo sat 0.036 from Racing Bulls).

The mini-sector map and gap chart share a compact desktop row. Both drivers use solid map segments, with the driver and time gained available for each stretch. Driver B keeps the dash in line charts, hatch in speed-loss lanes and ring in the replay. The season rail and Champions ribbon read the winner's code from f1db, including shared winners on historical ribbons.

### Playwright measurements at 1440 px

| Real data | Before | After |
|---|---:|---:|
| Monza qualifying, head-to-head map and gap row | 641 px | 415 px |
| Mexico City, Rewind classification on a quiet lap | 674 px | 288 px, sticky column header |
| Power units, ranking and shared car widths | 698 / 498 px | 892 / 304 px, sticky car card |
| Miami, Debrief slope chart and penalties/overtakes column | 873 / 1236 px | 857 / 857 px |

Miami had the most recorded penalties in the 2026 local data (12). Its penalty list scrolls in a 360 px viewport and the overtakes card stays visible below it. In Monza qualifying, the white HAD ring remained visible around the solid VER dot where both started at the same position.
