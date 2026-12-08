import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { scanBuild, scanText, secretEnvNames } from "./check-bundle.mjs";

const NAMES = ["DATABASE_URL", "GOOGLE_API_KEY"];
const FAKE_KEY = `AIza${"a".repeat(35)}`;

describe("check-bundle", () => {
  it("fails on a bundle chunk containing AIza…", () => {
    expect(scanText("a.js", `x="${FAKE_KEY}"`, NAMES)).toEqual([{ file: "a.js", rule: "Google API key" }]);
  });

  it("passes on a clean chunk", () => {
    const clean = 'const a=process.env.NEXT_PUBLIC_API_URL;if(process.env.NODE_ENV==="production"){}';
    expect(scanText("a.js", clean, NAMES)).toEqual([]);
  });

  it("names the file but not the secret", () => {
    const findings = scanText("a.js", `x="${FAKE_KEY}"`, NAMES);
    expect(JSON.stringify(findings)).not.toContain(FAKE_KEY);
  });

  it("flags a secret variable name and a server-only env read", () => {
    const rules = scanText("a.js", "GOOGLE_API_KEY; process.env.SECRET_THING", NAMES).map((f) => f.rule);
    expect(rules).toEqual(["secret variable name GOOGLE_API_KEY", "server-only process.env read"]);
  });

  it("does not mistake a NEXT_PUBLIC_ variable for the backend secret of the same tail", () => {
    expect(scanText("a.js", "process.env.NEXT_PUBLIC_GOOGLE_API_KEY", NAMES)).toEqual([]);
  });

  it("reads the secret names from redaction.py", () => {
    expect(secretEnvNames('SECRET_ENV_VARS: tuple[str, ...] = (\n    "A_B",\n    "C",\n)')).toEqual(["A_B", "C"]);
    expect(() => secretEnvNames("nothing")).toThrow("SECRET_ENV_VARS");
  });

  it("walks static files and server html only", () => {
    const next = mkdtempSync(join(tmpdir(), "bundle-"));
    mkdirSync(join(next, "static", "chunks"), { recursive: true });
    mkdirSync(join(next, "server", "app"), { recursive: true });
    writeFileSync(join(next, "static", "chunks", "a.js"), `"${FAKE_KEY}"`);
    writeFileSync(join(next, "server", "app", "index.html"), "<p>ok</p>");
    writeFileSync(join(next, "server", "app", "page.js"), `"${FAKE_KEY}"`);
    const found = scanBuild(next, NAMES);
    expect(found.map((f) => f.file)).toEqual([join(next, "static", "chunks", "a.js")]);
  });
});
