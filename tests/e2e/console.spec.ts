// Agent Console: login → list agents → open an agent → stream a reply → review and approve a proposal.
// /api/console/* is mocked (tests/e2e/console-mocks.ts); no function, key or GitHub call is involved.
import { test, expect } from "./fixtures";
import { mockConsole, PROPOSAL } from "./console-mocks";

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
  await proposal.getByRole("button", { name: "Approve…" }).click();
  await expect(proposal.getByText("Commit 1 file to main and redeploy?")).toBeVisible();
  await proposal.getByRole("button", { name: "Commit and redeploy" }).click();
  await expect(proposal.getByText(/Committed eeeeeee/)).toBeVisible();
  expect(net.approveBodies).toEqual([{ contentHash: "c".repeat(64) }]);
});
