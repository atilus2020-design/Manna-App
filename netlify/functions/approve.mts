// POST /api/console/proposals/:id/approve — the ONLY code path that writes to GitHub (docs/05 §4).
// Owner: agent-console-engineer; every change here needs security-expert review.
//
// 1. Session + same-origin + CSRF header; Netlify rate limit 5/min. The id must match PROPOSAL_ID_RE as sent (no
//    URL decoding), else 400.
// 2. Step-up: the body carries the console password, verified with the same scrypt check as login and counted against
//    the same per-IP lockout and site-wide budget (a stolen session cookie alone can't approve).
// 3. Load the proposal (strong consistency). Status machine, all transitions compare-and-swap on the Blobs etag:
//      proposed ──CAS──▶ committing ──CAS──▶ committed
//                             └──────────────▶ conflict | invalid   (terminal; the agent must regenerate)
//                             └── transient GitHub error BEFORE the commit was handed to updateRef ──▶ proposed
//    A second click sees "committing"/"committed" and never commits twice. Just before PATCH ref, the new commit SHA
//    is saved as pendingCommitSha (CAS). A "committing" record older than STALE_COMMITTING_MS (the function is dead by
//    then) may be taken over: if its pendingCommitSha is the branch head or an ancestor of it, the commit landed and
//    is recorded; otherwise it is committed afresh. Commit-message trailers are never used to decide this.
//    After a successful PATCH ref the record never goes back to "proposed"; if saving "committed" fails, an audit
//    entry "committed_unrecorded" keeps the SHA and the admin gets 200 with a warning.
//    The body must also carry the contentHash the admin's client displayed; it must equal the hash recomputed
//    from the stored files, so an edited/replaced proposal can't be approved blind.
// 4. Re-validate every file (allow-list, size, UTF-8, invisible/bidi characters, secrets, JSON) and the title and
//    rationale (no trailer-like lines) — the stored record is not trusted — and check the head tree: no write may be,
//    or pass through, a symlink/submodule, or replace a directory. Mode is always 100644.
// 5. Git Data API: GET ref → (compare base...head if moved) → GET commit → POST tree (base_tree) → POST commit →
//    save pendingCommitSha → PATCH ref force:false. Any proposed path changed since baseSha, or a non-fast-forward
//    → 409 conflict.
// 6. Audit entry, then record committed + commit SHA. Netlify redeploys from the push.

import type { Config, Context } from "@netlify/functions";
import type { Store } from "@netlify/blobs";
import { checkAgainstTree, validateProposal } from "./_lib/allowlist.mts";
import { checkPassword, clearLoginAttempts, clientIp, MAX_PASSWORD_BYTES, requireSessionAndCsrf, reserveLoginAttempt } from "./_lib/auth.mts";
import { openConsoleStore, readVersioned, writeAudit, writeIfMatch, type Versioned } from "./_lib/console-store.mts";
import { GitHubClient, GitHubError, githubConfig } from "./_lib/github.mts";
import { json, jsonError, readJsonBody } from "./_lib/http.mts";
import { consoleHandler } from "./_lib/console-http.mts";
import { PROPOSAL_ID_RE, proposalHash, proposalKey, summarize, type ProposalRecord } from "./_lib/tools.mts";

export const STALE_COMMITTING_MS = 90_000;
const PATH_RE = /^\/api\/console\/proposals\/([^/]+)\/approve\/?$/;
const MAX_BODY_BYTES = 256 + MAX_PASSWORD_BYTES * 6; // contentHash + a 1 KB password even if fully \u-escaped

export function commitMessage(p: ProposalRecord): string {
  const title = p.title.replace(/\s+/g, " ").trim().slice(0, 120);
  // validateProposal refuses trailer-like lines in title and rationale, and git reads trailers from the last
  // paragraph only, which is always ours.
  const body = p.rationale.trim().slice(0, 4000);
  const agent = p.agent.replace(/[^a-z0-9-]/g, "");
  return `${title}\n\n${body}\n\nAgent: ${agent}\nProposal: ${p.id}\nApproved-by: console`;
}

type Outcome = { status: number; body: Record<string, unknown> };

async function handler(req: Request, context?: Context): Promise<Response> {
  if (req.method !== "POST") return jsonError(405, "method_not_allowed", undefined, { allow: "POST" });
  const gate = requireSessionAndCsrf(req);
  if (!gate.ok) return gate.response;

  // The raw path segment must already be a well-formed id: no decoding, so no URIError and no %-encoded tricks.
  const m = PATH_RE.exec(new URL(req.url).pathname);
  const id = m ? m[1] : "";
  if (!PROPOSAL_ID_RE.test(id)) return jsonError(400, "invalid_proposal_id");

  // The admin's client echoes the content hash of the diff it displayed, plus the console password (step-up).
  const body = await readJsonBody(req, MAX_BODY_BYTES);
  if (!body.ok) return jsonError(body.status, body.error);
  const b = (body.value && typeof body.value === "object" ? body.value : {}) as { contentHash?: unknown; password?: unknown };
  if (typeof b.contentHash !== "string" || !/^[0-9a-f]{64}$/.test(b.contentHash)) {
    return jsonError(400, "invalid_request", "contentHash of the reviewed proposal is required");
  }
  if (typeof b.password !== "string" || !b.password) {
    return jsonError(400, "password_required", "Enter the console password to approve.");
  }

  const cfg = githubConfig();
  if (!cfg) return jsonError(503, "approve_unavailable", "GitHub is not configured for this deploy.");

  let store: Store;
  try {
    store = openConsoleStore();
  } catch {
    return jsonError(503, "approve_unavailable");
  }

  // Step-up password: same verify and same lockout counters as login (reserved before the check, fails closed).
  const ip = clientIp(req, context);
  const attempt = await reserveLoginAttempt(store, ip);
  if (!attempt.ok) {
    if (attempt.reason === "locked") {
      return jsonError(429, "locked", "Too many password attempts. Try again later.", { "retry-after": String(attempt.retryAfterS) });
    }
    return jsonError(503, "approve_unavailable");
  }
  if (!(await checkPassword(b.password))) {
    console.warn("console approve: step-up password rejected");
    await writeAudit(store, id, { action: "approve_password_failed", proposal: id, session: gate.session.sid.slice(0, 8) });
    return jsonError(401, "invalid_password", "That password isn't right. Nothing was committed.");
  }
  await clearLoginAttempts(store, ip);

  try {
    const out = await approve(store, new GitHubClient(cfg), id, gate.session.sid, b.contentHash);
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

  // Claim: proposed (or stale committing) → committing. Only one request can win the CAS.
  // A stale claim keeps the previous attempt's pendingCommitSha so it can be checked below.
  const claimed: ProposalRecord = { ...p0, status: "committing", committingSince: now(), updatedAt: new Date(now()).toISOString() };
  const claimEtag = await writeIfMatch(store, key, claimed, cur.etag);
  if (claimEtag === null) {
    cur = await readVersioned<ProposalRecord>(store, key);
    return cur ? stateReply(cur.data) : { status: 404, body: { error: "unknown_proposal" } };
  }
  let rec = claimed;
  let etag = claimEtag;
  const save = async (patch: Partial<ProposalRecord>): Promise<ProposalRecord> => {
    const next: ProposalRecord = { ...rec, ...patch, updatedAt: new Date(now()).toISOString() };
    if (next.status !== "committing") {
      delete next.committingSince;
      delete next.pendingCommitSha;
    }
    const e = await writeIfMatch(store, key, next, etag);
    if (e === null) throw new Error("proposal changed while committing");
    etag = e;
    rec = next;
    return next;
  };
  const audit = (entry: Record<string, unknown>) =>
    writeAudit(store, id, { agent: p0.agent, proposal: id, session: sid.slice(0, 8), ...entry });
  const commitUrl = (sha: string) => `https://github.com/${gh.repoFullName}/commit/${sha}`;

  /** After the branch moved: save "committed"; if that fails, keep the SHA in the audit log and still answer 200. */
  const recordCommitted = async (commitSha: string, alreadyCommitted: boolean): Promise<Outcome> => {
    const base = { status: "committed", commitSha, commitUrl: commitUrl(commitSha), ...(alreadyCommitted ? { alreadyCommitted } : {}) };
    try {
      const done = await save({ status: "committed", commitSha });
      return { status: 200, body: { ...base, proposal: summarize(done) } };
    } catch {
      console.error("console approve: pushed but could not record the commit");
      await audit({ action: "committed_unrecorded", commitSha, branch: gh.branch });
      return {
        status: 200,
        body: { ...base, warning: "Committed, but the console couldn't record it. It may show as committing for a few minutes; don't approve it again." },
      };
    }
  };

  // pendingStored: the commit may have been handed to PATCH ref, so the outcome can be unknown.
  // pushed: PATCH ref succeeded. In either case the record must never go back to "proposed".
  let pendingStored = false;
  let pushed = false;
  try {
    // Crash recovery for a stale claim: trust only our own pendingCommitSha, never a commit-message trailer.
    if (stale && p0.pendingCommitSha) {
      const head = await gh.headSha();
      if (await gh.isAncestorOrSame(p0.pendingCommitSha, head)) {
        pushed = true;
        const commitSha = p0.pendingCommitSha;
        await audit({ action: "approved_recovered", commitSha, head, contentHash: seenHash });
        return await recordCommitted(commitSha, true);
      }
      // The earlier attempt never moved the branch: commit afresh below.
    }

    // Re-validate from scratch: never trust what is stored.
    const v = validateProposal({ title: p0.title, rationale: p0.rationale, files: p0.files.map((f) => ({ path: f.path, action: f.action, content: f.content ?? "" })) });
    if (!v.ok) {
      await audit({ action: "invalid", reason: v.reason });
      const done = await save({ status: "invalid", error: v.reason });
      return { status: 422, body: { error: "invalid", message: v.reason, proposal: summarize(done) } };
    }

    const head = await gh.headSha();
    const headCommit = await gh.commit(head);

    // Symlink / submodule smuggling and file-over-directory checks against the tree we will build on.
    const tc = checkAgainstTree(v.value.files, await gh.listTree(headCommit.tree));
    if (!tc.ok) {
      await audit({ action: "invalid", reason: tc.reason });
      const done = await save({ status: "invalid", error: tc.reason });
      return { status: 422, body: { error: "invalid", message: tc.reason, proposal: summarize(done) } };
    }

    if (head !== p0.baseSha) {
      const changed = await gh.changedPaths(p0.baseSha, head);
      const touched = changed === null ? null : v.value.files.filter((f) => changed.has(f.path)).map((f) => f.path);
      if (touched === null || touched.length > 0) {
        const msg = touched && touched.length
          ? `The repository moved: ${touched.join(", ")} changed since the agent read ${p0.baseSha.slice(0, 7)}. Ask the agent to regenerate the change.`
          : `The repository moved since ${p0.baseSha.slice(0, 7)} and the change can't be checked safely. Ask the agent to regenerate it.`;
        await audit({ action: "conflict", head });
        const done = await save({ status: "conflict", error: msg });
        return { status: 409, body: { error: "conflict", message: msg, proposal: summarize(done) } };
      }
    }

    const tree = await gh.createTree(
      headCommit.tree,
      v.value.files.map((f) => (f.action === "delete" ? { path: f.path, delete: true } : { path: f.path, content: f.content })),
    );
    const commitSha = await gh.createCommit(commitMessage({ ...p0, title: v.value.title, rationale: v.value.rationale }), tree, head);

    // Record the commit we are about to push BEFORE moving the ref (CAS: if we lost the record, don't push).
    await save({ pendingCommitSha: commitSha });
    pendingStored = true;

    const moved = !(await gh.updateRef(commitSha));
    if (moved) {
      const msg = "The branch moved while committing (not a fast-forward). Nothing was changed. Ask the agent to regenerate the change.";
      await audit({ action: "conflict", head });
      const done = await save({ status: "conflict", error: msg });
      return { status: 409, body: { error: "conflict", message: msg, proposal: summarize(done) } };
    }
    pushed = true;

    // The push happened: audit first, then record. A failed save must not hide or undo the commit.
    await audit({
      action: "approved",
      title: p0.title,
      files: v.value.files.map((f) => `${f.action}:${f.path}`),
      baseSha: p0.baseSha,
      contentHash: seenHash,
      parentSha: head,
      commitSha,
      branch: gh.branch,
    });
    return await recordCommitted(commitSha, false);
  } catch (e) {
    const status = e instanceof GitHubError ? e.status : undefined;
    console.error(`console approve: failed (${e instanceof GitHubError ? e.op : "unknown"} status=${status ?? "n/a"} pending=${pendingStored} pushed=${pushed})`);
    if (pushed || pendingStored) {
      // The ref may have moved. Leave the claim as "committing" with its pendingCommitSha: after STALE_COMMITTING_MS
      // the next approve checks the branch and records the commit, or commits afresh if it never landed.
      return {
        status: 502,
        body: { error: "github_uncertain", message: "GitHub didn't confirm the commit. Wait two minutes, then approve again: the console will check whether it landed and won't commit twice." },
      };
    }
    // Transient failure before anything was handed to PATCH ref: release the claim so the admin can retry.
    try {
      await save({ status: "proposed" });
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
