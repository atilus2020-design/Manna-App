import type { ChemicalRiskEntry, ChemicalRiskTable, Citation, RiskLevel } from "../src/types";

export interface OverrideEntry {
  name?: string;
  level?: RiskLevel;
  reason?: string;
  citation?: Citation;
  context?: string;
  contextSource?: Citation;
}
export interface OverrideFile { note?: string; entries: Record<string, OverrideEntry> }
export type RawTaxonomy = Record<string, Record<string, unknown>>;

export const OFF_TAXONOMY_URL: string;
export const REASONS: Record<"high" | "moderate_efsa" | "moderate_anses" | "low" | "unknown", string>;
export const CITATION_FIELDS: string[];
export function prop(raw: unknown, key: string): string | undefined;
export function levelFromTaxonomy(raw: unknown): { level: RiskLevel; reason: string };
export function entryFromTaxonomy(tag: string, raw: unknown): ChemicalRiskEntry | null;
export function hasFullCitation(c: unknown): boolean;
export function validateOverrides(overrides: OverrideFile): void;
export function buildTable(taxonomy: RawTaxonomy, overrides: OverrideFile, opts?: { generatedAt?: string; source?: string }): ChemicalRiskTable;
export function compareTags(a: string, b: string): number;
export function serializeTable(table: ChemicalRiskTable): string;
export function countByLevel(table: ChemicalRiskTable): Record<RiskLevel, number>;
