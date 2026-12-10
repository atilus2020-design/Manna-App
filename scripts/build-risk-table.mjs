#!/usr/bin/env node
// Netlify build step: regenerate src/data/chemical-risk.json from the live OFF additives taxonomy
// plus src/data/chemical-overrides.json. On ANY fetch/parse failure it keeps the committed snapshot
// and exits 0, so an OFF outage never breaks a deploy.
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { OFF_TAXONOMY_URL, buildTable, serializeTable, countByLevel, validateOverrides } from "./risk-rules.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = resolve(root, "src/data/chemical-risk.json");
const OVERRIDES = resolve(root, "src/data/chemical-overrides.json");
const UA = process.env.OFF_USER_AGENT || "Manna/0.1 (+https://github.com/atilus2020-design/Manna-App)";
const MIN_ENTRIES = 100;

async function main() {
  // Overrides are committed data: a broken file is a real error and must fail the build.
  const overrides = JSON.parse(await readFile(OVERRIDES, "utf8"));
  validateOverrides(overrides);

  let taxonomy;
  try {
    const res = await fetch(OFF_TAXONOMY_URL, {
      headers: { "User-Agent": UA, Accept: "application/json" },
      signal: AbortSignal.timeout(60_000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    taxonomy = await res.json();
    if (!taxonomy || typeof taxonomy !== "object") throw new Error("unexpected taxonomy shape");
  } catch (err) {
    console.warn(`[build-risk-table] WARNING: could not fetch ${OFF_TAXONOMY_URL} (${err?.message || err}). Keeping the committed snapshot.`);
    return;
  }

  try {
    const table = buildTable(taxonomy, overrides, {
      source: `Open Food Facts additives taxonomy (${OFF_TAXONOMY_URL}) + curated overrides (src/data/chemical-overrides.json)`,
    });
    const n = Object.keys(table.entries).length;
    if (n < MIN_ENTRIES) throw new Error(`only ${n} entries (expected >= ${MIN_ENTRIES})`);
    await writeFile(OUT, serializeTable(table));
    console.log(`[build-risk-table] wrote ${n} entries`, countByLevel(table));
  } catch (err) {
    console.warn(`[build-risk-table] WARNING: could not build table (${err?.message || err}). Keeping the committed snapshot.`);
  }
}

main().catch((err) => {
  // Only reached for override-file problems: fail loudly.
  console.error(`[build-risk-table] ERROR: ${err?.message || err}`);
  process.exit(1);
});
