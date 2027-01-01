import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";

import { API_BASE } from "@/app/constants/api";

import { SEASON_MODE } from "../fixtures/seasonStatus";

/**
 * The mock backend for unit and component tests.
 *
 * It starts with one handler, the season status every name and race picker
 * asks for (a 2026 under way): each test declares the rest of the responses it relies on
 * with `server.use(...)`, and `test/setup.ts` fails any request nobody
 * declared, so a test can never reach a real network.
 */
export const server = setupServer(
  http.get(`${API_BASE}/api/race-control/season-status`, () => HttpResponse.json(SEASON_MODE)),
);

/** The URL the app requests for a backend path, e.g. `apiUrl("/api/ready")`. */
export function apiUrl(path: string): string {
  return `${API_BASE}${path}`;
}
