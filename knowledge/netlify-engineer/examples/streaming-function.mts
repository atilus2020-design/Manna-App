// Worked example: a modern Netlify Function (.mts, default export + config) that STREAMS a
// response, shaped like the Agent Console chat endpoint (docs/05 §3).
//
// What "good" looks like:
//   - config.path + config.method + config.rateLimit in code (rate limits can't go in netlify.toml)
//   - same-origin check before any work; JSON body with a byte cap (413) and type check (415)
//   - the upstream call has a deadline under the 60 s sync/streaming limit
//   - the response body is a ReadableStream (Netlify streams it; 20 MB cap)
//   - the function sets its OWN security headers: netlify.toml [[headers]] do not apply to
//     function responses
//   - secrets only from process.env; upstream errors are not echoed to the client
//
// Run locally WITHOUT the Netlify CLI (imports the handler and calls it with a Request; the
// upstream API is a mocked fetch):  node knowledge/netlify-engineer/examples/streaming-function.mts

import type { Config, Context } from "@netlify/functions";

const UPSTREAM_URL = "https://upstream.invalid/v1/stream"; // stands in for the Claude Messages API
const MAX_BODY_BYTES = 16 * 1024;
const UPSTREAM_DEADLINE_MS = 50_000; // leave headroom under the 60 s limit

const SECURITY_HEADERS: Record<string, string> = {
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
  "x-robots-tag": "noindex",
};

function jsonError(status: number, error: string): Response {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: { ...SECURITY_HEADERS, "content-type": "application/json" },
  });
}

const handler = async (req: Request, context: Context): Promise<Response> => {
  if (req.method !== "POST") return jsonError(405, "method_not_allowed"); // config.method also filters
  const site = context.site?.url ?? new URL(req.url).origin;
  if (req.headers.get("origin") !== new URL(site).origin) return jsonError(403, "forbidden_origin");
  if (!(req.headers.get("content-type") ?? "").startsWith("application/json")) return jsonError(415, "unsupported_media_type");

  const raw = await req.text();
  if (Buffer.byteLength(raw) > MAX_BODY_BYTES) return jsonError(413, "payload_too_large");
  let message: string;
  try {
    const body = JSON.parse(raw) as { message?: unknown };
    if (typeof body.message !== "string" || body.message.length === 0 || body.message.length > 4000) throw new Error();
    message = body.message;
  } catch {
    return jsonError(400, "invalid_request");
  }

  const apiKey = process.env.UPSTREAM_API_KEY;
  if (!apiKey) return jsonError(503, "unavailable"); // fail closed, never log the key

  let upstream: Response;
  try {
    upstream = await fetch(UPSTREAM_URL, {
      method: "POST",
      headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({ message, stream: true }),
      signal: AbortSignal.timeout(UPSTREAM_DEADLINE_MS),
    });
  } catch {
    return jsonError(502, "upstream_failed");
  }
  if (!upstream.ok || !upstream.body) return jsonError(502, "upstream_failed");

  // Transform upstream SSE ("data: {...}\n\n") into NDJSON lines for the client.
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let buffer = "";
  const toNdjson = new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      buffer += decoder.decode(chunk, { stream: true });
      let idx: number;
      while ((idx = buffer.indexOf("\n\n")) >= 0) {
        const event = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 2);
        const data = event.split("\n").find((l) => l.startsWith("data: "))?.slice(6);
        if (!data || data === "[DONE]") continue;
        try {
          const { text } = JSON.parse(data) as { text?: string };
          if (typeof text === "string") controller.enqueue(encoder.encode(JSON.stringify({ type: "delta", text }) + "\n"));
        } catch { /* skip malformed upstream event */ }
      }
    },
    flush(controller) {
      controller.enqueue(encoder.encode(JSON.stringify({ type: "done" }) + "\n"));
    },
  });

  return new Response(upstream.body.pipeThrough(toNdjson), {
    status: 200,
    headers: { ...SECURITY_HEADERS, "content-type": "application/x-ndjson; charset=utf-8" },
  });
};

export default handler;

export const config: Config = {
  path: "/api/console/chat-demo",
  method: "POST",
  rateLimit: { windowLimit: 20, windowSize: 60, aggregateBy: ["ip", "domain"] },
};

// ---------------------------------------------------------------------------------------------
// Local run: mock fetch + a minimal Context, then read the stream chunk by chunk.
if (import.meta.url === `file://${process.argv[1]}`) {
  const SITE = "https://manna.example";
  const ctx = { site: { url: SITE } } as unknown as Context;
  process.env.UPSTREAM_API_KEY = "test-placeholder"; // not a key; the mocked fetch ignores it

  globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    const words = ["Scan ", "the ", "barcode ", "to ", "start."];
    let i = 0;
    const body = new ReadableStream<Uint8Array>({
      async pull(c) {
        await new Promise((r) => setTimeout(r, 20));
        if (init?.signal?.aborted) return c.error(new Error("aborted"));
        if (i < words.length) c.enqueue(new TextEncoder().encode(`data: ${JSON.stringify({ text: words[i++] })}\n\n`));
        else { c.enqueue(new TextEncoder().encode("data: [DONE]\n\n")); c.close(); }
      },
    });
    return new Response(body, { status: 200, headers: { "content-type": "text/event-stream" } });
  }) as typeof fetch;

  const post = (body: string, headers: Record<string, string> = {}) =>
    new Request(`${SITE}/api/console/chat-demo`, {
      method: "POST",
      headers: { origin: SITE, "content-type": "application/json", ...headers },
      body,
    });

  let failed = 0;
  const check = (name: string, ok: boolean) => { if (!ok) failed++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}`); };

  const res = await handler(post(JSON.stringify({ message: "hi" })), ctx);
  check("200 + ndjson + no-store", res.status === 200 && res.headers.get("content-type")!.startsWith("application/x-ndjson") && res.headers.get("cache-control") === "no-store");
  const reader = res.body!.getReader();
  const t0 = performance.now();
  let chunks = 0, text = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    chunks++;
    const s = new TextDecoder().decode(value);
    text += s;
    console.log(`  chunk ${chunks} @ ${(performance.now() - t0).toFixed(0).padStart(3)} ms: ${s.trim()}`);
  }
  const lines = text.trim().split("\n").map((l) => JSON.parse(l));
  check("streamed incrementally (>1 chunk)", chunks > 1);
  check("reassembled text", lines.filter((l) => l.type === "delta").map((l) => l.text).join("") === "Scan the barcode to start.");
  check("ends with done", lines.at(-1)?.type === "done");

  check("405 on GET", (await handler(new Request(`${SITE}/api/console/chat-demo`, { headers: { origin: SITE } }), ctx)).status === 405);
  check("403 on cross-origin", (await handler(post("{}", { origin: "https://evil.example" }), ctx)).status === 403);
  check("415 on text/plain", (await handler(post("{}", { "content-type": "text/plain" }), ctx)).status === 415);
  check("413 on oversized body", (await handler(post(JSON.stringify({ message: "x".repeat(20_000) })), ctx)).status === 413);
  check("400 on bad JSON", (await handler(post("{nope"), ctx)).status === 400);
  delete process.env.UPSTREAM_API_KEY;
  check("503 fail-closed without key", (await handler(post(JSON.stringify({ message: "hi" })), ctx)).status === 503);

  console.log(`\n${failed === 0 ? "all checks passed" : `${failed} check(s) failed`}`);
  process.exit(failed ? 1 : 0);
}
