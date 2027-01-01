import { createServer } from "node:http";

/**
 * Tells the e2e build and its server renders which season the site is on, so the
 * specs' 2026 fixtures keep matching whatever the calendar says. Everything else
 * is a 404: pages still render unseeded, and the browser's calls never get here.
 * The `error` stops the payload from seeding a view; each spec serves its own status.
 */
createServer((request, response) => {
  const known = request.url === "/api/race-control/season-status";
  response.writeHead(known ? 200 : 404, { "content-type": "application/json" });
  response.end(JSON.stringify(known ? { current: 2026, error: "e2e: season only" } : { detail: "Not Found" }));
}).listen(Number(process.argv[2]), "127.0.0.1");
