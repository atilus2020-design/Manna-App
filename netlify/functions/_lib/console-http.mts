// Response hardening for every /api/console/* function. netlify.toml [[headers]] rules do NOT apply to function
// responses, so these are set in code. Owner: agent-console-engineer.
import type { Context } from "@netlify/functions";
import { jsonError } from "./http.mts";

export const CONSOLE_HEADERS: Readonly<Record<string, string>> = {
  "cache-control": "no-store",
  "x-robots-tag": "noindex, nofollow",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  // JSON and SSE only: nothing in a console response may load, run or be framed.
  "content-security-policy": "default-src 'none'; frame-ancestors 'none'",
};

type Handler = (req: Request, context?: Context) => Promise<Response>;

/**
 * Wraps a handler so every response (including errors) carries CONSOLE_HEADERS. An uncaught exception becomes a
 * generic JSON 500 with the same headers (no stack or message reaches the browser).
 */
export function consoleHandler(fn: Handler): Handler {
  return async (req, context) => {
    let res: Response;
    try {
      res = await fn(req, context);
    } catch {
      console.error("console: unhandled error");
      res = jsonError(500, "internal_error");
    }
    for (const [k, v] of Object.entries(CONSOLE_HEADERS)) res.headers.set(k, v);
    return res;
  };
}
