# Phase 2: Observability

Read `PLAN.md` first. Phase 1's S6 redaction must be merged (S5 was removed): every event below passes through it. **No event carries a question, an answer, a tool result, an IP or a token.** Each test below asserts this.

---

### Task O1: Request log with a request id

**Files:**
- Create: `backend/app/api/request_log.py`
- Modify: `backend/main.py` (add the middleware), `backend/app/error_tracking.py` (tag `request_id`)
- Test: `backend/tests/test_request_log.py`

**Interfaces:**
- Produces:
  - Middleware `request_log(request, call_next)`. It takes an incoming `X-Request-ID` if it matches `^[A-Za-z0-9-]{8,64}$`, else `uuid4().hex`. It binds `request_id` with `structlog.contextvars`, echoes `X-Request-ID` on the response, and logs `http.request` with `method`, `route` (the route template, e.g. `/api/race-control/stints/{year}/{round_num}`, never the raw path), `status`, `duration_ms` and `ip_hash`.
  - `/health`, `/ready` and `/health/deep` log at debug.
  - `ip_hash(ip: str) -> str`: the first 12 hex characters of `blake2b(ip, key=<daily salt>)`. The salt is `secrets.token_bytes(16)`, regenerated at UTC midnight and kept in memory only, so hashes can't be linked across days.

- [ ] **Step 1: Write the failing tests:**
  - `test_every_response_has_a_request_id`
  - `test_a_safe_incoming_id_is_kept_and_a_hostile_one_replaced` (`"x\n{"`)
  - `test_the_log_names_the_route_template_not_the_path`
  - `test_the_log_has_no_query_string_and_no_raw_ip`
  - `test_the_ip_hash_changes_with_the_day` (fake clock)
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** Also add `ip_hash` to the `security.rate_limited` events from S8.
- [ ] **Step 4: Run the full backend suite.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: request log with request ids and day-salted ip hashes`

---

### Task O2: One telemetry event per chat turn

**Files:**
- Create: `backend/app/api/chat_telemetry.py`
- Modify: `backend/app/api/routers/chat.py` (collect during the turn, emit once in a `finally`), `backend/app/api/llm.py` (time each call, read `usage_metadata`)
- Test: `backend/tests/test_chat_telemetry.py`, `backend/tests/test_routers_chat.py`

**Interfaces:**
- Produces:
  - `TurnTelemetry`: a dataclass built fresh per turn and updated only through its methods, which return new copies (immutability rule). Fields:
    - `provider: str | None`, `model: str | None`
    - `llm_calls: int`, `llm_ms: tuple[int, ...]`
    - `input_tokens: int | None`, `output_tokens: int | None`
    - `tools: tuple[str, ...]`, `tool_errors: int`, `tool_timeouts: int`
    - `claim_check: Literal["clean", "repaired", "unrepaired", "skipped"]`
    - `dropped_turns: int`
    - `budget_remaining: int | None`
    - `outcome: Literal["answered", "rate_limited", "budget_spent", "failed", "leak_blocked", "max_steps"]`
    - `total_ms: int`
  - `emit(t: TurnTelemetry) -> None`: logs `chat.turn` with exactly those fields.
  - Each provider call runs inside a `sentry_sdk.start_span(op="gen_ai.chat", name=model)`, with attributes `provider`, `model` and token counts only.

- [ ] **Step 1: Write the failing tests:**
  - `test_an_answered_turn_emits_one_event_with_tools_and_timing`
  - `test_a_failed_turn_still_emits` (provider raises)
  - `test_the_event_never_contains_the_question_or_answer`: the question contains a sentinel string; assert it appears in no captured event
  - `test_a_repaired_answer_reports_repaired`
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** Token counts are `None` when the provider doesn't report them; never estimate.
- [ ] **Step 4: Run the full backend suite.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: one telemetry event per chat turn`

---

### Task O3: Security and model events reach Sentry; alerts and a runbook

**Files:**
- Modify: `backend/app/error_tracking.py` (`report_to_sentry`)
- Create: `docs/OBSERVABILITY.md`
- Test: `backend/tests/test_error_tracking.py`

**Interfaces:**
- `report_to_sentry` also sends warning-level events whose name starts with `security.` or `ml.` as Sentry messages, with `fingerprint=[event_name]`. That gives one Sentry issue per kind, with counts. The message is the event name only; fields are added as redacted `extra`.

- [ ] **Step 1: Write the failing tests:**
  - `test_a_security_warning_becomes_one_sentry_message_per_kind`
  - `test_an_ordinary_warning_is_not_sent`
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run them.** Expected: PASS.
- [ ] **Step 5:** Using the `sentry:sentry-create-alert` skill, create these alerts in both projects, with email notifications to the project owner:
  - error count over 20 in 10 minutes;
  - any `security.prompt_leak`;
  - `security.forged_turn` or `security.bad_user_token` over 10 per hour;
  - `security.rate_limited` over 100 per hour;
  - `security.llm_budget_spent`;
  - `security.signing_key_missing`;
  - `ml.calibration_drift`;
  - a Sentry uptime monitor on `GET /api/health/deep` every 5 minutes.
  
  If the plan tier lacks a feature, note it in `OBSERVABILITY.md`; don't upgrade.
- [ ] **Step 6:** Write `docs/OBSERVABILITY.md`:
  - every event name, with its fields and who emits it;
  - every alert, what it means and the first thing to check;
  - how to find a request by `X-Request-ID` in Render logs and in Sentry.
- [ ] **Step 7: Commit** `feat: security and model events alert through Sentry`

---

### Task O4: Live model-accuracy monitor

Depends on M2 (`calibration.json` holds the backtest's per-race podium Brier distribution).

**Files:**
- Create: `backend/app/ml/monitor.py`
- Modify: the code that records a race's prediction review once results land. Find it with `graphify query "where prediction review accuracy history is recorded"`.
- Test: `backend/tests/test_ml_monitor.py`

**Interfaces:**
- Consumes: `load_calibration() -> Calibration` from M2, whose `per_race_podium_brier: Quantiles(p10, p50, p90)`.
- Produces:
  - `race_podium_brier(predictions: list[dict], actual: dict[str, int | None]) -> float`. Non-finishers count as "not on the podium" only when their status is final; a provisional result returns `nan` and is skipped.
  - `check_drift(recent: list[float], band: Quantiles) -> bool`: `True` when the last 3 non-`nan` values all exceed `band.p90`.
  - On `True`, log `ml.calibration_drift` with `races=3` and the values.

- [ ] **Step 1: Write the failing tests:**
  - `test_three_bad_races_in_a_row_raise_drift`
  - `test_two_bad_races_do_not`
  - `test_a_provisional_result_is_skipped_not_scored`
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: alert when live podium accuracy leaves the backtest band`
