// POST /api/console/proposals/:id/approve — the ONLY code path that writes to GitHub (docs/05 §4).
// Owner: agent-console-engineer; every change here needs security-expert review.
//
// 1. Session + same-origin + CSRF header; Netlify rate limit 5/min.
// 2. Load the proposal (strong consistency). Status machine, all transitions compare-and-swap on the Blobs etag:
//      proposed ──CAS──▶ committing ──CAS──▶ committed
//                             └──────────────▶ conflict | invalid   (terminal; the agent must regenerate)
//                             └── transient GitHub error ──▶ proposed (can retry)
//    A second click sees "committing"/"committed" and never commits twice. A "committing" record older than
//    STALE_COMMITTING_MS (the function is dead by then) may be taken over; before committing we check whether the
//    branch head already carries this proposal's trailer, so a crash between PATCH ref and the final save is safe.
//    The request body must carry the contentHash the admin's client displayed; it must equal the hash recomputed
//    from the stored files, so an edited/replaced proposal can't be approved blind.
// 3. Re-validate every file (allow-list, size, UTF-8, secrets, JSON) — the stored record is not trusted — and check
//    the head tree: no write may be, or pass through, a symlink/submodule, or replace a directory. Mode is always 100644.
// 4. Git Data API: GET ref → (compare base...head if moved) → GET commit → POST tree (base_tree) → POST commit →
//    PATCH ref force:false. Any proposed path changed since baseSha, or a non-fast-forward → 409 conflict.
// 5. Record committed + commit SHA, append an audit entry. Netlify redeploys from the push.

import type { Config, Context } from "@netlify/functions";
import type { Store } from "@netlify/blobs";
import { checkAgainstTree, validateProposal } from "./_lib/allowlist.mts";
import { requireSessionAndCsrf } from "./_lib/auth.mts";
import { openConsoleStore, readVersioned, writeAudit, writeIfMatch, type Versioned } from "./_lib/console-store.mts";
import { GitHubClient, GitHubError, githubConfig } from "./_lib/github.mts";
import { json, jsonError, readJsonBody } from "./_lib/http.mts";
import { consoleHandler } from "./_lib/console-http.mts";
import { PROPOSAL_ID_RE, proposalHash, proposalKey, summarize, type ProposalRecord } from "./_lib/tools.mts";

export const STALE_COMMITTING_MS = 90_000;
const PATH_RE = /^\/api\/console\/proposals\/([^/]+)\/approve\/?$/;

export function commitMessage(p: ProposalRecord): string {
  const title = p.title.replace(/\s+/g, " ").trim().slice(0, 120);
  // Git reads trailers from the last paragraph only, and ours is always last, so the rationale can't forge them.
  const body = p.rationale.trim().slice(0, 4000);
  const agent = p.agent.replace(/[^a-z0-9-]/g, "");
  return `${title}\n\n${body}\n\nAgent: ${agent}\nProposal: ${p.id}\nApproved-by: console`;
}

type Outcome = { status: number; body: Record<string, unknown> };

async function handler(req: Request, _context?: Context): Promise<Response> {
  if (req.method !== "POST") return jsonError(405, "method_not_allowed", undefined, { allow: "POST" });
  const gate = requireSessionAndCsrf(req);
  if (!gate.ok) return gate.response;

  const m = PATH_RE.exec(new URL(req.url).pathname);
  const id = m ? decodeURIComponent(m[1]) : "";
  if (!PROPOSAL_ID_RE.test(id)) return jsonError(404, "unknown_proposal");

  // The admin's client echoes the content hash of the diff it displayed; anything else is refused.
  const body = await readJsonBody(req, 1024);
  if (!body.ok) return jsonError(body.status, body.error);
  const seenHash = (body.value as { contentHash?: unknown } | null)?.contentHash;
  if (typeof seenHash !== "string" || !/^[0-9a-f]{64}$/.test(seenHash)) {
    return jsonError(400, "invalid_request", "contentHash of the reviewed proposal is required");
  }

  const cfg = githubConfig();
  if (!cfg) return jsonError(503, "approve_unavailable", "GitHub is not configured for this deploy.");

  let store: Store;
  try {
    store = openConsoleStore();
  } catch {
    return jsonError(503, "approve_unavailable");
  }

  try {
    const out = await approve(store, new GitHubClient(cfg), id, gate.session.sid, seenHash);
    return json(out.body, out.status);
  } catch {
    console.error("console approve: unexpected failure");
    return jsonError(503, "approve_unavailable");
  }
}

function stateReply(p: ProposalRecord): Outcome {
  switch (p.status) {
    case "committed":
      return { status: 200, body: { status: "committed", commitSha: p.commitSha, proposal: summarize(p), alreadyCommitted: true } };
    case "committing":
      return { status: 409, body: { error: "in_progress", message: "This proposal is being committed. Refresh in a moment." } };
    case "conflict":
      return { status: 409, body: { error: "conflict", message: p.error ?? "The repository moved. Ask the agent to regenerate the change." } };
    case "rejected":
      return { status: 409, body: { error: "rejected", message: "This proposal was rejected." } };
    case "invalid":
      return { status: 422, body: { error: "invalid", message: p.error ?? "This proposal failed validation." } };
    default:
      return { status: 409, body: { error: "not_pending" } };
  }
}

export async function approve(
  store: Store, gh: GitHubClient, id: string, sid: string, seenHash: string, now = () => Date.now(),
): Promise<Outcome> {
  const key = proposalKey(id);
  let cur: Versioned<ProposalRecord> | null = await readVersioned<ProposalRecord>(store, key);
  if (!cur) return { status: 404, body: { error: "unknown_proposal" } };
  const p0 = cur.data;

  const stale = p0.status === "committing" && now() - (p0.committingSince ?? 0) > STALE_COMMITTING_MS;
  if (p0.status !== "proposed" && !stale) return stateReply(p0);
  // What the admin reviewed must be exactly what we would commit (recomputed from the stored files, not trusted).
  if (proposalHash(p0) !== seenHash || p0.contentHash !== seenHash) {
    return { status: 409, body: { error: "changed", message: "This proposal differs from the version you reviewed. Reload it and review again." } };
  }
  if (p0.branch !== gh.branch || p0.repo !== gh.repoFullName) {
    return { status: 409, body: { error: "conflict", message: "The proposal targets a different repository or branch than this deploy." } };
  }

  // Claim: proposed → committing (only one request can win).
  const claimed: ProposalRecord = { ...p0, status: "committing", committingSince: now(), updatedAt: new Date(now()).toISOString() };
  const claimEtag = await writeIfMatch(store, key, claimed, cur.etag);
  if (claimEtag === null) {
    cur = await readVersioned<ProposalRecord>(store, key);
    return cur ? stateReply(cur.data) : { status: 404, body: { error: "unknown_proposal" } };
  }
  let etag = claimEtag;
  const finish = async (patch: Partial<ProposalRecord>): Promise<ProposalRecord> => {
    const next: ProposalRecord = { ...claimed, ...patch, updatedAt: new Date(now()).toISOString() };
    if (next.status !== "committing") delete next.committingSince;
    const e = await writeIfMatch(store, key, next, etag);
    if (e === null) throw new Error("proposal changed while committing");
    etag = e;
    return next;
  };

  // Re-validate from scratch: never trust what is stored.
  const v = validateProposal({ title: p0.title, rationale: p0.rationale, files: p0.files.map((f) => ({ path: f.path, action: f.action, content: f.content ?? "" })) });
  if (!v.ok) {
    const done = await finish({ status: "invalid", error: v.reason });
    await writeAudit(store, id, { action: "invalid", agent: p0.agent, proposal: id, reason: v.reason, session: sid.slice(0, 8) });
    return { status: 422, body: { error: "invalid", message: v.reason, proposal: summarize(done) } };
  }

  try {
    const head = await gh.headSha();
    const marker = `Proposal: ${id}`;
    const headCommit = await gh.commit(head);
    if (headCommit.message.split("\n").some((l) => l.trim() === marker)) {
      // A previous attempt pushed but died before saving: record it, don't commit again.
      const done = await finish({ status: "committed", commitSha: head });
      return { status: 200, body: { status: "committed", commitSha: head, proposal: summarize(done), alreadyCommitted: true } };
    }

    // Symlink / submodule smuggling and file-over-directory checks against the tree we will build on.
    const tc = checkAgainstTree(v.value.files, await gh.listTree(headCommit.tree));
    if (!tc.ok) {
      const done = await finish({ status: "invalid", error: tc.reason });
      await writeAudit(store, id, { action: "invalid", agent: p0.agent, proposal: id, reason: tc.reason, session: sid.slice(0, 8) });
      return { status: 422, body: { error: "invalid", message: tc.reason, proposal: summarize(done) } };
    }

    if (head !== p0.baseSha) {
      const changed = await gh.changedPaths(p0.baseSha, head);
      const touched = changed === null ? null : v.value.files.filter((f) => changed.has(f.path)).map((f) => f.path);
      if (touched === null || touched.length > 0) {
        const msg = touched && touched.length
          ? `The repository moved: ${touched.join(", ")} changed since the agent read ${p0.baseSha.slice(0, 7)}. Ask the agent to regenerate the change.`
          : `The repository moved since ${p0.baseSha.slice(0, 7)} and the change can't be checked safely. Ask the agent to regenerate it.`;
        const done = await finish({ status: "conflict", error: msg });
        await writeAudit(store, id, { action: "conflict", agent: p0.agent, proposal: id, head, session: sid.slice(0, 8) });
        return { status: 409, body: { error: "conflict", message: msg, proposal: summarize(done) } };
      }
    }

    const tree = await gh.createTree(
      headCommit.tree,
      v.value.files.map((f) => (f.action === "delete" ? { path: f.path, delete: true } : { path: f.path, content: f.content })),
    );
    const commitSha = await gh.createCommit(commitMessage({ ...p0, title: v.value.title, rationale: v.value.rationale }), tree, head);
    const moved = !(await gh.updateRef(commitSha));
    if (moved) {
      const msg = "The branch moved while committing (not a fast-forward). Nothing was changed. Ask the agent to regenerate the change.";
      const done = await finish({ status: "conflict", error: msg });
      await writeAudit(store, id, { action: "conflict", agent: p0.agent, proposal: id, head, session: sid.slice(0, 8) });
      return { status: 409, body: { error: "conflict", message: msg, proposal: summarize(done) } };
    }

    const done = await finish({ status: "committed", commitSha });
    await writeAudit(store, id, {
      action: "approved",
      agent: p0.agent,
      proposal: id,
      title: p0.title,
      files: v.value.files.map((f) => `${f.action}:${f.path}`),
      baseSha: p0.baseSha,
      contentHash: seenHash,
      parentSha: head,
      commitSha,
      branch: gh.branch,
      session: sid.slice(0, 8),
    });
    return {
      status: 200,
      body: { status: "committed", commitSha, commitUrl: `https://github.com/${gh.repoFullName}/commit/${commitSha}`, proposal: summarize(done) },
    };
  } catch (e) {
    // Transient failure before the ref moved: release the claim so the admin can retry.
    const status = e instanceof GitHubError ? e.status : undefined;
    console.error(`console approve: github failed (${e instanceof GitHubError ? e.op : "unknown"} status=${status ?? "n/a"})`);
    try {
      await finish({ status: "proposed" });
    } catch {
      /* stays "committing"; becomes retryable after STALE_COMMITTING_MS */
    }
    return { status: 502, body: { error: "github_failed", message: "GitHub didn't accept the commit. Nothing was changed. Try again." } };
  }
}

export default consoleHandler(handler);

export const config: Config = {
  path: "/api/console/proposals/:id/approve",
  method: "POST",
  rateLimit: { windowLimit: 5, windowSize: 60, aggregateBy: ["ip", "domain"], action: "rate_limit" },
};
