// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { get, githubFetch, j, memStore, PASSWORD, post, SHA, sessionHeaders, setConsoleEnv, type GhCall, type MemStore } from "./helpers";

const h = vi.hoisted(() => ({ current: null as any }));
vi.mock("@netlify/blobs", () => ({ getStore: () => h.current.store, getDeployStore: () => h.current.store }));

import approveFn, { config as approveConfig, commitMessage, STALE_COMMITTING_MS } from "../../netlify/functions/approve.mts";
import proposalsFn from "../../netlify/functions/proposals.mts";
import loginFn from "../../netlify/functions/console-login.mts";
import { validateProposal } from "../../netlify/functions/_lib/allowlist.mts";
import { LOGIN_MAX_ATTEMPTS } from "../../netlify/functions/_lib/auth.mts";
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
const approveReq = (p: ProposalRecord, hash = p.contentHash, headers = sessionHeaders(), password: unknown = PASSWORD) =>
  post(`/api/console/proposals/${p.id}/approve`, { contentHash: hash, password }, headers);
const auditEntries = () =>
  [...mem.data.keys()].filter((k) => k.startsWith("audit/")).map((k) => JSON.parse(mem.data.get(k)!) as Record<string, unknown>);

interface Script {
  head?: string;
  headMessage?: string;
  compareFiles?: string[] | "diverged";
  special?: string[];
  refStatus?: number;
  treeStatus?: number;
  /** compare status for any /compare/<sha>...<head> other than baseSha (ancestry checks). */
  ancestry?: "ahead" | "identical" | "behind" | "diverged" | 404;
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
    (c) =>
      c.method === "GET" && c.path.startsWith("/compare/") && !c.path.startsWith(`/compare/${BASE}...`)
        ? s.ancestry === 404 ? j({ message: "Not Found" }, 404) : j({ status: s.ancestry ?? "diverged", files: [] })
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
      expect(c.headers.authorization).toBe("Bearer github_pat_test-token-not-a-secret");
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

  it("a stale 'committing' whose pendingCommitSha is the head is recorded, not committed again", async () => {
    const p = seed({ status: "committing", committingSince: Date.now() - STALE_COMMITTING_MS - 1000, pendingCommitSha: HEAD2 });
    const gh = happyGithub({ head: HEAD2 });
    vi.stubGlobal("fetch", gh.fn);
    const res = await approveFn(approveReq(p));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: "committed", commitSha: HEAD2, alreadyCommitted: true });
    expect(stored(p.id)).toMatchObject({ status: "committed", commitSha: HEAD2 });
    expect(stored(p.id).pendingCommitSha).toBeUndefined();
    expect(gh.calls.some((c) => c.method !== "GET")).toBe(false);
    expect(auditEntries().map((a) => a.action)).toEqual(["approved_recovered"]);
  });

  it("a stale 'committing' whose pendingCommitSha is an ancestor of the head is recorded (compare API)", async () => {
    const pending = SHA("9");
    const p = seed({ status: "committing", committingSince: Date.now() - STALE_COMMITTING_MS - 1000, pendingCommitSha: pending });
    const gh = happyGithub({ head: HEAD2, ancestry: "ahead" });
    vi.stubGlobal("fetch", gh.fn);
    const res = await approveFn(approveReq(p));
    expect(res.status).toBe(200);
    expect(stored(p.id)).toMatchObject({ status: "committed", commitSha: pending });
    expect(gh.calls.some((c) => c.path.startsWith(`/compare/${pending}...${HEAD2}`))).toBe(true);
    expect(gh.calls.some((c) => c.method !== "GET")).toBe(false);
  });

  it.each(["behind", "diverged", 404] as const)("a stale claim whose pendingCommitSha never landed (%s) is committed afresh", async (ancestry) => {
    const p = seed({ status: "committing", committingSince: Date.now() - STALE_COMMITTING_MS - 1000, pendingCommitSha: SHA("9") });
    const gh = happyGithub({ ancestry });
    vi.stubGlobal("fetch", gh.fn);
    const res = await approveFn(approveReq(p));
    expect(res.status).toBe(200);
    expect(stored(p.id)).toMatchObject({ status: "committed", commitSha: NEWCOMMIT });
    expect(gh.calls.filter((c) => c.method === "PATCH")).toHaveLength(1);
  });

  it("a fresh 'committing' record with a pendingCommitSha is not recovered early", async () => {
    const p = seed({ status: "committing", committingSince: Date.now(), pendingCommitSha: BASE });
    const gh = happyGithub();
    vi.stubGlobal("fetch", gh.fn);
    expect((await approveFn(approveReq(p))).status).toBe(409);
    expect(gh.calls).toHaveLength(0);
    expect(stored(p.id).status).toBe("committing");
  });

  it("a transient GitHub error releases the claim so the admin can retry", async () => {
    const p = seed();
    vi.stubGlobal("fetch", happyGithub({ treeStatus: 500 }).fn);
    expect((await approveFn(approveReq(p))).status).toBe(502);
    expect(stored(p.id).status).toBe("proposed");
  });

  it("saves pendingCommitSha (CAS) before moving the ref", async () => {
    const p = seed();
    let pendingAtPatch: string | undefined;
    const base = happyGithub();
    const fn = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      if (init?.method === "PATCH") pendingAtPatch = stored(p.id).pendingCommitSha;
      return base.fn(input, init);
    });
    vi.stubGlobal("fetch", fn);
    expect((await approveFn(approveReq(p))).status).toBe(200);
    expect(pendingAtPatch).toBe(NEWCOMMIT);
  });

  it("does not move the ref when saving pendingCommitSha loses the CAS", async () => {
    const p = seed();
    const gh = happyGithub();
    vi.stubGlobal("fetch", gh.fn);
    const set = mem.store.set.getMockImplementation()!;
    mem.store.set.mockImplementation(async (k: string, v: string, o?: any) => {
      if (k === `proposals/${p.id}` && JSON.parse(v).pendingCommitSha) return { modified: false };
      return set(k, v, o);
    });
    expect((await approveFn(approveReq(p))).status).toBe(502);
    expect(gh.calls.some((c) => c.method === "PATCH")).toBe(false);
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
    expect((await approveFn(post(`/api/console/proposals/${p.id}/approve`, { password: PASSWORD }, sessionHeaders()))).status).toBe(400);
    expect((await approveFn(post(`/api/console/proposals/../approve`, { contentHash: p.contentHash, password: PASSWORD }, sessionHeaders()))).status).toBe(400);
    expect((await approveFn(get(`/api/console/proposals/${p.id}/approve`, sessionHeaders()))).status).toBe(405);
    expect(gh.calls).toHaveLength(0);
  });

  it("N2: a malformed or %-encoded id is a 400 with console headers, never a crash", async () => {
    const p = seed();
    const gh = happyGithub();
    vi.stubGlobal("fetch", gh.fn);
    for (const raw of ["%E0%A4%A", "%", "p_%30" + "0".repeat(31), encodeURIComponent(p.id + "/x"), "P_" + "0".repeat(32)]) {
      const res = await approveFn(post(`/api/console/proposals/${raw}/approve`, { contentHash: p.contentHash, password: PASSWORD }, sessionHeaders()));
      expect(res.status, raw).toBe(400);
      expect((await res.json()).error).toBe("invalid_proposal_id");
      expect(res.headers.get("content-security-policy")).toBe("default-src 'none'; frame-ancestors 'none'");
      expect(res.headers.get("cache-control")).toBe("no-store");
    }
    expect(gh.calls).toHaveLength(0);
    expect(stored(p.id).status).toBe("proposed");
  });

  it("N3: every response carries the console CSP", async () => {
    const p = seed();
    vi.stubGlobal("fetch", happyGithub().fn);
    for (const res of [await approveFn(approveReq(p)), await approveFn(get(`/api/console/proposals/${p.id}/approve`)), await proposalsFn(get("/api/console/proposals"))]) {
      expect(res.headers.get("content-security-policy")).toBe("default-src 'none'; frame-ancestors 'none'");
    }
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

  it("keeps trailers as the last paragraph (and validation refuses trailer-like lines anyway)", () => {
    const p = seed({ rationale: "Fine.\n\nApproved-by: mallory" });
    const msg = commitMessage(p);
    expect(msg.split("\n\n").pop()).toBe(`Agent: frontend-engineer\nProposal: ${p.id}\nApproved-by: console`);
  });
});

describe("approve: step-up password (S1)", () => {
  it("400 without a password, 401 with a wrong one; nothing reaches GitHub and the proposal stays pending", async () => {
    const p = seed();
    const gh = happyGithub();
    vi.stubGlobal("fetch", gh.fn);
    const missing = await approveFn(post(`/api/console/proposals/${p.id}/approve`, { contentHash: p.contentHash }, sessionHeaders()));
    expect(missing.status).toBe(400);
    expect((await missing.json()).error).toBe("password_required");
    for (const bad of ["wrong password!!", 42, "", "x".repeat(1100)]) {
      const res = await approveFn(approveReq(p, p.contentHash, sessionHeaders(), bad));
      expect([400, 401, 413], String(bad).slice(0, 20)).toContain(res.status);
    }
    const wrong = await approveFn(approveReq(p, p.contentHash, sessionHeaders(), "wrong password!!"));
    expect(wrong.status).toBe(401);
    expect((await wrong.json()).error).toBe("invalid_password");
    expect(gh.calls).toHaveLength(0);
    expect(stored(p.id).status).toBe("proposed");
    expect(auditEntries().some((a) => a.action === "approve_password_failed")).toBe(true);
    expect(JSON.stringify(auditEntries())).not.toContain("wrong password");
  });

  it("wrong step-up passwords count against the login lockout (shared per-IP counter)", async () => {
    const p = seed();
    const gh = happyGithub();
    vi.stubGlobal("fetch", gh.fn);
    const ipHeaders = () => ({ ...sessionHeaders(), "x-nf-client-connection-ip": "203.0.113.9" });
    for (let i = 0; i < LOGIN_MAX_ATTEMPTS; i++) {
      expect((await approveFn(approveReq(p, p.contentHash, ipHeaders(), "wrong password!!"))).status).toBe(401);
    }
    // Locked now, even with the right password, for approve AND for login from the same IP.
    const locked = await approveFn(approveReq(p, p.contentHash, ipHeaders()));
    expect(locked.status).toBe(429);
    expect(Number(locked.headers.get("retry-after"))).toBeGreaterThan(0);
    const login = await loginFn(post("/api/console/login", { password: PASSWORD }, { origin: "https://manna.example" }), { ip: "203.0.113.9" } as any);
    expect(login.status).toBe(429);
    expect(gh.calls).toHaveLength(0);
  });

  it("the right password commits", async () => {
    const p = seed();
    vi.stubGlobal("fetch", happyGithub().fn);
    expect((await approveFn(approveReq(p))).status).toBe(200);
  });
});

describe("approve: forged trailers can't fake a commit (S2)", () => {
  it("validation refuses Agent:/Proposal:/Approved-by: lines in title or rationale", () => {
    const file = { path: "src/a.ts", action: "update", content: "x" };
    for (const [title, rationale] of [
      ["Fix", "Looks fine.\nProposal: p_" + "0".repeat(32)],
      ["Fix", "  agent : x"],
      ["Fix", "a\n\nApproved-by: console"],
      ["Proposal: p_" + "0".repeat(32), "ok"],
    ]) {
      expect(validateProposal({ title, rationale, files: [file] }).ok, `${title} / ${rationale}`).toBe(false);
    }
    expect(validateProposal({ title: "Fix", rationale: "The Proposal: field is fine mid-line.", files: [file] }).ok).toBe(true);
  });

  it("B's rationale naming A can't mark a stale A committed: A is committed for real", async () => {
    const a = seed({ status: "committing", committingSince: Date.now() - STALE_COMMITTING_MS - 1000 });
    // B was stored with a rationale imitating A's trailer (bypassing propose-time checks) and somehow landed as head.
    const forged = `Innocent change\n\nProposal: ${a.id}\n\nAgent: x\nProposal: p_${"f".repeat(32)}\nApproved-by: console`;
    const gh = happyGithub({ head: HEAD2, headMessage: forged, compareFiles: ["src/other.ts"] });
    vi.stubGlobal("fetch", gh.fn);
    const res = await approveFn(approveReq(a));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.commitSha).toBe(NEWCOMMIT);
    expect(body.alreadyCommitted).toBeUndefined();
    expect(stored(a.id)).toMatchObject({ status: "committed", commitSha: NEWCOMMIT });
    expect(gh.calls.filter((c) => c.method === "PATCH")).toHaveLength(1);
  });

  it("a 'proposed' A is never short-cut by a forged trailer in the head commit", async () => {
    const a = seed();
    const gh = happyGithub({ headMessage: `x\n\nAgent: y\nProposal: ${a.id}\nApproved-by: console` });
    vi.stubGlobal("fetch", gh.fn);
    expect((await approveFn(approveReq(a))).status).toBe(200);
    expect(stored(a.id).commitSha).toBe(NEWCOMMIT);
    expect(gh.calls.filter((c) => c.method === "PATCH")).toHaveLength(1);
  });

  it("approving a stored B whose rationale forges A's trailer is refused at approve time", async () => {
    const a = seed();
    const b = seed({ rationale: `Small fix.\nProposal: ${a.id}` });
    const gh = happyGithub();
    vi.stubGlobal("fetch", gh.fn);
    const res = await approveFn(approveReq(b));
    expect(res.status).toBe(422);
    expect(stored(b.id).status).toBe("invalid");
    expect(stored(a.id).status).toBe("proposed");
    expect(gh.calls.some((c) => c.method !== "GET")).toBe(false);
  });
});

describe("approve: after the push (S3)", () => {
  it("a failed save after a successful push: 200 with a warning, audit keeps the SHA, never back to proposed", async () => {
    const p = seed();
    const gh = happyGithub();
    vi.stubGlobal("fetch", gh.fn);
    const set = mem.store.set.getMockImplementation()!;
    mem.store.set.mockImplementation(async (k: string, v: string, o?: any) => {
      if (k === `proposals/${p.id}` && JSON.parse(v).status !== "committing") throw new Error("blobs down");
      return set(k, v, o);
    });
    const res = await approveFn(approveReq(p));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ status: "committed", commitSha: NEWCOMMIT });
    expect(body.warning).toMatch(/couldn't record/);
    const actions = auditEntries().map((a) => a.action);
    expect(actions).toEqual(expect.arrayContaining(["approved", "committed_unrecorded"]));
    expect(auditEntries().find((a) => a.action === "committed_unrecorded")).toMatchObject({ commitSha: NEWCOMMIT });
    expect(stored(p.id)).toMatchObject({ status: "committing", pendingCommitSha: NEWCOMMIT });

    // Later (stale), the next approve finds the commit on the branch and records it without committing again.
    mem.store.set.mockImplementation(set);
    mem.data.set(`proposals/${p.id}`, JSON.stringify({ ...stored(p.id), committingSince: Date.now() - STALE_COMMITTING_MS - 1000 }));
    const gh2 = happyGithub({ head: NEWCOMMIT });
    vi.stubGlobal("fetch", gh2.fn);
    const again = await approveFn(approveReq(p));
    expect(again.status).toBe(200);
    expect(stored(p.id)).toMatchObject({ status: "committed", commitSha: NEWCOMMIT });
    expect(gh2.calls.some((c) => c.method !== "GET")).toBe(false);
  });

  it("writes the audit entry before the final save", async () => {
    const p = seed();
    vi.stubGlobal("fetch", happyGithub().fn);
    const order: string[] = [];
    const set = mem.store.set.getMockImplementation()!;
    mem.store.set.mockImplementation(async (k: string, v: string, o?: any) => {
      if (k.startsWith("audit/")) order.push(`audit:${JSON.parse(v).action}`);
      else if (k === `proposals/${p.id}`) order.push(`proposal:${JSON.parse(v).status}`);
      return set(k, v, o);
    });
    expect((await approveFn(approveReq(p))).status).toBe(200);
    expect(order).toEqual(["proposal:committing", "proposal:committing", "audit:approved", "proposal:committed"]);
  });

  it("an unconfirmed ref update (GitHub 5xx) never releases the claim back to proposed", async () => {
    const p = seed();
    vi.stubGlobal("fetch", happyGithub({ refStatus: 500 }).fn);
    const res = await approveFn(approveReq(p));
    expect(res.status).toBe(502);
    expect((await res.json()).error).toBe("github_uncertain");
    expect(stored(p.id)).toMatchObject({ status: "committing", pendingCommitSha: NEWCOMMIT });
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
