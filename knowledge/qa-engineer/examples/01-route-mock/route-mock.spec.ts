// Example 01: mock a JSON API with route/fulfill, serve a tiny page from a fake origin,
// assert with getByRole — and an AUTO fixture that blocks every unmocked request so a test
// can never reach a live host (Manna rule: never hit live OFF, Claude or GitHub).
import { test as base, expect } from "@playwright/test";

type Mock = { status?: number; json?: unknown; html?: string };
interface Net {
  /** Register a response for URLs matching `pattern` (RegExp tested against the full URL). */
  mock(pattern: RegExp, response: Mock): void;
  /** URLs the page requested that matched a mock. */
  served: string[];
  /** URLs that matched nothing and were aborted. Teardown fails if any are left. */
  blocked: string[];
  /** Acknowledge an expected block so teardown doesn't fail. */
  expectBlocked(pattern: RegExp): void;
}

const test = base.extend<{ net: Net }>({
  net: [
    async ({ context }, use) => {
      const mocks: Array<[RegExp, Mock]> = [];
      const net: Net = {
        served: [],
        blocked: [],
        mock: (pattern, response) => void mocks.push([pattern, response]),
        expectBlocked(pattern) {
          const i = net.blocked.findIndex((u) => pattern.test(u));
          expect(i, `expected a blocked request matching ${pattern}`).toBeGreaterThanOrEqual(0);
          net.blocked.splice(i, 1);
        },
      };
      // One handler for everything: no reliance on route-precedence rules.
      await context.route("**/*", async (route) => {
        const url = route.request().url();
        const hit = mocks.find(([p]) => p.test(url));
        if (!hit) {
          net.blocked.push(url);
          return route.abort("blockedbyclient");
        }
        net.served.push(url);
        const { status = 200, json, html } = hit[1];
        if (html !== undefined) return route.fulfill({ status, contentType: "text/html", body: html });
        return route.fulfill({ status, json });
      });
      await use(net);
      expect(net.blocked, "unmocked requests were attempted").toEqual([]);
    },
    { auto: true }, // set up for every test even if the test doesn't name `net`
  ],
});

const PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Lookup</title></head>
<body><main>
  <h1 id="title">Looking up product…</h1>
  <p role="status" id="status"></p>
</main>
<script>
  const code = new URL(location.href).searchParams.get("code");
  fetch("https://world.openfoodfacts.org/api/v3/product/" + code + ".json")
    .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
    .then((d) => {
      document.getElementById("title").textContent = d.product.product_name;
      document.getElementById("status").textContent = "Contains " + d.product.allergens_tags.map((t) => t.slice(3)).join(", ");
    })
    .catch((s) => {
      document.getElementById("title").textContent = s === 404 ? "Product not found" : "Waiting politely…";
    });
</script></body></html>`;

const NUTELLA = {
  code: "3017624010701",
  status: "success",
  product: { code: "3017624010701", product_name: "Nutella", allergens_tags: ["en:milk", "en:nuts", "en:soybeans"] },
};

test("renders a mocked OFF product and never touches the network", async ({ page, net }) => {
  net.mock(/^https:\/\/manna\.test\/lookup/, { html: PAGE });
  net.mock(/openfoodfacts\.org\/api\/v3\/product\/3017624010701\.json$/, { json: NUTELLA });

  await page.goto("https://manna.test/lookup?code=3017624010701");

  await expect(page.getByRole("heading", { level: 1, name: "Nutella" })).toBeVisible();
  await expect(page.getByRole("status")).toHaveText("Contains milk, nuts, soybeans");
  expect(net.served.filter((u) => u.includes("openfoodfacts"))).toHaveLength(1);
});

test("maps a 404 from OFF to the not-found heading", async ({ page, net }) => {
  net.mock(/^https:\/\/manna\.test\/lookup/, { html: PAGE });
  net.mock(/openfoodfacts\.org\/api\/v3\/product\//, { status: 404, json: { status: "failure" } });

  await page.goto("https://manna.test/lookup?code=0000000000000");

  await expect(page.getByRole("heading", { level: 1, name: "Product not found" })).toBeVisible();
});

test("the guard catches a request nobody mocked", async ({ page, net }) => {
  net.mock(/^https:\/\/manna\.test\/lookup/, { html: PAGE }); // OFF deliberately NOT mocked

  await page.goto("https://manna.test/lookup?code=3017624010701");

  await expect(page.getByRole("heading", { level: 1, name: "Waiting politely…" })).toBeVisible();
  net.expectBlocked(/openfoodfacts\.org/); // without this line the auto fixture fails the test
});
