// Mocks for /api/console/* so the Agent Console UI can be driven end to end without functions or secrets.
import type { Page } from "@playwright/test";

export const PROPOSAL = {
  id: "p_0000000000010000000000000000000a",
  agent: "frontend-engineer",
  title: "Clarify the empty history message",
  status: "proposed",
  files: [{ path: "src/features/history/HistoryView.tsx", action: "update" }],
  createdAt: "2026-12-10T10:00:00.000Z",
};
export const DETAIL = {
  ...PROPOSAL,
  rationale: "The old wording was unclear.",
  repo: "acme/manna",
  branch: "main",
  baseSha: "a".repeat(40),
  contentHash: "c".repeat(64),
  conversationId: "c_" + "0".repeat(32),
  files: [
    {
      path: "src/features/history/HistoryView.tsx",
      action: "update",
      before: "const a = 1;\nconst msg = 'No scans yet';\nexport {};\n",
      content: "const a = 1;\nconst msg = 'No scans yet. Scan a barcode to start.';\nfetch('https://example.org/x');\nexport {};\n",
    },
  ],
};

export interface ConsoleNet { approveBodies: unknown[]; chatBodies: unknown[]; csrfSeen: string[] }

export async function mockConsole(page: Page, opts: { detail?: typeof DETAIL } = {}): Promise<ConsoleNet> {
  const detail = opts.detail ?? DETAIL;
  const net: ConsoleNet = { approveBodies: [], chatBodies: [], csrfSeen: [] };
  let loggedIn = false;
  const json = (body: unknown, status = 200) => ({ status, contentType: "application/json", body: JSON.stringify(body) });
  await page.route("**/api/console/**", async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    const csrf = req.headers()["x-csrf-token"];
    if (csrf) net.csrfSeen.push(csrf);
    if (path === "/api/console/login") {
      const { password } = req.postDataJSON() as { password: string };
      if (password !== "letmein-console") return route.fulfill(json({ error: "invalid_password" }, 401));
      loggedIn = true;
      return route.fulfill(json({ ok: true, csrf: "csrf-token-1", expiresAt: "2026-12-10T12:00:00Z" }));
    }
    if (!loggedIn) return route.fulfill(json({ error: "unauthorized" }, 401));
    if (path === "/api/console/agents") {
      return route.fulfill(json({
        csrf: "csrf-token-1",
        expiresAt: "2026-12-10T12:00:00Z",
        branch: "main",
        repo: "acme/manna",
        chatEnabled: true,
        agents: [
          { name: "frontend-engineer", model: "sonnet", modelId: "claude-sonnet-5-5", personality: "Craftsperson who ships.", description: "Implements Manna's product UI.", tools: ["Read"] },
          { name: "security-expert", model: "opus", modelId: "claude-opus-5-5", personality: "Friendly paranoid.", description: "Threat-models and reviews Manna security.", tools: ["Read"] },
        ],
      }));
    }
    if (path === "/api/console/proposals") return route.fulfill(json({ proposals: [PROPOSAL] }));
    if (path === `/api/console/proposals/${PROPOSAL.id}`) return route.fulfill(json({ proposal: detail }));
    if (path === `/api/console/proposals/${PROPOSAL.id}/approve`) {
      const body = req.postDataJSON() as { contentHash?: string; password?: string };
      net.approveBodies.push(body);
      // Step-up: approve needs the console password again (server: same scrypt verify + lockout as login).
      if (body.password !== "letmein-console") return route.fulfill(json({ error: "invalid_password", message: "That password isn't right. Nothing was committed." }, 401));
      return route.fulfill(json({ status: "committed", commitSha: "e".repeat(40), commitUrl: `https://github.com/acme/manna/commit/${"e".repeat(40)}` }));
    }
    if (path === "/api/console/chat") {
      net.chatBodies.push(req.postDataJSON());
      const ev = (o: unknown) => `data: ${JSON.stringify(o)}\n\n`;
      const body = [
        ev({ type: "start", conversationId: "c_" + "1".repeat(32) }),
        ev({ type: "thinking" }),
        ev({ type: "text", t: "I read the history view. " }),
        ev({ type: "activity", text: "Read src/features/history/HistoryView.tsx" }),
        ev({ type: "text", t: "Here is a <b>proposal</b>." }),
        ev({ type: "proposal", proposal: PROPOSAL }),
        ev({ type: "done", stop: "end_turn" }),
      ].join("");
      return route.fulfill({ status: 200, headers: { "content-type": "text/event-stream", "cache-control": "no-store" }, body });
    }
    return route.fulfill(json({ error: "not_found" }, 404));
  });
  return net;
}
