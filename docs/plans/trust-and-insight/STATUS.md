# Status: trust and insight

Coordinator: session `f1-ai-dc` (took over 2026-12-05; `f1-ai-7a` died mid-run). Executors never edit this file; the coordinator updates it after each merge.

Plan approved 2026-12-05. Answers recorded in `PLAN.md`.

| Task | State | Branch / commit | Notes |
|---|---|---|---|
| S1 SQL authorizer | done | 8012ad6 | + value-size limit (audit); dropped an unbriefed subquery LIMIT wrap |
| S2 Signed turns | done | 92a0115 | CHAT_SIGNING_KEY set on Render 2026-12-05 (saved, goes live with the next main deploy) |
| S3 Signed identity | in progress | task/s3 (.claude/worktrees/task-s3) | |
| S4 Fence + canary + links | todo | | after S3 |
| S5 | removed | | no paid OpenF1 |
| S6 Redaction | done | 6596958 | |
| S7 Headers / CSP / CORS | in progress | task/s7 (.claude/worktrees/task-s7) | |
| S8 Rate limits + budget | todo | | after S4 |
| S9 Secret scanning | todo | | phase close: security-review |
| S10 Hardening sweep | in progress | task/s10 (.claude/worktrees/task-s10) | audit §6 notes; model-digest item held until M2 merges (both edit promote.py); power-units cache item is on fix/audit-caches |
| S11 Chat retention | todo | | after S3 |
| O1–O4 | todo | | after S6; O4 after M2 |
| E1–E4 | todo | | after S2, S4 |
| M1 Simulator | done | f638fc4 | |
| M2 Calibration | in progress | task/m2 (.claude/worktrees/task-m2) | coverage outside [0.75, 0.85] → ask the user before M3 |
| M3 Probabilities in predictions | todo | | after M2 |
| U1–U3, U5, U6 | todo | | U4 removed; U1/U2 after M3 |

## Outside this plan

Session f1-ai-81 (security audit, 2026-12-05) owns: TtlCache eviction and unbounded cache keys (`app/utils/ttl_cache.py`, power-units `report._cache`), and Jolpica budget spend on `/grid` and `/stints` cache misses (`app/data/jolpica.py` and the service layer, not `race_control.py`).

Audit report (read-only, outside the repo): `~/security-audit-skill/F1-AI/run-1/REPORT.md`. All 11 findings are mapped to S1, S2, S8, S9 or the f1-ai-81 cache branch, and the §6 notes to S4, S7, S8, S9, S10 and S11.

fix/audit-caches: merged 2026-12-05 (4f49336 TtlCache bound + power-units cache, 2128a58 Jolpica skips rounds not on the f1db calendar + grid qualifying cache). Known limit: no Jolpica fallback for a season f1db hasn't published a calendar for.

## Handoff

When a session resumes: read this table, run `ListAgents` (one coordinator), and continue with the first `todo` whose dependencies are `done`.

An in-progress row whose agent is gone: check its worktree (`git log dev..`, `git status`), then relaunch one agent on it to continue from there, not from scratch.
