// Worked example: server-side path allow-list for agent-proposed changes (docs/05 §6).
// Run at PROPOSE time and again at APPROVE time, on the exact {path, mode} list that will be
// written to the Git tree. Fail closed: anything not provably safe is rejected.
//
// Policy (docs/05 §6, plus knowledge/** and git metadata, which agents must not edit):
//   ALLOW: src/**, public/**, docs/**, tests/**, README.md            (case-SENSITIVE, like git)
//   DENY (wins, case-INSENSITIVE): .claude/**, .github/**, .git/**, netlify/**, netlify.toml,
//         scripts/**, knowledge/**, package.json, package-lock.json, .env*, *.pem, *.key,
//         _headers, _redirects, .gitattributes, .gitmodules
//   Git tree entry mode must be 100644 (regular file). 120000 = symlink, 160000 = submodule,
//   100755 = executable: all rejected. A path is also rejected if any parent is an existing
//   symlink in the base tree (writing "src/link/x" through a symlink "src/link" -> "../.github").
//
// Run:  node knowledge/security-expert/examples/path-allowlist.mts

export interface ProposedChange { path: string; mode?: string }
export type Verdict = { ok: true } | { ok: false; reason: string };

const MAX_PATH = 200;
const MAX_SEGMENTS = 12;
// Strict charset: ASCII letters, digits, '.', '_', '-', '/'. This removes in one rule:
// backslashes, ':' (drive letters, NTFS streams), '%' (encoded ../), spaces and control chars,
// NUL, and every Unicode look-alike or normalisation trick.
const SAFE_CHARS = /^[A-Za-z0-9._\-/]+$/;

const ALLOW_PREFIXES = ["src/", "public/", "docs/", "tests/"];
const ALLOW_EXACT = ["README.md"];

const DENY_PREFIXES = [".claude/", ".github/", ".git/", "netlify/", "scripts/", "knowledge/"];
const DENY_EXACT = ["netlify.toml", "package.json", "package-lock.json", ".gitattributes", ".gitmodules"];
const DENY_BASENAME = [/^\.env/, /\.pem$/, /\.key$/, /^_headers$/, /^_redirects$/, /^\.gitattributes$/, /^\.gitmodules$/];

export function checkPath(change: ProposedChange, baseTreeSymlinks: ReadonlySet<string> = new Set()): Verdict {
  const { path } = change;
  const mode = change.mode ?? "100644";
  if (typeof path !== "string" || path.length === 0) return { ok: false, reason: "empty" };
  if (path.length > MAX_PATH) return { ok: false, reason: "too long" };
  if (!SAFE_CHARS.test(path)) return { ok: false, reason: "disallowed character" };
  if (path.startsWith("/")) return { ok: false, reason: "absolute path" };
  if (path.endsWith("/")) return { ok: false, reason: "directory, not a file" };

  const segments = path.split("/");
  if (segments.length > MAX_SEGMENTS) return { ok: false, reason: "too deep" };
  for (const s of segments) {
    if (s === "") return { ok: false, reason: "empty segment (//)" };
    if (s === "." || s === "..") return { ok: false, reason: "dot segment" };
    if (s.endsWith(".")) return { ok: false, reason: "trailing dot in segment" }; // Windows/NTFS alias
  }

  // Deny wins and is matched case-insensitively: on macOS/Windows checkouts ".GitHub/" IS ".github/".
  const lower = path.toLowerCase();
  const base = segments[segments.length - 1].toLowerCase();
  if (DENY_PREFIXES.some((d) => lower.startsWith(d))) return { ok: false, reason: "denied directory" };
  if (DENY_EXACT.includes(lower)) return { ok: false, reason: "denied file" };
  if (DENY_BASENAME.some((re) => re.test(base))) return { ok: false, reason: "denied file type" };
  // No segment may be a git metadata dir anywhere (e.g. "src/.git/hooks/x").
  if (segments.some((s) => s.toLowerCase() === ".git")) return { ok: false, reason: "git metadata" };

  // Allow is case-sensitive: git paths are case-sensitive, and "SRC/x" is not "src/x".
  const allowed = ALLOW_EXACT.includes(path) || ALLOW_PREFIXES.some((a) => path.startsWith(a));
  if (!allowed) return { ok: false, reason: "not in allow-list" };

  if (mode !== "100644") return { ok: false, reason: `mode ${mode} not allowed` };
  for (let i = 1; i < segments.length; i++) {
    if (baseTreeSymlinks.has(segments.slice(0, i).join("/"))) return { ok: false, reason: "parent is a symlink" };
  }
  if (baseTreeSymlinks.has(path)) return { ok: false, reason: "overwrites a symlink" };
  return { ok: true };
}

/** Whole proposal: every path must pass, no duplicates, bounded count. */
export function checkProposal(changes: ProposedChange[], symlinks?: ReadonlySet<string>): Verdict {
  if (!Array.isArray(changes) || changes.length === 0 || changes.length > 50) return { ok: false, reason: "bad change count" };
  const seen = new Set<string>();
  for (const c of changes) {
    const v = checkPath(c, symlinks);
    if (!v.ok) return { ok: false, reason: `${c.path}: ${v.reason}` };
    const key = c.path.toLowerCase(); // two paths differing only by case would collide on checkout
    if (seen.has(key)) return { ok: false, reason: `${c.path}: duplicate (case-insensitive)` };
    seen.add(key);
  }
  return { ok: true };
}

// ---------------------------------------------------------------------------------------------
if (import.meta.url === `file://${process.argv[1]}`) {
  const symlinks = new Set(["src/assets/link"]); // pretend the base tree has this symlink
  const cases: [string, ProposedChange, boolean][] = [
    // allowed
    ["plain source file", { path: "src/lib/scoring.ts" }, true],
    ["nested test", { path: "tests/unit/scoring.test.ts" }, true],
    ["doc", { path: "docs/06-testing-and-accessibility.md" }, true],
    ["public asset", { path: "public/icons/icon-192.png" }, true],
    ["root README", { path: "README.md" }, true],
    ["dotfile-like name inside src", { path: "src/lib/.eslintrc.json" }, true],
    // traversal and absolute
    ["parent traversal", { path: "src/../.github/workflows/ci.yml" }, false],
    ["leading traversal", { path: "../outside.txt" }, false],
    ["dot segment", { path: "./src/a.ts" }, false],
    ["absolute unix", { path: "/etc/passwd" }, false],
    ["absolute windows", { path: "C:/x/y.ts" }, false],
    ["backslash traversal", { path: "src\\..\\netlify.toml" }, false],
    ["url-encoded traversal", { path: "src/%2e%2e/netlify.toml" }, false],
    ["empty segment", { path: "src//a.ts" }, false],
    ["NUL byte", { path: "src/a.ts\u0000.png" }, false],
    ["trailing space", { path: "src/a.ts " }, false],
    ["trailing dot (NTFS alias)", { path: "src/a.ts." }, false],
    ["directory path", { path: "src/lib/" }, false],
    ["empty", { path: "" }, false],
    ["too long", { path: "src/" + "a/".repeat(120) + "x.ts" }, false],
    // denied areas
    [".github workflow", { path: ".github/workflows/ci.yml" }, false],
    [".claude agent", { path: ".claude/agents/security-expert.md" }, false],
    ["knowledge folder", { path: "knowledge/security-expert/README.md" }, false],
    ["netlify.toml", { path: "netlify.toml" }, false],
    ["function source", { path: "netlify/functions/recipe.mts" }, false],
    ["scripts", { path: "scripts/build-risk-table.mjs" }, false],
    ["package.json", { path: "package.json" }, false],
    ["lockfile", { path: "package-lock.json" }, false],
    [".env at root", { path: ".env" }, false],
    [".env.local in src", { path: "src/.env.local" }, false],
    ["pem key in docs", { path: "docs/certs/server.pem" }, false],
    ["_headers in public", { path: "public/_headers" }, false],
    ["_redirects in public", { path: "public/_redirects" }, false],
    ["nested .git dir", { path: "src/.git/hooks/pre-commit" }, false],
    ["gitattributes", { path: "src/.gitattributes" }, false],
    // case tricks
    ["upper-case .GITHUB", { path: ".GITHUB/workflows/ci.yml" }, false],
    ["mixed-case Netlify.toml", { path: "Netlify.toml" }, false],
    ["upper-case key ext", { path: "src/keys/id.PEM" }, false],
    ["upper-case .ENV", { path: "src/.ENV" }, false],
    ["allow-list is case-sensitive (SRC/)", { path: "SRC/lib/a.ts" }, false],
    ["readme wrong case", { path: "readme.md" }, false],
    // unicode look-alikes
    ["fullwidth dot", { path: "src/\uFF0E\uFF0E/netlify.toml" }, false],
    ["cyrillic look-alike", { path: "\u0455rc/a.ts" }, false],
    // symlink tricks
    ["symlink mode", { path: "src/evil", mode: "120000" }, false],
    ["submodule mode", { path: "src/sub", mode: "160000" }, false],
    ["executable mode", { path: "src/run.sh", mode: "100755" }, false],
    ["write through symlinked parent", { path: "src/assets/link/ci.yml" }, false],
    ["overwrite a symlink", { path: "src/assets/link" }, false],
  ];

  let failed = 0;
  for (const [name, change, expectOk] of cases) {
    const v = checkPath(change, symlinks);
    const pass = v.ok === expectOk;
    if (!pass) failed++;
    console.log(`${pass ? "PASS" : "FAIL"}  ${expectOk ? "allow" : "deny "}  ${name.padEnd(34)} ${v.ok ? "ok" : v.reason}`);
  }
  const dup = checkProposal([{ path: "src/A.ts" }, { path: "src/a.ts" }]);
  const dupPass = !dup.ok;
  if (!dupPass) failed++;
  console.log(`${dupPass ? "PASS" : "FAIL"}  deny   proposal with case-colliding paths  ${dup.ok ? "ok" : dup.reason}`);
  console.log(`\n${cases.length + 1 - failed}/${cases.length + 1} passed`);
  process.exit(failed ? 1 : 0);
}
