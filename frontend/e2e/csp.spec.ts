import { expect, test } from "@playwright/test";

import { NAV_LINKS } from "../app/ui/shell/navConfig";

import { E2E_API_ORIGIN, mockBackend } from "./support/mockBackend";

const VIOLATIONS_KEY = "__cspViolations";

test.beforeEach(async ({ page }) => {
  await mockBackend(page);
  await page.addInitScript((key) => {
    const seen: string[] = [];
    Object.assign(window, { [key]: seen });
    document.addEventListener("securitypolicyviolation", (event) => {
      seen.push(`${event.violatedDirective} ${event.blockedURI}`);
    });
  }, VIOLATIONS_KEY);
});

test("the homepage carries the security headers and a strict policy", async ({ page }) => {
  const response = await page.goto("/");
  const headers = response?.headers() ?? {};
  const policy = headers["content-security-policy"] ?? "";

  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(headers["permissions-policy"]).toBe("camera=(), microphone=(), geolocation=()");
  expect(headers["x-frame-options"]).toBe("DENY");
  expect(policy).toContain("frame-ancestors 'none'");
  expect(policy).toContain("object-src 'none'");
  expect(policy).toContain(`connect-src 'self' ${E2E_API_ORIGIN} ws://127.0.0.1:8799`);
  expect(policy).not.toMatch(/(^|[ ;])\*(\s|;|$)/);
});

for (const path of ["/", "/privacy", ...NAV_LINKS.map((link) => link.href)]) {
  test(`${path} raises no CSP violation`, async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on("console", (message) => {
      if (/Content Security Policy/i.test(message.text())) consoleErrors.push(message.text());
    });

    await page.goto(path);
    await page.waitForLoadState("networkidle");

    const violations = await page.evaluate(
      (key) => (window as unknown as Record<string, string[]>)[key],
      VIOLATIONS_KEY,
    );
    expect(violations).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
}
