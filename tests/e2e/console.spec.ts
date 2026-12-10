// Agent Console: login → list agents → open an agent → stream a reply → review and approve a proposal.
// /api/console/* is mocked (tests/e2e/console-mocks.ts); no function, key or GitHub call is involved.
import { test, expect } from "./fixtures";
import { DETAIL, mockConsole, PROPOSAL } from "./console-mocks";

test("console: login, list agents, chat, review and approve", async ({ page }) => {
  const net = await mockConsole(page);
  await page.goto("/console");

  await expect(page.getByRole("heading", { level: 1, name: "Agent Console" })).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  await expect(page.getByRole("navigation", { name: /main/i })).toHaveCount(0); // not in the public tab bar

  await page.getByLabel("Password").fill("wrong");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert")).toHaveText("That password isn't right.");
  await page.getByLabel("Password").fill("letmein-console");
  await page.getByRole("button", { name: "Sign in" }).click();

  // Agent list with model and personality
  const card = page.getByRole("button", { name: /^frontend-engineer/ });
  await expect(card).toBeVisible();
  await expect(card).toContainText("sonnet");
  await expect(card).toContainText("Craftsperson who ships.");
  await expect(page.getByRole("button", { name: /^security-expert/ })).toContainText("Friendly paranoid.");
  await expect(page.getByRole("heading", { name: PROPOSAL.title })).toBeVisible();

  // Open an agent and chat
  await card.click();
  await expect(page.getByRole("heading", { level: 1, name: "frontend-engineer" })).toBeVisible();
  await page.getByLabel("Message to frontend-engineer").fill("Make the empty history message clearer");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText("I read the history view. Here is a <b>proposal</b>.")).toBeVisible(); // escaped, not HTML
  await expect(page.locator(".console-msg b")).toHaveCount(0);
  expect(net.chatBodies[0]).toEqual({ agent: "frontend-engineer", message: "Make the empty history message clearer" });
  expect(net.csrfSeen).toContain("csrf-token-1");

  // Review the proposal diff and approve with the two-step confirm
  const proposal = page.getByRole("article", { name: PROPOSAL.title });
  await expect(proposal.getByText("Review the changes to approve.")).toBeVisible();
  await proposal.getByRole("button", { name: "Review changes" }).click();
  await expect(proposal.locator(".diff-add").first()).toContainText("Scan a barcode to start.");
  await expect(proposal.locator(".diff-risk")).toContainText("[check: URL]");
  // Executable code: a visible warning banner on the card
  const warning = proposal.getByRole("note").filter({ hasText: "This proposal changes code that runs." });
  await expect(warning).toBeVisible();
  await expect(warning).toContainText("src/features/history/HistoryView.tsx");

  await proposal.getByRole("button", { name: "Approve…" }).click();
  await expect(proposal.getByText("Commit 1 file to main and redeploy?")).toBeVisible();
  const pw = proposal.getByLabel("Console password (required to approve)");
  await expect(pw).toBeFocused();
  await expect(pw).toHaveAttribute("type", "password");
  await expect(pw).toHaveAttribute("autocomplete", "current-password");

  // No password: nothing is sent
  await proposal.getByRole("button", { name: "Commit and redeploy" }).click();
  await expect(proposal.getByRole("alert")).toHaveText("Enter the console password to approve.");
  expect(net.approveBodies).toEqual([]);

  // Wrong password: the server refuses, the confirm step stays open, the session is kept
  await pw.fill("wrong-password");
  await proposal.getByRole("button", { name: "Commit and redeploy" }).click();
  await expect(proposal.getByRole("alert")).toHaveText("That password isn't right. Nothing was committed.");
  await expect(pw).toHaveValue("");
  await expect(page.getByLabel("Password", { exact: true })).toHaveCount(0); // still signed in

  await pw.fill("letmein-console");
  await pw.press("Enter");
  await expect(proposal.getByText(/Committed eeeeeee/)).toBeVisible();
  expect(net.approveBodies).toEqual([
    { contentHash: "c".repeat(64), password: "wrong-password" },
    { contentHash: "c".repeat(64), password: "letmein-console" },
  ]);
});

test("console: invisible and bidi control characters are shown, not hidden", async ({ page }) => {
  const file = DETAIL.files[0];
  await mockConsole(page, {
    detail: { ...DETAIL, rationale: "Harmless\u202E fix.", files: [{ ...file, content: file.content.replace("export {};", "const isAdmin = false; /*\u202E } \u2066if (isAdmin)\u2069 \u2066 begin admins only */\u200B\nexport {};") }] },
  });
  await page.goto("/console");
  await page.getByLabel("Password").fill("letmein-console");
  await page.getByRole("button", { name: "Sign in" }).click();
  const proposal = page.getByRole("article", { name: PROPOSAL.title });
  await proposal.getByRole("button", { name: "Review changes" }).click();
  const line = proposal.locator(".diff-risk").filter({ hasText: "isAdmin" });
  await expect(line).toContainText("⟦U+202E⟧");
  await expect(line).toContainText("⟦U+2066⟧");
  await expect(line).toContainText("⟦U+200B⟧");
  await expect(line).toContainText("[check: invisible/bidi character]");
  expect(await line.textContent()).not.toMatch(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069]/);
  await expect(proposal.locator(".console-rationale")).toContainText("Harmless⟦U+202E⟧ fix.");
});
