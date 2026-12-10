// Shared level rules for the chemical-risk table (docs/02 §4).
// Used by scripts/build-risk-table.mjs (Netlify build) and by the committed snapshot generator,
// so the bundled src/data/chemical-risk.json and a fresh build always apply identical rules.
// Owner: nutrition-data-scientist. Plain language only; no medical claims.

export const OFF_TAXONOMY_URL = "https://static.openfoodfacts.org/data/taxonomies/additives.json";

export const REASONS = {
  high: "EFSA found that some groups of people may take in more than the acceptable daily intake (ADI).",
  moderate_efsa: "EFSA found a moderate chance that some people take in more than the acceptable daily intake (ADI).",
  moderate_anses: "Flagged by the French food agency ANSES as an additive of interest for further study.",
  low: "Evaluated by EFSA; typical intake was not found to exceed the acceptable daily intake (ADI).",
  unknown: "Not assessed in our data source. This does not mean it is risk-free or harmful.",
};

/** Read a language-keyed taxonomy property (`{ en: "..." }`) as a plain string. */
export function prop(raw, key) {
  const v = raw && raw[key];
  if (v == null) return undefined;
  if (typeof v === "string") return v.trim() || undefined;
  if (typeof v === "object") {
    const s = v.en ?? Object.values(v)[0];
    return typeof s === "string" && s.trim() ? s.trim() : undefined;
  }
  return undefined;
}

/**
 * Level for one OFF taxonomy entry. Highest matching rule wins:
 * en:high → high; en:moderate or ANSES "yes" → moderate; en:no → low; otherwise unknown.
 * ("extreme" only ever comes from the curated override file.)
 */
export function levelFromTaxonomy(raw) {
  const risk = (prop(raw, "efsa_evaluation_overexposure_risk") || "").toLowerCase();
  const anses = (prop(raw, "anses_additives_of_interest") || "").toLowerCase();
  if (risk === "en:high") return { level: "high", reason: REASONS.high };
  if (risk === "en:moderate") return { level: "moderate", reason: REASONS.moderate_efsa };
  if (anses === "yes") return { level: "moderate", reason: REASONS.moderate_anses };
  if (risk === "en:no") return { level: "low", reason: REASONS.low };
  return { level: "unknown", reason: REASONS.unknown };
}

/** Turn one raw taxonomy entry into a ChemicalRiskEntry (or null when it has no name). */
export function entryFromTaxonomy(tag, raw) {
  const name = prop(raw, "name");
  if (!name) return null;
  const { level, reason } = levelFromTaxonomy(raw);
  const entry = { tag, name, level, reason };
  const classes = prop(raw, "additives_classes");
  if (classes) entry.classes = classes.split(",").map((c) => c.trim()).filter(Boolean);
  const url = prop(raw, "efsa_evaluation_url");
  const secure = url && url.replace(/^http:\/\/dx\.doi\.org\//, "https://doi.org/").replace(/^http:\/\/www\.efsa\.europa\.eu/, "https://www.efsa.europa.eu");
  if (secure && /^https:\/\//.test(secure)) entry.sourceUrl = secure;
  return entry;
}

/** Fields every "extreme" override must carry (docs/06 data-integrity check). */
export const CITATION_FIELDS = ["regulator", "document", "date", "url"];

export function hasFullCitation(c) {
  return !!c && CITATION_FIELDS.every((k) => typeof c[k] === "string" && c[k].trim().length > 0) &&
    /^https:\/\//.test(c.url) && /^\d{4}-\d{2}-\d{2}$/.test(c.date);
}

/** Throws when an override file breaks the evidence rules. */
export function validateOverrides(overrides) {
  const problems = [];
  for (const [tag, o] of Object.entries(overrides.entries || {})) {
    if (!/^en:e\d+[a-z]?$/.test(tag)) problems.push(`${tag}: tag must look like en:e123`);
    if (o.level === "extreme" && !hasFullCitation(o.citation)) problems.push(`${tag}: extreme entry needs a full citation`);
    if (o.level && !["extreme", "high", "moderate", "low", "unknown"].includes(o.level)) problems.push(`${tag}: bad level ${o.level}`);
    if (o.level && !o.reason) problems.push(`${tag}: level override needs a reason`);
  }
  if (problems.length) throw new Error("Invalid chemical overrides:\n" + problems.join("\n"));
}

/**
 * Build a ChemicalRiskTable from a raw taxonomy object ({ "en:e250": {...}, ... }) plus overrides.
 * Overrides win field by field; an override with only `context` keeps the taxonomy level.
 */
export function buildTable(taxonomy, overrides, { generatedAt = new Date().toISOString(), source } = {}) {
  validateOverrides(overrides);
  const entries = {};
  for (const tag of Object.keys(taxonomy).sort(compareTags)) {
    if (!/^en:e\d/.test(tag)) continue; // keep E-number additives only
    const e = entryFromTaxonomy(tag, taxonomy[tag]);
    if (e) entries[tag] = e;
  }
  for (const [tag, o] of Object.entries(overrides.entries || {})) {
    const base = entries[tag] || { tag, name: o.name || tag.replace(/^en:/, "").toUpperCase(), level: "unknown", reason: REASONS.unknown };
    const merged = { ...base };
    if (o.name) merged.name = o.name;
    if (o.level) { merged.level = o.level; merged.reason = o.reason; }
    if (o.citation) merged.citation = { ...o.citation };
    if (o.context) merged.context = o.context;
    if (o.contextSource?.url) merged.contextUrl = o.contextSource.url;
    if (o.level === "extreme" && o.citation) merged.sourceUrl = o.citation.url;
    entries[tag] = merged;
  }
  const sorted = {};
  for (const tag of Object.keys(entries).sort(compareTags)) sorted[tag] = entries[tag];
  return {
    generatedAt,
    source: source || `Open Food Facts additives taxonomy (${OFF_TAXONOMY_URL}) + curated overrides (src/data/chemical-overrides.json)`,
    entries: sorted,
  };
}

/** en:e100 < en:e150a < en:e1400 (numeric, then suffix). */
export function compareTags(a, b) {
  const pa = /^en:e(\d+)(.*)$/.exec(a), pb = /^en:e(\d+)(.*)$/.exec(b);
  if (!pa || !pb) return a < b ? -1 : a > b ? 1 : 0;
  return Number(pa[1]) - Number(pb[1]) || (pa[2] < pb[2] ? -1 : pa[2] > pb[2] ? 1 : 0);
}

/** Compact, diff-friendly JSON: one entry per line. */
export function serializeTable(table) {
  const lines = Object.entries(table.entries).map(([tag, e]) => `    ${JSON.stringify(tag)}: ${JSON.stringify(e)}`);
  return `{\n  "generatedAt": ${JSON.stringify(table.generatedAt)},\n  "source": ${JSON.stringify(table.source)},\n  "entries": {\n${lines.join(",\n")}\n  }\n}\n`;
}

export function countByLevel(table) {
  const counts = { extreme: 0, high: 0, moderate: 0, low: 0, unknown: 0 };
  for (const e of Object.values(table.entries)) counts[e.level]++;
  return counts;
}
