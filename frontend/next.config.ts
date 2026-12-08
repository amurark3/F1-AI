import { withSentryConfig } from "@sentry/nextjs/config";

import type { NextConfig } from "next";

/** The backend origin, as `app/constants/api.ts` resolves it. */
const apiOrigin = new URL(process.env.NEXT_PUBLIC_API_URL?.trim() || "http://localhost:8000").origin;
const apiSocketOrigin = apiOrigin.replace(/^http/, "ws");

/** Archive that serves the team radio clips (`recording_url` from OpenF1). */
const RADIO_HOST = "https://livetiming.formula1.com";

// Next's inline bootstrap scripts and style attributes need 'unsafe-inline';
// React's dev build also needs eval. Every other source is a host the code loads.
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' https://www.googletagmanager.com${process.env.NODE_ENV === "production" ? "" : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  `connect-src 'self' ${apiOrigin} ${apiSocketOrigin} https://www.google-analytics.com https://*.google-analytics.com`,
  `media-src 'self' ${RADIO_HOST}`,
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "X-Frame-Options", value: "DENY" },
];

const nextConfig: NextConfig = {
  headers: () => Promise.resolve([{ source: "/:path*", headers: securityHeaders }]),
  // The live timing page was folded into the command centre, which shows the
  // timing tower while a session is live. Old links land there instead.
  redirects: () =>
    Promise.resolve([
      { source: "/live", destination: "/race-control", permanent: false },
      { source: "/race-control/live", destination: "/race-control", permanent: false },
      { source: "/standings", destination: "/race-control/standings", permanent: true },
      { source: "/race-control/teams", destination: "/race-control/standings", permanent: true },
      { source: "/race-control/teams/:team", destination: "/race-control/constructors/:team", permanent: true },
    ]),
};

export default withSentryConfig(nextConfig, {
  // Source maps are uploaded only when all three are set (Vercel project
  // settings); without them the build still succeeds, with minified stack traces.
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  widenClientFileUpload: true,
  // Only print upload logs in CI.
  silent: !process.env.CI,
  // The build plugin otherwise reports on every build to Sentry itself.
  telemetry: false,
  // Browser events go to Sentry through this app's own origin, so ad blockers
  // that block *.sentry.io do not drop them.
  tunnelRoute: "/monitoring",
});
