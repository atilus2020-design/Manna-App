import { useState } from "preact/hooks";
import { IconAlertDiamond, IconAlertTriangle, IconCheckCircle, IconChevronRight, IconInfo } from "../../components/icons";
import { Modal } from "../../components/Modal";
import { ExternalLink, RiskBadge } from "../../components/parts";
import { NOVA_LABEL, TEXT, additiveName, formatDate } from "../../lib/copy";
import { additiveFindings, maxRisk, mannaScore, nutrientRows, nutritionBasis, riskCounts } from "../../lib/scoring";
import type { AdditiveFinding, ChemicalRiskTable, OffProduct, RiskLevel } from "../../types";

// ---- Score ---------------------------------------------------------------
export function ScoreCard({ product, table, contains }: { product: OffProduct; table: ChemicalRiskTable; contains: boolean }) {
  const [open, setOpen] = useState(false);
  const s = mannaScore(product, table);
  const S = TEXT.score;
  const entries = (["nutrition", "processing", "chemicals"] as const).filter((k) => s.parts[k] !== undefined);
  const missing = (["nutrition", "processing", "chemicals"] as const).filter((k) => s.parts[k] === undefined).map((k) => S.parts[k]);
  return (
    <section class="card stack" aria-labelledby="score-h">
      <h2 id="score-h" class="h2">{S.heading}</h2>
      {s.score === null ? (
        <p>{S.missing}</p>
      ) : (
        <>
          <p class="row" style={{ alignItems: "baseline" }}>
            <span class="score-value numeric" aria-label={S.valueA11y(s.score)}>{s.score}</span>
            <span class="text-secondary" aria-hidden="true">/ 100</span>
          </p>
          <p class="text-sm">{entries.map((k) => `${S.parts[k]} ${s.parts[k]}`).join(" · ")}</p>
          <ul class="stack-sm list-plain" aria-label="Score parts">
            {entries.map((k) => (
              <li key={k} class="stack-sm" style={{ "--stack-gap": "2px" }}>
                <span class="text-sm">{S.parts[k]}: {s.parts[k]}</span>
                <div class="meter" aria-hidden="true" style={{ "--value": `${s.parts[k]}%` }}><span /></div>
              </li>
            ))}
          </ul>
          {missing.length ? <p class="text-sm text-secondary">{S.partial(entries.length, missing.join(" and "))}</p> : null}
        </>
      )}
      {contains ? <p class="text-sm" role="note">{S.containsNote}</p> : null}
      <button type="button" class="btn btn-plain" onClick={() => setOpen(true)}>{S.link}</button>
      <Modal open={open} onClose={() => setOpen(false)} title={S.sheetTitle}>
        <p>{S.sheetBody}</p>
      </Modal>
    </section>
  );
}

// ---- Nutrition -----------------------------------------------------------
const LEVEL_ICON = { low: IconCheckCircle, moderate: IconAlertDiamond, high: IconAlertTriangle } as const;

export function NutritionCard({ product }: { product: OffProduct }) {
  const N = TEXT.nutrition;
  const grade = (product.nutriscore_grade ?? "").toLowerCase();
  const hasGrade = "abcde".includes(grade) && grade.length === 1;
  const nova = Number(product.nova_group);
  const levels = Object.entries(product.nutrient_levels ?? {}).filter(([k]) => k in N.nutrients);
  const rows = nutrientRows([product]).filter((r) => r.values[0] !== null);
  const basis = nutritionBasis(product) === "100ml" ? N.per100ml : N.per100g;
  const empty = !hasGrade && !(nova >= 1 && nova <= 4) && !levels.length && !rows.length;
  return (
    <section class="card stack" aria-labelledby="nutrition-h">
      <h2 id="nutrition-h" class="h2">{N.heading}</h2>
      {empty ? <p>{N.missing}</p> : (
        <>
          <p>
            <strong>{hasGrade ? N.nutri(grade, N.nutriLabel[grade]) : N.nutriNA}</strong>
            {nova >= 1 && nova <= 4 ? <> · <span>{N.nova(nova)}</span></> : null}
          </p>
          {nova === 4 ? <p class="text-sm text-secondary">{N.ultra}</p> : null}
          {levels.length ? (
            <ul class="stack-sm list-plain" aria-label="Nutrient levels">
              {levels.map(([k, v]) => {
                const I = LEVEL_ICON[v as keyof typeof LEVEL_ICON] ?? IconInfo;
                return (
                  <li key={k} class="row-nowrap" style={{ gap: "0.5rem", alignItems: "center" }}>
                    <I />
                    <span>{N.nutrients[k]}: <strong>{N.level[v as string]}</strong></span>
                  </li>
                );
              })}
            </ul>
          ) : null}
          {rows.length ? (
            <details>
              <summary>{N.detail(basis)}</summary>
              <div class="table-scroll" role="region" tabIndex={0} aria-label={`${basis} nutrition values`}>
                <table class="table">
                  <caption>{basis}</caption>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.key}>
                        <th scope="row">{r.label}</th>
                        <td class="numeric">{round(r.values[0] as number)} {r.unit}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          ) : null}
        </>
      )}
    </section>
  );
}
const round = (n: number) => Math.round(n * 10) / 10;

// ---- Additives -----------------------------------------------------------
export function AdditiveList({ product, table }: { product: OffProduct; table: ChemicalRiskTable }) {
  const A = TEXT.additives;
  const [sel, setSel] = useState<AdditiveFinding | null>(null);
  const findings = additiveFindings(product, table);
  const counts = riskCounts(findings);
  const parts = (["extreme", "high", "moderate", "unknown", "low"] as RiskLevel[]).filter((l) => counts[l] > 0).map((l) => `${counts[l]} ${A.levelNames[l]}`);
  return (
    <section class="card stack" aria-labelledby="additives-h">
      <h2 id="additives-h" class="h2">{A.heading}</h2>
      {findings.length === 0 ? (
        <>
          <p>{A.none}</p>
          <p class="text-sm text-secondary">{A.noneNote}</p>
        </>
      ) : (
        <>
          <p class="row" style={{ alignItems: "center" }}>
            <span>{A.highest}</span> <RiskBadge level={maxRisk(findings, product)} />
          </p>
          <p class="text-sm">{A.found(findings.length)} · {parts.join(" · ")}</p>
          <ul class="list-grouped">
            {findings.map((f) => (
              <li key={f.tag}>
                <button type="button" class="list-row" onClick={() => setSel(f)} aria-haspopup="dialog">
                  <span class="grow">{additiveName(f.entry.name)}</span>
                  <RiskBadge level={f.entry.level} />
                  <IconChevronRight class="chevron" />
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      <AdditiveSheet finding={sel} table={table} onClose={() => setSel(null)} />
    </section>
  );
}

function AdditiveSheet({ finding, table, onClose }: { finding: AdditiveFinding | null; table: ChemicalRiskTable; onClose: () => void }) {
  const A = TEXT.additives;
  const e = finding?.entry;
  return (
    <Modal open={!!finding} onClose={onClose} title={e ? additiveName(e.name) : ""}>
      {e ? (
        <>
          <div class="stack-sm">
            <p><RiskBadge level={e.level} /></p>
            <p>{A.meaning[e.level]}</p>
          </div>
          <div class="stack-sm">
            <h3 class="h3">{A.why}</h3>
            <p>{e.reason}</p>
          </div>
          {e.citation && e.level === "extreme" ? (
            <p class="text-sm">{A.source(e.citation.regulator, e.citation.document, e.citation.date)}</p>
          ) : null}
          {e.context ? (
            <div class="stack-sm">
              <h3 class="h3">{A.context}</h3>
              <p>{e.context}</p>
              {e.contextUrl ? <p><ExternalLink href={e.contextUrl}>{A.read}</ExternalLink></p> : null}
            </div>
          ) : null}
          {e.sourceUrl ? <p><ExternalLink href={e.sourceUrl}>{A.read}</ExternalLink></p> : e.citation?.url ? <p><ExternalLink href={e.citation.url}>{A.read}</ExternalLink></p> : null}
          <p class="text-sm text-secondary">{A.asOf(formatDate(table.generatedAt))}</p>
          <p class="text-sm text-secondary">{TEXT.notMedicalFull}</p>
        </>
      ) : null}
    </Modal>
  );
}
