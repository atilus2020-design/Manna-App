import { useEffect, useState } from "preact/hooks";
import { Disclaimer, Skeleton, ViewHeading } from "../../components/parts";
import { TEXT, allergenList, categoryText, productName } from "../../lib/copy";
import { getProduct } from "../../lib/off-client";
import { goBack, productPath } from "../../lib/router";
import { pickBestCategory } from "../../lib/scoring";
import { useStore } from "../../lib/store";
import type { OffProduct } from "../../types";
import { fetchRecipe, knownAllergens, matchingSwapCards, type RecipeOutcome } from "./recipe-api";

type State =
  | { kind: "loading" }
  | { kind: "done"; product: OffProduct | null; outcome: RecipeOutcome };

export function RecipeView({ code }: { code: string }) {
  const { profile } = useStore();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [nonce, setNonce] = useState(0);
  const allergens = profile.allergens;

  useEffect(() => {
    let alive = true;
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 25_000);
    setState({ kind: "loading" });
    (async () => {
      const [p, outcome] = await Promise.all([
        getProduct(code).then((r) => (r.status === "found" ? r.product : null)).catch(() => null),
        fetchRecipe(code, knownAllergens(allergens), ctl.signal),
      ]);
      if (alive) setState({ kind: "done", product: p, outcome });
    })();
    return () => { alive = false; clearTimeout(timer); ctl.abort(); };
  }, [code, nonce, allergens.join(",")]);

  const product = state.kind === "done" ? state.product : null;
  const type = categoryText(pickBestCategory(product?.categories_tags)) || (product ? productName(product) : "version");
  const recipe = state.kind === "done" && state.outcome.kind === "recipe" ? state.outcome.recipe : null;
  const title = recipe ? TEXT.recipe.h1(type) : state.kind === "loading" ? TEXT.recipe.h1("version") : TEXT.recipe.fallbackHeading;

  return (
    <div class="stack-lg" aria-busy={state.kind === "loading"}>
      <div class="toolbar glass">
        <button type="button" class="btn btn-plain" onClick={() => goBack(productPath(code))}>‹ {TEXT.recipe.back}</button>
      </div>
      <ViewHeading title={title} />
      {state.kind === "loading" ? (
        <>
          <p role="status">{TEXT.recipe.loading}</p>
          <Skeleton lines={4} />
          <Skeleton h="8rem" />
        </>
      ) : recipe ? (
        <>
          {allergens.length ? <p><strong>{TEXT.recipe.madeWithout(allergenList(allergens))}</strong></p> : null}
          {recipe.allergenNotes ? <p>{recipe.allergenNotes}</p> : null}
          {recipe.swaps.length ? (
            <section class="stack-sm" aria-labelledby="sw-h">
              <h2 id="sw-h" class="h2">{TEXT.recipe.swaps}</h2>
              <ul class="stack-sm">{recipe.swaps.map((s, i) => <li key={i}><strong>{s.from} → {s.to}.</strong> {s.why}</li>)}</ul>
            </section>
          ) : null}
          <section class="stack-sm" aria-labelledby="ing-h">
            <h2 id="ing-h" class="h2">{TEXT.recipe.ingredients}</h2>
            <ul>{recipe.ingredients.map((x, i) => <li key={i}>{x.amount} {x.item}</li>)}</ul>
          </section>
          <section class="stack-sm" aria-labelledby="steps-h">
            <h2 id="steps-h" class="h2">{TEXT.recipe.steps}</h2>
            <ol>{recipe.steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
          </section>
          <p class="text-sm"><strong>{TEXT.recipe.ai}</strong></p>
          <p class="text-sm">{TEXT.recipe.disclaimer}</p>
          {recipe.disclaimer ? <p class="text-sm text-secondary">{recipe.disclaimer}</p> : null}
          <Disclaimer />
        </>
      ) : (
        <>
          <p role="status">
            {state.kind === "done" && state.outcome.kind === "rate_limited"
              ? <><strong>{TEXT.result.waitingH}</strong> {TEXT.recipe.waitingBody}</>
              : typeof navigator !== "undefined" && navigator.onLine === false ? TEXT.recipe.fallbackOffline : TEXT.recipe.fallbackError}
          </p>
          <ul class="stack list-plain">
            {(product ? matchingSwapCards(product) : matchingSwapCards({ code })).map((c) => (
              <li key={c.id} class="card stack-sm">
                <h3 class="h3">{c.title}</h3>
                <p>{c.tip}</p>
              </li>
            ))}
          </ul>
          <button type="button" class="btn btn-secondary btn-block" onClick={() => setNonce((n) => n + 1)}>{TEXT.tryAgain}</button>
          <p class="text-sm">{TEXT.recipe.disclaimer}</p>
          <Disclaimer />
        </>
      )}
    </div>
  );
}
