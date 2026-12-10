// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  checkAgainstTree, checkContent, checkReadPath, checkWritePath, MAX_FILE_BYTES, MAX_FILES, validateProposal,
} from "../../netlify/functions/_lib/allowlist.mts";

const ALLOWED = [
  "src/lib/scoring.ts",
  "src/console/ConsoleApp.tsx",
  "public/icons/icon-192.png.txt",
  "public/robots.txt",
  "tests/new.test.ts",
  "docs/05-agent-console.md",
  "docs/design/visual-language.md",
  "src/_private/x.ts",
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
