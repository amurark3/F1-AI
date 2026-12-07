# Status: season and beyond

Coordinator: session `f1-ai-7a`. Executors never edit this file.

| Feature / task | State | Branch / commit | Notes |
|---|---|---|---|
| 1A Season review API | done | 977caca, 9a1c546 | 3 routes under /api/champions/{year}/; team_name added after review |
| 1B Season review UI | done | c84b140, 48246c0 | checked against real f1db 2026 at 1440; gates + 99/99 e2e on the merged branch |
| 2A Title odds API + model | done | 67c2dc2, 240ba8f, c22c826 | held-out Brier 0.360 vs leader 0.529, points 0.739 (2016–2025); K=12, tau=12 |
| 2B Title odds UI | done | b70a665 | rendered against real f1db; e2e 103/103; local full test:coverage flaky under load (plain dev fails the same: 60 tests), CI to confirm |
| 2C What-if | todo | | after 2A/2B |
| OA Off-season status API | done | 6f8cc1f, 3efbd25, 4990279 | OpenF1 → f1db → Jolpica calendar; switch 1 Jan UTC once f1db has next season's calendar (user, 2026-12-06) |
| OB Off-season Race Control UI | done | 0afdb47, 809ab21 | review tiles link to the season review; calendar scrolls inside its panel |
| Panel fit (user request) | done | d8a12b7, 259b329, 7188cbb | FitAside kit part; fixed Title odds, Rewind order tower, off-season calendar; every Race Control screen audited |
| 5 Findings | done | ee5de12 | model beats grid everywhere; no change for sprints/returning circuits; 2 fixes |
| 5A Round-1 leak + retrain + recalibrate | in progress | feat/model-2027-leak | gated on evaluate.py and calibration coverage |
| 5B Round 1 of a new season predictable | in progress | feat/model-2027-round1 | calendar + provisional roster fallbacks |
| 6 Energy / clipping view | todo | | |
| 8 Ghost-car replay | todo | | |
| 7 MCP server | todo | | after trust-and-insight S9 |
| 4 Picks game | todo | | design a7bd6ab awaits approval |
