// Response hardening for every /api/console/* function. netlify.toml [[headers]] rules do NOT apply to function
// responses, so these are set in code. Owner: agent-console-engineer.
import type { Context } from "@netlify/functions";

export const CONSOLE_HEADERS: Readonly<Record<string, string>> = {
  "cache-control": "no-store",
  "x-robots-tag": "noindex, nofollow",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
};

type Handler = (req: Request, context?: Context) => Promise<Response>;

/** Wraps a handler so every response (including errors) carries CONSOLE_HEADERS. */
export function consoleHandler(fn: Handler): Handler {
  return async (req, context) => {
    const res = await fn(req, context);
    for (const [k, v] of Object.entries(CONSOLE_HEADERS)) res.headers.set(k, v);
    return res;
  };
}
