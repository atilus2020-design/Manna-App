// Browser client for /api/console/* (Agent Console). Owner: agent-console-engineer.
// The session lives in an HttpOnly cookie the page can't read; the CSRF token is kept in memory only.
// No secret ever reaches this code.

export interface ConsoleAgent {
  name: string;
  description: string;
  model: string;
  modelId: string;
  personality: string;
  tools: string[];
}

export interface AgentsResponse {
  agents: ConsoleAgent[];
  csrf: string;
  expiresAt: string;
  branch: string | null;
  repo: string | null;
  chatEnabled: boolean;
}

export type ProposalStatus = "proposed" | "committing" | "committed" | "conflict" | "rejected" | "invalid";

export interface ProposalSummary {
  id: string;
  agent: string;
  title: string;
  status: ProposalStatus;
  files: { path: string; action: string }[];
  createdAt: string;
  commitSha?: string;
  error?: string;
}

export interface ProposalFile {
  path: string;
  action: "update" | "create" | "delete";
  content?: string;
  before: string | null;
}

export interface ProposalDetail extends Omit<ProposalSummary, "files"> {
  rationale: string;
  files: ProposalFile[];
  repo: string;
  branch: string;
  baseSha: string;
  contentHash: string;
}

export type ChatEvent =
  | { type: "start"; conversationId: string }
  | { type: "text"; t: string }
  | { type: "thinking" }
  | { type: "activity"; text: string }
  | { type: "proposal"; proposal: ProposalSummary }
  | { type: "continue"; conversationId: string }
  | { type: "done"; stop: string }
  | { type: "error"; error: string; message?: string };

export class ApiError extends Error {
  constructor(public status: number, public code: string, message?: string, public retryAfterS?: number) {
    super(message || code);
  }
}

let csrf = "";

/** For tests. */
export function setCsrf(token: string): void {
  csrf = token;
}

async function request(path: string, init: RequestInit = {}): Promise<Response> {
  const headers: Record<string, string> = { accept: "application/json" };
  if (init.method && init.method !== "GET") {
    headers["content-type"] = "application/json";
    if (csrf) headers["x-csrf-token"] = csrf;
  }
  const res = await fetch(path, { ...init, credentials: "same-origin", cache: "no-store", headers: { ...headers, ...(init.headers as Record<string, string>) } });
  if (!res.ok) {
    let code = "http_" + res.status;
    let message: string | undefined;
    try {
      const j = (await res.json()) as { error?: string; message?: string };
      if (typeof j.error === "string") code = j.error;
      if (typeof j.message === "string") message = j.message;
    } catch {
      /* not JSON */
    }
    const ra = Number(res.headers.get("retry-after"));
    throw new ApiError(res.status, code, message, Number.isFinite(ra) && ra > 0 ? ra : undefined);
  }
  return res;
}

export async function login(password: string): Promise<void> {
  const res = await request("/api/console/login", { method: "POST", body: JSON.stringify({ password }) });
  const j = (await res.json()) as { csrf?: string };
  csrf = typeof j.csrf === "string" ? j.csrf : "";
}

export async function logout(): Promise<void> {
  try {
    await request("/api/console/logout", { method: "POST", body: "{}" });
  } finally {
    csrf = "";
  }
}

export async function getAgents(): Promise<AgentsResponse> {
  const res = await request("/api/console/agents");
  const j = (await res.json()) as AgentsResponse;
  csrf = j.csrf;
  return j;
}

export async function listProposals(): Promise<ProposalSummary[]> {
  const res = await request("/api/console/proposals");
  return ((await res.json()) as { proposals: ProposalSummary[] }).proposals;
}

export async function getProposal(id: string): Promise<ProposalDetail> {
  const res = await request(`/api/console/proposals/${encodeURIComponent(id)}`);
  return ((await res.json()) as { proposal: ProposalDetail }).proposal;
}

/**
 * `contentHash` must be the hash of the proposal the admin reviewed; the server refuses anything else.
 * `password` is the console password (step-up re-authentication); it is sent once and never stored.
 */
export async function approveProposal(
  id: string, contentHash: string, password: string,
): Promise<{ status: string; commitSha?: string; commitUrl?: string; alreadyCommitted?: boolean; warning?: string }> {
  const res = await request(`/api/console/proposals/${encodeURIComponent(id)}/approve`, { method: "POST", body: JSON.stringify({ contentHash, password }) });
  return res.json();
}

export async function rejectProposal(id: string): Promise<void> {
  await request(`/api/console/proposals/${encodeURIComponent(id)}/reject`, { method: "POST", body: "{}" });
}

/** Parses an SSE byte stream into JSON events (`data:` lines only; comments and pings are skipped). */
export async function* readSse(body: ReadableStream<Uint8Array>): AsyncGenerator<ChatEvent> {
  const reader = body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (value) buf += dec.decode(value, { stream: true });
    let i: number;
    while ((i = buf.indexOf("\n\n")) >= 0) {
      const frame = buf.slice(0, i);
      buf = buf.slice(i + 2);
      const data = frame
        .split("\n")
        .filter((l) => l.startsWith("data:"))
        .map((l) => l.slice(5).trimStart())
        .join("\n");
      if (!data) continue;
      try {
        yield JSON.parse(data) as ChatEvent;
      } catch {
        /* ignore a malformed frame */
      }
    }
    if (done) return;
  }
}

export interface ChatRequest {
  agent: string;
  conversationId?: string;
  message?: string;
  continue?: boolean;
}

export async function* chat(req: ChatRequest, signal: AbortSignal): AsyncGenerator<ChatEvent> {
  const res = await request("/api/console/chat", { method: "POST", body: JSON.stringify(req), signal, headers: { accept: "text/event-stream" } });
  if (!res.body) throw new ApiError(502, "no_stream");
  yield* readSse(res.body);
}
