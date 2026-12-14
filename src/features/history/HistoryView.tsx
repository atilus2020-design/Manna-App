import { useEffect, useMemo, useState } from "preact/hooks";
import { IconCheck, IconHistory, IconPlus, IconChevronRight } from "../../components/icons";
import { ConfirmDialog } from "../../components/Modal";
import { ProductImage } from "../../components/Shell";
import { Attribution, StateMessage, VerdictCompact, ViewHeading } from "../../components/parts";
import { getCachedProduct } from "../../lib/cache";
import { TEXT, productName } from "../../lib/copy";
import { allergyVerdict } from "../../lib/scoring";
import { TAB_PATH, linkClick, navigate, productPath } from "../../lib/router";
import { MAX_COMPARE, clearHistory, productFromEntry, toggleCompare, useStore, type HistoryEntry } from "../../lib/store";

type VerdictFilter = "all" | "contains" | "none";
const FILTERS: { id: VerdictFilter; label: string }[] = [
  { id: "all", label: TEXT.history.filterAll },
  { id: "contains", label: TEXT.history.filterContains },
  { id: "none", label: TEXT.history.filterNone },
];

function dayLabel(ts: number): string {
  const d = new Date(ts);
  const today = new Date();
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((start(today) - start(d)) / 86_400_000);
  if (diff === 0) return TEXT.history.today;
  if (diff === 1) return TEXT.history.yesterday;
  return d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

export function HistoryView() {
  const { history, profile, compare } = useStore();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<VerdictFilter>("all");
  const [confirm, setConfirm] = useState(false);
  const [cached, setCached] = useState<Set<string>>(new Set());
  const [online, setOnline] = useState(() => navigator.onLine !== false);

  useEffect(() => {
    let alive = true;
    void Promise.all(history.map((h) => getCachedProduct(h.code).then((c) => (c ? h.code : null)))).then((codes) => alive && setCached(new Set(codes.filter(Boolean) as string[])));
    const up = () => setOnline(true), down = () => setOnline(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    return () => { alive = false; window.removeEventListener("online", up); window.removeEventListener("offline", down); };
  }, [history.length]);

  const hasProfile = profile.allergens.length > 0;
  const activeFilter: VerdictFilter = hasProfile ? filter : "all";

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return history.filter((h) => {
      if (s && !`${h.name} ${h.brand ?? ""} ${h.code}`.toLowerCase().includes(s)) return false;
      if (activeFilter === "all") return true;
      const kind = allergyVerdict(productFromEntry(h), profile).kind;
      return activeFilter === "contains" ? kind === "contains" || kind === "may_contain" : kind === "none_listed";
    });
  }, [history, q, activeFilter, profile]);

  const groups: { label: string; items: HistoryEntry[] }[] = [];
  for (const h of filtered) {
    const label = dayLabel(h.at);
    const g = groups[groups.length - 1];
    if (g && g.label === label) g.items.push(h);
    else groups.push({ label, items: [h] });
  }

  return (
    <div class="stack-lg">
      <ViewHeading title={TEXT.history.h1} />
      {history.length === 0 ? (
        <StateMessage
          icon={<IconHistory />}
          heading={TEXT.history.emptyH}
          body={TEXT.history.emptyBody}
          actions={<button type="button" class="btn btn-primary btn-block" onClick={() => navigate(TAB_PATH.scan)}>{TEXT.history.scanProduct}</button>}
        />
      ) : (
        <>
          <div class="field">
            <label for="hist-q">{TEXT.history.search}</label>
            <input id="hist-q" class="input" type="search" value={q} autoComplete="off" onInput={(e) => setQ((e.target as HTMLInputElement).value)} />
          </div>
          {hasProfile ? (
            <div role="group" aria-label={TEXT.history.filterLabel} class="row-nowrap" style={{ flexWrap: "wrap", gap: "0.5rem" }}>
              {FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  class="btn btn-secondary"
                  style={{ minHeight: "2.75rem", minWidth: "2.75rem" }}
                  aria-pressed={activeFilter === f.id}
                  onClick={() => setFilter(f.id)}
                >
                  {f.label}
                </button>
              ))}
            </div>
          ) : null}
          {filtered.length === 0 ? (
            <StateMessage
              icon={<IconHistory />}
              heading={q.trim() ? TEXT.history.noMatchH(q) : TEXT.history.noMatchFilterH}
              actions={
                activeFilter !== "all" ? (
                  <button type="button" class="btn btn-secondary btn-block" onClick={() => { setFilter("all"); setQ(""); }}>{TEXT.history.showAll}</button>
                ) : (
                  <button type="button" class="btn btn-secondary btn-block" onClick={() => setQ("")}>{TEXT.history.clearSearch}</button>
                )
              }
            />
          ) : (
            groups.map((g) => (
              <section key={g.label} class="stack-sm" aria-label={g.label}>
                <h2 class="h3">{g.label}</h2>
                <ul class="list-grouped">
                  {g.items.map((h) => {
                    const name = productName({ product_name: h.name });
                    const on = compare.includes(h.code);
                    const full = compare.length >= MAX_COMPARE && !on;
                    const isCached = cached.has(h.code);
                    return (
                      <li key={h.code} class="row-nowrap" style={{ alignItems: "center", paddingInlineEnd: "0.5rem" }}>
                        <a class="list-row grow" style={{ minWidth: 0 }} href={productPath(h.code)} onClick={linkClick(productPath(h.code))}>
                          <ProductImage src={h.image} />
                          <span class="stack-sm grow" style={{ minWidth: 0 }}>
                            <strong>{name}</strong>
                            {h.brand ? <span class="text-sm text-secondary">{h.brand}</span> : null}
                            <VerdictCompact verdict={allergyVerdict(productFromEntry(h), profile)} />
                            <span class="text-xs text-secondary">{isCached ? TEXT.history.saved : !online ? TEXT.history.needsConnection : ""}</span>
                          </span>
                          <IconChevronRight class="chevron" />
                        </a>
                        <button
                          type="button"
                          class="btn btn-secondary"
                          style={{ minWidth: "2.75rem", padding: "0 0.5rem" }}
                          aria-pressed={on}
                          aria-disabled={full ? "true" : undefined}
                          aria-label={on ? TEXT.result.removeCompare(name) : TEXT.result.addCompare(name)}
                          title={full ? TEXT.compare.full : undefined}
                          onClick={() => !full && toggleCompare(h.code)}
                        >
                          {on ? <IconCheck /> : <IconPlus />}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))
          )}
          <button type="button" class="btn btn-danger btn-block" onClick={() => setConfirm(true)}>{TEXT.history.clear}</button>
        </>
      )}
      <Attribution />
      <ConfirmDialog open={confirm} title={TEXT.history.clearTitle} body={TEXT.history.clearBody} confirmLabel={TEXT.history.clear} onCancel={() => setConfirm(false)} onConfirm={() => { clearHistory(); setConfirm(false); }} />
    </div>
  );
}
