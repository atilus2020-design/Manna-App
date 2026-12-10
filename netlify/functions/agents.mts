// GET /api/console/agents — the agent list from the build-time index (docs/05 §1–2). Owner: agent-console-engineer.
// Requires a session. Also returns the CSRF token for this session (the SPA keeps it in memory only) and the target
// branch for the Approve confirmation. Never returns system prompts or any secret.

import type { Config } from "@netlify/functions";
import { allAgents, publicAgent } from "./_lib/agents-index.mts";
import { requireSession } from "./_lib/auth.mts";
import { githubConfig } from "./_lib/github.mts";
import { json, jsonError } from "./_lib/http.mts";
import { consoleHandler } from "./_lib/console-http.mts";

async function handler(req: Request): Promise<Response> {
  if (req.method !== "GET") return jsonError(405, "method_not_allowed", undefined, { allow: "GET" });
  const gate = requireSession(req);
  if (!gate.ok) return gate.response;
  const gh = githubConfig();
  return json({
    agents: allAgents().map(publicAgent),
    csrf: gate.csrf,
    expiresAt: new Date(gate.session.exp * 1000).toISOString(),
    branch: gh?.branch ?? null,
    repo: gh ? `${gh.owner}/${gh.repo}` : null,
    chatEnabled: !!process.env.ANTHROPIC_API_KEY,
  });
}

export default consoleHandler(handler);

export const config: Config = {
  path: "/api/console/agents",
  method: "GET",
  rateLimit: { windowLimit: 60, windowSize: 60, aggregateBy: ["ip", "domain"], action: "rate_limit" },
};
