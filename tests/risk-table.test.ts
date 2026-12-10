import { describe, it, expect } from "vitest";
import riskTableJson from "../src/data/chemical-risk.json";
import overridesJson from "../src/data/chemical-overrides.json";
import type { ChemicalRiskTable } from "../src/types";
import {
  levelFromTaxonomy, entryFromTaxonomy, buildTable, validateOverrides, hasFullCitation,
  compareTags, serializeTable, countByLevel, REASONS, type OverrideFile,
} from "../scripts/risk-rules.mjs";

const table = riskTableJson as unknown as ChemicalRiskTable;
const overrides = overridesJson as unknown as OverrideFile;
const en = (v: string) => ({ en: v });

describe("level rules (docs/02 §4)", () => {
  it("efsa en:high → high, even when ANSES also flags it", () => {
    expect(levelFromTaxonomy({ efsa_evaluation_overexposure_risk: en("en:high"), anses_additives_of_interest: en("yes") }).level).toBe("high");
  });
  it("efsa en:moderate → moderate", () => {
    expect(levelFromTaxonomy({ efsa_evaluation_overexposure_risk: en("en:moderate") }).level).toBe("moderate");
  });
  it("ANSES additive of interest → moderate, and beats en:no", () => {
    expect(levelFromTaxonomy({ anses_additives_of_interest: en("yes") }).level).toBe("moderate");
    const r = levelFromTaxonomy({ efsa_evaluation_overexposure_risk: en("en:no"), anses_additives_of_interest: en("yes") });
    expect(r.level).toBe("moderate");
    expect(r.reason).toBe(REASONS.moderate_anses);
  });
  it("efsa en:no → low", () => {
    expect(levelFromTaxonomy({ efsa_evaluation_overexposure_risk: en("en:no") }).level).toBe("low");
  });
  it("no evaluation data → unknown, worded as not assessed and never 'safe'", () => {
    const r = levelFromTaxonomy({ name: en("E330 - Citric acid") });
    expect(r.level).toBe("unknown");
    expect(r.reason.toLowerCase()).toContain("not assessed");
    expect(r.reason.toLowerCase()).not.toMatch(/\bsafe\b/);
  });
  it("entryFromTaxonomy keeps name, classes and an http(s) EFSA URL only", () => {
    const e = entryFromTaxonomy("en:e250", {
      name: en("E250 - Sodium nitrite"), additives_classes: en("en:preservative, en:antioxidant"),
      efsa_evaluation_overexposure_risk: en("en:high"), efsa_evaluation_url: en("https://example.org/x"),
    })!;
    expect(e).toMatchObject({ tag: "en:e250", name: "E250 - Sodium nitrite", level: "high", classes: ["en:preservative", "en:antioxidant"], sourceUrl: "https://example.org/x" });
    expect(entryFromTaxonomy("en:e172", { name: en("E172"), efsa_evaluation_url: en("") })!.sourceUrl).toBeUndefined();
    expect(entryFromTaxonomy("en:e999", {})).toBeNull();
  });
});

describe("buildTable merges overrides (overrides win)", () => {
  const tax = {
    "en:e171": { name: en("E171 - Titanium dioxide"), anses_additives_of_interest: en("yes"), efsa_evaluation_url: en("https://efsa.example/171") },
    "en:e951": { name: en("E951 - Aspartame"), efsa_evaluation_overexposure_risk: en("en:no") },
    "en:e1520": { name: en("E1520 - Propylene glycol") },
    "en:e150a": { name: en("E150a") },
    "en:e100": { name: en("E100") },
    "fr:something": { name: en("not an additive") },
  };
  const built = buildTable(tax, overrides, { generatedAt: "2026-01-01T00:00:00.000Z" });

  it("applies extreme overrides with citation and source link", () => {
    expect(built.entries["en:e171"].level).toBe("extreme");
    expect(built.entries["en:e171"].sourceUrl).toBe(built.entries["en:e171"].citation!.url);
  });
  it("context-only overrides keep the taxonomy level", () => {
    expect(built.entries["en:e951"].level).toBe("low");
    expect(built.entries["en:e951"].context).toMatch(/IARC/);
  });
  it("adds override tags missing from the taxonomy", () => {
    expect(built.entries["en:e443"].level).toBe("extreme");
  });
  it("drops non E-number tags, sorts numerically and records generatedAt/source", () => {
    expect(built.entries["fr:something"]).toBeUndefined();
    expect(Object.keys(built.entries).slice(0, 3)).toEqual(["en:e100", "en:e127", "en:e150a"]);
    expect(built.generatedAt).toBe("2026-01-01T00:00:00.000Z");
    expect(built.source).toMatch(/Open Food Facts/);
  });
  it("serializes to valid JSON that round-trips", () => {
    expect(JSON.parse(serializeTable(built))).toEqual(built);
  });
  it("compareTags orders by number then suffix", () => {
    expect(["en:e1400", "en:e150b", "en:e150a", "en:e14"].sort(compareTags)).toEqual(["en:e14", "en:e150a", "en:e150b", "en:e1400"]);
  });
});

describe("override validation (docs/06 data integrity)", () => {
  it("rejects an extreme entry without a full citation", () => {
    expect(() => validateOverrides({ entries: { "en:e999": { level: "extreme", reason: "x", citation: { regulator: "FDA", document: "", date: "2025-01-01", url: "https://x" } } } })).toThrow();
    expect(() => validateOverrides({ entries: { "en:e999": { level: "extreme", reason: "x" } } })).toThrow();
  });
  it("rejects non-https URLs and non-ISO dates", () => {
    expect(hasFullCitation({ regulator: "a", document: "b", date: "Jan 2025", url: "https://x" })).toBe(false);
    expect(hasFullCitation({ regulator: "a", document: "b", date: "2025-01-15", url: "http://x" })).toBe(false);
  });
  it("the committed override file is valid", () => {
    expect(() => validateOverrides(overrides)).not.toThrow();
  });
});

describe("committed snapshot src/data/chemical-risk.json", () => {
  it("is non-empty and records generatedAt and source", () => {
    expect(Object.keys(table.entries).length).toBeGreaterThan(100);
    expect(Number.isNaN(Date.parse(table.generatedAt))).toBe(false);
    expect(table.source).toMatch(/openfoodfacts/i);
  });
  it("E250 sodium nitrite is High with a source link", () => {
    const e = table.entries["en:e250"];
    expect(e.level).toBe("high");
    expect(e.sourceUrl).toMatch(/^https?:\/\//);
  });
  it("E951 aspartame is Low with the IARC context line", () => {
    const e = table.entries["en:e951"];
    expect(e.level).toBe("low");
    expect(e.context).toMatch(/IARC/);
    expect(e.context).toMatch(/2B/);
  });
  it("every Extremely high entry has regulator, document, date and url", () => {
    const extremes = Object.values(table.entries).filter((e) => e.level === "extreme");
    expect(extremes.length).toBeGreaterThan(0);
    for (const e of extremes) expect(hasFullCitation(e.citation), e.tag).toBe(true);
  });
  it("every override entry with level extreme is extreme in the snapshot (overrides win)", () => {
    for (const [tag, o] of Object.entries(overrides.entries)) {
      if (o.level) expect(table.entries[tag]?.level, tag).toBe(o.level);
    }
  });
  it("every entry is well formed and no reason or context uses the word 'safe'", () => {
    for (const [tag, e] of Object.entries(table.entries)) {
      expect(e.tag).toBe(tag);
      expect(["extreme", "high", "moderate", "low", "unknown"]).toContain(e.level);
      expect(e.name.length).toBeGreaterThan(0);
      expect(`${e.reason} ${e.context ?? ""}`).not.toMatch(/\bsafe\b/i);
    }
  });
  it("has entries at every taxonomy-derived level", () => {
    const c = countByLevel(table);
    for (const l of ["high", "moderate", "low", "unknown", "extreme"] as const) expect(c[l], l).toBeGreaterThan(0);
  });
});
