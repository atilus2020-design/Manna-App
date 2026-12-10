// Proposals read/reject API for the Agent Console. Owner: agent-console-engineer.
//   GET  /api/console/proposals              → { proposals: ProposalSummary[] } newest first (max 50)
//   GET  /api/console/proposals/:id          → { proposal: ProposalRecord }   (full file contents + "before" text for the diff)
//   POST /api/console/proposals/:id/reject   → { status: "rejected" }         (session + CSRF; only from "proposed")
// Approve lives in approve.mts (the only GitHub writer).

import type { Config } from "@netlify/functions";
import type { Store } from "@netlify/blobs";
import { requireSession, requireSessionAndCsrf } from "./_lib/auth.mts";
import { openConsoleStore, readVersioned, writeAudit, writeIfMatch } from "./_lib/console-store.mts";
import { json, jsonError } from "./_lib/http.mts";
import { consoleHandler } from "./_lib/console-http.mts";
import { PROPOSAL_ID_RE, proposalKey, summarize, type ProposalRecord } from "./_lib/tools.mts";

const MAX_LIST = 50;
const ONE_RE = /^\/api\/console\/proposals\/([^/]+)\/?$/;
const REJECT_RE = /^\/api\/console\/proposals\/([^/]+)\/reject\/?$/;

async function handler(req: Request): Promise<Response> {
  const path = new URL(req.url).pathname;
  let store: Store;

  if (req.method === "GET") {
    const gate = requireSession(req);
    if (!gate.ok) return gate.response;
    try {
      store = openConsoleStore();
      if (/^\/api\/console\/proposals\/?$/.test(path)) return json({ proposals: await listProposals(store) });
      const m = ONE_RE.exec(path);
      const id = m ? m[1] : "";
      if (!PROPOSAL_ID_RE.test(id)) return jsonError(404, "unknown_proposal");
      const cur = await readVersioned<ProposalRecord>(store, proposalKey(id));
      if (!cur) return jsonError(404, "unknown_proposal");
      return json({ proposal: cur.data });
    } catch {
      return jsonError(503, "proposals_unavailable");
    }
  }

  if (req.method === "POST") {
    const gate = requireSessionAndCsrf(req);
    if (!gate.ok) return gate.response;
    const m = REJECT_RE.exec(path);
    const id = m ? m[1] : "";
    if (!PROPOSAL_ID_RE.test(id)) return jsonError(404, "unknown_proposal");
    try {
      store = openConsoleStore();
      const cur = await readVersioned<ProposalRecord>(store, proposalKey(id));
      if (!cur) return jsonError(404, "unknown_proposal");
      if (cur.data.status === "rejected") return json({ status: "rejected", proposal: summarize(cur.data) });
      if (cur.data.status !== "proposed") return jsonError(409, "not_pending", `This proposal is ${cur.data.status}.`);
      const next: ProposalRecord = { ...cur.data, status: "rejected", updatedAt: new Date().toISOString() };
      const e = await writeIfMatch(store, proposalKey(id), next, cur.etag);
      if (e === null) return jsonError(409, "not_pending", "The proposal changed. Refresh and try again.");
      await writeAudit(store, id, { action: "rejected", agent: next.agent, proposal: id, session: gate.session.sid.slice(0, 8) });
      return json({ status: "rejected", proposal: summarize(next) });
    } catch {
      return jsonError(503, "proposals_unavailable");
    }
  }

  return jsonError(405, "method_not_allowed", undefined, { allow: "GET, POST" });
}

async function listProposals(store: Store) {
  const { blobs } = await store.list({ prefix: "proposals/" });
  // IDs are time-sortable, so the newest keys sort last.
  const keys = blobs.map((b) => b.key).sort().reverse().slice(0, MAX_LIST);
  const out: ProposalRecord[] = [];
  for (const key of keys) {
    const r = await store.get(key, { type: "json", consistency: "strong" });
    if (r && typeof r === "object") out.push(r as ProposalRecord);
  }
  out.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  return out.map(summarize);
}

export default consoleHandler(handler);

export const config: Config = {
  path: ["/api/console/proposals", "/api/console/proposals/:id", "/api/console/proposals/:id/reject"],
  method: ["GET", "POST"],
  rateLimit: { windowLimit: 60, windowSize: 60, aggregateBy: ["ip", "domain"], action: "rate_limit" },
};
