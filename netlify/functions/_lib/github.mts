// Minimal GitHub REST client for the Agent Console (docs/05 §3 tools, §4 commit). Owner: agent-console-engineer.
// Uses a fine-grained PAT (GITHUB_TOKEN: this repo only, Contents read/write, no Workflows permission).
// The token is only ever sent to api.github.com and never logged or returned.

import { secretsContextAllowed } from "./context.mts";

const API = "https://api.github.com";
const API_VERSION = "2026-03-10";
const TIMEOUT_MS = 10_000;

const REPO_RE = /^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/;
const BRANCH_RE = /^[A-Za-z0-9._\/-]{1,100}$/;
const SHA_RE = /^[0-9a-f]{40}$/;

export interface GitHubConfig {
  token: string;
  owner: string;
  repo: string;
  branch: string;
}

export function githubConfig(): GitHubConfig | null {
  const token = process.env.GITHUB_TOKEN ?? "";
  const full = process.env.GITHUB_REPO ?? "";
  const branch = process.env.GITHUB_BRANCH || "main";
  if (!secretsContextAllowed()) return null; // never on Deploy Previews / branch deploys, whatever the env scope
  // Fine-grained PATs only: a classic ghp_ token cannot be limited to one repo or denied Workflows.
  if (!token.startsWith("github_pat_") || !REPO_RE.test(full)) return null;
  if (!BRANCH_RE.test(branch) || branch.includes("..") || branch.startsWith("/") || branch.endsWith("/")) return null;
  const [owner, repo] = full.split("/");
  return { token, owner, repo, branch };
}

export interface TreeListing {
  paths: string[];
  special: string[];
  dirs: string[];
  truncated: boolean;
}

export class GitHubError extends Error {
  constructor(public status: number, public op: string) {
    super(`github ${op} failed (${status})`);
  }
}

export const isSha = (s: unknown): s is string => typeof s === "string" && SHA_RE.test(s);

const encPath = (p: string) => p.split("/").map(encodeURIComponent).join("/");

export class GitHubClient {
  constructor(private cfg: GitHubConfig, private fetchImpl: typeof fetch = fetch) {}

  get branch(): string {
    return this.cfg.branch;
  }

  get repoFullName(): string {
    return `${this.cfg.owner}/${this.cfg.repo}`;
  }

  private async call(op: string, method: string, path: string, body?: unknown, accept = "application/vnd.github+json"): Promise<Response> {
    const res = await this.fetchImpl(`${API}/repos/${this.cfg.owner}/${this.cfg.repo}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${this.cfg.token}`,
        accept,
        "x-github-api-version": API_VERSION,
        "user-agent": "manna-agent-console",
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return res;
  }

  private async callJson<T>(op: string, method: string, path: string, body?: unknown): Promise<T> {
    const res = await this.call(op, method, path, body);
    if (!res.ok) throw new GitHubError(res.status, op);
    return (await res.json()) as T;
  }

  /** GET /git/ref/heads/<branch> → head commit SHA. */
  async headSha(): Promise<string> {
    const r = await this.callJson<{ object?: { sha?: string } }>("get_ref", "GET", `/git/ref/heads/${encPath(this.cfg.branch)}`);
    if (!isSha(r.object?.sha)) throw new GitHubError(502, "get_ref");
    return r.object!.sha!;
  }

  /** GET /git/commits/<sha> → tree SHA and message. */
  async commit(sha: string): Promise<{ tree: string; message: string }> {
    const r = await this.callJson<{ tree?: { sha?: string }; message?: string }>("get_commit", "GET", `/git/commits/${sha}`);
    if (!isSha(r.tree?.sha)) throw new GitHubError(502, "get_commit");
    return { tree: r.tree!.sha!, message: typeof r.message === "string" ? r.message : "" };
  }

  /**
   * Files changed between two commits. Returns null when GitHub can't give a complete answer
   * (diverged history, or 300+ files), which the caller must treat as a conflict.
   */
  async changedPaths(base: string, head: string): Promise<Set<string> | null> {
    const res = await this.call("compare", "GET", `/compare/${base}...${head}?per_page=300`);
    if (res.status === 404) return null;
    if (!res.ok) throw new GitHubError(res.status, "compare");
    const r = (await res.json()) as { status?: string; files?: { filename?: string; previous_filename?: string }[] };
    if (r.status !== "ahead" && r.status !== "identical") return null;
    const files = Array.isArray(r.files) ? r.files : [];
    if (files.length >= 300) return null;
    const out = new Set<string>();
    for (const f of files) {
      if (typeof f.filename === "string") out.add(f.filename);
      if (typeof f.previous_filename === "string") out.add(f.previous_filename);
    }
    return out;
  }

  /**
   * True when `sha` is `head` or an ancestor of it, i.e. that commit is on the branch (GET /compare/{sha}...{head}:
   * "ahead" or "identical"). "behind", "diverged" and 404 (unknown commit) are false.
   */
  async isAncestorOrSame(sha: string, head: string): Promise<boolean> {
    if (!isSha(sha) || !isSha(head)) return false;
    if (sha === head) return true;
    const res = await this.call("compare", "GET", `/compare/${sha}...${head}?per_page=1`);
    if (res.status === 404) return false;
    if (!res.ok) throw new GitHubError(res.status, "compare");
    const r = (await res.json()) as { status?: string };
    return r.status === "ahead" || r.status === "identical";
  }

  /** POST /git/trees (base_tree + inline UTF-8 content; delete = sha:null). */
  async createTree(baseTree: string, entries: { path: string; content?: string; delete?: boolean }[]): Promise<string> {
    const tree = entries.map((e) =>
      e.delete
        ? { path: e.path, mode: "100644", type: "blob", sha: null }
        : { path: e.path, mode: "100644", type: "blob", content: e.content ?? "" },
    );
    const r = await this.callJson<{ sha?: string }>("create_tree", "POST", "/git/trees", { base_tree: baseTree, tree });
    if (!isSha(r.sha)) throw new GitHubError(502, "create_tree");
    return r.sha!;
  }

  /** POST /git/commits. */
  async createCommit(message: string, tree: string, parent: string): Promise<string> {
    const r = await this.callJson<{ sha?: string }>("create_commit", "POST", "/git/commits", { message, tree, parents: [parent] });
    if (!isSha(r.sha)) throw new GitHubError(502, "create_commit");
    return r.sha!;
  }

  /** PATCH /git/refs/heads/<branch> with force:false. Returns false when the update is not a fast-forward. */
  async updateRef(sha: string): Promise<boolean> {
    const res = await this.call("update_ref", "PATCH", `/git/refs/heads/${encPath(this.cfg.branch)}`, { sha, force: false });
    if (res.status === 422 || res.status === 409) return false;
    if (!res.ok) throw new GitHubError(res.status, "update_ref");
    return true;
  }

  /**
   * GET /git/trees/<sha>?recursive=1 (sha may be a commit or tree SHA).
   * paths: regular blobs. special: symlinks (120000) and submodules (160000), which writes must never touch or
   * pass through. dirs: tree paths (a file write must not replace a directory).
   */
  async listTree(sha: string): Promise<TreeListing> {
    const r = await this.callJson<{ tree?: { path?: string; type?: string; mode?: string }[]; truncated?: boolean }>(
      "list_tree", "GET", `/git/trees/${sha}?recursive=1`,
    );
    const paths: string[] = [];
    const special: string[] = [];
    const dirs: string[] = [];
    for (const e of r.tree ?? []) {
      if (typeof e.path !== "string") continue;
      if (e.mode === "120000" || e.mode === "160000" || e.type === "commit") special.push(e.path);
      else if (e.type === "blob") paths.push(e.path);
      else if (e.type === "tree") dirs.push(e.path);
    }
    return { paths, special, dirs, truncated: !!r.truncated };
  }

  /** GET /contents/<path>?ref=<sha> as raw text. Null when the file does not exist. */
  async readFile(path: string, ref: string, maxBytes: number): Promise<{ text: string } | null | "too_large"> {
    const res = await this.call("read_file", "GET", `/contents/${encPath(path)}?ref=${ref}`, undefined, "application/vnd.github.raw+json");
    if (res.status === 404) return null;
    if (!res.ok) throw new GitHubError(res.status, "read_file");
    const declared = Number(res.headers.get("content-length"));
    if (Number.isFinite(declared) && declared > maxBytes) return "too_large";
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.byteLength > maxBytes) return "too_large";
    const text = new TextDecoder("utf-8", { fatal: false }).decode(buf);
    return { text };
  }
}
