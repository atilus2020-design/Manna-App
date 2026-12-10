import { VerdictIcon } from "../../components/icons";
import { ALLERGENS, ALLERGEN_BY_ID } from "../../lib/allergens";
import { TEXT, verdictCopy } from "../../lib/copy";
import type { AllergenId, AllergyVerdict, OffProduct, UserProfile } from "../../types";

/** Allergens the product lists (all of them), as plain words, for the "no profile" line. */
export function listedAllergenWords(p: OffProduct): string[] {
  return (p.allergens_tags ?? []).map((t) => {
    const hit = ALLERGENS.find((a) => a.offTags.includes(t.toLowerCase()));
    return hit ? (ALLERGEN_BY_ID[hit.id].label.split(" (")[0].toLowerCase()) : t.replace(/^[a-z]{2}:/, "").replace(/-/g, " ");
  });
}

/** For a "contains" verdict: other profile allergens that appear only as traces. */
export function alsoMayContain(p: OffProduct, profile: UserProfile, v: AllergyVerdict): AllergenId[] {
  if (v.kind !== "contains") return [];
  const traces = new Set((p.traces_tags ?? []).map((t) => t.toLowerCase()));
  return ALLERGENS.filter((a) => profile.allergens.includes(a.id) && !v.allergens.includes(a.id) && a.offTags.some((t) => traces.has(t))).map((a) => a.id);
}

interface Props { verdict: AllergyVerdict; product: OffProduct; profile: UserProfile; onSetup?: () => void }

/** Verdict first: icon + title + detail, never colour alone. "Contains" is role="alert". */
export function VerdictBanner({ verdict, product, profile, onSetup }: Props) {
  const c = verdictCopy(verdict, { alsoMay: alsoMayContain(product, profile, verdict), productAllergens: listedAllergenWords(product) });
  const I = VerdictIcon[verdict.kind];
  const cls = verdict.kind === "no_profile" ? "verdict-unknown" : `verdict-${verdict.kind.replace("_", "-")}`;
  return (
    <section class={`verdict verdict-enter ${cls}`} role={verdict.kind === "contains" ? "alert" : undefined} aria-label={TEXT.verdict.region} data-verdict={verdict.kind}>
      <I class="verdict-icon" size="1.75rem" />
      <p class="verdict-title">
        {verdict.kind === "contains" ? <span class="visually-hidden">{TEXT.verdict.warning} </span> : null}
        {c.title}
      </p>
      {c.detail ? <p class="verdict-detail" style={{ gridColumn: "2" }}>{c.detail}</p> : null}
      {verdict.kind === "no_profile" && onSetup ? (
        <div style={{ gridColumn: "2" }}>
          <button type="button" class="btn btn-secondary" onClick={onSetup}>{TEXT.verdict.noProfile.button}</button>
        </div>
      ) : null}
    </section>
  );
}
