# Observability

Errors and alertable events reach Sentry through the structlog processor `report_to_sentry` (`backend/app/error_tracking.py`). Everything passes through `redact_event` first (`backend/app/redaction.py`).

- Error-level log events: sent as exceptions (or as a message titled by the event name), tagged `log_event` and `error_id`.
- Warning-level events named `security.*` or `ml.*`: sent as one Sentry message titled by the event name, `fingerprint=[event_name]` (one issue per kind, with a count), fields as redacted `extra`.

## Events

| Event | Fields | Emitted by |
|---|---|---|
| `security.sql_denied` | `action` or `reason="too_large"` | `app/data/f1db_query.py` |
| `security.forged_turn` | `count` | `app/api/chat_signing.py` |
| `security.bad_user_token` | none | `app/api/chat_signing.py` |
| `security.signing_key_missing` (error level) | none | `app/api/chat_signing.py` |
| `security.rate_limited` | `limiter` (chat, api, heavy), `route`, `ip_hash` | `app/api/rate_limit.py` (warning) |
| `security.llm_budget_spent` | `cap` (once per UTC day) | `app/api/llm_budget.py` (warning) |
| `security.tool_cap`, `security.socket_refused` | `tool` / `room` | `app/api/routers/chat.py`, `app/api/live/websocket.py` (warning) |
| `security.prompt_leak` | per emitter | planned (other trust-and-insight tasks); the processor already forwards it when it is logged as a warning |
| `ml.calibration_drift` | `races`, values | planned (task O4) |

## Alerts to create in Sentry

Create in both projects (Next.js and Python), email to the project owner. The plan tier may lack some features; if so, note it here and do not upgrade.

| Alert | Means | First check |
|---|---|---|
| Error count over 20 in 10 minutes | Something is broken broadly | Newest issue's `log_event` tag and release; Render deploy log |
| Any `security.prompt_leak` | The model echoed its instructions | Issue extra; the chat turn via `request_id` |
| `security.forged_turn` or `security.bad_user_token` over 10/hour | Someone is tampering with chat tokens | Rate by IP hash in Render logs; whether the signing key rotated |
| `security.rate_limited` over 100/hour | Abuse or a runaway client | Top `ip_hash` in Render logs |
| `security.llm_budget_spent` | Daily LLM budget used up; chat degraded | Provider dashboard; raise the budget or wait |
| `security.signing_key_missing` | Chat signing key not set; memory unsafe | Render env vars |
| `ml.calibration_drift` | Last 3 podium Brier scores left the backtest band | `docs/` model notes; recent race reviews |
| Uptime monitor `GET /api/health/deep` every 5 min | Backend down or a dependency failing | Render status and logs; `/api/ready` |

Filter each issue alert by the `log_event` tag (or issue title, which is the event name).

## Finding a request by `X-Request-ID`

Every response carries `X-Request-ID` (task O1). Search Render logs for the value: each log line of that request carries `request_id`. In Sentry, search `request_id:<value>` (tagged on events); otherwise open the issue's `error_id` tag and match it in Render logs.
