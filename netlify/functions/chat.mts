// POST /api/console/chat — streaming chat with one agent (docs/05 §3). Owner: agent-console-engineer.
//
// Request (JSON ≤ 32 KB, session cookie + x-csrf-token, same origin):
//   { agent: string, conversationId?: string, message?: string, continue?: boolean }
//   - New chat: { agent, message }. Follow-up: { agent, conversationId, message }.
//   - After a `continue` event: { agent, conversationId, continue: true } resumes the pending turn.
// The full API history (thinking blocks, tool_use/tool_result) lives server-side in Blobs (conv/<id>), so the browser
// can't forge tool results and thinking blocks are replayed unchanged.
//
// Response: text/event-stream, one JSON object per `data:` line:
//   {type:"start", conversationId}            {type:"text", t}
//   {type:"thinking"}                          {type:"activity", text}     (tool calls, no file contents)
//   {type:"proposal", proposal}                (summary; full diff via GET /api/console/proposals/:id)
//   {type:"continue", conversationId}          the 60 s wall is near: re-POST with continue:true
//   {type:"done", stop}                        {type:"error", error, message}
// Errors before streaming starts are plain JSON (401, 403, 404, 400, 413, 415, 429 via Netlify, 503).
//
// Security: never logs bodies, messages or model output. Every Claude call reserves one unit of the daily cap first
// (fails closed). The only side effect tools have is storing proposals.

import Anthropic from "@anthropic-ai/sdk";
import type { Config, Context } from "@netlify/functions";
import type { Store } from "@netlify/blobs";
import { randomUUID } from "node:crypto";
import { findAgent, type AgentDef } from "./_lib/agents-index.mts";
import { requireSessionAndCsrf } from "./_lib/auth.mts";
import { openConsoleStore, readVersioned, reserveClaudeCall, writeIfMatch, writeIfNew } from "./_lib/console-store.mts";
import { GitHubClient, githubConfig } from "./_lib/github.mts";
import { jsonError, readJsonBody } from "./_lib/http.mts";
import { consoleHandler } from "./_lib/console-http.mts";
import { MODEL_FOR, supportsServerFallback } from "./_lib/models.mts";
import { CONSOLE_PREAMBLE, runTool, TOOL_DEFS, type ToolContext } from "./_lib/tools.mts";

type MessageParam = Anthropic.Beta.BetaMessageParam;
type ContentBlock = Anthropic.Beta.BetaContentBlock;

export const MAX_BODY_BYTES = 32 * 1024;
export const MAX_MESSAGE_CHARS = 8000;
export const MAX_TOKENS = 16000;
export const MAX_CALLS_PER_REQUEST = 6;
export const MAX_TOOL_CALLS_PER_REQUEST = 24;
export const MAX_CALLS_PER_CONVERSATION = 60;
export const MAX_CONVERSATION_BYTES = 4 * 1024 * 1024;
/** Don't start another Claude call after this much wall time; emit `continue` instead. */
export const START_CUTOFF_MS = 30_000;
/** Hard deadline for a Claude call, leaving room for tools and the Blobs save inside Netlify's 60 s. */
export const CALL_DEADLINE_MS = 44_000;

const CONV_ID_RE = /^c_[0-9a-f]{32}$/;
const convKey = (id: string) => `conv/${id}`;

export interface Conversation {
  id: string;
  agent: string;
  model: string;
  baseSha: string | null;
  messages: MessageParam[];
  calls: number;
  proposals: number;
  createdAt: string;
  updatedAt: string;
}

interface ChatRequest {
  agent: string;
  conversationId?: string;
  message?: string;
  cont: boolean;
}

export function parseChatRequest(raw: unknown): { ok: true; value: ChatRequest } | { ok: false; message: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, message: "body must be an object" };
  const b = raw as Record<string, unknown>;
  if (typeof b.agent !== "string" || !b.agent || b.agent.length > 64) return { ok: false, message: "agent is required" };
  if (b.conversationId !== undefined && (typeof b.conversationId !== "string" || !CONV_ID_RE.test(b.conversationId))) {
    return { ok: false, message: "invalid conversationId" };
  }
  const cont = b.continue === true;
  let message: string | undefined;
  if (b.message !== undefined) {
    if (typeof b.message !== "string") return { ok: false, message: "message must be a string" };
    // eslint-disable-next-line no-control-regex
    message = b.message.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim();
    if (!message) return { ok: false, message: "message is empty" };
    if (message.length > MAX_MESSAGE_CHARS) return { ok: false, message: `message is longer than ${MAX_MESSAGE_CHARS} characters` };
  }
  if (cont && message) return { ok: false, message: "send either message or continue" };
  if (!cont && !message) return { ok: false, message: "message is required" };
  if (cont && !b.conversationId) return { ok: false, message: "continue needs a conversationId" };
  return { ok: true, value: { agent: b.agent, conversationId: b.conversationId as string | undefined, message, cont } };
}

/**
 * Content to echo back as the assistant turn. After a mid-output server-side fallback, thinking and tool_use blocks
 * that appear before the last `fallback` block belong to the declined attempt and must be omitted (Claude API docs,
 * "Echoing fallback turns back"); the fallback block itself stays where it was.
 */
export function echoableContent(content: ContentBlock[]): ContentBlock[] {
  const last = content.map((b) => b.type).lastIndexOf("fallback");
  if (last < 0) return content;
  const drop = new Set(["thinking", "redacted_thinking", "tool_use", "server_tool_use"]);
  return content.filter((b, i) => i >= last || !drop.has(b.type));
}

function appendUserText(messages: MessageParam[], text: string): void {
  const last = messages[messages.length - 1];
  if (last && last.role === "user") {
    // The previous turn was interrupted before the model answered: merge, so roles keep alternating.
    const blocks = typeof last.content === "string" ? [{ type: "text" as const, text: last.content }] : [...last.content];
    blocks.push({ type: "text", text });
    last.content = blocks;
    return;
  }
  messages.push({ role: "user", content: [{ type: "text", text }] });
}

async function handler(req: Request, _context?: Context): Promise<Response> {
  if (req.method !== "POST") return jsonError(405, "method_not_allowed", undefined, { allow: "POST" });
  const gate = requireSessionAndCsrf(req);
  if (!gate.ok) return gate.response;

  const body = await readJsonBody(req, MAX_BODY_BYTES);
  if (!body.ok) return jsonError(body.status, body.error);
  const parsed = parseChatRequest(body.value);
  if (!parsed.ok) return jsonError(400, "invalid_request", parsed.message);
  const input = parsed.value;

  const agent = findAgent(input.agent);
  if (!agent) return jsonError(404, "unknown_agent");

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return jsonError(503, "chat_unavailable", "The Claude API key is not configured for this deploy.");

  let store: Store;
  try {
    store = openConsoleStore();
  } catch {
    return jsonError(503, "chat_unavailable");
  }

  // Load or create the conversation (one writer at a time: every save is compare-and-swap on the etag).
  let conv: Conversation;
  let etag: string;
  try {
    if (input.conversationId) {
      const cur = await readVersioned<Conversation>(store, convKey(input.conversationId));
      if (!cur) return jsonError(404, "unknown_conversation");
      if (cur.data.agent !== agent.name) return jsonError(400, "invalid_request", "conversation belongs to another agent");
      conv = cur.data;
      etag = cur.etag;
    } else {
      const now = new Date().toISOString();
      conv = {
        id: `c_${randomUUID().replace(/-/g, "")}`,
        agent: agent.name,
        model: MODEL_FOR(agent.model),
        baseSha: null,
        messages: [],
        calls: 0,
        proposals: 0,
        createdAt: now,
        updatedAt: now,
      };
      const e = await writeIfNew(store, convKey(conv.id), conv);
      if (e === null) return jsonError(503, "chat_unavailable");
      etag = e;
    }
  } catch {
    return jsonError(503, "chat_unavailable");
  }

  if (input.message) appendUserText(conv.messages, input.message);
  else if (conv.messages[conv.messages.length - 1]?.role !== "user") {
    return jsonError(409, "nothing_to_continue");
  }

  const client = new Anthropic({ apiKey, maxRetries: 0 });
  const gh = (() => {
    const cfg = githubConfig();
    return cfg ? new GitHubClient(cfg) : null;
  })();

  const abort = new AbortController();
  req.signal?.addEventListener?.("abort", () => abort.abort());
  const started = Date.now();
  const enc = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(ctrl) {
      let closed = false;
      const send = (ev: Record<string, unknown>) => {
        if (closed) return;
        try {
          ctrl.enqueue(enc.encode(`data: ${JSON.stringify(ev)}\n\n`));
        } catch {
          closed = true;
        }
      };
      const ping = setInterval(() => {
        if (!closed) {
          try {
            ctrl.enqueue(enc.encode(`: ping\n\n`));
          } catch {
            closed = true;
          }
        }
      }, 10_000);

      const save = async (): Promise<boolean> => {
        conv.updatedAt = new Date().toISOString();
        if (JSON.stringify(conv).length > MAX_CONVERSATION_BYTES) {
          send({ type: "error", error: "conversation_too_long", message: "This conversation is too long. Start a new chat." });
          return false;
        }
        try {
          const e = await writeIfMatch(store, convKey(conv.id), conv, etag);
          if (e === null) {
            send({ type: "error", error: "conversation_busy", message: "This conversation changed in another tab. Reload it or start a new chat." });
            return false;
          }
          etag = e;
          return true;
        } catch {
          send({ type: "error", error: "chat_unavailable", message: "The conversation couldn't be saved." });
          return false;
        }
      };

      try {
        send({ type: "start", conversationId: conv.id });
        if (input.message && !(await save())) return;
        await runLoop({ agent, conv, client, store, gh, send, save, abort, started });
      } catch {
        console.error("console chat: loop failed");
        send({ type: "error", error: "chat_failed", message: "Something went wrong. Try again." });
      } finally {
        clearInterval(ping);
        if (!closed) {
          closed = true;
          try {
            ctrl.close();
          } catch {
            /* already closed */
          }
        }
      }
    },
    cancel() {
      abort.abort();
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "x-accel-buffering": "no",
    },
  });
}

interface LoopArgs {
  agent: AgentDef;
  conv: Conversation;
  client: Anthropic;
  store: Store;
  gh: GitHubClient | null;
  send: (ev: Record<string, unknown>) => void;
  save: () => Promise<boolean>;
  abort: AbortController;
  started: number;
}

export async function runLoop(a: LoopArgs): Promise<void> {
  const { agent, conv, client, store, gh, send, save, abort, started } = a;
  const modelId = MODEL_FOR(agent.model);
  const toolCtx: ToolContext = {
    store,
    gh,
    agent: agent.name,
    conversationId: conv.id,
    proposalCount: conv.proposals,
    baseSha: async () => {
      if (!conv.baseSha) {
        if (!gh) throw new Error("no github");
        conv.baseSha = await gh.headSha();
      }
      return conv.baseSha;
    },
  };
  // Stable prefix for prompt caching: tools → agent prompt → console preamble (breakpoint on the last system block).
  const system: Anthropic.Beta.BetaTextBlockParam[] = [
    { type: "text", text: agent.systemPrompt },
    { type: "text", text: CONSOLE_PREAMBLE, cache_control: { type: "ephemeral" } },
  ];
  let toolCalls = 0;

  for (let iter = 0; ; iter++) {
    if (abort.signal.aborted) return;
    if (iter >= MAX_CALLS_PER_REQUEST || Date.now() - started > START_CUTOFF_MS) {
      send({ type: "continue", conversationId: conv.id });
      return;
    }
    if (conv.calls >= MAX_CALLS_PER_CONVERSATION) {
      send({ type: "error", error: "conversation_limit", message: "This conversation has used its step budget. Start a new chat." });
      return;
    }
    const reserved = await reserveClaudeCall(store);
    if (reserved === "limit") {
      send({ type: "error", error: "daily_limit", message: "The console's daily Claude limit is reached. Try again tomorrow." });
      return;
    }
    if (reserved !== "ok") {
      send({ type: "error", error: "chat_unavailable", message: "The usage counter is unavailable, so no call was made." });
      return;
    }
    conv.calls += 1;

    const remaining = CALL_DEADLINE_MS - (Date.now() - started);
    const callAbort = new AbortController();
    const onAbort = () => callAbort.abort();
    abort.signal.addEventListener("abort", onAbort);
    const timer = setTimeout(() => callAbort.abort(), Math.max(1000, remaining));

    let message: Anthropic.Beta.BetaMessage;
    try {
      const s = client.beta.messages.stream(
        {
          model: modelId,
          max_tokens: MAX_TOKENS,
          thinking: { type: "adaptive" },
          output_config: { effort: "medium" },
          ...(supportsServerFallback(modelId)
            ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const }
            : {}),
          system,
          tools: TOOL_DEFS,
          cache_control: { type: "ephemeral" },
          messages: conv.messages,
        },
        { signal: callAbort.signal },
      );
      s.on("text", (t: string) => send({ type: "text", t }));
      s.on("streamEvent", (ev: Anthropic.Beta.BetaRawMessageStreamEvent) => {
        if (ev.type === "content_block_start") {
          const t = ev.content_block.type;
          if (t === "thinking" || t === "redacted_thinking") send({ type: "thinking" });
          else if (t === "tool_use") send({ type: "activity", text: `Preparing ${ev.content_block.name}…` });
        }
      });
      message = await s.finalMessage();
    } catch (e) {
      if (abort.signal.aborted) return; // the admin pressed Stop
      if (callAbort.signal.aborted) {
        // Our own deadline: the pending user turn is still saved, so the client can continue.
        await save();
        send({ type: "continue", conversationId: conv.id });
        return;
      }
      const status = (e as { status?: number })?.status;
      console.error(`console chat: claude call failed (status=${status ?? "n/a"})`);
      await save();
      send({ type: "error", error: "chat_failed", message: "The Claude API call failed. Try again." });
      return;
    } finally {
      clearTimeout(timer);
      abort.signal.removeEventListener("abort", onAbort);
    }

    const content = echoableContent(message.content);
    const toolUses = content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");

    switch (message.stop_reason) {
      case "refusal":
        // Never run tools from a refused turn and don't keep it in history.
        await save();
        send({ type: "error", error: "refused", message: "The agent declined this request. Rephrase it or start a new chat." });
        return;
      case "max_tokens":
        if (toolUses.length) {
          await save();
          send({ type: "error", error: "truncated", message: "The reply was cut off before a tool call finished. Ask for a smaller change." });
          return;
        }
        conv.messages.push({ role: "assistant", content: content as Anthropic.Beta.BetaContentBlockParam[] });
        await save();
        send({ type: "done", stop: "max_tokens" });
        return;
      case "pause_turn":
        conv.messages.push({ role: "assistant", content: content as Anthropic.Beta.BetaContentBlockParam[] });
        if (!(await save())) return;
        continue;
      case "tool_use":
        if (toolUses.length) break;
      // falls through: a tool_use stop with nothing to run ends the turn
      default:
        conv.messages.push({ role: "assistant", content: content as Anthropic.Beta.BetaContentBlockParam[] });
        await save();
        send({ type: "done", stop: message.stop_reason ?? "end_turn" });
        return;
    }

    // Manual tool loop: run each requested tool, then send every result back in one user turn.
    const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
    for (const tu of toolUses) {
      if (abort.signal.aborted) return;
      if (++toolCalls > MAX_TOOL_CALLS_PER_REQUEST) {
        results.push({ type: "tool_result", tool_use_id: tu.id, is_error: true, content: "Tool budget for this turn is used up. Summarise and stop." });
        continue;
      }
      const out = await runTool(tu.name, tu.input, toolCtx);
      send({ type: "activity", text: out.activity });
      if (out.proposal) send({ type: "proposal", proposal: out.proposal });
      results.push({ type: "tool_result", tool_use_id: tu.id, content: out.content, ...(out.isError ? { is_error: true } : {}) });
    }
    conv.proposals = toolCtx.proposalCount;
    conv.messages.push({ role: "assistant", content: content as Anthropic.Beta.BetaContentBlockParam[] });
    conv.messages.push({ role: "user", content: results });
    if (!(await save())) return;
  }
}

export default consoleHandler(handler);

export const config: Config = {
  path: "/api/console/chat",
  method: "POST",
  rateLimit: { windowLimit: 20, windowSize: 60, aggregateBy: ["ip", "domain"], action: "rate_limit" },
};
