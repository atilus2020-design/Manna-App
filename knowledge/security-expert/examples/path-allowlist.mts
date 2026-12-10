// Worked example: server-side path allow-list for agent-proposed changes (docs/05 §6).
// Run at PROPOSE time and again at APPROVE time, on the exact path list that will be written to
// the Git tree. Fail closed: anything not provably safe is rejected.
//
// Mirrors the real rules in netlify/functions/_lib/allowlist.mts (checkSafePath, checkWritePath,
// checkAgainstTree) as built in commit 5b959c8. If they diverge, the real file wins: update this
// example (meta-agent owns it) rather than the other way round.
//
// Policy (docs/05 §6 "Path allow-list"):
//   ALLOW (case-SENSITIVE prefixes, like git): src/**, tests/**, docs/**, and public/** only for
//         static-asset extensions png|svg|ico|webp|jpg|jpeg|json|txt|webmanifest|woff2 (lower-case;
//         no .js/.html/.css: nothing under public/ may run as code or replace the app shell).
//         Nothing else, so no root files such as README.md.
//   DENY (wins, case-INSENSITIVE):
//         .claude/**, knowledge/**, netlify/**, netlify.toml, .github/**, scripts/**, .git/**,
//         .netlify/**, node_modules/**, package.json, package-lock.json, vite.config.ts,
//         docs/ops/**, docs/security/**, docs/05-agent-console.md,
//         the review tool and everything that loads it: src/console/**, src/app.tsx, src/main.tsx,
//         src/lib/router.ts, src/lib/pwa.ts,
//         public/console*, public/index.html, public/sw.js, public/workbox-*, public/registerSW.js,
//         public/_headers, public/_redirects,
//         anywhere (basename): package.json, package-lock.json, tsconfig*.json, *.config.*, .env*,
//         *.pem, *.key, *.p12, *.pfx, _headers, _redirects.
//   PATHS: printable ASCII; each segment matches [A-Za-z0-9_][A-Za-z0-9._-]*, so no dotfiles or
//         dot-directories anywhere; no "." / ".." / empty segments; no segment ending in "."
//         (Windows/NTFS strips it, so "src/app.tsx." would alias a denied file on checkout);
//         no leading "/", drive letters or backslashes; <= 200 chars, <= 12 segments.
//   TREE:  writes are always mode 100644 (this example also rejects any other requested mode);
//         no path may be, or pass through, a symlink or submodule in the head tree, and a file may
//         not replace a directory (compared case-insensitively).
//
// Run:  node knowledge/security-expert/examples/path-allowlist.mts

export interface ProposedChange { path: string; mode?: string }
export type Verdict = { ok: true } | { ok: false; reason: string };
export interface BaseTree { special: ReadonlySet<string>; dirs: ReadonlySet<string> } // special = symlinks + submodules

export const MAX_FILES = 20;
const MAX_PATH = 200;
const MAX_SEGMENTS = 12;

const ALLOW_PREFIXES = ["src/", "public/", "tests/", "docs/"];
/** public/** is static assets only (case-sensitive, lower-case extensions). */
const PUBLIC_EXTENSIONS = /\.(?:png|svg|ico|webp|jpg|jpeg|json|txt|webmanifest|woff2)$/;

const DENY_PREFIXES = [
  ".claude/", "knowledge/", "netlify/", ".github/", "scripts/", "docs/ops/", "docs/security/", ".git/", ".netlify/",
  "node_modules/",
  "src/console/",                       // the Agent Console UI: agents must not change the review tool
  "public/console", "public/workbox-",  // public/: anything named like the console, service-worker chunks
];
const DENY_EXACT = new Set([             // compared lower-cased
  "netlify.toml", "package.json", "package-lock.json", "vite.config.ts",
  "docs/05-agent-console.md",
  "src/app.tsx", "src/main.tsx", "src/lib/router.ts", "src/lib/pwa.ts", // everything that loads the console
  "public/_headers", "public/_redirects", "public/index.html", "public/sw.js", "public/registersw.js",
]);
const DENY_BASENAME =
  /^(?:_headers|_redirects|\.env.*|.*\.pem|.*\.key|.*\.p12|.*\.pfx|package\.json|package-lock\.json|tsconfig.*\.json|.+\.config\..+)$/;

/** Each segment: starts with an ASCII letter, digit or underscore; then letters, digits, `.`, `_`, `-`. */
const SEGMENT = /^[A-Za-z0-9_][A-Za-z0-9._-]*$/;

/** Lexical safety (same order as checkSafePath in allowlist.mts). */
function checkSafePath(path: unknown): Verdict {
  if (typeof path !== "string") return { ok: false, reason: "not a string" };
  if (!path) return { ok: false, reason: "empty" };
  if (path.length > MAX_PATH) return { ok: false, reason: "too long" };
  if (path.includes("\\")) return { ok: false, reason: "backslash" };
  if (path.startsWith("/") || /^[A-Za-z]:/.test(path)) return { ok: false, reason: "absolute path" };
  // Printable ASCII without spaces: removes NUL, control chars, spaces and every Unicode look-alike.
  if (/[^\x21-\x7e]/.test(path)) return { ok: false, reason: "not printable ASCII" };
  const segments = path.split("/");
  if (segments.length > MAX_SEGMENTS) return { ok: false, reason: "too deep" };
  for (const s of segments) {
    if (s === "") return { ok: false, reason: "empty segment" };
    if (s === "." || s === "..") return { ok: false, reason: "dot segment" };
    if (s.startsWith(".")) return { ok: false, reason: "dotfile" };
    if (s.endsWith(".")) return { ok: false, reason: "trailing dot in segment" }; // Windows/NTFS alias
    if (!SEGMENT.test(s)) return { ok: false, reason: "disallowed character" };   // e.g. '%' in "%2e%2e"
  }
  return { ok: true };
}

export function checkPath(change: ProposedChange, tree: BaseTree = { special: new Set(), dirs: new Set() }): Verdict {
  const { path } = change;
  const safe = checkSafePath(path);
  if (!safe.ok) return safe;

  // Deny wins and is matched case-insensitively: on macOS/Windows checkouts "Src/App.tsx" IS "src/app.tsx".
  const lower = path.toLowerCase();
  if (DENY_EXACT.has(lower)) return { ok: false, reason: "denied file" };
  if (DENY_PREFIXES.some((d) => lower.startsWith(d))) return { ok: false, reason: "denied directory" };
  const base = lower.slice(lower.lastIndexOf("/") + 1);
  if (DENY_BASENAME.test(base)) return { ok: false, reason: "protected file name" };

  // Allow is case-sensitive: git paths are case-sensitive, and "SRC/x" is not "src/x".
  if (!ALLOW_PREFIXES.some((a) => path.startsWith(a))) return { ok: false, reason: "not in allow-list" };
  if (path.startsWith("public/") && !PUBLIC_EXTENSIONS.test(path)) return { ok: false, reason: "public/: static assets only" };

  // Tree checks (checkAgainstTree in allowlist.mts; approve runs them on the head tree).
  const mode = change.mode ?? "100644";
  if (mode !== "100644") return { ok: false, reason: `mode ${mode} not allowed` };
  const segs = lower.split("/");
  for (let i = 1; i <= segs.length; i++) {
    const prefix = segs.slice(0, i).join("/");
    if ([...tree.special].some((s) => s.toLowerCase() === prefix)) {
      return { ok: false, reason: i < segs.length ? "parent is a symlink/submodule" : "overwrites a symlink/submodule" };
    }
  }
  if ([...tree.dirs].some((d) => d.toLowerCase() === lower)) return { ok: false, reason: "replaces a directory" };
  return { ok: true };
}

/** Whole proposal: every path must pass, no duplicates (case-insensitive), at most MAX_FILES files. */
export function checkProposal(changes: ProposedChange[], tree?: BaseTree): Verdict {
  if (!Array.isArray(changes) || changes.length === 0 || changes.length > MAX_FILES) return { ok: false, reason: "bad change count" };
  const seen = new Set<string>();
  for (const c of changes) {
    const v = checkPath(c, tree);
    if (!v.ok) return { ok: false, reason: `${c.path}: ${v.reason}` };
    const key = c.path.toLowerCase(); // two paths differing only by case would collide on checkout
    if (seen.has(key)) return { ok: false, reason: `${c.path}: duplicate (case-insensitive)` };
    seen.add(key);
  }
  return { ok: true };
}

// ---------------------------------------------------------------------------------------------
if (import.meta.url === `file://${process.argv[1]}`) {
  // Pretend head tree: one symlink, one submodule, one directory.
  const tree: BaseTree = { special: new Set(["src/assets/link", "src/vendor/sub"]), dirs: new Set(["src/lib", "src/assets"]) };
  const cases: [string, ProposedChange, boolean][] = [
    // allowed
    ["plain source file", { path: "src/lib/scoring.ts" }, true],
    ["component", { path: "src/components/Card.tsx" }, true],
    ["nested test", { path: "tests/unit/scoring.test.ts" }, true],
    ["doc", { path: "docs/06-testing-and-accessibility.md" }, true],
    ["near-miss: docs/ops-notes.md", { path: "docs/ops-notes.md" }, true],
    ["near-miss: src/lib/router-utils.ts", { path: "src/lib/router-utils.ts" }, true],
    ["public png", { path: "public/icons/icon-192.png" }, true],
    ["public webmanifest", { path: "public/manifest.webmanifest" }, true],
    ["public font", { path: "public/fonts/inter.woff2" }, true],
    // traversal, absolute, encoding, shape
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
    ["trailing dot aliases src/app.tsx", { path: "src/app.tsx." }, false],
    ["trailing dot dir aliases console", { path: "src/console./Panel.tsx" }, false],
    ["directory path", { path: "src/lib/" }, false],
    ["empty", { path: "" }, false],
    ["too long", { path: "src/" + "a/".repeat(120) + "x.ts" }, false],
    ["too deep (14 segments)", { path: "src/" + "a/".repeat(12) + "x.ts" }, false],
    ["dotfile inside src", { path: "src/lib/.eslintrc.json" }, false],
    // denied areas
    [".github workflow", { path: ".github/workflows/ci.yml" }, false],
    [".claude agent", { path: ".claude/agents/security-expert.md" }, false],
    ["knowledge folder", { path: "knowledge/security-expert/README.md" }, false],
    ["netlify.toml", { path: "netlify.toml" }, false],
    ["function source", { path: "netlify/functions/recipe.mts" }, false],
    ["scripts", { path: "scripts/build-risk-table.mjs" }, false],
    ["package.json", { path: "package.json" }, false],
    ["lockfile", { path: "package-lock.json" }, false],
    ["vite.config.ts", { path: "vite.config.ts" }, false],
    ["root README (not allow-listed)", { path: "README.md" }, false],
    [".env at root", { path: ".env" }, false],
    [".env.local in src", { path: "src/.env.local" }, false],
    ["pem key in docs", { path: "docs/certs/server.pem" }, false],
    ["docs/ops runbook", { path: "docs/ops/runbook.md" }, false],
    ["docs/security", { path: "docs/security/threat-model.md" }, false],
    ["docs/05 agent console", { path: "docs/05-agent-console.md" }, false],
    ["console UI", { path: "src/console/ConsoleApp.tsx" }, false],
    ["src/app.tsx (loads console)", { path: "src/app.tsx" }, false],
    ["src/main.tsx", { path: "src/main.tsx" }, false],
    ["src/lib/router.ts", { path: "src/lib/router.ts" }, false],
    ["src/lib/pwa.ts", { path: "src/lib/pwa.ts" }, false],
    ["public/index.html", { path: "public/index.html" }, false],
    ["public/sw.js", { path: "public/sw.js" }, false],
    ["public/workbox-*", { path: "public/workbox-1a2b3c.json" }, false],
    ["public/registerSW.js", { path: "public/registerSW.js" }, false],
    ["public/console* asset", { path: "public/console-icon.png" }, false],
    ["public/_headers", { path: "public/_headers" }, false],
    ["public/_redirects", { path: "public/_redirects" }, false],
    ["public script", { path: "public/app.js" }, false],
    ["public stylesheet", { path: "public/styles.css" }, false],
    ["public html page", { path: "public/offline.html" }, false],
    ["nested package.json", { path: "src/package.json" }, false],
    ["nested tsconfig", { path: "tests/tsconfig.json" }, false],
    ["nested tsconfig variant", { path: "docs/tsconfig.app.json" }, false],
    ["nested *.config.*", { path: "src/vitest.config.ts" }, false],
    ["nested _headers", { path: "docs/_headers" }, false],
    ["nested .git dir", { path: "src/.git/hooks/pre-commit" }, false],
    ["gitattributes", { path: "src/.gitattributes" }, false],
    // case tricks
    ["upper-case .GITHUB", { path: ".GITHUB/workflows/ci.yml" }, false],
    ["mixed-case Netlify.toml", { path: "Netlify.toml" }, false],
    ["upper-case key ext", { path: "src/keys/id.PEM" }, false],
    ["upper-case .ENV", { path: "src/.ENV" }, false],
    ["mixed-case Docs/OPS", { path: "Docs/OPS/runbook.md" }, false],
    ["mixed-case src/App.tsx", { path: "src/App.tsx" }, false],
    ["mixed-case src/Console/", { path: "src/Console/Panel.tsx" }, false],
    ["upper-case PUBLIC/_headers", { path: "PUBLIC/_headers" }, false],
    ["mixed-case public/Index.html", { path: "public/Index.html" }, false],
    ["public ext is case-sensitive", { path: "public/icons/icon.PNG" }, false],
    ["allow-list is case-sensitive (SRC/)", { path: "SRC/lib/a.ts" }, false],
    ["readme wrong case", { path: "readme.md" }, false],
    // unicode look-alikes
    ["fullwidth dot", { path: "src/\uFF0E\uFF0E/netlify.toml" }, false],
    ["cyrillic look-alike", { path: "\u0455rc/a.ts" }, false],
    // tree tricks (symlink, submodule, mode, directory)
    ["symlink mode", { path: "src/evil", mode: "120000" }, false],
    ["submodule mode", { path: "src/sub", mode: "160000" }, false],
    ["executable mode", { path: "src/run.sh", mode: "100755" }, false],
    ["write through symlinked parent", { path: "src/assets/link/ci.png" }, false],
    ["symlinked parent, other case", { path: "src/Assets/Link/ci.png" }, false],
    ["overwrite a symlink", { path: "src/assets/link" }, false],
    ["write into a submodule", { path: "src/vendor/sub/index.ts" }, false],
    ["file replaces a directory", { path: "src/lib" }, false],
  ];

  let failed = 0;
  for (const [name, change, expectOk] of cases) {
    const v = checkPath(change, tree);
    const pass = v.ok === expectOk;
    if (!pass) failed++;
    console.log(`${pass ? "PASS" : "FAIL"}  ${expectOk ? "allow" : "deny "}  ${name.padEnd(34)} ${v.ok ? "ok" : v.reason}`);
  }
  const dup = checkProposal([{ path: "src/A.ts" }, { path: "src/a.ts" }]);
  const dupPass = !dup.ok;
  if (!dupPass) failed++;
  console.log(`${dupPass ? "PASS" : "FAIL"}  deny   proposal with case-colliding paths  ${dup.ok ? "ok" : dup.reason}`);
  const many = checkProposal(Array.from({ length: MAX_FILES + 1 }, (_, i) => ({ path: `src/f${i}.ts` })));
  const manyPass = !many.ok;
  if (!manyPass) failed++;
  console.log(`${manyPass ? "PASS" : "FAIL"}  deny   proposal with ${MAX_FILES + 1} files               ${many.ok ? "ok" : many.reason}`);
  const total = cases.length + 2;
  console.log(`\n${total - failed}/${total} passed`);
  process.exit(failed ? 1 : 0);
}
