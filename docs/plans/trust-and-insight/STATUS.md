# Status: trust and insight

Coordinator: session `f1-ai-7a`. Executors never edit this file; the coordinator updates it after each merge.

Plan approved 2026-12-05. Answers recorded in `PLAN.md`.

| Task | State | Branch / commit | Notes |
|---|---|---|---|
| S1 SQL authorizer | in progress | worktree agent | + value-size limit (audit) |
| S2 Signed turns | todo | | |
| S3 Signed identity | todo | | after S2 |
| S4 Fence + canary + links | todo | | after S3 |
| S5 | removed | | no paid OpenF1 |
| S6 Redaction | todo | | |
| S7 Headers / CSP / CORS | todo | | |
| S8 Rate limits + budget | todo | | after S4 |
| S9 Secret scanning | todo | | phase close: security-review |
| O1–O4 | todo | | after S6; O4 after M2 |
| E1–E4 | todo | | after S2, S4 |
| M1 Simulator | in progress | worktree agent | own lane |
| M2 Calibration | todo | | after M1 |
| M3 Probabilities in predictions | todo | | after M2 |
| U1–U3, U5, U6 | todo | | U4 removed; U1/U2 after M3 |

## Outside this plan

Session f1-ai-81 (security audit, 2026-12-05) owns: TtlCache eviction and unbounded cache keys (`app/utils/ttl_cache.py`, power-units `report._cache`), and Jolpica budget spend on `/grid` and `/stints` cache misses (`app/data/jolpica.py` and the service layer, not `race_control.py`).

## Handoff

When a session resumes: read this table, run `ListAgents` (one coordinator), and continue with the first `todo` whose dependencies are `done`.
