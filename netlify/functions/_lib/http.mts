// Small HTTP helpers shared by Manna's Netlify Functions.
// Owner: netlify-engineer. Never log request bodies or secrets from here.

const NO_STORE_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
} as const;

/** JSON response that is never cached by browsers or the CDN. */
export function json(body: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...NO_STORE_HEADERS, ...extraHeaders },
  });
}

/** Uniform error shape: `{ error, message? }`. */
export function jsonError(status: number, error: string, message?: string, extraHeaders?: Record<string, string>): Response {
  return json(message ? { error, message } : { error }, status, extraHeaders);
}

/**
 * Cheap CSRF / cross-site abuse guard for browser-only endpoints.
 * Accepts when the Origin header matches the request's own origin (or Host),
 * or, if Origin is absent, when Sec-Fetch-Site says same-origin.
 * Requests with neither header are rejected: Manna's API is only called by its own PWA.
 * This is NOT authentication; rate limits and spend caps still apply.
 */
export function isSameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (origin) {
    if (origin === "null") return false;
    let originHost: string;
    try {
      originHost = new URL(origin).host;
    } catch {
      return false;
    }
    const allowed = new Set<string>();
    try {
      allowed.add(new URL(req.url).host);
    } catch {
      /* ignore */
    }
    const host = req.headers.get("host");
    if (host) allowed.add(host);
    return allowed.has(originHost);
  }
  const site = req.headers.get("sec-fetch-site");
  return site === "same-origin";
}

export type BodyResult =
  | { ok: true; value: unknown }
  | { ok: false; status: 400 | 413 | 415; error: string };

/** Reads and JSON-parses the body, refusing anything larger than `maxBytes`. */
export async function readJsonBody(req: Request, maxBytes: number): Promise<BodyResult> {
  const type = req.headers.get("content-type") ?? "";
  if (!type.toLowerCase().startsWith("application/json")) {
    return { ok: false, status: 415, error: "unsupported_media_type" };
  }
  const declared = Number(req.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) {
    return { ok: false, status: 413, error: "payload_too_large" };
  }
  if (!req.body) return { ok: false, status: 400, error: "invalid_json" };

  // Stream with a hard cap so a missing/lying Content-Length cannot exhaust memory.
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      return { ok: false, status: 413, error: "payload_too_large" };
    }
    chunks.push(value);
  }
  const buf = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    buf.set(c, offset);
    offset += c.byteLength;
  }
  try {
    return { ok: true, value: JSON.parse(new TextDecoder().decode(buf)) };
  } catch {
    return { ok: false, status: 400, error: "invalid_json" };
  }
}

/** Trims, strips control characters and truncates to `max` characters. */
export function cleanString(v: unknown, max: number): string | undefined {
  if (typeof v !== "string") return undefined;
  // eslint-disable-next-line no-control-regex
  const s = v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim();
  if (!s) return undefined;
  return s.length > max ? s.slice(0, max) : s;
}

/**
 * Sanitises an untrusted single-line value for inclusion in a prompt: strips `<`, `>` and all control
 * characters (including \n \r \t), trims, truncates to `max`. Returns undefined when empty or not a string.
 */
export function promptSafe(v: unknown, max: number): string | undefined {
  if (typeof v !== "string") return undefined;
  // eslint-disable-next-line no-control-regex
  const s = v.replace(/[<>\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim();
  if (!s) return undefined;
  return s.length > max ? s.slice(0, max) : s;
}
