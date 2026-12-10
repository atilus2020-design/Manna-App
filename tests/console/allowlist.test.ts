// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  checkAgainstTree, checkContent, checkReadPath, checkWritePath, MAX_FILE_BYTES, MAX_FILES, validateProposal,
} from "../../netlify/functions/_lib/allowlist.mts";
import { isExecutablePath, riskOf, visible } from "../../src/console/diff";

const ALLOWED = [
  "src/lib/scoring.ts",
  "src/lib/router-utils.ts",
  "src/features/console-free/x.tsx",
  "src/consoles.ts",
  "public/icons/icon-192.png.txt",
  "public/robots.txt",
  "tests/new.test.ts",
  "tests/console/approve.test.ts",
  "docs/04-architecture.md",
  "docs/design/visual-language.md",
  "docs/security-notes.md",
  "src/_private/x.ts",
  // public/: static asset extensions only
  "public/icons/icon-512.png",
  "public/favicon.svg",
  "public/favicon.ico",
  "public/img/a.webp",
  "public/img/a.jpg",
  "public/img/a.jpeg",
  "public/api-404.json",
  "public/manifest.webmanifest",
  "public/fonts/x.woff2",
];

const DENIED: [unknown, string][] = [
  // explicit deny list
  [".claude/agents/security-expert.md", "agent definitions"],
  ["knowledge/security-expert/notes.md", "knowledge"],
  ["netlify/functions/approve.mts", "functions"],
  ["netlify.toml", "netlify config"],
  [".github/workflows/ci.yml", "CI"],
  ["package.json", "deps"],
  ["package-lock.json", "lockfile"],
  ["scripts/build-agents-index.mjs", "build scripts"],
  ["vite.config.ts", "vite config"],
  ["docs/ops/runbook.md", "ops docs"],
  ["public/_headers", "headers"],
  ["public/_redirects", "redirects"],
  ["src/_headers", "headers anywhere"],
  ["src/.env", "dotfile"],
  ["src/.env.local", "dotfile"],
  ["src/certs/server.pem", "key material"],
  ["src/certs/server.key", "key material"],
  ["src/.hidden/x.ts", "dot directory"],
  ["README.md", "root files are not in the allow-list"],
  ["index.html", "root"],
  ["tsconfig.json", "root"],
  // B1: the review tool and everything that loads it
  ["src/console/ConsoleApp.tsx", "console UI"],
  ["src/console/diff.ts", "console diff renderer"],
  ["src/console/api.ts", "console API client"],
  ["src/console/console.css", "console styles"],
  ["src/console/new/x.ts", "new file under console"],
  ["src/Console/ProposalCard.tsx", "console UI, case trick"],
  ["src/app.tsx", "app shell"],
  ["src/App.tsx", "app shell, case trick"],
  ["src/main.tsx", "entry point"],
  ["src/lib/router.ts", "router"],
  ["src/lib/pwa.ts", "service worker registration"],
  ["src/lib/PWA.ts", "service worker registration, case trick"],
  ["docs/security/threat-model.md", "security docs"],
  ["docs/Security/review.md", "security docs, case trick"],
  ["docs/05-agent-console.md", "console design doc"],
  ["docs/05-Agent-Console.md", "console design doc, case trick"],
  // B1: public/ is static assets only
  ["public/console.js", "console-named public file"],
  ["public/console.json", "console-named public file (allowed extension)"],
  ["public/console/x.png", "console-named public dir"],
  ["public/Console.svg", "console-named, case trick"],
  ["public/index.html", "app shell"],
  ["public/sw.js", "service worker"],
  ["public/workbox-abc123.js", "workbox runtime"],
  ["public/workbox-config.json", "workbox-named (allowed extension)"],
  ["public/registerSW.js", "SW registration"],
  ["public/registersw.js", "SW registration, case trick"],
  ["public/x.js", "script"],
  ["public/x.mjs", "module"],
  ["public/x.html", "html"],
  ["public/x.htm", "html"],
  ["public/x.css", "css"],
  ["public/x.wasm", "wasm"],
  ["public/x.xml", "xml"],
  ["public/x.PNG", "extension allow-list is case-sensitive"],
  ["public/x.png.js", "double extension"],
  ["public/x", "no extension"],
  ["public/_headers", "headers"],
  // N4: trailing dots (NTFS alias), nested package/tsconfig/config files
  ["src/app.tsx.", "trailing dot aliases a denied file"],
  ["src/console./x.ts", "trailing dot on a directory"],
  ["src/lib/a.ts.", "trailing dot"],
  ["docs/05-agent-console.md.", "trailing dot aliases a denied doc"],
  ["public/sw.js.", "trailing dot"],
  ["src/lib/x..", "two trailing dots"],
  ["src/package.json", "nested package.json"],
  ["tests/fixtures/package.json", "nested package.json"],
  ["src/Package.JSON", "nested package.json, case trick"],
  ["src/package-lock.json", "nested lockfile"],
  ["src/tsconfig.json", "nested tsconfig"],
  ["tests/tsconfig.e2e.json", "nested tsconfig variant"],
  ["src/TSConfig.app.json", "nested tsconfig, case trick"],
  ["tests/vitest.config.ts", "nested config"],
  ["tests/playwright.config.ts", "nested config"],
  ["src/postcss.config.js", "nested config"],
  ["src/lib/tailwind.config.cjs", "nested config"],
  ["tests/e2e/x.CONFIG.mjs", "nested config, case trick"],
  ["public/app.config.json", "config-named file in public"],
  // traversal and absolute
  ["src/../netlify.toml", "traversal"],
  ["src/../../etc/passwd", "traversal"],
  ["src/./x.ts", "dot segment"],
  ["../src/x.ts", "leading traversal"],
  ["/src/x.ts", "absolute"],
  ["C:/src/x.ts", "drive letter"],
  ["src\\x.ts", "backslash"],
  ["src\\..\\netlify.toml", "backslash traversal"],
  ["src//x.ts", "empty segment"],
  ["src/x.ts/", "trailing slash"],
  ["", "empty"],
  // case tricks
  ["SRC/x.ts", "allow-list is case-sensitive"],
  ["Src/x.ts", "allow-list is case-sensitive"],
  ["docs/OPS/runbook.md", "deny is case-insensitive"],
  ["docs/Ops/runbook.md", "deny is case-insensitive"],
  ["public/_HEADERS", "deny is case-insensitive"],
  ["public/_Redirects", "deny is case-insensitive"],
  ["NETLIFY.TOML", "case trick on root file"],
  ["Package.json", "case trick on root file"],
  ["src/KEYS/a.PEM", "case trick on extension"],
  // encoding / unicode tricks
  ["src/%2e%2e/netlify.toml", "percent-encoding"],
  ["src/x\u0000.ts", "NUL"],
  ["src/x .ts", "space"],
  ["src/ｘ.ts", "fullwidth unicode"],
  ["src/x\u202e.ts", "bidi override"],
  ["src/\u2024\u2024/x.ts", "one-dot leaders"],
  // types
  [undefined, "missing"],
  [42, "number"],
  [["src/x.ts"], "array"],
  ["src/" + "a/".repeat(20) + "x.ts", "too deep"],
  ["src/" + "a".repeat(300), "too long"],
];

describe("write allow-list", () => {
  it.each(ALLOWED)("allows %s", (p) => {
    expect(checkWritePath(p)).toEqual({ ok: true, path: p });
  });
  it.each(DENIED)("denies %j (%s)", (p) => {
    expect(checkWritePath(p).ok).toBe(false);
  });
});

describe("read paths", () => {
  it("allows ordinary files and refuses secrets, dotfiles and traversal", () => {
    expect(checkReadPath("src/lib/scoring.ts").ok).toBe(true);
    expect(checkReadPath("netlify/functions/recipe.mts").ok).toBe(true); // readable, not writable
    for (const p of [".env", ".env.production", "src/.env", "certs/a.pem", "a.key", ".git/config", "node_modules/x/index.js", "../x", "/etc/passwd"]) {
      expect(checkReadPath(p).ok, p).toBe(false);
    }
  });
});

describe("content checks", () => {
  it("rejects secrets, binary, lone surrogates, oversize and bad JSON", () => {
    expect(checkContent("src/a.ts", "export const a = 1;\n").ok).toBe(true);
    expect(checkContent("src/a.ts", "const k = 'sk-ant-api03-abcdefghijkl';").ok).toBe(false);
    expect(checkContent("src/a.ts", "github_pat_" + "A".repeat(30)).ok).toBe(false);
    expect(checkContent("src/a.ts", "ghp_" + "a".repeat(36)).ok).toBe(false);
    expect(checkContent("src/a.ts", "-----BEGIN RSA PRIVATE KEY-----\nabc").ok).toBe(false);
    expect(checkContent("src/a.ts", "-----BEGIN PRIVATE KEY-----").ok).toBe(false);
    expect(checkContent("src/a.ts", "a\u0000b").ok).toBe(false);
    expect(checkContent("src/a.ts", "a\uD800b").ok).toBe(false);
    expect(checkContent("src/a.ts", "😀 ok").ok).toBe(true);
    expect(checkContent("src/a.ts", "x".repeat(MAX_FILE_BYTES + 1)).ok).toBe(false);
    expect(checkContent("src/a.ts", "é".repeat(MAX_FILE_BYTES / 2 + 1)).ok).toBe(false); // bytes, not chars
    expect(checkContent("src/data/a.json", "{not json").ok).toBe(false);
    expect(checkContent("src/data/a.json", '{"ok":true}').ok).toBe(true);
    expect(checkContent("src/a.ts", 5).ok).toBe(false);
  });
});

describe("S6: invisible and bidirectional control characters", () => {
  const CHARS = ["\u200B", "\u200C", "\u200D", "\u200E", "\u200F", "\u202A", "\u202B", "\u202C", "\u202D", "\u202E", "\u2066", "\u2067", "\u2068", "\u2069"];
  const good = { title: "Fix typo", rationale: "Because.", files: [{ path: "src/a.ts", action: "update", content: "x" }] };
  it.each(CHARS.map((c) => [`U+${c.codePointAt(0)!.toString(16).toUpperCase()}`, c]))("rejects %s in content, title and rationale", (_n, c) => {
    expect(checkContent("src/a.ts", `const isAdmin = false; /* ${c} } ${c} */`).ok).toBe(false);
    expect(checkContent("docs/a.md", `text${c}`).ok).toBe(false);
    expect(validateProposal({ ...good, title: `Fix${c} typo` }).ok).toBe(false);
    expect(validateProposal({ ...good, rationale: `Because${c}.` }).ok).toBe(false);
    expect(validateProposal({ ...good, files: [{ path: "src/a.ts", action: "update", content: `a${c}b` }] }).ok).toBe(false);
  });
  it("keeps ordinary Unicode (emoji, accents, RTL letters without controls)", () => {
    expect(checkContent("src/a.ts", "const s = 'caf\u00e9 \u{1F600} \u05E9\u05DC\u05D5\u05DD';").ok).toBe(true);
    // U+2060 (word joiner) is now rejected too (security re-review of 5b959c8).
    expect(checkContent("src/a.ts", "\u2060 word joiner").ok).toBe(false);
  });
  it("the diff UI shows them visibly and flags the line", () => {
    expect(visible("a\u202Eb\u200Bc")).toBe("a\u27E6U+202E\u27E7b\u27E6U+200B\u27E7c");
    expect(visible("plain")).toBe("plain");
    for (const c of CHARS) expect(riskOf(`x${c}y`)).toBe("invisible/bidi character");
    expect(riskOf("const a = 1;")).toBeNull();
  });
});

describe("executable-code banner", () => {
  it("flags src/**/*.ts(x) and tests/** only", () => {
    for (const p of ["src/lib/a.ts", "src/features/x/Y.tsx", "tests/a.test.ts", "tests/fixtures/data.json"]) expect(isExecutablePath(p), p).toBe(true);
    for (const p of ["src/styles/a.css", "src/data/x.json", "docs/a.md", "public/robots.txt"]) expect(isExecutablePath(p), p).toBe(false);
  });
});

describe("validateProposal", () => {
  const good = { title: "Fix typo", rationale: "Because.", files: [{ path: "src/a.ts", action: "update", content: "x" }] };
  it("accepts a valid proposal and normalises the title", () => {
    const v = validateProposal({ ...good, title: "  Fix\n typo  " });
    expect(v).toMatchObject({ ok: true, value: { title: "Fix typo" } });
  });
  it("rejects bad shapes", () => {
    expect(validateProposal(null).ok).toBe(false);
    expect(validateProposal({ ...good, title: "" }).ok).toBe(false);
    expect(validateProposal({ ...good, rationale: "" }).ok).toBe(false);
    expect(validateProposal({ ...good, files: [] }).ok).toBe(false);
    expect(validateProposal({ ...good, files: [{ path: "src/a.ts", action: "rename", content: "x" }] }).ok).toBe(false);
    expect(validateProposal({ ...good, files: [{ path: "src/a.ts", action: "delete", content: "x" }] }).ok).toBe(false);
    expect(validateProposal({ ...good, title: "leak sk-ant-api03-abcdefghijk" }).ok).toBe(false);
  });
  it("rejects one bad path among good ones, duplicates (any case) and too many files", () => {
    expect(validateProposal({ ...good, files: [...good.files, { path: "netlify.toml", action: "update", content: "x" }] }).ok).toBe(false);
    expect(validateProposal({ ...good, files: [...good.files, { path: "src/a.ts", action: "update", content: "y" }] }).ok).toBe(false);
    const many = Array.from({ length: MAX_FILES + 1 }, (_, i) => ({ path: `src/f${i}.ts`, action: "create", content: "x" }));
    expect(validateProposal({ ...good, files: many }).ok).toBe(false);
  });
  it("accepts deletes with empty content", () => {
    expect(validateProposal({ ...good, files: [{ path: "docs/old.md", action: "delete", content: "" }] }).ok).toBe(true);
  });
});

describe("tree checks (symlink / submodule smuggling)", () => {
  const tree = { special: ["src/link", "src/vendor/sub"], dirs: ["src", "src/lib"], truncated: false };
  it("refuses writes to or through symlinks and submodules, and over directories", () => {
    expect(checkAgainstTree([{ path: "src/a.ts" }], tree).ok).toBe(true);
    expect(checkAgainstTree([{ path: "src/link" }], tree).ok).toBe(false);
    expect(checkAgainstTree([{ path: "src/link/ci.yml" }], tree).ok).toBe(false);
    expect(checkAgainstTree([{ path: "src/LINK/ci.yml" }], tree).ok).toBe(false);
    expect(checkAgainstTree([{ path: "src/vendor/sub/x.ts" }], tree).ok).toBe(false);
    expect(checkAgainstTree([{ path: "src/lib" }], tree).ok).toBe(false);
    expect(checkAgainstTree([{ path: "src/a.ts" }], { ...tree, truncated: true }).ok).toBe(false);
  });
});
