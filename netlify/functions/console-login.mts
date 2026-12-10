// POST /api/console/login {password} and POST /api/console/logout (docs/05 §6). Owner: agent-console-engineer.
//
// Login: same-origin only, body ≤ 1 KB, attempt reserved atomically in Blobs BEFORE the password is compared
// (5 per 15 min per IP, IPv6 per /64, then exponential lockout; 100 verifications per hour site-wide), scrypt verify
// against CONSOLE_PASSWORD_HASH (constant time), then a signed session cookie (see _lib/auth.mts).
// Returns { ok, csrf, expiresAt }.
// Logout: session + CSRF, clears the cookie.
// Status codes: 200, 400, 401 invalid_password, 403 forbidden_origin|csrf_failed, 405, 413, 415,
//               429 locked (Retry-After) or Netlify rate limit, 503 console_disabled|login_unavailable.

import type { Config, Context } from "@netlify/functions";
import {
  checkPassword, clearLoginAttempts, clearedCookie, clientIp, consoleSecrets, createSession, csrfFor,
  requireSessionAndCsrf, reserveLoginAttempt, sessionCookie, signSession,
} from "./_lib/auth.mts";
import { openConsoleStore } from "./_lib/console-store.mts";
import { isSameOrigin, json, jsonError, readJsonBody } from "./_lib/http.mts";
import { consoleHandler } from "./_lib/console-http.mts";

const MAX_BODY_BYTES = 1024;

async function handler(req: Request, context?: Context): Promise<Response> {
  if (req.method !== "POST") return jsonError(405, "method_not_allowed", undefined, { allow: "POST" });
  const path = new URL(req.url).pathname.replace(/\/+$/, "");

  if (path === "/api/console/logout") {
    const gate = requireSessionAndCsrf(req);
    if (!gate.ok && gate.response.status !== 401) return gate.response;
    return json({ ok: true }, 200, { "set-cookie": clearedCookie() });
  }

  const secrets = consoleSecrets();
  if (!secrets) return jsonError(503, "console_disabled");
  if (!isSameOrigin(req)) return jsonError(403, "forbidden_origin");
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return jsonError(403, "forbidden_origin");

  const body = await readJsonBody(req, MAX_BODY_BYTES);
  if (!body.ok) return jsonError(body.status, body.error);
  const pw = (body.value as { password?: unknown } | null)?.password;
  if (typeof pw !== "string" || !pw) return jsonError(400, "invalid_request");

  let store;
  try {
    store = openConsoleStore();
  } catch {
    return jsonError(503, "login_unavailable");
  }
  const ip = clientIp(req, context);
  const attempt = await reserveLoginAttempt(store, ip);
  if (!attempt.ok) {
    if (attempt.reason === "locked") {
      return jsonError(429, "locked", "Too many attempts. Try again later.", { "retry-after": String(attempt.retryAfterS) });
    }
    return jsonError(503, "login_unavailable");
  }

  if (!(await checkPassword(pw))) {
    console.warn("console login: rejected");
    return jsonError(401, "invalid_password");
  }

  await clearLoginAttempts(store, ip);
  const session = createSession();
  return json(
    { ok: true, csrf: csrfFor(session.sid, secrets.secret), expiresAt: new Date(session.exp * 1000).toISOString() },
    200,
    { "set-cookie": sessionCookie(signSession(session, secrets.secret)) },
  );
}

export default consoleHandler(handler);

export const config: Config = {
  path: ["/api/console/login", "/api/console/logout"],
  method: "POST",
  rateLimit: { windowLimit: 10, windowSize: 60, aggregateBy: ["ip", "domain"], action: "rate_limit" },
};
