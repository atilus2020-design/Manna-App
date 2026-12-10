// Example (a): streaming chat turn, the shape of netlify/functions/chat.mts.
//
// What it shows
// - client.beta.messages.stream(...) with adaptive thinking, explicit effort, server-side
//   fallback (beta "server-side-fallback-2026-07-01", fallbacks: "default"), a cached system
//   prompt, and auto tool choice (forced tool_choice is a 400 on claude-opus-5-5).
// - Piping text deltas to the browser as our own SSE, then a final "done" event that carries
//   stop_reason so the client can handle refusal / max_tokens / tool_use.
// - A time budget below Netlify's 60 s synchronous limit: if it runs out, abort the Claude stream
//   and send a "continue" marker instead of letting the platform kill the function.
//
// How it runs here: the SDK accepts a custom `fetch`, so mockFetch() answers with a recorded-shape
// SSE body (event names and payloads as in the Claude streaming docs). No network, no key.
// Run:  node streaming-chat.ts      (Node 22 strips the types)
import Anthropic from "@anthropic-ai/sdk";
import assert from "node:assert/strict";

const MODEL = "claude-opus-5-5";

type ChatEvent =
  | { t: string }
  | { done: true; stop: string | null; refusal?: unknown }
  | { continue: true }
  | { error: string };

/** The function body. `client` is injected so tests (and this file) can pass a mocked one. */
export function chatResponse(
  client: Anthropic,
  opts: { system: string; messages: Anthropic.Beta.BetaMessageParam[]; budgetMs: number },
): Response {
  const enc = new TextEncoder();
  const send = (ctrl: ReadableStreamDefaultController<Uint8Array>, ev: ChatEvent) =>
    ctrl.enqueue(enc.encode(`data: ${JSON.stringify(ev)}\n\n`));

  const body = new ReadableStream<Uint8Array>({
    async start(ctrl) {
      const stream = client.beta.messages.stream({
        model: MODEL,
        max_tokens: 16000,
        thinking: { type: "adaptive" }, // thinking cannot be disabled on Opus 5.5
        output_config: { effort: "medium" }, // Opus 5.5 default is medium; set it explicitly
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        system: [{ type: "text", text: opts.system, cache_control: { type: "ephemeral" } }],
        messages: opts.messages,
      });
      let timedOut = false;
      const timer = setTimeout(() => {
        timedOut = true;
        stream.abort();
      }, opts.budgetMs);
      stream.on("text", (t) => send(ctrl, { t }));
      try {
        const final = await stream.finalMessage();
        // Always look at stop_reason before using content.
        send(ctrl, {
          done: true,
          stop: final.stop_reason,
          ...(final.stop_reason === "refusal" ? { refusal: final.stop_details } : {}),
        });
      } catch (err) {
        if (timedOut) send(ctrl, { continue: true }); // client re-POSTs with the history so far
        else if (err instanceof Anthropic.APIError) send(ctrl, { error: `upstream ${err.status ?? "stream"} error` });
        else send(ctrl, { error: "upstream error" }); // never echo raw errors or keys to the browser
      } finally {
        clearTimeout(timer);
        ctrl.close();
      }
    },
  });
  return new Response(body, { headers: { "content-type": "text/event-stream", "cache-control": "no-store" } });
}

// ---------------------------------------------------------------------------
// Mocked transport: SSE events in the order the docs list them
// (message_start, content_block_start/delta/stop, ping, message_delta, message_stop).
function sse(type: string, data: object): string {
  return `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
}
const RECORDED: string[] = [
  sse("message_start", {
    message: { id: "msg_mock_1", type: "message", role: "assistant", content: [], model: MODEL,
      stop_reason: null, stop_sequence: null, usage: { input_tokens: 25, output_tokens: 1 } },
  }),
  sse("content_block_start", { index: 0, content_block: { type: "text", text: "" } }),
  sse("ping", {}),
  sse("content_block_delta", { index: 0, delta: { type: "text_delta", text: "Hello" } }),
  sse("content_block_delta", { index: 0, delta: { type: "text_delta", text: " from the agent." } }),
  sse("content_block_stop", { index: 0 }),
  sse("message_delta", { delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 15 } }),
  sse("message_stop", {}),
];

const seen: { url: string; headers: Headers; body: any }[] = [];
function mockFetch(opts: { stallAfter?: number } = {}): typeof fetch {
  return async (input, init) => {
    seen.push({ url: String(input), headers: new Headers(init?.headers), body: JSON.parse(String(init?.body)) });
    const enc = new TextEncoder();
    const signal = init?.signal;
    const stream = new ReadableStream<Uint8Array>({
      async start(ctrl) {
        for (const [i, chunk] of RECORDED.entries()) {
          if (opts.stallAfter !== undefined && i === opts.stallAfter) {
            // Simulate a slow model: wait until the caller aborts.
            await new Promise<void>((resolve) => signal?.addEventListener("abort", () => resolve()));
            ctrl.error(new DOMException("aborted", "AbortError"));
            return;
          }
          ctrl.enqueue(enc.encode(chunk));
        }
        ctrl.close();
      },
    });
    return new Response(stream, { status: 200, headers: { "content-type": "text/event-stream", "request-id": "req_mock" } });
  };
}

async function readEvents(res: Response): Promise<ChatEvent[]> {
  const text = await res.text();
  return text.split("\n\n").filter(Boolean).map((l) => JSON.parse(l.replace(/^data: /, "")));
}

// ---------------------------------------------------------------------------
async function main() {
  // Keys come only from the environment. With the mocked fetch nothing is sent anywhere.
  const apiKey = process.env.ANTHROPIC_API_KEY ?? "unused-with-mock-fetch";
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: "Say hello" }];

  // 1) Normal turn
  const client = new Anthropic({ apiKey, fetch: mockFetch(), maxRetries: 0 });
  const events = await readEvents(chatResponse(client, { system: "You are the qa-engineer agent.", messages, budgetMs: 50_000 }));
  console.log("normal turn events:", JSON.stringify(events));
  assert.deepEqual(events.filter((e) => "t" in e).map((e) => (e as { t: string }).t).join(""), "Hello from the agent.");
  assert.deepEqual(events.at(-1), { done: true, stop: "end_turn" });

  const req = seen[0];
  assert.match(req.url, /\/v1\/messages$/); // beta features ride on the anthropic-beta header
  assert.equal(req.body.stream, true);
  assert.equal(req.body.model, MODEL);
  assert.deepEqual(req.body.thinking, { type: "adaptive" });
  assert.equal(req.body.fallbacks, "default");
  assert.equal(req.body.tool_choice, undefined); // never forced on Opus 5.5
  assert.equal(req.headers.get("anthropic-beta"), "server-side-fallback-2026-07-01");
  assert.ok(req.headers.get("anthropic-version"), "SDK sets anthropic-version");
  console.log("request headers: anthropic-version =", req.headers.get("anthropic-version"),
    "| anthropic-beta =", req.headers.get("anthropic-beta"));

  // 2) Turn that would overrun the budget: expect a continue marker, no done event
  const slow = new Anthropic({ apiKey, fetch: mockFetch({ stallAfter: 4 }), maxRetries: 0 });
  const slowEvents = await readEvents(chatResponse(slow, { system: "x", messages, budgetMs: 50 }));
  console.log("over-budget turn events:", JSON.stringify(slowEvents));
  assert.deepEqual(slowEvents.at(-1), { continue: true });
  assert.ok(!slowEvents.some((e) => "done" in e));

  console.log("OK streaming-chat: 2 scenarios passed");
}

await main();
