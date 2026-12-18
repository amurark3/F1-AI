# F1-AI

The redesign, data platform and backend hardening finished 2026-11-23; what was decided and why is in `docs/DECISIONS.md`. The shipped code is the reference for how each page looks.

## Project rules

- **Hosting:** Render (backend) + Supabase (Postgres + pgvector) + Vercel (frontend); cron-job.org GETs `/api/health/deep` every 5 min to keep Render warm. Don't start the deferred Oracle move (`docs/plans/oracle-deferred/PLAN.md`) unless the user says they have a VM.
- **Data:** read `docs/DATA_SOURCES.md` before any data task. The FIA final classification is the authority. Label every special state (retired, did not start, disqualified, red-flag change, pit-lane start, provisional, stop time not published); never infer finish status from laps or stints. OpenF1 only via `app/data/openf1/client.get_json`; FIA only via `app/data/power_units/fia_site.PoliteFetcher`.
- **Names:** f1db is canonical, resolved on the read path (no identity table). Full name in heroes, code + surname in tables, code on chart axes, always via `DriverName` / `TeamName`.
- **Loading:** no page awaits backend data at page level. Each data section is its own Suspense boundary or `useSection` fetch with its own skeleton, one endpoint per section, and keeps its data (marked stale) when a refresh fails. The warm-up notice never blocks. The homepage `/` fetches nothing.
- **Navigation:** one top bar: Race Control, then menus Races, Season, Reference, with AI Engineer on the right; race pages share a "This race" switcher.
- **Frontend gates:** `npm run lint` (clean, never `eslint-disable`), `typecheck`, `test:coverage` (literal 100 % per file across `app/**`, no coverage-ignore; delete dead code), `build`, `npx playwright test`. Prettier only on changed files.
- **Backend gates:** `.venv/bin/python -m pytest -q` (100 %), Ruff lint/format. Build `.venv` from `requirements-ingest.txt` + `requirements-dev.txt`; keep `requests==2.33.1`; one FastF1 lock (`app/utils/fastf1_lock.py`).
- **Local runs:** `backend/.env` holds no production credentials. Production secrets live only in 1Password (vault "F1 AI"); `backend/.env.op` holds `op://` pointers, so run `op run --env-file=.env.op -- .venv/bin/dotenv -f .env.production run --no-override -- …`. Never `op read`, print or `sed`/`cat` a secret; compare values by hash or length only. Delete the untracked `frontend/AGENTS.md` that `next dev` writes.
- **TDD:** failing test first for every model, hook, parser and resolver.

## Documentation

Docs ship in the same commit as the change. Put this section in every subagent brief.

- **`docs/CHANGELOG.md`:** one line per change a reader or operator would notice, under today's date, with the commit. The `commit-msg` hook refuses an app-code commit without it (`Changelog: skip — <reason>` is the escape). It merges with `merge=union`, so worktree executors add their own line.
- **`README.md`:** features, routes, setup, env vars; `backend/tests/test_main_app.py` fails when its API tables and the mounted routes differ. **`docs/DECISIONS.md`:** every user decision or trade-off, and why. **`docs/REMOVED_FEATURES.md`:** removals. **`docs/DATA_SOURCES.md`:** source or precedence changes. **Plan `STATUS.md`:** the coordinator's row per task.
- **This file:** new lasting rules; delete ones that stop being true. **Memory:** at task end update the project or feedback memory and its `MEMORY.md` line; fix or delete stale ones.

## Visual work

Read `docs/DESIGN_SYSTEM.md` before any UI change. In short: `frontend/app/ui/` kit first; colors, fonts and motion only from tokens in `globals.css` + `ui/tokens.ts` (change both; `tokens.test.ts` checks drift); dark only; every color, including F1 timing colors, carries meaning, never decoration; chart titles computed from data. The `design-director` skill elevates within this system, never a new look.

## graphify

When `graphify-out/graph.json` exists, run `graphify query "<question>"` (or `path` / `explain`) before grep or source reads for codebase questions, and put this rule in subagent prompts that explore code. Use `graphify-out/wiki/index.md` for navigation and `GRAPH_REPORT.md` only for broad architecture. After code changes run `graphify update .`, always from the repo root (a run elsewhere writes a partial graph there).
