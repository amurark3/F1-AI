import { describe, expect, it } from "vitest";

import { parseHttps, safeHref } from "./linkPolicy";

describe("safeHref", () => {
  it.each([
    "https://formula1.com/x",
    "https://www.fia.com/doc",
    "https://en.wikipedia.org/wiki/X",
    "https://api.openf1.org/",
    "https://www.pirelli.com/",
  ])("keeps %s", (href) => {
    expect(safeHref(href)).toBe(new URL(href).href);
  });

  it("keeps the app's own origin", () => {
    const own = `https://${window.location.host}/race-control`;
    expect(safeHref(own)).toBe(own);
  });

  it.each([
    "https://evil.invalid/p?d=secret",
    "https://notformula1.com/",
    "https://formula1.com.evil.invalid/",
    "javascript:alert(1)",
    "http://formula1.com/",
    "mailto:a@formula1.com",
    "xmpp:a@fia.com",
    "irc://fia.com/x",
    "/relative",
    "",
    undefined,
  ])("refuses %s", (href) => {
    expect(safeHref(href)).toBeNull();
  });
});

describe("parseHttps", () => {
  it("returns the URL only for https", () => {
    expect(parseHttps("https://a.invalid/")?.host).toBe("a.invalid");
    expect(parseHttps("http://a.invalid/")).toBeNull();
  });
});
