import { useEffect, useState } from "preact/hooks";
import { ProductCard } from "../../components/Shell";
import { Skeleton, VerdictCompact } from "../../components/parts";
import { TEXT } from "../../lib/copy";
import { searchAlternatives } from "../../lib/off-client";
import { productPath, navigate, recipePath } from "../../lib/router";
import { allergyVerdict, pickBestCategory, rankAlternatives, type RankedAlternative } from "../../lib/scoring";
import type { ChemicalRiskTable, OffProduct, UserProfile } from "../../types";

type State = { kind: "loading" } | { kind: "ready"; items: RankedAlternative[] } | { kind: "error" };

export function HealthierVersionCard({ code, note }: { code: string; note?: string }) {
  return (
    <div class="card stack">
      <h3 class="h3">{TEXT.alt.noneTitle}</h3>
      <p>{note ?? TEXT.alt.noneBody}</p>
      <button type="button" class="btn btn-primary btn-block" onClick={() => navigate(recipePath(code))}>{TEXT.alt.button}</button>
    </div>
  );
}

export function Alternatives({ product, profile, table, contains }: { product: OffProduct; profile: UserProfile; table: ChemicalRiskTable; contains: boolean }) {
  const [state, setState] = useState<State>({ kind: "loading" });
  const category = pickBestCategory(product.categories_tags);
  useEffect(() => {
    let alive = true;
    if (!category) {
      setState({ kind: "ready", items: [] });
      return;
    }
    setState({ kind: "loading" });
    searchAlternatives({ categoryTag: category })
      .then((list) => alive && setState({ kind: "ready", items: rankAlternatives(product, list, profile, table).slice(0, 5) }))
      .catch(() => alive && setState({ kind: "error" }));
    return () => { alive = false; };
  }, [product.code, category, profile.allergens.join(","), table]);

  return (
    <section class="stack" aria-labelledby="alt-h" aria-busy={state.kind === "loading"}>
      <h2 id="alt-h" class="h2">{contains ? TEXT.alt.headingContains : TEXT.alt.heading}</h2>
      {state.kind === "loading" ? (
        <>
          <p class="text-secondary" role="status">{TEXT.alt.loading}</p>
          <Skeleton h="5rem" />
          <Skeleton h="5rem" />
        </>
      ) : state.kind === "error" ? (
        <HealthierVersionCard code={product.code} note={TEXT.alt.loadError} />
      ) : state.items.length === 0 ? (
        <HealthierVersionCard code={product.code} />
      ) : (
        <ul class="stack list-plain">
          {state.items.map(({ product: p, score }) => (
            <li key={p.code}>
              <ProductCard product={p} to={productPath(p.code)}>
                <VerdictCompact verdict={allergyVerdict(p, profile)} />
                <span class="text-sm text-secondary">
                  {p.nutriscore_grade ? `Nutri-Score ${p.nutriscore_grade.toUpperCase()}` : TEXT.nutrition.nutriNA}
                  {score.score !== null ? ` · ${TEXT.score.heading} ${score.score}` : ""}
                </span>
              </ProductCard>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
