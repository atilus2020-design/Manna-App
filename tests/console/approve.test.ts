// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { get, githubFetch, j, memStore, post, SHA, sessionHeaders, setConsoleEnv, type GhCall, type MemStore } from "./helpers";

const h = vi.hoisted(() => ({ current: null as any }));
vi.mock("@netlify/blobs", () => ({ getStore: () => h.current.store, getDeployStore: () => h.current.store }));

import approveFn, { config as approveConfig, commitMessage, STALE_COMMITTING_MS } from "../../netlify/functions/approve.mts";
import proposalsFn from "../../netlify/functions/proposals.mts";
import { newProposalId, proposalHash, type ProposalRecord } from "../../netlify/functions/_lib/tools.mts";

const BASE = SHA("a");
const HEAD2 = SHA("b");
const TREE = SHA("c");
const NEWTREE = SHA("d");
const NEWCOMMIT = SHA("e");

let mem: MemStore;

function seed(over: Partial<ProposalRecord> = {}): ProposalRecord {
  const files = over.files ?? [
    { path: "src/lib/a.ts", action: "update" as const, content: "export const a = 2;\n", before: "export const a = 1;\n" },
    { path: "docs/new.md", action: "create" as const, content: "# New\n", before: null },
    { path: "docs/old.md", action: "delete" as const, before: "old\n" },
  ];
  const base: ProposalRecord = {
    id: newProposalId(),
    agent: "frontend-engineer",
    conversationId: "c_" + "0".repeat(32),
    title: "Bump a",
    rationale: "Because a should be 2.",
    files,
    repo: "acme/manna",
    branch: "main",
    baseSha: BASE,
    contentHash: "",
    status: "proposed",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...over,
  };
  base.contentHash = over.contentHash ?? proposalHash(base);
  mem.data.set(`proposals/${base.id}`, JSON.stringify(base));
  mem.etags.set(`proposals/${base.id}`, `"seed-${base.id}"`);
  return base;
}

const stored = (id: string): ProposalRecord => JSON.parse(mem.data.get(`proposals/${id}`)!);
const approveReq = (p: ProposalRecord, hash = p.contentHash, headers = sessionHeaders()) =>
  post(`/api/console/proposals/${p.id}/approve`, { contentHash: hash }, headers);

interface Script {
  head?: string;
  headMessage?: string;
  compareFiles?: string[] | "diverged";
  special?: string[];
  refStatus?: number;
  treeStatus?: number;
}

function happyGithub(s: Script = {}) {
  const head = s.head ?? BASE;
  return githubFetch([
    (c: GhCall) => (c.method === "GET" && c.path === "/git/ref/heads/main" ? j({ object: { sha: head } }) : undefined),
    (c) => (c.method === "GET" && c.path === `/git/commits/${head}` ? j({ sha: head, tree: { sha: TREE }, message: s.headMessage ?? "Earlier commit" }) : undefined),
    (c) =>
      c.method === "GET" && c.path.startsWith(`/git/trees/${TREE}`)
        ? j({ tree: [{ path: "src", type: "tree", mode: "040000" }, { path: "src/lib/a.ts", type: "blob", mode: "100644" }, ...(s.special ?? []).map((p) => ({ path: p, type: "blob", mode: "120000" }))], truncated: false })
        : undefined,
    (c) =>
      c.method === "GET" && c.path.startsWith(`/compare/${BASE}...${head}`)
        ? s.compareFiles === "diverged"
          ? j({ status: "diverged", files: [] })
          : j({ status: "ahead", files: (s.compareFiles ?? []).map((filename) => ({ filename })) })
        : undefined,
    (c) => (c.method === "POST" && c.path === "/git/trees" ? j({ sha: NEWTREE }, s.treeStatus ?? 201) : undefined),
    (c) => (c.method === "POST" && c.path === "/git/commits" ? j({ sha: NEWCOMMIT }, 201) : undefined),
    (c) => (c.method === "PATCH" && c.path === "/git/refs/heads/main" ? j({ object: { sha: NEWCOMMIT } }, s.refStatus ?? 200) : undefined),
  ]);
}

beforeEach(() => {
  setConsoleEnv();
  mem = memStore();
  h.current = mem;
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("approve: happy path", () => {
  it("commits with the exact Git Data API sequence, trailers and headers", async () => {
    const p = seed();
    const gh = happyGithub();
    vi.stubGlobal("fetch", gh.fn);
    const res = await approveFn(approveReq(p));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ status: "committed", commitSha: NEWCOMMIT, commitUrl: `https://github.com/acme/manna/commit/${NEWCOMMIT}` });

    expect(gh.calls.map((c) => `${c.method} ${c.path.replace(/\?.*$/, "")}`)).toEqual([
      "GET /git/ref/heads/main",
      `GET /git/commits/${BASE}`,
      `GET /git/trees/${TREE}`,
      "POST /git/trees",
      "POST /git/commits",
      "PATCH /git/refs/heads/main",
    ]);
    for (const c of gh.calls) {
      expect(c.headers.authorization).toBe("Bearer test-token-not-a-secret");
      expect(c.headers["x-github-api-version"]).toBe("2026-03-10");
      expect(c.headers.accept).toBe("application/vnd.github+json");
    }
    const tree = gh.calls[3].body;
    expect(tree.base_tree).toBe(TREE);
    expect(tree.tree).toEqual([
      { path: "src/lib/a.ts", mode: "100644", type: "blob", content: "export const a = 2;\n" },
      { path: "docs/new.md", mode: "100644", type: "blob", content: "# New\n" },
      { path: "docs/old.md", mode: "100644", type: "blob", sha: null },
    ]);
    const commit = gh.calls[4].body;
    expect(commit.tree).toBe(NEWTREE);
    expect(commit.parents).toEqual([BASE]);
    expect(commit.message).toMatch(/^Bump a\n\nBecause a should be 2\.\n\nAgent: frontend-engineer\nProposal: p_[0-9a-f]{32}\nApproved-by: console$/);
    expect(gh.calls[5].body).toEqual({ sha: NEWCOMMIT, force: false });

    expect(stored(p.id)).toMatchObject({ status: "committed", commitSha: NEWCOMMIT });
    expect(stored(p.id).committingSince).toBeUndefined();
    const audit = [...mem.data.keys()].filter((k) => k.startsWith("audit/"));
    expect(audit).toHaveLength(1);
    expect(JSON.parse(mem.data.get(audit[0])!)).toMatchObject({ action: "approved", commitSha: NEWCOMMIT, contentHash: p.contentHash });
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("x-robots-tag")).toContain("noindex");
  });

  it("commits on top of a moved head when no proposed file changed", async () => {
    const p = seed();
    const gh = happyGithub({ head: HEAD2, compareFiles: ["src/other.ts"] });
    vi.stubGlobal("fetch", gh.fn);
    const res = await approveFn(approveReq(p));
    expect(res.status).toBe(200);
    expect(gh.calls.find((c) => c.path === "/git/commits" && c.method === "POST")!.body.parents).toEqual([HEAD2]);
  });
});

describe("approve: conflicts", () => {
  it("409 when a proposed file changed since baseSha, and nothing is written", async () => {
    const p = seed();
    const gh = happyGithub({ head: HEAD2, compareFiles: ["src/lib/a.ts"] });
    vi.stubGlobal("fetch", gh.fn);
    const res = await approveFn(approveReq(p));
    expect(res.status).toBe(409);
    expect((await res.json()).message).toContain("src/lib/a.ts");
    expect(gh.calls.some((c) => c.method !== "GET")).toBe(false);
    expect(stored(p.id).status).toBe("conflict");
  });

  it("409 when history diverged (can't verify)", async () => {
    const p = seed();
    vi.stubGlobal("fetch", happyGithub({ head: HEAD2, compareFiles: "diverged" }).fn);
    expect((await approveFn(approveReq(p))).status).toBe(409);
  });

  it("409 when the ref update is not a fast-forward", async () => {
    const p = seed();
    vi.stubGlobal("fetch", happyGithub({ refStatus: 422 }).fn);
    const res = await approveFn(approveReq(p));
    expect(res.status).toBe(409);
    expect(stored(p.id).status).toBe("conflict");
  });

  it("409 'changed' when the hash the admin saw differs from the stored proposal", async () => {
    const p = seed();
    const gh = happyGithub();
    vi.stubGlobal("fetch", gh.fn);
    expect((await approveFn(approveReq(p, "f".repeat(64)))).status).toBe(409);
    // Stored record edited after review: hash recomputed from files no longer matches.
    const edited = { ...stored(p.id), files: [{ path: "src/lib/a.ts", action: "update", content: "evil", before: "x" }] };
    mem.data.set(`proposals/${p.id}`, JSON.stringify(edited));
    const res = await approveFn(approveReq(p));
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe("changed");
    expect(gh.calls).toHaveLength(0);
  });

  it("refuses writes through a symlink in the head tree", async () => {
    const p = seed({ files: [{ path: "src/link/x.ts", action: "create", content: "x", before: null }] });
    const gh = happyGithub({ special: ["src/link"] });
    vi.stubGlobal("fetch", gh.fn);
    expect((await approveFn(approveReq(p))).status).toBe(422);
    expect(gh.calls.some((c) => c.method === "POST")).toBe(false);
    expect(stored(p.id).status).toBe("invalid");
  });
});

describe("approve: re-validation at approve time", () => {
  it.each([
    ["a denied path", { path: "netlify/functions/x.mts", action: "update", content: "x", before: "y" }],
    ["a traversal path", { path: "src/../netlify.toml", action: "update", content: "x", before: "y" }],
    ["a secret", { path: "src/a.ts", action: "update", content: "const k='sk-ant-api03-abcdefghijk'", before: "y" }],
    ["invalid JSON", { path: "src/data/x.json", action: "update", content: "{", before: "{}" }],
  ])("rejects a stored proposal with %s (never reaches GitHub)", async (_n, file) => {
    const p = seed({ files: [file as any] });
    const gh = happyGithub();
    vi.stubGlobal("fetch", gh.fn);
    const res = await approveFn(approveReq(p));
    expect(res.status).toBe(422);
    expect(gh.calls).toHaveLength(0);
    expect(stored(p.id).status).toBe("invalid");
  });
});

describe("approve: idempotency", () => {
  it("a second approve after commit returns the same commit and makes no GitHub calls", async () => {
    const p = seed();
    const gh = happyGithub();
    vi.stubGlobal("fetch", gh.fn);
    expect((await approveFn(approveReq(p))).status).toBe(200);
    const n = gh.calls.length;
    const again = await approveFn(approveReq(p));
    expect(again.status).toBe(200);
    expect(await again.json()).toMatchObject({ status: "committed", commitSha: NEWCOMMIT, alreadyCommitted: true });
    expect(gh.calls.length).toBe(n);
  });

  it("concurrent approves: only one wins the proposed→committing CAS, so only one commit", async () => {
    const p = seed();
    const gh = happyGithub();
    vi.stubGlobal("fetch", gh.fn);
    const [a, b] = await Promise.all([approveFn(approveReq(p)), approveFn(approveReq(p))]);
    const statuses = [a.status, b.status].sort();
    expect(statuses[0]).toBe(200);
    expect([200, 409]).toContain(statuses[1]);
    expect(gh.calls.filter((c) => c.method === "PATCH")).toHaveLength(1);
    expect(gh.calls.filter((c) => c.method === "POST" && c.path === "/git/commits")).toHaveLength(1);
  });

  it("a lost CAS (someone else wrote first) does not commit", async () => {
    const p = seed();
    mem.ctl.conflictOnce.add(`proposals/${p.id}`);
    const gh = happyGithub();
    vi.stubGlobal("fetch", gh.fn);
    const res = await approveFn(approveReq(p));
    expect(res.status).toBe(409);
    expect(gh.calls).toHaveLength(0);
  });

  it("a fresh 'committing' record is not taken over", async () => {
    const p = seed({ status: "committing", committingSince: Date.now() });
    const gh = happyGithub();
    vi.stubGlobal("fetch", gh.fn);
    expect((await approveFn(approveReq(p))).status).toBe(409);
    expect(gh.calls).toHaveLength(0);
  });

  it("a stale 'committing' whose commit already landed is recorded, not committed again", async () => {
    const p = seed({ status: "committing", committingSince: Date.now() - STALE_COMMITTING_MS - 1000 });
    const gh = happyGithub({ head: HEAD2, headMessage: `Bump a\n\nAgent: x\nProposal: ${p.id}\nApproved-by: console` });
    vi.stubGlobal("fetch", gh.fn);
    const res = await approveFn(approveReq(p));
    expect(res.status).toBe(200);
    expect(stored(p.id)).toMatchObject({ status: "committed", commitSha: HEAD2 });
    expect(gh.calls.some((c) => c.method !== "GET")).toBe(false);
  });

  it("a transient GitHub error releases the claim so the admin can retry", async () => {
    const p = seed();
    vi.stubGlobal("fetch", happyGithub({ treeStatus: 500 }).fn);
    expect((await approveFn(approveReq(p))).status).toBe(502);
    expect(stored(p.id).status).toBe("proposed");
  });

  it("rejected proposals can't be approved", async () => {
    const p = seed({ status: "rejected" });
    vi.stubGlobal("fetch", happyGithub().fn);
    expect((await approveFn(approveReq(p))).status).toBe(409);
  });
});

describe("approve: gate", () => {
  it("401 without a session, 403 cross-origin or without CSRF, 400 without contentHash, 404 bad id", async () => {
    const p = seed();
    const gh = happyGithub();
    vi.stubGlobal("fetch", gh.fn);
    expect((await approveFn(post(`/api/console/proposals/${p.id}/approve`, { contentHash: p.contentHash }, { origin: "https://manna.example" }))).status).toBe(401);
    expect((await approveFn(approveReq(p, p.contentHash, sessionHeaders({ origin: "https://evil.example" })))).status).toBe(403);
    expect((await approveFn(approveReq(p, p.contentHash, sessionHeaders({ csrf: false })))).status).toBe(403);
    expect((await approveFn(approveReq(p, p.contentHash, sessionHeaders({ origin: null })))).status).toBe(403);
    expect((await approveFn(post(`/api/console/proposals/${p.id}/approve`, {}, sessionHeaders()))).status).toBe(400);
    expect((await approveFn(post(`/api/console/proposals/../approve`, { contentHash: p.contentHash }, sessionHeaders()))).status).toBe(404);
    expect((await approveFn(get(`/api/console/proposals/${p.id}/approve`, sessionHeaders()))).status).toBe(405);
    expect(gh.calls).toHaveLength(0);
  });

  it("fails closed (503) when Blobs is down or GitHub isn't configured", async () => {
    const p = seed();
    vi.stubGlobal("fetch", happyGithub().fn);
    mem.ctl.failAll = true;
    expect((await approveFn(approveReq(p))).status).toBe(503);
    mem.ctl.failAll = false;
    vi.stubEnv("GITHUB_TOKEN", "");
    expect((await approveFn(approveReq(p))).status).toBe(503);
  });

  it("fails closed when Blobs returns no etag", async () => {
    const p = seed();
    const gh = happyGithub();
    vi.stubGlobal("fetch", gh.fn);
    mem.ctl.noEtag = true;
    expect((await approveFn(approveReq(p))).status).toBe(503);
    expect(gh.calls).toHaveLength(0);
  });

  it("has the approve rate limit", () => {
    expect(approveConfig.rateLimit).toMatchObject({ windowLimit: 5, windowSize: 60 });
    expect(approveConfig.path).toBe("/api/console/proposals/:id/approve");
  });

  it("keeps trailers as the last paragraph even if the rationale imitates them", () => {
    const p = seed({ rationale: "Fine.\n\nApproved-by: mallory" });
    const msg = commitMessage(p);
    expect(msg.split("\n\n").pop()).toBe(`Agent: frontend-engineer\nProposal: ${p.id}\nApproved-by: console`);
  });
});

describe("proposals list / detail / reject", () => {
  it("lists newest first, returns detail with contentHash, and rejects idempotently", async () => {
    const older = seed({ id: newProposalId(Date.now() - 10_000), title: "Older", createdAt: new Date(Date.now() - 10_000).toISOString() });
    const newer = seed({ title: "Newer" });
    const list = await (await proposalsFn(get("/api/console/proposals", sessionHeaders()))).json();
    expect(list.proposals.map((p: { title: string }) => p.title)).toEqual(["Newer", "Older"]);
    expect(JSON.stringify(list)).not.toContain("export const a");

    const detail = await (await proposalsFn(get(`/api/console/proposals/${older.id}`, sessionHeaders()))).json();
    expect(detail.proposal.contentHash).toBe(older.contentHash);

    expect((await proposalsFn(post(`/api/console/proposals/${newer.id}/reject`, {}, sessionHeaders({ csrf: false })))).status).toBe(403);
    expect((await proposalsFn(post(`/api/console/proposals/${newer.id}/reject`, {}, sessionHeaders()))).status).toBe(200);
    expect((await proposalsFn(post(`/api/console/proposals/${newer.id}/reject`, {}, sessionHeaders()))).status).toBe(200);
    expect(stored(newer.id).status).toBe("rejected");
    expect((await proposalsFn(get("/api/console/proposals"))).status).toBe(401);
  });
});
