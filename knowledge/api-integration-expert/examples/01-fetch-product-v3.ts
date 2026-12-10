// Example 01: typed OFF v3 product fetch with fields= and correct 404 handling.
// Runs offline: a mocked fetch serves Manna's recorded fixtures in tests/fixtures/off/.
// Run:  node knowledge/api-integration-expert/examples/01-fetch-product-v3.ts   (Node 22 strips types)
// Types: see examples/README.md for the tsc command.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

// ---- Types (every OFF field is optional: unknown is a state) ------------------

export const PRODUCT_FIELDS = [
  "product_name", "brands", "image_front_small_url", "quantity",
  "ingredients_text", "ingredients_analysis_tags", "allergens_tags", "traces_tags",
  "additives_tags", "nova_group", "nutriscore_grade", "nutrient_levels",
  "nutriments", "categories_tags", "labels_tags",
] as const;
type ProductField = (typeof PRODUCT_FIELDS)[number];

export type OffProduct = Partial<{
  product_name: string; brands: string; image_front_small_url: string; quantity: string;
  ingredients_text: string; ingredients_analysis_tags: string[];
  allergens_tags: string[]; traces_tags: string[]; additives_tags: string[];
  nova_group: number; nutriscore_grade: string;
  nutrient_levels: Partial<Record<"fat" | "saturated-fat" | "sugars" | "salt", "low" | "moderate" | "high">>;
  nutriments: Record<string, number | string>;
  categories_tags: string[]; labels_tags: string[];
}>;

interface OffV3Envelope {
  code?: string;
  status?: "success" | "success_with_warnings" | "success_with_errors" | "failure";
  result?: { id?: string; name?: string };
  product?: Record<string, unknown>;
}

export type ProductResult =
  | { status: "found"; barcode: string; product: OffProduct }
  | { status: "not_found"; barcode: string }
  | { status: "error"; barcode: string; reason: "network" | "rate_limited" | "server" | "bad_response"; httpStatus?: number };

type FetchLike = (url: string, init?: { headers?: Record<string, string> }) => Promise<{
  status: number; ok: boolean; json(): Promise<unknown>;
}>;

// ---- Client ------------------------------------------------------------------

export async function getProductV3(
  barcode: string,
  opts: { fetch: FetchLike; base?: string; authHeader?: string },
): Promise<ProductResult> {
  const base = opts.base ?? "https://world.openfoodfacts.org";
  const url = `${base}/api/v3/product/${encodeURIComponent(barcode)}?fields=${PRODUCT_FIELDS.join(",")}`;
  // No custom headers in production: a plain GET avoids a CORS preflight. Staging needs basic auth.
  const init = opts.authHeader ? { headers: { Authorization: opts.authHeader } } : undefined;

  let res;
  try {
    res = await opts.fetch(url, init);
  } catch {
    return { status: "error", barcode, reason: "network" };
  }
  if (res.status === 429) return { status: "error", barcode, reason: "rate_limited", httpStatus: 429 };
  if (res.status >= 500) return { status: "error", barcode, reason: "server", httpStatus: res.status };

  // A miss is HTTP 404 *with a JSON body*: read it instead of treating 404 as a transport error.
  let body: OffV3Envelope;
  try {
    body = (await res.json()) as OffV3Envelope;
  } catch {
    return { status: "error", barcode, reason: "bad_response", httpStatus: res.status };
  }
  if (body.result?.id === "product_not_found" || res.status === 404) return { status: "not_found", barcode };
  // success, success_with_warnings and success_with_errors all count as found.
  if (body.status !== "failure" && body.product) return { status: "found", barcode, product: pick(body.product) };
  return { status: "error", barcode, reason: "bad_response", httpStatus: res.status };
}

/** Keep only requested fields; OFF may return extras (e.g. `code`). */
function pick(raw: Record<string, unknown>): OffProduct {
  const out: Record<string, unknown> = {};
  for (const f of PRODUCT_FIELDS as readonly ProductField[]) if (raw[f] !== undefined) out[f] = raw[f];
  return out as OffProduct;
}

// ---- Demo against recorded fixtures (mocked fetch) ------------------------------

const here = dirname(fileURLToPath(import.meta.url));
const fixtureDir = process.env.OFF_FIXTURES ?? join(here, "../../../tests/fixtures/off");
const FIXTURES: Record<string, { file: string; status: number }> = {
  "3017624010701": { file: "nutella-3017624010701.json", status: 200 },
  "3095758914010": { file: "ham-e250-3095758914010.json", status: 200 },
  "0000000000000": { file: "not-found-0000000000000.json", status: 404 },
};

const requested: string[] = [];
const mockFetch: FetchLike = async (url) => {
  requested.push(url);
  const code = new URL(url).pathname.split("/").pop()!;
  if (code === "5000000000000") return { status: 503, ok: false, json: async () => ({}) };
  const fx = FIXTURES[code];
  if (!fx) throw new TypeError("fetch failed");
  const body = JSON.parse(readFileSync(join(fixtureDir, fx.file), "utf8"));
  return { status: fx.status, ok: fx.status < 400, json: async () => body };
};

if (import.meta.url === `file://${process.argv[1]}`) {
  const results: ProductResult[] = [];
  for (const code of ["3017624010701", "3095758914010", "0000000000000", "5000000000000"]) {
    results.push(await getProductV3(code, { fetch: mockFetch }));
  }
  const assert = (cond: boolean, msg: string) => { if (!cond) { console.error("FAIL:", msg); process.exit(1); } console.log("ok -", msg); };
  const [nutella, ham, missing, down] = results;
  assert(nutella.status === "found" && nutella.product.product_name === "Nutella", "Nutella found with typed product");
  assert(nutella.status === "found" && nutella.product.nova_group === undefined, "missing nova_group stays undefined (unknown), not 0");
  assert(nutella.status === "found" && !("code" in nutella.product), "extra fields dropped");
  assert(ham.status === "found" && (ham.product.additives_tags ?? []).includes("en:e250"), "ham carries en:e250");
  assert(missing.status === "not_found", "HTTP 404 + product_not_found -> not_found (no throw)");
  assert(down.status === "error" && down.reason === "server", "503 -> retryable server error");
  assert(requested.every((u) => u.includes("?fields=product_name,brands,")), "every request sends fields=");
  console.log(JSON.stringify(results.map((r) => r.status)));
}
