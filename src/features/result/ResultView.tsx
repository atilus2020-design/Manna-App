import { useLayoutEffect, useState } from "preact/hooks";
import { IconChevronLeft, IconClock, IconHelpCircle, IconPlus, IconCheck, IconWifiOff } from "../../components/icons";
import { Modal } from "../../components/Modal";
import { ManualEntry } from "../../components/ManualEntry";
import { Attribution, Disclaimer, ExternalLink, Skeleton, StateMessage, ViewHeading } from "../../components/parts";
import { TEXT, formatDate, productName } from "../../lib/copy";
import { offProductUrl, OFF_ATTRIBUTION } from "../../lib/attribution";
import { allergyVerdict } from "../../lib/scoring";
import { goBack, navigate, previousTab, productPath, TAB_PATH } from "../../lib/router";
import { MAX_COMPARE, addHistory, inCompare, markFirstScan, setSetupOpen, toggleCompare, useStore } from "../../lib/store";
import type { OffProduct } from "../../types";
import { Alternatives } from "../alternatives/Alternatives";
import { VerdictBanner, listedAllergenWords } from "../allergy/verdict";
import { useRiskTable } from "../risk/table";
import { AdditiveList, NutritionCard, ScoreCard } from "./Sections";
import { useProduct } from "./useProduct";

export function ResultView({ code }: { code: string }) {
  const store = useStore();
  const { state, retry, cancelRetry } = useProduct(code);
  const table = useRiskTable();
  const [more, setMore] = useState(false);
  const prev = TEXT.tabs[previousTab()];
  const found = state.kind === "result" && state.result.status === "found" ? state.result : null;
  const product = found?.product ?? null;

  // Layout effect: history is saved in the same commit that shows the product, so leaving the
  // page right away (or a reload) never loses the scan.
  useLayoutEffect(() => {
    if (product) {
      addHistory(product);
      markFirstScan();
    }
  }, [product]);

  const title = product ? productName(product) : state.kind === "loading" || state.kind === "retrying" ? TEXT.result.loadingH1 : TEXT.result.notFoundH;
  const full = store.compare.length >= MAX_COMPARE && !inCompare(code);
  const selected = inCompare(code);

  const toolbar = (
    <div class="toolbar glass">
      <button type="button" class="btn btn-plain" aria-label={TEXT.back(prev)} onClick={() => goBack()}>
        <IconChevronLeft />
        {prev}
      </button>
      <span class="grow" />
      {product ? (
        <>
          <button
            type="button"
            class="btn btn-secondary"
            aria-pressed={selected}
            aria-label={selected ? TEXT.result.removeCompare(productName(product)) : TEXT.result.addCompare(productName(product))}
            aria-disabled={full ? "true" : undefined}
            onClick={() => !full && toggleCompare(code)}
          >
            {selected ? <IconCheck /> : <IconPlus />}
            {TEXT.result.compareShort}
          </button>
          <button type="button" class="btn btn-secondary" onClick={() => setMore(true)} aria-haspopup="dialog" aria-label={TEXT.result.moreActions}>
            {TEXT.result.moreShort}
          </button>
        </>
      ) : null}
    </div>
  );

  // ---- non-found states ----
  let body: preact.ComponentChildren = null;
  if (state.kind === "invalid") {
    body = (
      <StateMessage
        icon={<IconHelpCircle />}
        heading={TEXT.scan.invalidTitle}
        body={TEXT.scan.invalidBody}
        actions={<><ManualEntry initial={code} onSubmit={(c) => navigate(productPath(c), { replace: true })} /><button type="button" class="btn btn-secondary btn-block" onClick={() => navigate(TAB_PATH.scan)}>{TEXT.scanAgain}</button></>}
      />
    );
  } else if (state.kind === "loading") {
    body = (
      <div class="stack" aria-hidden={false}>
        <p role="status" class="text-secondary">{state.waiting ? `${TEXT.result.waitingH}` : state.slow ? TEXT.result.slow : TEXT.result.loading}</p>
        <Skeleton h="6rem" />
        <Skeleton h="5rem" />
        <Skeleton h="5rem" />
        <button type="button" class="btn btn-secondary" onClick={() => goBack()}>{TEXT.result.cancel}</button>
      </div>
    );
  } else if (state.kind === "retrying") {
    body = (
      <StateMessage
        role="status"
        icon={<IconClock />}
        heading={TEXT.result.waitingH}
        body={TEXT.result.waitingBody(state.secondsLeft)}
        actions={<button type="button" class="btn btn-secondary btn-block" onClick={() => { cancelRetry(); goBack(); }}>{TEXT.result.cancel}</button>}
      />
    );
  } else if (state.kind === "result" && state.result.status === "not_found") {
    body = (
      <StateMessage
        icon={<IconHelpCircle />}
        heading={TEXT.result.notFoundH}
        body={TEXT.result.notFoundBody(code)}
        actions={
          <>
            <ManualEntry initial={code} onSubmit={(c) => navigate(productPath(c), { replace: true })} />
            <button type="button" class="btn btn-primary btn-block" onClick={() => navigate(TAB_PATH.scan)}>{TEXT.scanAgain}</button>
            <a class="btn btn-secondary btn-block" href={offProductUrl(code)} target="_blank" rel="noopener noreferrer">{TEXT.result.addToOff}<span class="visually-hidden"> {TEXT.opensNewTab}</span></a>
          </>
        }
      />
    );
  } else if (state.kind === "result" && state.result.status === "error") {
    const r = state.result.reason;
    const offline = typeof navigator !== "undefined" && navigator.onLine === false;
    if (r === "invalid_barcode") {
      body = <StateMessage icon={<IconHelpCircle />} heading={TEXT.scan.invalidTitle} body={TEXT.scan.invalidBody} actions={<button type="button" class="btn btn-primary btn-block" onClick={() => navigate(TAB_PATH.scan)}>{TEXT.scanAgain}</button>} />;
    } else if (r === "network" && offline) {
      body = (
        <StateMessage
          icon={<IconWifiOff />}
          heading={TEXT.result.offlineH}
          body={TEXT.result.offlineBody}
          actions={<><button type="button" class="btn btn-primary btn-block" onClick={retry}>{TEXT.tryAgain}</button><button type="button" class="btn btn-secondary btn-block" onClick={() => navigate(TAB_PATH.history)}>{TEXT.result.openHistory}</button></>}
        />
      );
    } else {
      const server = r === "server" || r === "rate_limited";
      body = (
        <StateMessage
          icon={<IconWifiOff />}
          heading={server ? TEXT.result.serverH : TEXT.result.networkH}
          body={server ? TEXT.result.serverBody : TEXT.result.networkBody}
          actions={<button type="button" class="btn btn-primary btn-block" onClick={retry}>{TEXT.tryAgain}</button>}
        />
      );
    }
  }

  const verdict = product ? allergyVerdict(product, store.profile) : null;

  return (
    <div class="stack" aria-busy={state.kind === "loading"}>
      {toolbar}
      <div class="row-nowrap" style={{ gap: "0.75rem", alignItems: "center" }}>
        {product?.image_front_small_url ? (
          <img class="product-thumb" src={product.image_front_small_url} alt="" width="64" height="64" crossOrigin="anonymous" style={{ width: "4rem", height: "4rem" }} />
        ) : null}
        <div class="stack-sm" style={{ minWidth: 0 }}>
          <ViewHeading title={title} docTitle={product ? `Result: ${title}` : title} />
          {product ? <p class="text-secondary">{[product.brands?.split(",")[0], product.quantity].filter(Boolean).join(" · ")}</p> : null}
          {found?.fromCache && typeof navigator !== "undefined" && navigator.onLine === false ? (
            <p class="text-sm"><span class="chip" style={{ minHeight: "auto" }}>{TEXT.result.savedCopy(formatDate(found.fetchedAt))}</span></p>
          ) : null}
        </div>
      </div>

      {/* The verdict container is a polite live region and the first content after the heading. */}
      <div aria-live="polite" class="stack-sm">
        {product ? (
          <>
            <VerdictBanner verdict={verdict!} product={product} profile={store.profile} onSetup={() => setSetupOpen(true)} />
            {/* contains / may_contain / none_listed details already end with this line. */}
            {verdict && (verdict.kind === "unknown" || verdict.kind === "no_profile") ? <p class="text-sm">{TEXT.alwaysCheck}</p> : null}
          </>
        ) : null}
      </div>

      {body}

      {product ? <FoundBody product={product} table={table} /> : null}

      {(product || state.kind === "result") ? (
        <footer class="stack-sm">
          {product ? <Disclaimer full /> : <Attribution />}
          {product ? <p class="text-sm"><ExternalLink href={offProductUrl(code)}>{TEXT.reportProblem}</ExternalLink></p> : null}
        </footer>
      ) : null}

      {product ? (
        <Modal open={more} onClose={() => setMore(false)} title={TEXT.result.moreActions}>
          <ul class="list-grouped">
            <li><a class="list-row" href={offProductUrl(code)} target="_blank" rel="noopener noreferrer">{TEXT.result.openOff}<span class="visually-hidden"> {TEXT.opensNewTab}</span></a></li>
            {typeof navigator !== "undefined" && "share" in navigator ? (
              <li><button type="button" class="list-row" onClick={() => void navigator.share({ title: productName(product), url: location.href }).catch(() => {})}>{TEXT.result.share}</button></li>
            ) : null}
          </ul>
          <p class="text-sm text-secondary">
            {TEXT.result.footerAttribution}. <ExternalLink href={OFF_ATTRIBUTION.imagesLicense.url}>{OFF_ATTRIBUTION.imagesLicense.name}</ExternalLink>
          </p>
        </Modal>
      ) : null}
    </div>
  );
}

function FoundBody({ product, table }: { product: OffProduct; table: ReturnType<typeof useRiskTable> }) {
  const store = useStore();
  const verdict = allergyVerdict(product, store.profile);
  const contains = verdict.kind === "contains";
  const hasIng = !!product.ingredients_text?.trim();
  const tags = product.ingredients_analysis_tags ?? [];
  const diet: string[] = [];
  if (store.profile.vegan) diet.push(`${TEXT.settings.vegan}: ${tags.includes("en:vegan") ? "yes" : tags.includes("en:non-vegan") ? "no" : "unknown"}`);
  if (store.profile.vegetarian) diet.push(`${TEXT.settings.vegetarian}: ${tags.includes("en:vegetarian") ? "yes" : tags.includes("en:non-vegetarian") ? "no" : "unknown"}`);
  const listed = listedAllergenWords(product);
  const traces = (product.traces_tags ?? []).map((t) => t.replace(/^[a-z]{2}:/, "").replace(/-/g, " "));
  return (
    <>
      {table ? <ScoreCard product={product} table={table} contains={contains} /> : <Skeleton h="8rem" />}
      <NutritionCard product={product} />
      {table ? <AdditiveList product={product} table={table} /> : <Skeleton h="6rem" />}
      {table ? <Alternatives product={product} profile={store.profile} table={table} contains={contains} /> : null}
      <details class="card">
        <summary>{TEXT.result.ingredients}</summary>
        <div class="stack-sm" style={{ marginTop: "0.75rem" }}>
          <p>{hasIng ? product.ingredients_text : TEXT.result.noIngredients}</p>
          <p class="text-sm"><strong>{TEXT.result.allergensListed}:</strong> {listed.length ? listed.join(", ") : TEXT.result.none}</p>
          <p class="text-sm"><strong>{TEXT.result.tracesListed}:</strong> {traces.length ? traces.join(", ") : TEXT.result.none}</p>
          {diet.length ? <p class="text-sm"><strong>{TEXT.result.diet}:</strong> {diet.join(" · ")}</p> : null}
        </div>
      </details>
    </>
  );
}
