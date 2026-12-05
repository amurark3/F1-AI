# Trust and insight: security, observability, evals, precision, new analysis

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

Draft 2026-12-04; open questions answered 2026-12-05. Mockup: `mockup.html` in this folder (sample data, clearly labelled).

**Goal:** Close the chat and API abuse paths, make secrets impossible to leak through logs, errors, bundles or CI, see what production is doing, measure the agent and the model with evals that gate changes, replace the made-up confidence ranges with calibrated probabilities, and add four analysis views (pit window, corrected race pace, Saturday-vs-Sunday pace, model calibration).

**Architecture:** Security and observability land first in the backend's existing seams: `rate_limit.py`, `errors.py`, `logging_config.py`, `error_tracking.py` and the chat router. Evals extend the one existing runner (`app/evals`) and the ML backtest (`app/ml/evaluate.py`). Precision adds a finish simulator fed by the existing ranking scores and DNF risk model, calibrated during walk-forward training. The new views are backend endpoints plus frontend panels that reuse the UI kit (`SlopeChart`, `Segmented`, `StatTile`, `PanelHeading`).

**Tech stack:** FastAPI, Pydantic, structlog, Sentry, SQLite (f1db), Postgres document store, numpy/scikit-learn, Next.js 16, Recharts and SVG, Vitest, Playwright, GitHub Actions.

**Spec:** this file's "What and why" and "Decisions" sections, plus `mockup.html`.

## What and why

1. **Security.** Several abuse paths are still open:
   - Chat trusts assistant turns sent by the browser, so earlier replies can be forged to jailbreak it.
   - Chat memory is keyed by whatever `user_id` the client sends.
   - Web-search, FIA and rulebook text reaches the model unfenced.
   - The chat renders any image URL, which is a channel for leaking data.
   - The SQL guard is a regex.
   - Only `/chat` is rate-limited, and there is no global cap on LLM use.
   - The frontend sends no security headers.
   
   Secrets have three leak paths: exception text is logged verbatim (an OpenWeatherMap `httpx` error carries `appid=<key>` in its URL), nothing scans commits, and nothing checks the client bundle.
2. **Observability.** There is no request log, no per-turn LLM telemetry (provider, latency, tokens, tools), no security event stream, and no live check of model accuracy. Sentry gets errors only.
3. **Evals.** The agent's golden set has 5 questions and a second, separate script (`scripts/eval_answers.py`) has 12; neither runs in CI. There is no injection suite and no rulebook retrieval metric. The ML backtest scores ranking only, with no probability calibration and no breakdown by race type.
4. **Precision.** `confidence_low/high` comes from `_compute_confidence` (`app/data/predictions/scoring.py:83`), a heuristic over how much the inputs disagree, mapped to "85–95%". It is not a measured probability, yet the UI shows it as "Agreement".
5. **Analysis.** You asked for:
   - a pit window (live use needs paid OpenF1 access, which was declined, so it works from typed-in values);
   - race pace with tyre and fuel taken out;
   - qualifying pace vs race pace;
   - a page showing how often the model is right.
   
   Command Center gets compact cards that link to each (mockup panel 6).

**Already shipped, do not rebuild:**
- race trace (`debriefs/RaceTrace.tsx`)
- title maths (`/standings/{year}/clinch`, `weekend/ChampionshipStakes.tsx`)
- memory quoting and escaping (H10–H12)
- generic client error text (`errors.client_error`, `tool_error_text`)
- the read-only f1db connection (`mode=ro`)
- the admin key on compute (`secrets.compare_digest`)
- Sentry JS data collection off

## Decisions

| Decision | Why |
|---|---|
| **Assistant turns are HMAC-signed by the server; unsigned or tampered ones are dropped, not rejected.** The key is `CHAT_SIGNING_KEY`. If it is missing, every assistant turn is dropped and chat works one turn at a time. | Stateless, so it works with the file-store fallback. Dropping keeps old browser tabs working after deploy. |
| **Chat identity is a server-minted token `<uuid>.<hmac>`; the raw `user_id` field is removed. Existing memories are not migrated:** the assistant forgets each browser once (decided 2026-12-05). | Today anyone who knows an id can read or poison that user's memory. |
| **The client IP is `cf-connecting-ip`, then the socket peer. `true-client-ip` is dropped.** | Cloudflare always overwrites `cf-connecting-ip`. `true-client-ip` is set only on Enterprise plans, so a client can supply it and get around the limiter. |
| **A global daily LLM-call budget is kept in the document store**, so restarts don't reset it. | Bounds quota drain from many IPs at once. |
| **Turnstile/CAPTCHA is deferred** until the `security.rate_limited` metrics show abuse the limits don't stop. | Per-IP limits plus the global budget already bound cost. |
| **The CSP is enforced, not report-only.** Scripts get `'self' 'unsafe-inline'` plus Google Analytics; images get `'self' data:` plus allowlisted hosts. | Next's inline scripts need either nonces (which forces dynamic rendering) or `unsafe-inline`. The CSP's real value here is `img-src`/`connect-src` (no exfiltration) and `frame-ancestors`. |
| **One redaction function serves both logs and Sentry** (`app/redaction.py`). | One list of patterns, tested once. |
| **Probabilities come from a Plackett–Luce simulation with Gumbel sampling** over the model's scores. Sampling temperature `tau` is fitted by walk-forward log-likelihood. Win, podium, points and DNF are then isotonic-calibrated. | Turns the existing ranking scores into probabilities without a new model, and calibration makes "30%" mean 30%. |
| **The likely-finish range is the 10th–90th percentile of simulated positions.** Backtest coverage must land between 0.75 and 0.85. | The panel says "middle 80%". The gate keeps that claim true. |
| **Pit-window maths runs in the browser** (`pitWindowModel.ts`) from parameters the backend serves. | Every input change and every live lap redraws without a backend call. |
| **Pit-lane loss = median over last year's race at this circuit of (in-lap + out-lap − 2 × the driver's median green-flag lap in that stint pair).** If there's no previous edition, the panel says so and asks for a manual value. | Measured, not a constant; the panel labels where it came from. |
| **Tyre rates come from this weekend's practice long runs** when a compound has ≥ 3 stints of ≥ 8 green-flag laps; **otherwise from last year's race here** via `compound_summary`. The panel labels which. | Practice data is noisy when thin. |
| **No live mode (decided 2026-12-05: no paid OpenF1).** The pit window is manual; S5 and U4 are removed. Revisit only if live access is bought. | OpenF1 refuses unauthenticated requests during live sessions (`app/data/openf1/client.py` docstring), and real-time data is a paid subscription. |
| **Corrected pace** = median over green-flag laps of the fuel-corrected time (`degradation_model.fuel_model`) minus the compound rate × tyre age. It excludes in- and out-laps, neutralised laps (`neutralised_bands`) and, when interval data exists, laps under 1.0 s behind another car. | Reuses the shipped degradation pipeline. |
| **Saturday vs Sunday compares gaps in %** of the fastest lap. The qualifying lap is the best of Q1/Q2/Q3 from f1db `qualifying`, falling back to OpenF1 `qualifying_result` when f1db lacks the round. Sprint qualifying is ignored. | A low-fuel lap and a race lap differ in absolute length. |
| **Command Center gets compact cards, not copies of the panels** (mockup panel 6): win % top 3 in "01 This round" and the pace headline in "02 Last race". | Matches the glance-board pattern from 52f0eae: every card links to where the full story lives. |
| **The "what-if" grid slider is deferred.** | It needs its own mockup; not requested again. |

## Answered questions (2026-12-05)

1. **Existing chat memories:** not migrated. Each browser starts a fresh memory once signed identity ships.
2. **OpenF1 paid live access:** no. No live mode.
3. **LLM eval budget:** AMD Token Lab was checked on 2026-12-05 and still answers (models list and a one-token chat both returned 200). The full agent eval runs weekly on Token Lab only; Gemini stays out of CI to protect its 20-a-day free tier. The job fails loudly when Token Lab access lapses, which doubles as an expiry alarm. Needs a `TOKENLAB_API_KEY` GitHub secret.
4. **`CHAT_DAILY_LLM_CALLS`:** 200.

## Global constraints

- Gates as in `CLAUDE.md`. Backend: `.venv/bin/python -m pytest -q` at 100% and Ruff lint/format. Frontend: `npm run lint`, `typecheck`, `test:coverage` (100% per file), `build`, `npx playwright test`. No `eslint-disable`, no coverage-ignore, no `pragma: no cover`.
- TDD for every model, hook, parser and resolver: the failing test comes first.
- Tokens only: `globals.css` and `app/ui/tokens.ts` change together (`tokens.test.ts`). Colors keep their meaning: `--rc-gain` only for positions gained, `--rc-gold` only for the win or leader, team colors only for data identity.
- Every chart title is computed from data.
- Names go through `DriverName` / `TeamName`, using f1db canonical names.
- Each new section is its own `useSection` fetch with its own skeleton and keeps stale data on refresh failure. Data rules follow `docs/DATA_SOURCES.md`: label provisional data, never infer finish status.
- OpenF1 traffic goes through `client.get_json` and its pacer; the live client (`app/services/live_timing_client.py`) uses the same auth helper.
- Secrets never appear in code, the frontend, `NEXT_PUBLIC_*`, logs, Sentry or chat output. New env vars: `CHAT_SIGNING_KEY`, `CHAT_DAILY_LLM_CALLS`. They go on Render only and are named in `backend/.env.example` with no values.
- Commit on `dev` and never push. Each phase becomes one PR that the user opens and merges.
- After code changes, run `graphify update .`.

## Review Focus

1. **Signed-turn content drift.** The frontend must store exactly the text the server signed: `STREAM_MARKER` stripped, then `.strip()`. Any client-side trim or marker change silently drops history. Test owner: S2, which includes a frontend test that a round-tripped answer verifies.
2. **Snapshots stored before probabilities existed.** Supabase predictions without `win_pct` must render "—" with a "computed before probabilities" note, not 0% and not a crash. Test owner: U1.
3. **Pit window with no previous edition** (a new circuit, as Madrid 2026 was) or no long runs. The panel must name the missing input and accept a manual value, not draw a curve from defaults. Test owner: U3.
4. **The daily LLM budget runs out mid-answer.** A turn that starts with 1 call left and needs 3 must end with the budget notice, not half an answer or a provider error. Test owner: S8 (`test_a_budget_spent_mid_turn_ends_with_the_notice`).
5. **CSP blocking something shipped:** radio clips, circuit maps, GA, the Sentry tunnel, the API host. Test owner: S7, by running Playwright across every route with the CSP enforced and failing on any `securitypolicyviolation` event.

## Phases, order and parallel lanes

| Phase | File | Tasks | Depends on |
|---|---|---|---|
| 1 Security | `1-security.md` | S1–S4, S6–S9 (S5 removed) | — |
| 2 Observability | `2-observability.md` | O1–O4 | S6 (log redaction) |
| 3 Evals | `3-evals.md` | E1–E4 | S2, S4 (the injection suite tests them) |
| 4 Precision | `4-precision.md` | M1–M3 | — (can run beside 1–3: backend `app/ml`, `app/data/predictions` only) |
| 5 Analysis UI | `5-analysis-ui.md` | U1–U3, U5, U6 (U4 removed) | M3 (U1, U2) |

Parallel lanes with disjoint files: Phase 4 next to Phases 1–3, and U3/U5 next to Phase 4. Everything else runs in order.
