# Status: trust and insight

Coordinator: session `f1-ai-dc` (took over 2026-12-05; `f1-ai-7a` died mid-run). Executors never edit this file; the coordinator updates it after each merge.

Plan approved 2026-12-05. Answers recorded in `PLAN.md`.

| Task | State | Branch / commit | Notes |
|---|---|---|---|
| S1 SQL authorizer | done | 8012ad6 | + value-size limit (audit); dropped an unbriefed subquery LIMIT wrap |
| S2 Signed turns | done | 92a0115 | CHAT_SIGNING_KEY still to set on Render |
| S3 Signed identity | todo | | after S2 |
| S4 Fence + canary + links | todo | | after S3 |
| S5 | removed | | no paid OpenF1 |
| S6 Redaction | done | 6596958 | |
| S7 Headers / CSP / CORS | todo | | |
| S8 Rate limits + budget | todo | | after S4 |
| S9 Secret scanning | todo | | phase close: security-review |
| S10 Hardening sweep | todo | | audit §6 notes |
| S11 Chat retention | todo | | after S3 |
| O1–O4 | todo | | after S6; O4 after M2 |
| E1–E4 | todo | | after S2, S4 |
| M1 Simulator | done | f638fc4 | |
| M2 Calibration | todo | | after M1 |
| M3 Probabilities in predictions | todo | | after M2 |
| U1–U3, U5, U6 | todo | | U4 removed; U1/U2 after M3 |

## Outside this plan

Session f1-ai-81 (security audit, 2026-12-05) owns: TtlCache eviction and unbounded cache keys (`app/utils/ttl_cache.py`, power-units `report._cache`), and Jolpica budget spend on `/grid` and `/stints` cache misses (`app/data/jolpica.py` and the service layer, not `race_control.py`).

Audit report (read-only, outside the repo): `~/security-audit-skill/F1-AI/run-1/REPORT.md`. All 11 findings are mapped to S1, S2, S8, S9 or the f1-ai-81 cache branch, and the §6 notes to S4, S7, S8, S9, S10 and S11.

## Handoff

When a session resumes: read this table, run `ListAgents` (one coordinator), and continue with the first `todo` whose dependencies are `done`.
