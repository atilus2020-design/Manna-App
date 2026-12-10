import { useEffect, useState } from "preact/hooks";
import { IconCompare, IconX } from "../../components/icons";
import { ManualEntry } from "../../components/ManualEntry";
import { Modal } from "../../components/Modal";
import { Attribution, RiskBadge, Skeleton, StateMessage, VerdictCompact, ViewHeading } from "../../components/parts";
import { TEXT, productName } from "../../lib/copy";
import { getProduct } from "../../lib/off-client";
import { isWaitingForOff, subscribeWaiting } from "../../lib/rate-limiter";
import { TAB_PATH, linkClick, navigate, productPath } from "../../lib/router";
import { additiveFindings, allergyVerdict, maxRisk, mannaScore, nutrientRows, nutritionBasis } from "../../lib/scoring";
import { MAX_COMPARE, addCompare, removeCompare, useStore } from "../../lib/store";
import type { OffProduct } from "../../types";
import { useRiskTable } from "../risk/table";

type Col = { kind: "loading" } | { kind: "ok"; product: OffProduct } | { kind: "error" };

/** Nutri-Score letter + words. */
const nutriText = (p: OffProduct) => {
  const g = (p.nutriscore_grade ?? "").toLowerCase();
  return g.length === 1 && "abcde".includes(g) ? `${g.toUpperCase()}, ${TEXT.nutrition.nutriLabel[g]}` : TEXT.nutrition.nutriNA;
};
const round = (n: number) => Math.round(n * 10) / 10;

export function CompareView() {
  const { compare, history, profile } = useStore();
  const table = useRiskTable();
  const [cols, setCols] = useState<Record<string, Col>>({});
  const [picker, setPicker] = useState(false);
  const [waiting, setWaiting] = useState(isWaitingForOff());
  useEffect(() => subscribeWaiting(setWaiting), []);

  const load = (code: string) => {
    setCols((c) => ({ ...c, [code]: { kind: "loading" } }));
    getProduct(code)
      .then((r) => setCols((c) => ({ ...c, [code]: r.status === "found" ? { kind: "ok", product: r.product } : { kind: "error" } })))
      .catch(() => setCols((c) => ({ ...c, [code]: { kind: "error" } })));
  };
  useEffect(() => {
    for (const code of compare) if (!cols[code]) load(code);
  }, [compare.join(",")]);

  const nameOf = (code: string) => {
    const c = cols[code];
    if (c?.kind === "ok") return productName(c.product);
    const h = history.find((x) => x.code === code);
    return h?.name || code;
  };

  const products: OffProduct[] = compare.map((code) => {
    const c = cols[code];
    return c?.kind === "ok" ? c.product : { code };
  });
  const rows = nutrientRows(products);
  const scores = compare.map((code) => (cols[code]?.kind === "ok" && table ? mannaScore((cols[code] as { product: OffProduct }).product, table).score : null));
  const knownScores = scores.filter((s): s is number => s !== null);
  const bestScore = knownScores.length >= 2 && Math.min(...knownScores) !== Math.max(...knownScores) ? Math.max(...knownScores) : null;
  const bases = new Set(compare.flatMap((code) => (cols[code]?.kind === "ok" ? [nutritionBasis((cols[code] as { product: OffProduct }).product)] : [])));
  const mixed = bases.size > 1;

  const full = compare.length >= MAX_COMPARE;
  const addBtn = (
    <div class="stack-sm">
      <button type="button" class="btn btn-primary" aria-disabled={full ? "true" : undefined} onClick={() => !full && setPicker(true)} aria-haspopup="dialog">
        {TEXT.compare.addProduct}
      </button>
      {full ? <p class="text-sm">{TEXT.compare.full}</p> : null}
    </div>
  );

  return (
    <div class="stack-lg">
      <ViewHeading title={TEXT.compare.h1} />
      {compare.length === 0 ? (
        <StateMessage
          icon={<IconCompare />}
          heading={TEXT.compare.emptyH}
          body={TEXT.compare.emptyBody}
          actions={
            <>
              <button type="button" class="btn btn-primary btn-block" onClick={() => setPicker(true)} aria-haspopup="dialog">{TEXT.compare.addProduct}</button>
              <button type="button" class="btn btn-secondary btn-block" onClick={() => navigate(TAB_PATH.scan)}>{TEXT.compare.scanProduct}</button>
            </>
          }
        />
      ) : (
        <>
          <ul class="row list-plain" aria-label={TEXT.compare.tray}>
            {compare.map((code) => (
              <li key={code} class="chip" style={{ paddingInlineEnd: "0.25rem" }}>
                <span>{nameOf(code)}</span>
                <button type="button" class="btn btn-plain" style={{ minHeight: "2.5rem", minWidth: "2.5rem", padding: 0 }} aria-label={TEXT.compare.removeFrom(nameOf(code))} onClick={() => removeCompare(code)}>
                  <IconX />
                </button>
              </li>
            ))}
          </ul>
          {addBtn}
          {waiting ? <p role="status" class="text-secondary">{TEXT.compare.waiting}</p> : null}
          {mixed ? <p role="note" class="text-sm"><strong>{TEXT.compare.mixed}</strong></p> : null}
          {compare.length === 1 ? <p class="card">{TEXT.compare.oneH}</p> : null}
          <div class="table-scroll" role="region" tabIndex={0} aria-label={TEXT.compare.scrollLabel}>
            <table class="table">
              <caption>{TEXT.compare.captionFor(compare.length)}</caption>
              <thead>
                <tr>
                  <td />
                  {compare.map((code) => {
                    const c = cols[code];
                    return (
                      <th key={code} scope="col">
                        {c?.kind === "ok" ? (
                          <a href={productPath(code)} onClick={linkClick(productPath(code))}>{productName(c.product)}</a>
                        ) : c?.kind === "error" ? (
                          <span class="stack-sm">
                            <span>{code}</span>
                            <span>{TEXT.compare.columnError}</span>
                            <button type="button" class="btn btn-secondary" onClick={() => load(code)}>{TEXT.tryAgain}</button>
                          </span>
                        ) : (
                          <span><span class="visually-hidden">{TEXT.compare.loading} {code}</span><Skeleton h="1.5rem" /></span>
                        )}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                <Row label={TEXT.compare.rows.verdict} cells={compare.map((code) => (cols[code]?.kind === "ok" ? <VerdictCompact verdict={allergyVerdict((cols[code] as { product: OffProduct }).product, profile)} /> : "–"))} />
                <Row label={TEXT.compare.rows.score} better={scores.map((s) => bestScore !== null && s === bestScore)} tag={TEXT.compare.highest} cells={scores.map((s, i) => (cols[compare[i]]?.kind === "ok" ? (s === null ? TEXT.score.missing : `${s} / 100`) : "–"))} numeric />
                <Row label={TEXT.compare.rows.nutri} cells={compare.map((code) => (cols[code]?.kind === "ok" ? nutriText((cols[code] as { product: OffProduct }).product) : "–"))} />
                <Row label={TEXT.compare.rows.nova} cells={compare.map((code) => { const p = cols[code]?.kind === "ok" ? (cols[code] as { product: OffProduct }).product : null; return p ? (Number(p.nova_group) ? TEXT.nutrition.nova(Number(p.nova_group)) : "–") : "–"; })} />
                <Row label={TEXT.compare.rows.additives} cells={compare.map((code) => { const p = cols[code]?.kind === "ok" ? (cols[code] as { product: OffProduct }).product : null; return p && table ? <RiskBadge level={maxRisk(additiveFindings(p, table), p)} /> : "–"; })} />
                <Row label={TEXT.compare.rows.basis} cells={compare.map((code) => (cols[code]?.kind === "ok" ? (nutritionBasis((cols[code] as { product: OffProduct }).product) === "100ml" ? TEXT.nutrition.per100ml : TEXT.nutrition.per100g) : "–"))} />
                {rows.map((r) => (
                  <Row
                    key={r.key}
                    label={`${r.label} (${r.unit})`}
                    better={r.values.map((_, i) => r.better.includes(i))}
                    tag={r.lowerIsBetter ? TEXT.compare.lowest : TEXT.compare.highest}
                    numeric
                    cells={r.values.map((v) => (v === null ? "–" : String(round(v))))}
                  />
                ))}
              </tbody>
            </table>
          </div>
          <p class="text-sm text-secondary">{TEXT.compare.note}</p>
        </>
      )}
      <Attribution />
      <Picker open={picker} onClose={() => setPicker(false)} />
    </div>
  );
}

function Row({ label, cells, better, tag, numeric }: { label: string; cells: preact.ComponentChildren[]; better?: boolean[]; tag?: string; numeric?: boolean }) {
  return (
    <tr>
      <th scope="row">
        {label}
        {better ? <span class="visually-hidden"> {TEXT.compare.betterNote}</span> : null}
      </th>
      {cells.map((c, i) => {
        const b = better?.[i];
        return (
          <td key={i} class={`${numeric ? "numeric" : ""}${b ? " is-better" : ""}`}>
            {c}
            {b ? <span class="better-tag">{tag}</span> : null}
          </td>
        );
      })}
    </tr>
  );
}

function Picker({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { history, compare } = useStore();
  return (
    <Modal open={open} onClose={onClose} title={TEXT.compare.pickerTitle}>
      <section class="stack-sm" aria-labelledby="pick-h">
        <h3 id="pick-h" class="h3">{TEXT.compare.fromHistory}</h3>
        {history.length === 0 ? <p>{TEXT.compare.noHistory}</p> : (
          <ul class="list-grouped">
            {history.slice(0, 20).map((h) => {
              const name = productName({ product_name: h.name });
              const on = compare.includes(h.code);
              return (
                <li key={h.code}>
                  <button type="button" class="list-row" disabled={on} onClick={() => { addCompare(h.code); if (compare.length + 1 >= MAX_COMPARE) onClose(); }} aria-label={on ? `${name}, ${TEXT.compare.inCompare}` : TEXT.compare.add(name)}>
                    {name}{on ? ` · ${TEXT.compare.inCompare}` : ""}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <ManualEntry id="compare-barcode" label={TEXT.compare.orBarcode} submitLabel={TEXT.compare.addProduct} onSubmit={(code) => { addCompare(code); onClose(); }} />
      <button type="button" class="btn btn-secondary" onClick={() => { onClose(); navigate(TAB_PATH.scan); }}>{TEXT.compare.scanProduct}</button>
    </Modal>
  );
}
