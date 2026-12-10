// Checks a curated "extreme" override entry the way a CI reviewer should (docs/02 §4, agent evidence rules):
// level is "extreme"; citation has regulator, document, ISO date and an https URL on a primary-source host;
// reason has no medical-advice or disease-claim words.
// Run:  node knowledge/nutrition-data-scientist/examples/03-validate-risk-entry.mjs [path-to-json]

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const PRIMARY_HOSTS = ["eur-lex.europa.eu", "www.efsa.europa.eu", "efsa.onlinelibrary.wiley.com", "www.fda.gov",
  "www.federalregister.gov", "www.ecfr.gov", "www.who.int", "www.iarc.who.int", "monographs.iarc.who.int"];
const BANNED_WORDS = /\b(cancer|causes|cure|toxic|poison|dangerous|avoid|safe to eat)\b/i;

export function validate(tag, e) {
  const errs = [];
  if (e.level !== "extreme") errs.push("level must be 'extreme' for a curated ban entry");
  const c = e.citation ?? {};
  for (const k of ["regulator", "document", "date", "url"]) if (!c[k] || String(c[k]).trim() === "") errs.push(`citation.${k} missing`);
  if (c.date && !/^\d{4}-\d{2}-\d{2}$/.test(c.date)) errs.push("citation.date must be YYYY-MM-DD");
  try {
    const u = new URL(c.url);
    if (u.protocol !== "https:") errs.push("citation.url must be https");
    if (!PRIMARY_HOSTS.includes(u.hostname)) errs.push(`citation.url host ${u.hostname} is not a primary source`);
  } catch { errs.push("citation.url is not a URL"); }
  if (BANNED_WORDS.test(e.reason ?? "")) errs.push("reason contains a health-claim word");
  if (!/^en:e\d+[a-z]*$/.test(tag)) errs.push("tag must look like en:e171");
  return errs;
}

const here = dirname(fileURLToPath(import.meta.url));
const file = process.argv[2] ?? join(here, "03-risk-entry-e171.json");
const data = JSON.parse(readFileSync(file, "utf8"));
let bad = 0;
for (const [tag, entry] of Object.entries(data)) {
  const errs = validate(tag, entry);
  console.log(errs.length ? `FAIL ${tag}: ${errs.join("; ")}` : `ok   ${tag}: ${entry.citation.regulator} | ${entry.citation.date} | ${entry.citation.url}`);
  bad += errs.length ? 1 : 0;
}

// Negative control: the same entry with the URL swapped to a non-primary host and the date removed must fail.
const broken = structuredClone(data["en:e171"]);
broken.citation.url = "https://en.wikipedia.org/wiki/Titanium_dioxide";
delete broken.citation.date;
const brokenErrs = validate("en:e171", broken);
console.log(`negative control -> ${brokenErrs.length} errors: ${brokenErrs.join("; ")}`);
if (bad || brokenErrs.length !== 2) process.exit(1);
console.log("ok - entry valid, negative control rejected");
