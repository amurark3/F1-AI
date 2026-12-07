# Status: trust and insight

Coordinator: session `f1-ai-dc` (took over 2026-12-05; `f1-ai-7a` died mid-run). Executors never edit this file; the coordinator updates it after each merge.

Plan approved 2026-12-05. Answers recorded in `PLAN.md`.

| Task | State | Branch / commit | Notes |
|---|---|---|---|
| S1 SQL authorizer | done | 8012ad6 | + value-size limit (audit); dropped an unbriefed subquery LIMIT wrap |
| S2 Signed turns | done | 92a0115 | CHAT_SIGNING_KEY set on Render 2026-12-05 (saved, goes live with the next main deploy) |
| S3 Signed identity | done | 8719efc | tail order USER_TOKEN then TURN_SIG; new visitors' messages are saved (S8/S11 cap growth) |
| S4 Fence + canary + links | done | 2ae56ea | fence helper in app/data/fence.py; power-units decision text fenced too |
| S5 | removed | | no paid OpenF1 |
| S6 Redaction | done | 6596958 | |
| S7 Headers / CSP / CORS | done | 5a88d15 | Render ALLOWED_ORIGINS checked 2026-12-06: https://f1-ai-delta.vercel.app, fine; Vercel NEXT_PUBLIC_API_URL is baked into the CSP |
| S8 Rate limits + budget | done | 0fa97bc | client IP = cf-connecting-ip then socket peer (true-client-ip dropped); api 120/min, heavy 20/min + 300/day, chat 6/min + 100/day; LLM budget 200/day (CHAT_DAILY_LLM_CALLS); sockets 3/IP, 200 total. VERIFY AFTER DEPLOY: ip_hash on security.rate_limited varies per visitor (if not, Render isn't behind Cloudflare and everyone shares one key); Vercel SSR fetches share Vercel IPs; Render should accept only Cloudflare traffic |
| S9 Secret scanning | done | merged | gitleaks history clean (5 false positives allowlisted); dismiss stale approvals ON (2026-12-06); auto-retrain/* push restriction not needed while the owner is the only collaborator; phase close /security-review after S8 |
| S10 Hardening sweep | done | 9162250, a7e8e14, e290344 | model.sha256 recomputed after merging origin/main (retrain v2026.22.0); power-units cache on fix/audit-caches |
| S11 Chat retention | done | 305c4a3 | first deploy purges prod chat rows older than 90 days, then daily; undo after delete is local-only (server rows gone); regenerate can't delete the replaced row yet (client has no row ids): follow-up |
| O1 Request log | done | merged | duration_ms is time to first byte; S8 must add ip_hash to its security.rate_limited events |
| O2 Chat telemetry | done | merged | chat.turn event (+request_id); budget_remaining None until S8 |
| O3 | done | fe98062 | owner sets up Sentry alerts per docs/OBSERVABILITY.md; prompt_leak, rate_limited, llm_budget_spent, calibration_drift emitters come with S4, S8, O4 |
| O4 | done | 5c449d3 | scores nothing until M3 stores podium_probabilities in history (asked of M3) and calibration.json exists |
| E1 Eval runner | done | merged | `python -m app.evals.run` replaces scripts.eval_answers; run._ask duplicates ask_anonymously: dedupe once O2 frees chat.py (follow-up) |
| E3 Offline evals | done | merged | 25 cases labelled from the 2026 regulation PDFs; recall baseline is None (report-only) until the owner measures it against the production index; SQL fuzz found no bypass |
| E2 Golden set | done | merged | 60 items; current_season items dated 2026-12-06 (re-derive after f1db refresh); reference-SQL test skips in CI (no f1db); no live baseline run yet (owner, uses Gemini quota) |
| E4 Evals in CI | done | merged | evals.yml: SQL fuzz on PRs (no secrets); retrieval eval on dev pushes to rag/evals (~25 Gemini embeddings, prod DB read; DATABASE_URL + GOOGLE_API_KEY secrets already set); golden eval Mondays 06:00 UTC + manual, Token Lab only: TOKENLAB_API_KEY secret added 2026-12-06; first real test is the first run once evals.yml is on main |
| M1 Simulator | done | f638fc4 | |
| M2 Calibration | done | 86dd41b | coverage gate uses discrete-aware measure (user, 2026-12-05): 0.843 in band; inclusive 0.910, self-consistency 0.865; no calibration.json committed yet |
| M3 Probabilities in predictions | done | c2865d6 | calibration.json published 2026-12-06 (user OK; generated without retraining: 137 races, coverage 0.844, podium Brier 0.0672 vs grid 0.0710); prediction_call stores podium_probabilities for O4 |
| U3 Pit window | removed 2026-12-06 | built 436b210, removed on the user's request | see docs/REMOVED_FEATURES.md |
| U1 Probabilities UI | done | e9fad3d | confidence_low/high removed everywhere; dashes + footnote when uncalibrated; OrderPanels podium view still has hard-coded hex colours (pre-existing): follow-up |
| U2 Calibration panel | done | 18d06a7 | 404 'not available yet' state until calibration.json ships; route gets its rate limit in S8 |
| U5 Race pace | done | f767f99 | OPEN (user): corrected pace has no per-compound offset, so a soft-tyre runner can look faster than a hard-tyre runner; NC added as a finish state; SlopeChart label order fixed ("VER P3 +0.12%") |
| U6 Command Center cards | done | 1830b1b | Chances card hidden until calibration ships (reads latest stored phase); Pace card links to debrief #race-pace; cards full-width under each board (mockup showed a pair) |

## Outside this plan

Session f1-ai-81 (security audit, 2026-12-05) owns: TtlCache eviction and unbounded cache keys (`app/utils/ttl_cache.py`, power-units `report._cache`), and Jolpica budget spend on `/grid` and `/stints` cache misses (`app/data/jolpica.py` and the service layer, not `race_control.py`).

Audit report (read-only, outside the repo): `~/security-audit-skill/F1-AI/run-1/REPORT.md`. All 11 findings are mapped to S1, S2, S8, S9 or the f1-ai-81 cache branch, and the §6 notes to S4, S7, S8, S9, S10 and S11.

fix/audit-caches: merged 2026-12-05 (4f49336 TtlCache bound + power-units cache, 2128a58 Jolpica skips rounds not on the f1db calendar + grid qualifying cache). Known limit: no Jolpica fallback for a season f1db hasn't published a calendar for.

Flaky capsys log tests (prediction_cache, fastf1_cache) fixed in 25d6489: the redaction test leaked setup_logging's global config.

dev merged origin/main on 2026-12-06 (f7646b8: dependabot bumps + model retrain). Root frontend/node_modules predates those bumps: run `npm ci` once no agent is using the symlinked copy.

All tasks merged on dev 2026-12-06 (1830b1b). Full gates on the merged tree: backend 7350 passed + Ruff; frontend lint, typecheck, 2380 tests, build, Playwright 101/101. Phase-close /security-review done 2026-12-06: no findings at the reporting bar; the one sub-bar finding (nested stream markers could plant a USER_TOKEN) fixed in 117288b. Remaining follow-ups (E1 run._ask dedupe; regenerate deletes the replaced row; OrderPanels hex colours; U5 compound offset decision).

## Handoff

When a session resumes: read this table, run `ListAgents` (one coordinator), and continue with the first `todo` whose dependencies are `done`.

An in-progress row whose agent is gone: check its worktree (`git log dev..`, `git status`), then relaunch one agent on it to continue from there, not from scratch.
