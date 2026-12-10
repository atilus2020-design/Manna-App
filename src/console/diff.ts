// Line diff, unified hunks and patch text for proposal review (docs/05 §2). Pure functions, rendered as escaped text.
// LCS on the part between the common prefix and suffix; very large rewrites fall back to "replace everything".

export type Op = { t: " " | "-" | "+"; text: string; a?: number; b?: number };

const MAX_CELLS = 4_000_000;

export function splitLines(s: string | null | undefined): string[] {
  if (!s) return [];
  const lines = s.replace(/\r\n?/g, "\n").split("\n");
  if (lines[lines.length - 1] === "") lines.pop();
  return lines;
}

export function diffLines(before: string | null | undefined, after: string | null | undefined): Op[] {
  const A = splitLines(before);
  const B = splitLines(after);
  let pre = 0;
  while (pre < A.length && pre < B.length && A[pre] === B[pre]) pre++;
  let suf = 0;
  while (suf < A.length - pre && suf < B.length - pre && A[A.length - 1 - suf] === B[B.length - 1 - suf]) suf++;

  const ops: Op[] = [];
  for (let i = 0; i < pre; i++) ops.push({ t: " ", text: A[i], a: i + 1, b: i + 1 });

  const a = A.slice(pre, A.length - suf);
  const b = B.slice(pre, B.length - suf);
  const n = a.length;
  const m = b.length;
  if (n * m > MAX_CELLS) {
    a.forEach((text, i) => ops.push({ t: "-", text, a: pre + i + 1 }));
    b.forEach((text, j) => ops.push({ t: "+", text, b: pre + j + 1 }));
  } else {
    // lcs[i][j] = LCS length of a[i:] and b[j:]
    const w = m + 1;
    const lcs = new Uint32Array((n + 1) * w);
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        lcs[i * w + j] = a[i] === b[j] ? lcs[(i + 1) * w + j + 1] + 1 : Math.max(lcs[(i + 1) * w + j], lcs[i * w + j + 1]);
      }
    }
    let i = 0;
    let j = 0;
    while (i < n || j < m) {
      if (i < n && j < m && a[i] === b[j]) {
        ops.push({ t: " ", text: a[i], a: pre + i + 1, b: pre + j + 1 });
        i++;
        j++;
      } else if (i < n && (j === m || lcs[(i + 1) * w + j] >= lcs[i * w + j + 1])) {
        ops.push({ t: "-", text: a[i], a: pre + i + 1 }); // deletions first, like git
        i++;
      } else {
        ops.push({ t: "+", text: b[j], b: pre + j + 1 });
        j++;
      }
    }
  }
  for (let k = 0; k < suf; k++) {
    const ia = A.length - suf + k;
    const ib = B.length - suf + k;
    ops.push({ t: " ", text: A[ia], a: ia + 1, b: ib + 1 });
  }
  return ops;
}

export interface Hunk {
  header: string;
  lines: Op[];
}

/** Groups ops into unified-diff hunks with `context` lines around each change. */
export function toHunks(ops: Op[], context = 3): Hunk[] {
  const changed = ops.map((o, i) => (o.t === " " ? -1 : i)).filter((i) => i >= 0);
  if (!changed.length) return [];
  const ranges: [number, number][] = [];
  for (const i of changed) {
    const s = Math.max(0, i - context);
    const e = Math.min(ops.length - 1, i + context);
    const last = ranges[ranges.length - 1];
    if (last && s <= last[1] + 1) last[1] = Math.max(last[1], e);
    else ranges.push([s, e]);
  }
  return ranges.map(([s, e]) => {
    const lines = ops.slice(s, e + 1);
    let aStart = 0, bStart = 0, aLen = 0, bLen = 0;
    for (const o of lines) {
      if (o.t !== "+") { aLen++; if (!aStart && o.a) aStart = o.a; }
      if (o.t !== "-") { bLen++; if (!bStart && o.b) bStart = o.b; }
    }
    // Pure insertions/deletions: the start line is the line before (0 when at the top).
    if (!aLen) aStart = Math.max(0, (lines.find((o) => o.b)?.b ?? 1) - 1);
    if (!bLen) bStart = Math.max(0, (lines.find((o) => o.a)?.a ?? 1) - 1);
    return { header: `@@ -${aStart},${aLen} +${bStart},${bLen} @@`, lines };
  });
}

/** git-style patch text for "Copy patch". */
export function toPatch(files: { path: string; action: string; before: string | null; content?: string }[]): string {
  const out: string[] = [];
  for (const f of files) {
    const after = f.action === "delete" ? "" : (f.content ?? "");
    const hunks = toHunks(diffLines(f.before ?? "", after));
    out.push(`diff --git a/${f.path} b/${f.path}`);
    if (f.action === "create") out.push("new file mode 100644");
    if (f.action === "delete") out.push("deleted file mode 100644");
    out.push(f.action === "create" ? "--- /dev/null" : `--- a/${f.path}`);
    out.push(f.action === "delete" ? "+++ /dev/null" : `+++ b/${f.path}`);
    for (const h of hunks) {
      out.push(h.header);
      for (const l of h.lines) out.push(`${l.t}${l.text}`);
    }
  }
  return out.join("\n") + "\n";
}

/**
 * Invisible and bidirectional control characters (U+200B–U+200F, U+202A–U+202E, U+2066–U+2069): "Trojan Source"
 * text that displays differently from what is committed. The server refuses them; the UI still shows them.
 */
const INVISIBLE = /[\u00AD\u061C\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/;
const INVISIBLE_ALL = /[\u00AD\u061C\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g;

/** Replaces each invisible/bidi control character with a visible `⟦U+XXXX⟧` marker, for display only. */
export function visible(text: string): string {
  return text.replace(INVISIBLE_ALL, (c) => `⟦U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}⟧`);
}

/** Paths whose content runs as code (app or test code): the UI shows a warning banner for these. */
export function isExecutablePath(path: string): boolean {
  return /^src\/.+\.tsx?$/i.test(path) || /^tests\//i.test(path);
}

/** Added lines a reviewer should look at twice (docs/05 §6: new URLs, fetch(, <script, …). */
const RISKY: { re: RegExp; label: string }[] = [
  { re: INVISIBLE, label: "invisible/bidi character" },
  { re: /\bhttps?:\/\//i, label: "URL" },
  { re: /\bfetch\s*\(/, label: "fetch(" },
  { re: /<script/i, label: "<script" },
  { re: /\bXMLHttpRequest\b|\bsendBeacon\b|\bWebSocket\b|\bEventSource\b/, label: "network API" },
  { re: /\beval\s*\(|\bnew\s+Function\s*\(/, label: "eval" },
  { re: /\bdocument\.cookie\b|\binnerHTML\b|dangerouslySetInnerHTML/, label: "DOM/HTML sink" },
  { re: /\bimport\s*\(\s*["'`]https?:/i, label: "remote import" },
];

export function riskOf(line: string): string | null {
  for (const r of RISKY) if (r.re.test(line)) return r.label;
  return null;
}
