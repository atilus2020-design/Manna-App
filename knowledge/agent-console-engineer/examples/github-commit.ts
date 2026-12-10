// Example (c): committing an approved proposal to GitHub.
//
// 1. commitFiles(): several files as ONE atomic commit with the Git Database API
//      GET  /repos/{o}/{r}/git/ref/heads/{branch}      -> head commit sha
//      GET  /repos/{o}/{r}/git/commits/{sha}           -> its tree sha (used as base_tree)
//      POST /repos/{o}/{r}/git/trees                   -> new tree (base_tree + changed entries; sha:null deletes)
//      POST /repos/{o}/{r}/git/commits                 -> new commit {message, tree, parents:[head]}
//      PATCH /repos/{o}/{r}/git/refs/heads/{branch}    -> {sha, force:false}; non-fast-forward fails (409/422)
//    Nothing is visible on the branch until the final PATCH, so a failure part-way leaves only
//    unreferenced objects, never a half-applied change.
// 2. putSingleFile(): the simpler Contents API for one file. Updating needs the current blob `sha`
//    (from GET /contents/{path}); creating must omit it. Content is base64.
//
// Headers on every call: Authorization: Bearer <token>, Accept: application/vnd.github+json,
// X-GitHub-Api-Version: 2026-03-10. The token comes only from process.env.GITHUB_TOKEN.
//
// How it runs here: a mocked fetch plays GitHub and asserts the order, methods, headers and bodies.
// Run:  node github-commit.ts
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";

const API = "https://api.github.com";
const API_VERSION = "2026-03-10";

export type Change = { path: string; action: "create" | "update" | "delete"; content: string };
export type CommitResult =
  | { ok: true; commitSha: string }
  | { ok: false; status: 409; reason: "repo_moved" | "not_fast_forward" }
  | { ok: false; status: 502; reason: string };

type Gh = { owner: string; repo: string; token: string; fetch?: typeof fetch };

async function gh(cfg: Gh, method: string, path: string, body?: unknown): Promise<Response> {
  const f = cfg.fetch ?? fetch;
  return f(`${API}/repos/${cfg.owner}/${cfg.repo}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": API_VERSION,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
}

export async function commitFiles(
  cfg: Gh,
  opts: { branch: string; baseSha: string; message: string; changes: Change[] },
): Promise<CommitResult> {
  const ref = await gh(cfg, "GET", `/git/ref/heads/${encodeURIComponent(opts.branch)}`);
  if (!ref.ok) return { ok: false, status: 502, reason: `get ref: HTTP ${ref.status}` };
  const headSha: string = (await ref.json()).object.sha;
  // Simplest safe policy: refuse if the branch moved since the proposal was made.
  // (docs/05 allows a finer check: refuse only if a proposed file changed since baseSha.)
  if (headSha !== opts.baseSha) return { ok: false, status: 409, reason: "repo_moved" };

  const commit = await gh(cfg, "GET", `/git/commits/${headSha}`);
  if (!commit.ok) return { ok: false, status: 502, reason: `get commit: HTTP ${commit.status}` };
  const baseTree: string = (await commit.json()).tree.sha;

  const tree = await gh(cfg, "POST", "/git/trees", {
    base_tree: baseTree, // without it, every file not listed would be deleted
    tree: opts.changes.map((c) =>
      c.action === "delete"
        ? { path: c.path, mode: "100644", type: "blob", sha: null } // sha:null deletes; never send content too
        : { path: c.path, mode: "100644", type: "blob", content: c.content },
    ),
  });
  if (tree.status !== 201) return { ok: false, status: 502, reason: `create tree: HTTP ${tree.status}` };
  const treeSha: string = (await tree.json()).sha;

  const created = await gh(cfg, "POST", "/git/commits", { message: opts.message, tree: treeSha, parents: [headSha] });
  if (created.status !== 201) return { ok: false, status: 502, reason: `create commit: HTTP ${created.status}` };
  const commitSha: string = (await created.json()).sha;

  const moved = await gh(cfg, "PATCH", `/git/refs/heads/${encodeURIComponent(opts.branch)}`, { sha: commitSha, force: false });
  if (moved.status === 409 || moved.status === 422) return { ok: false, status: 409, reason: "not_fast_forward" };
  if (!moved.ok) return { ok: false, status: 502, reason: `update ref: HTTP ${moved.status}` };
  return { ok: true, commitSha };
}

export async function putSingleFile(cfg: Gh, opts: { branch: string; path: string; content: string; message: string }) {
  const p = opts.path.split("/").map(encodeURIComponent).join("/");
  const cur = await gh(cfg, "GET", `/contents/${p}?ref=${encodeURIComponent(opts.branch)}`);
  let sha: string | undefined;
  if (cur.status === 200) sha = (await cur.json()).sha; // blob sha of the file being replaced
  else if (cur.status !== 404) throw new Error(`get contents: HTTP ${cur.status}`);
  const res = await gh(cfg, "PUT", `/contents/${p}`, {
    message: opts.message,
    content: Buffer.from(opts.content, "utf8").toString("base64"),
    branch: opts.branch,
    ...(sha ? { sha } : {}),
  });
  if (res.status === 409) return { ok: false as const, reason: "conflict: file changed, re-read its sha" };
  if (res.status !== 200 && res.status !== 201) throw new Error(`put contents: HTTP ${res.status}`);
  return { ok: true as const, created: res.status === 201, commitSha: (await res.json()).commit.sha as string };
}

// ---- Mocked GitHub ---------------------------------------------------------------------------
const HEAD = "a".repeat(40), TREE = "b".repeat(40), NEW_TREE = "c".repeat(40), NEW_COMMIT = "d".repeat(40);
type Call = { method: string; url: string; headers: Headers; body: any };

function mockGitHub(opts: { refUpdateStatus?: number; fileExists?: boolean } = {}) {
  const calls: Call[] = [];
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  const f: typeof fetch = async (input, init) => {
    const call = { method: init?.method ?? "GET", url: String(input), headers: new Headers(init?.headers), body: init?.body ? JSON.parse(String(init.body)) : undefined };
    calls.push(call);
    const u = new URL(call.url).pathname;
    if (call.method === "GET" && u.endsWith("/git/ref/heads/main")) return json(200, { ref: "refs/heads/main", object: { type: "commit", sha: HEAD } });
    if (call.method === "GET" && u.endsWith(`/git/commits/${HEAD}`)) return json(200, { sha: HEAD, tree: { sha: TREE } });
    if (call.method === "POST" && u.endsWith("/git/trees")) return json(201, { sha: NEW_TREE, truncated: false, tree: [] });
    if (call.method === "POST" && u.endsWith("/git/commits")) return json(201, { sha: NEW_COMMIT, tree: { sha: NEW_TREE } });
    if (call.method === "PATCH" && u.endsWith("/git/refs/heads/main")) {
      const s = opts.refUpdateStatus ?? 200;
      return s === 200 ? json(200, { ref: "refs/heads/main", object: { sha: NEW_COMMIT } }) : json(s, { message: "Update is not a fast forward" });
    }
    if (call.method === "GET" && u.includes("/contents/")) {
      return opts.fileExists ? json(200, { type: "file", sha: "e".repeat(40), path: "docs/x.md" }) : json(404, { message: "Not Found" });
    }
    if (call.method === "PUT" && u.includes("/contents/")) return json(opts.fileExists ? 200 : 201, { content: {}, commit: { sha: NEW_COMMIT } });
    return json(500, { message: `unexpected ${call.method} ${u}` });
  };
  return { f, calls };
}

async function main() {
  const token = process.env.GITHUB_TOKEN ?? "unused-with-mock-fetch";
  const message = "docs: fix typo\n\nAgent: frontend-engineer\nProposal: prop_1\nApproved-by: console";
  const changes: Change[] = [
    { path: "src/lib/copy.ts", action: "update", content: "export const A = 1;\n" },
    { path: "docs/old.md", action: "delete", content: "" },
  ];

  // 1) Happy path: exact call sequence and bodies
  const ok = mockGitHub();
  const r1 = await commitFiles({ owner: "o", repo: "r", token, fetch: ok.f }, { branch: "main", baseSha: HEAD, message, changes });
  console.log("happy path:", JSON.stringify(r1), "| calls:", ok.calls.map((c) => `${c.method} ${new URL(c.url).pathname}`).join(" -> "));
  assert.deepEqual(r1, { ok: true, commitSha: NEW_COMMIT });
  assert.deepEqual(ok.calls.map((c) => c.method), ["GET", "GET", "POST", "POST", "PATCH"]);
  for (const c of ok.calls) {
    assert.equal(c.headers.get("x-github-api-version"), "2026-03-10");
    assert.equal(c.headers.get("accept"), "application/vnd.github+json");
    assert.match(c.headers.get("authorization") ?? "", /^Bearer /);
  }
  assert.equal(ok.calls[2].body.base_tree, TREE);
  assert.deepEqual(ok.calls[2].body.tree[1], { path: "docs/old.md", mode: "100644", type: "blob", sha: null });
  assert.equal("sha" in ok.calls[2].body.tree[0], false);
  assert.deepEqual(ok.calls[3].body, { message, tree: NEW_TREE, parents: [HEAD] });
  assert.deepEqual(ok.calls[4].body, { sha: NEW_COMMIT, force: false });

  // 2) Branch moved since the proposal: stop before writing anything
  const moved = mockGitHub();
  const r2 = await commitFiles({ owner: "o", repo: "r", token, fetch: moved.f }, { branch: "main", baseSha: "f".repeat(40), message, changes });
  console.log("repo moved:", JSON.stringify(r2), "| calls:", moved.calls.length);
  assert.deepEqual(r2, { ok: false, status: 409, reason: "repo_moved" });
  assert.equal(moved.calls.length, 1);

  // 3) Someone pushed between our read and our PATCH: force:false makes GitHub refuse
  const race = mockGitHub({ refUpdateStatus: 422 });
  const r3 = await commitFiles({ owner: "o", repo: "r", token, fetch: race.f }, { branch: "main", baseSha: HEAD, message, changes });
  console.log("non-fast-forward:", JSON.stringify(r3));
  assert.deepEqual(r3, { ok: false, status: 409, reason: "not_fast_forward" });

  // 4) Single-file PUT, update (sha required) and create (sha omitted)
  const upd = mockGitHub({ fileExists: true });
  const r4 = await putSingleFile({ owner: "o", repo: "r", token, fetch: upd.f }, { branch: "main", path: "docs/x.md", content: "héllo\n", message: "docs: update x" });
  const put = upd.calls[1];
  console.log("PUT update body:", JSON.stringify(put.body));
  assert.equal(put.body.sha, "e".repeat(40));
  assert.equal(Buffer.from(put.body.content, "base64").toString("utf8"), "héllo\n");
  assert.deepEqual(r4, { ok: true, created: false, commitSha: NEW_COMMIT });

  const crt = mockGitHub({ fileExists: false });
  const r5 = await putSingleFile({ owner: "o", repo: "r", token, fetch: crt.f }, { branch: "main", path: "docs/new.md", content: "new\n", message: "docs: add" });
  assert.equal("sha" in crt.calls[1].body, false);
  assert.deepEqual(r5, { ok: true, created: true, commitSha: NEW_COMMIT });
  console.log("OK github-commit: 5 scenarios passed");
}

await main();
