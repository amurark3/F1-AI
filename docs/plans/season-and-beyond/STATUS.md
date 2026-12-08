# Status: season and beyond

Coordinator: session `f1-ai-d3` (took over from `f1-ai-7a` 2026-12-06). Executors never edit this file.

| Feature / task | State | Branch / commit | Notes |
|---|---|---|---|
| 1A Season review API | done | 977caca, 9a1c546 | 3 routes under /api/champions/{year}/; team_name added after review |
| 1B Season review UI | done | c84b140, 48246c0 | checked against real f1db 2026 at 1440; gates + 99/99 e2e on the merged branch |
| 2A Title odds API + model | done | 67c2dc2, 240ba8f, c22c826 | held-out Brier 0.360 vs leader 0.529, points 0.739 (2016–2025); K=12, tau=12 |
| 2B Title odds UI | done | b70a665 | rendered against real f1db; e2e 103/103; local full test:coverage flaky under load (plain dev fails the same: 60 tests), CI to confirm |
| 2C What-if | removed | chore/remove-what-if | user found it confusing (2026-12-06); see docs/REMOVED_FEATURES.md |
| OA Off-season status API | done | 6f8cc1f, 3efbd25, 4990279 | OpenF1 → f1db → Jolpica calendar; switch 1 Jan UTC once f1db has next season's calendar (user, 2026-12-06) |
| OB Off-season Race Control UI | done | 0afdb47, 809ab21 | review tiles link to the season review; calendar scrolls inside its panel |
| Panel fit (user request) | done | d8a12b7, 259b329, 7188cbb | FitAside kit part; fixed Title odds, Rewind order tower, off-season calendar; every Race Control screen audited |
| 5 Findings | done | ee5de12 | model beats grid everywhere; no change for sprints/returning circuits; 2 fixes |
| 5A Round-1 leak + retrain + recalibrate | done | 8909003, 64b177e | R2+ +0.0026 Spearman / −0.026 MAE vs old model; R1 honest (grid parity); calibration coverage 0.840 |
| 5B Round 1 of a new season predictable | done | 0655b24 | 2027 Bahrain dry run: 22 cars, provisional line-up label |
| 6 Energy view (full-throttle speed loss) | done | b347eb1, d08c9da | on dev; lanes from pairColours; phone table drops top columns; lint/typecheck/816 vitest/113 e2e on merged dev |
| 8 Ghost-lap replay | done | 7b5dd7f + ring fix + sectors | rendered on real Monza 2026 (ANT L53 vs VER L37) with energy; start/finish line, sector ends + S1–S3 table (user request); B drawn as a ring so cars metres apart stay readable; lint/typecheck/113 e2e |
| Teammate colour + panel fit (user request) | done | cb48492 | plan archived (`git show 855578d:docs/plans/teammate-colour/PLAN.md`); real liveries first (only Audi, Haas, Cadillac moved); Playwright heights in the plan |
| Off-season calendar "Not in <last season>" tag | removed | 91d653d | OpenF1 location names change between years; f1db new/returning flags stay |
| 7 MCP server | done | d575744 | AI Engineer TOOL_LIST over local stdio (user, 2026-12-07); legacy tools replaced; stdio smoke: 16 tools listed, f1db SQL answered, logs on stderr |
| 4 Picks game | todo | | design a7bd6ab awaits approval |
