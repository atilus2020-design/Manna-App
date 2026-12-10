// axe-core on the Agent Console views, light and dark. Gate: zero serious/critical violations.
import { test, expect, axe, fmt } from "../e2e/fixtures";
import type { Page } from "@playwright/test";
import { mockConsole, PROPOSAL } from "../e2e/console-mocks";

async function signIn(p: Page) {
  await p.goto("/console");
  await p.getByLabel("Password").fill("letmein-console");
  await p.getByRole("button", { name: "Sign in" }).click();
  await expect(p.getByRole("button", { name: /^frontend-engineer/ })).toBeVisible();
}

const states: { name: string; run: (p: Page) => Promise<void> }[] = [
  { name: "console login", run: async (p) => { await p.goto("/console"); await expect(p.getByLabel("Password")).toBeVisible(); } },
  { name: "console login error", run: async (p) => { await p.goto("/console"); await p.getByLabel("Password").fill("x"); await p.getByRole("button", { name: "Sign in" }).click(); await expect(p.getByRole("alert")).toBeVisible(); } },
  { name: "console agent list", run: signIn },
  {
    name: "console chat with proposal diff and confirm",
    run: async (p) => {
      await signIn(p);
      await p.getByRole("button", { name: /^frontend-engineer/ }).click();
      await p.getByLabel("Message to frontend-engineer").fill("Hi");
      await p.getByRole("button", { name: "Send" }).click();
      const card = p.getByRole("article", { name: PROPOSAL.title });
      await card.getByRole("button", { name: "Review changes" }).click();
      await expect(card.locator(".diff-risk")).toBeVisible();
      await card.getByRole("button", { name: "Approve…" }).click();
      await expect(card.getByText(/Commit 1 file to main/)).toBeVisible();
      await expect(card.getByLabel("Console password (required to approve)")).toBeFocused();
      await expect(card.getByText("This proposal changes code that runs.")).toBeVisible();
    },
  },
  {
    name: "console confirm with wrong step-up password",
    run: async (p) => {
      await signIn(p);
      const card = p.getByRole("article", { name: PROPOSAL.title });
      await card.getByRole("button", { name: "Review changes" }).click();
      await card.getByRole("button", { name: "Approve…" }).click();
      await card.getByLabel("Console password (required to approve)").fill("nope");
      await card.getByRole("button", { name: "Commit and redeploy" }).click();
      await expect(card.getByRole("alert")).toBeVisible();
    },
  },
];

for (const scheme of ["light", "dark"] as const) {
  test.describe(`axe console ${scheme}`, () => {
    test.use({ colorScheme: scheme });
    for (const s of states) {
      test(s.name, async ({ page }) => {
        await mockConsole(page);
        await page.emulateMedia({ colorScheme: scheme });
        await s.run(page);
        await page.waitForTimeout(300);
        expect(fmt(await axe(page)), `${s.name} (${scheme})`).toEqual([]);
      });
    }
  });
}
