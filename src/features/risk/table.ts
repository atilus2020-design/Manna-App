// Lazy loader for the additive risk table (80 KB JSON stays out of the main bundle).
import { useEffect, useState } from "preact/hooks";
import type { ChemicalRiskTable } from "../../types";

let cached: ChemicalRiskTable | null = null;
let pending: Promise<ChemicalRiskTable> | null = null;

export function loadRiskTable(): Promise<ChemicalRiskTable> {
  if (cached) return Promise.resolve(cached);
  pending ??= import("../../data/chemical-risk.json").then((m) => (cached = (m.default ?? m) as unknown as ChemicalRiskTable));
  return pending;
}

export function useRiskTable(): ChemicalRiskTable | null {
  const [t, setT] = useState<ChemicalRiskTable | null>(cached);
  useEffect(() => {
    if (!t) void loadRiskTable().then(setT).catch(() => {});
  }, [t]);
  return t;
}
