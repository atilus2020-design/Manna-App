// Path allow-list and content checks for agent proposals (docs/05 §6 "Path allow-list").
// Enforced at propose time AND again at approve time. Owner: agent-console-engineer; changes need security-expert.
//
// ALLOW (case-sensitive prefixes): src/**, tests/**, docs/**, and public/** only for the static-asset extensions in
//   PUBLIC_EXTENSIONS (no .js/.html/.css: nothing under public/ may run as code or replace the app shell).
// DENY (wins; compared case-insensitively so "Docs/OPS/x" or "PUBLIC/_headers" can't slip through):
//   .claude/**, knowledge/**, netlify/**, netlify.toml, .github/**, scripts/**, package.json, package-lock.json,
//   vite.config.ts, docs/ops/**, docs/security/**, docs/05-agent-console.md,
//   the review tool itself and everything that loads it: src/console/**, src/app.tsx, src/main.tsx,
//   src/lib/router.ts, src/lib/pwa.ts;
//   public/console*, public/index.html, public/sw.js, public/workbox-*, public/registerSW.js, public/_headers,
//   public/_redirects;
//   anywhere: package.json, tsconfig*.json, *.config.*, any dotfile or dot-directory, *.pem, *.key, .env*,
//   _headers, _redirects.
// Paths must be plain relative ASCII: no traversal, no absolute paths, no backslashes, no empty segments, and no
// segment ending in "." (Windows/NTFS strips it, so "src/app.tsx." would alias a denied file on checkout).

export const MAX_FILES = 20;
export const MAX_FILE_BYTES = 200 * 1024;
export const MAX_TOTAL_BYTES = 1024 * 1024;
export const MAX_PATH_LENGTH = 200;
export const MAX_PATH_DEPTH = 12;
export const MAX_TITLE = 120;
export const MAX_RATIONALE = 4000;

const ALLOW_PREFIXES = ["src/", "public/", "tests/", "docs/"] as const;

/** public/** is static assets only (case-sensitive, lower-case extensions). */
const PUBLIC_EXTENSIONS = /\.(?:png|svg|ico|webp|jpg|jpeg|json|txt|webmanifest|woff2)$/;

const DENY_PREFIXES = [
  ".claude/", "knowledge/", "netlify/", ".github/", "scripts/", "docs/ops/", "docs/security/", ".git/", ".netlify/",
  "node_modules/",
  // The Agent Console UI and everything that loads it: an agent must not be able to change the review tool.
  "src/console/",
  // public/: the app shell, service worker and anything named like the console.
  "public/console", "public/workbox-",
] as const;
const DENY_EXACT = new Set([
  "netlify.toml", "package.json", "package-lock.json", "vite.config.ts",
  "docs/05-agent-console.md",
  "src/app.tsx", "src/main.tsx", "src/lib/router.ts", "src/lib/pwa.ts",
  // Imported by the console UI; the review tool must not depend on agent-writable modules.
  "src/components/parts.tsx",
  "public/_headers", "public/_redirects", "public/index.html", "public/sw.js", "public/registersw.js",
]);
const DENY_BASENAME =
  /^(?:_headers|_redirects|\.env.*|.*\.pem|.*\.key|.*\.p12|.*\.pfx|package\.json|package-lock\.json|tsconfig.*\.json|.+\.config\..+)$/;

/** Each segment: starts with an ASCII letter, digit or underscore; then letters, digits, `.`, `_`, `-`. */
const SEGMENT = /^[A-Za-z0-9_][A-Za-z0-9._-]*$/;

export type PathCheck = { ok: true; path: string } | { ok: false; reason: string };

/** Lexical safety only (used for read tools too). Does not apply the write allow-list. */
export function checkSafePath(raw: unknown): PathCheck {
  if (typeof raw !== "string") return { ok: false, reason: "path must be a string" };
  const p = raw;
  if (!p) return { ok: false, reason: "empty path" };
  if (p.length > MAX_PATH_LENGTH) return { ok: false, reason: "path too long" };
  if (p.includes("\\")) return { ok: false, reason: "backslashes are not allowed" };
  if (p.startsWith("/") || /^[A-Za-z]:/.test(p)) return { ok: false, reason: "absolute paths are not allowed" };
  // eslint-disable-next-line no-control-regex
  if (/[^\x21-\x7e]/.test(p)) return { ok: false, reason: "path must be printable ASCII without spaces" };
  const segs = p.split("/");
  if (segs.length > MAX_PATH_DEPTH) return { ok: false, reason: "path too deep" };
  for (const s of segs) {
    if (s === "") return { ok: false, reason: "empty path segment" };
    if (s === "." || s === "..") return { ok: false, reason: "path traversal is not allowed" };
    if (s.startsWith(".")) return { ok: false, reason: "dotfiles are not allowed" };
    if (s.endsWith(".")) return { ok: false, reason: "path segments must not end with a dot" };
    if (!SEGMENT.test(s)) return { ok: false, reason: "path contains disallowed characters" };
  }
  return { ok: true, path: p };
}

/** Full write check: lexical safety, then deny rules (case-insensitive), then the allow-list (case-sensitive). */
export function checkWritePath(raw: unknown): PathCheck {
  const safe = checkSafePath(raw);
  if (!safe.ok) return safe;
  const p = safe.path;
  const lower = p.toLowerCase();
  if (DENY_EXACT.has(lower)) return { ok: false, reason: `${p} is outside the agent write allow-list` };
  if (DENY_PREFIXES.some((d) => lower.startsWith(d))) return { ok: false, reason: `${p} is outside the agent write allow-list` };
  const base = lower.slice(lower.lastIndexOf("/") + 1);
  if (DENY_BASENAME.test(base)) return { ok: false, reason: `${p} is a protected file name` };
  if (!ALLOW_PREFIXES.some((a) => p.startsWith(a))) {
    return { ok: false, reason: `${p} is outside the agent write allow-list (src/, public/, tests/, docs/)` };
  }
  if (p.startsWith("public/") && !PUBLIC_EXTENSIONS.test(p)) {
    return { ok: false, reason: `${p}: public/ only accepts static assets (png, svg, ico, webp, jpg, jpeg, json, txt, webmanifest, woff2)` };
  }
  return { ok: true, path: p };
}

const READ_DENY_BASENAME = /^(?:\.env.*|.*\.pem|.*\.key|.*\.p12|.*\.pfx)$/;

/**
 * Read tools: lexical safety (which already refuses dotfiles such as .env, .git/, .netlify/) plus
 * key-material file names and node_modules. Content is additionally checked for secrets by the caller.
 */
export function checkReadPath(raw: unknown): PathCheck {
  const safe = checkSafePath(raw);
  if (!safe.ok) return safe;
  const lower = safe.path.toLowerCase();
  const base = lower.slice(lower.lastIndexOf("/") + 1);
  if (READ_DENY_BASENAME.test(base) || lower.startsWith("node_modules/")) return { ok: false, reason: "this file can't be read" };
  return safe;
}

// ---------------------------------------------------------------------------
// Content checks

export const SECRET_PATTERNS: readonly RegExp[] = [
  /sk-ant-[A-Za-z0-9_-]{8,}/,
  /github_pat_[A-Za-z0-9_]{20,}/,
  /\bgh[pousr]_[A-Za-z0-9]{30,}/,
  /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bxox[abposr]-[A-Za-z0-9-]{10,}/,
  /\bnfp_[A-Za-z0-9]{20,}/,
];

/**
 * Bidi embeddings/overrides (U+202A–U+202E), bidi isolates (U+2066–U+2069) and zero-width / direction marks
 * (U+200B–U+200F): they make the reviewed diff read differently from what is committed ("Trojan Source").
 */
export const INVISIBLE_CHARS = /[\u00AD\u061C\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/;

export function containsInvisible(text: string): boolean {
  return INVISIBLE_CHARS.test(text);
}

/** Lines that would imitate approve's commit trailers (Agent:, Proposal:, Approved-by:). */
export const TRAILER_LINE = /^\s*(Agent|Proposal|Approved-by)\s*:/im;

export function containsSecret(text: string): boolean {
  return SECRET_PATTERNS.some((re) => re.test(text));
}

export function utf8Bytes(s: string): number {
  return Buffer.byteLength(s, "utf8");
}

/** A JS string that can't round-trip to UTF-8 (unpaired surrogate). */
const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

export type ContentCheck = { ok: true } | { ok: false; reason: string };

export function checkContent(path: string, content: unknown): ContentCheck {
  if (typeof content !== "string") return { ok: false, reason: `${path}: content must be a string` };
  if (LONE_SURROGATE.test(content)) return { ok: false, reason: `${path}: content is not valid UTF-8 text` };
  if (content.includes("\u0000")) return { ok: false, reason: `${path}: binary content is not allowed` };
  if (containsInvisible(content)) {
    return { ok: false, reason: `${path}: content contains invisible or bidirectional control characters (U+200B–U+200F, U+202A–U+202E, U+2066–U+2069)` };
  }
  if (utf8Bytes(content) > MAX_FILE_BYTES) return { ok: false, reason: `${path}: file is larger than 200 KB` };
  if (containsSecret(content)) return { ok: false, reason: `${path}: content looks like it contains a secret` };
  if (path.toLowerCase().endsWith(".json")) {
    try {
      JSON.parse(content);
    } catch {
      return { ok: false, reason: `${path}: JSON does not parse` };
    }
  }
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Whole proposal

export type FileAction = "update" | "create" | "delete";
export interface ProposedFile {
  path: string;
  action: FileAction;
  content?: string;
}
export interface ProposalInput {
  title: string;
  rationale: string;
  files: ProposedFile[];
}

export type ProposalCheck = { ok: true; value: ProposalInput } | { ok: false; reason: string };

function oneLine(v: unknown, max: number): string | undefined {
  if (typeof v !== "string") return undefined;
  // eslint-disable-next-line no-control-regex
  const s = v.replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim();
  return s ? s.slice(0, max) : undefined;
}

function multiLine(v: unknown, max: number): string | undefined {
  if (typeof v !== "string") return undefined;
  // eslint-disable-next-line no-control-regex
  const s = v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim();
  return s ? s.slice(0, max) : undefined;
}

/** Validates a proposal (shape, paths, sizes, encoding, secrets, JSON). Used by propose_change and approve. */
export function validateProposal(raw: unknown): ProposalCheck {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, reason: "proposal must be an object" };
  const r = raw as Record<string, unknown>;
  // Checked on the raw strings, before normalisation, so nothing is hidden by trimming or slicing.
  if ((typeof r.title === "string" && containsInvisible(r.title)) || (typeof r.rationale === "string" && containsInvisible(r.rationale))) {
    return { ok: false, reason: "title or rationale contains invisible or bidirectional control characters" };
  }
  if ((typeof r.title === "string" && TRAILER_LINE.test(r.title)) || (typeof r.rationale === "string" && TRAILER_LINE.test(r.rationale))) {
    return { ok: false, reason: "title or rationale must not contain lines starting with Agent:, Proposal: or Approved-by:" };
  }
  const title = oneLine(r.title, MAX_TITLE);
  if (!title) return { ok: false, reason: "title is required" };
  const rationale = multiLine(r.rationale, MAX_RATIONALE);
  if (!rationale) return { ok: false, reason: "rationale is required" };
  if (containsSecret(title) || containsSecret(rationale)) return { ok: false, reason: "title or rationale looks like it contains a secret" };
  if (!Array.isArray(r.files) || r.files.length === 0) return { ok: false, reason: "files must be a non-empty array" };
  if (r.files.length > MAX_FILES) return { ok: false, reason: `at most ${MAX_FILES} files per proposal` };

  const files: ProposedFile[] = [];
  const seen = new Set<string>();
  let total = 0;
  for (const f of r.files) {
    if (!f || typeof f !== "object" || Array.isArray(f)) return { ok: false, reason: "each file must be an object" };
    const fo = f as Record<string, unknown>;
    const pc = checkWritePath(fo.path);
    if (!pc.ok) return { ok: false, reason: pc.reason };
    const key = pc.path.toLowerCase();
    if (seen.has(key)) return { ok: false, reason: `${pc.path} appears more than once` };
    seen.add(key);
    const action = fo.action;
    if (action !== "update" && action !== "create" && action !== "delete") {
      return { ok: false, reason: `${pc.path}: action must be update, create or delete` };
    }
    if (action === "delete") {
      if (fo.content !== undefined && fo.content !== null && fo.content !== "") {
        return { ok: false, reason: `${pc.path}: delete must not carry content` };
      }
      files.push({ path: pc.path, action });
      continue;
    }
    const cc = checkContent(pc.path, fo.content);
    if (!cc.ok) return { ok: false, reason: cc.reason };
    total += utf8Bytes(fo.content as string);
    if (total > MAX_TOTAL_BYTES) return { ok: false, reason: "proposal is larger than 1 MB in total" };
    files.push({ path: pc.path, action, content: fo.content as string });
  }
  return { ok: true, value: { title, rationale, files } };
}

// ---------------------------------------------------------------------------
// Tree-aware checks (symlink / submodule smuggling). Every write is mode 100644; additionally no proposed path may
// be, or sit below, a symlink or submodule in the target tree, and a file may not replace a directory.

export function checkAgainstTree(
  files: { path: string }[],
  tree: { special: readonly string[]; dirs: readonly string[]; truncated: boolean },
): ContentCheck {
  if (tree.truncated) return { ok: false, reason: "the repository tree is too large to verify safely" };
  const special = new Set(tree.special.map((p) => p.toLowerCase()));
  const dirs = new Set(tree.dirs.map((p) => p.toLowerCase()));
  for (const f of files) {
    const segs = f.path.toLowerCase().split("/");
    for (let i = 1; i <= segs.length; i++) {
      if (special.has(segs.slice(0, i).join("/"))) return { ok: false, reason: `${f.path} is or passes through a symlink or submodule` };
    }
    if (dirs.has(f.path.toLowerCase())) return { ok: false, reason: `${f.path} is a directory` };
  }
  return { ok: true };
}
