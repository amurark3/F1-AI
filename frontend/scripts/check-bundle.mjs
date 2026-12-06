// Fails the build when the client bundle carries a secret: a key-shaped value,
// the name of a backend secret variable, or a server-only process.env read.
// Findings print the file and the rule, never the matched text.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const VALUE_PATTERNS = [
  ["Google API key", /AIza[0-9A-Za-z_-]{35}/],
  ["Tavily key", /tvly-[A-Za-z0-9]{8,}/],
  ["Groq key", /gsk_[A-Za-z0-9]{8,}/],
  ["sk- key", /\bsk-[A-Za-z0-9_-]{16,}/],
  ["Hugging Face token", /\bhf_[A-Za-z0-9]{16,}/],
  ["Bearer token", /Bearer\s+[A-Za-z0-9._-]{20,}/],
  ["URL credentials", /:\/\/[^/\s:@"'`]+:[^/\s@"'`]+@/],
];
const PUBLIC_ENV = /^(NEXT_PUBLIC_|NEXT_|__NEXT_)|^NODE_ENV$/;
const ENV_READ = /process\.env\.([A-Za-z0-9_]+)/g;

/** Names listed in the backend's SECRET_ENV_VARS, the single source of truth. */
export function secretEnvNames(redactionSource) {
  const block = /SECRET_ENV_VARS[^=]*=\s*\(([^)]*)\)/.exec(redactionSource);
  if (!block) throw new Error("SECRET_ENV_VARS not found in redaction.py");
  return [...block[1].matchAll(/"([A-Z0-9_]+)"/g)].map((m) => m[1]);
}

/** Findings for one file: `{ file, rule }`, never the matched text. */
export function scanText(file, text, secretNames) {
  const findings = [];
  for (const [rule, pattern] of VALUE_PATTERNS) {
    if (pattern.test(text)) findings.push({ file, rule });
  }
  for (const name of secretNames) {
    // Whole identifiers only: NEXT_PUBLIC_SENTRY_DSN is public and is not SENTRY_DSN.
    if (new RegExp(`(?<![A-Za-z0-9_])${name}(?![A-Za-z0-9_])`).test(text))
      findings.push({ file, rule: `secret variable name ${name}` });
  }
  for (const [, name] of text.matchAll(ENV_READ)) {
    if (!PUBLIC_ENV.test(name)) findings.push({ file, rule: "server-only process.env read" });
  }
  return findings;
}

function* walk(dir, accept) {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) yield* walk(path, accept);
    else if (accept(path)) yield path;
  }
}

export function scanBuild(nextDir, secretNames) {
  const roots = [
    [join(nextDir, "static"), () => true],
    [join(nextDir, "server", "app"), (p) => p.endsWith(".html")],
  ];
  return roots.flatMap(([root, accept]) =>
    [...walk(root, accept)].flatMap((file) => scanText(file, readFileSync(file, "utf8"), secretNames)),
  );
}

function main() {
  const here = dirname(fileURLToPath(import.meta.url));
  const names = secretEnvNames(readFileSync(join(here, "../../backend/app/redaction.py"), "utf8"));
  const findings = scanBuild(join(here, "../.next"), names);
  for (const { file, rule } of findings) console.error(`${file}: ${rule}`);
  if (findings.length > 0) process.exit(1);
  console.log("Client bundle is clean.");
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main();
