import type { ComponentChildren } from "preact";
import { useEffect, useLayoutEffect, useRef } from "preact/hooks";
import { IconCheck, RiskIcon, VerdictIcon } from "./icons";
import { ALLERGEN_CHIP_LABEL, ALLERGEN_CHIP_ORDER, OFF_URL, ODBL_URL, TEXT, verdictCopy } from "../lib/copy";
import type { AllergenId, AllergyVerdict, RiskLevel } from "../types";
import { riskLabel } from "../lib/scoring";

/** The view's h1: sets the document title and moves focus to it on arrival. */
export function ViewHeading({ title, docTitle, focus = true, class: cls = "h1" }: { title: string; docTitle?: string; focus?: boolean; class?: string }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    document.title = `${docTitle ?? title} · ${TEXT.appName}`;
  }, [docTitle, title]);
  useLayoutEffect(() => {
    if (focus) ref.current?.focus({ preventScroll: true });
  }, [focus]);
  return (
    <h1 ref={ref} class={cls} tabIndex={-1} data-view-h1>
      {title}
    </h1>
  );
}

export function Skeleton({ lines = 0, h, w }: { lines?: number; h?: string; w?: string }) {
  if (lines) {
    return (
      <div aria-hidden="true" class="stack-sm">
        {Array.from({ length: lines }, (_, i) => (
          <div key={i} class="skeleton skeleton-text" style={{ "--w": i === lines - 1 ? "60%" : "100%" }} />
        ))}
      </div>
    );
  }
  return <div aria-hidden="true" class="skeleton skeleton-block" style={{ "--h": h ?? "4rem", ...(w ? { width: w } : {}) }} />;
}

interface StateProps {
  icon: ComponentChildren;
  heading: string;
  body?: ComponentChildren;
  actions?: ComponentChildren;
  role?: "status" | "alert";
  headingRef?: preact.Ref<HTMLHeadingElement>;
}
export function StateMessage({ icon, heading, body, actions, role, headingRef }: StateProps) {
  return (
    <div class="state" role={role}>
      {icon}
      <h2 class="h2" tabIndex={-1} ref={headingRef}>
        {heading}
      </h2>
      {body ? <p>{body}</p> : null}
      {actions ? <div class="stack-sm" style={{ width: "100%", maxWidth: "20rem" }}>{actions}</div> : null}
    </div>
  );
}

export function RiskBadge({ level }: { level: RiskLevel }) {
  const I = RiskIcon[level];
  return (
    <span class={`badge badge-risk-${level}`}>
      <I />
      {riskLabel(level)}
    </span>
  );
}

export function VerdictCompact({ verdict }: { verdict: AllergyVerdict }) {
  const I = VerdictIcon[verdict.kind];
  const cls = verdict.kind === "no_profile" ? "verdict-unknown" : `verdict-${verdict.kind.replace("_", "-")}`;
  return (
    <span class={`verdict verdict-compact ${cls}`}>
      <I />
      {verdictCopy(verdict).compact}
    </span>
  );
}

export function ExternalLink({ href, children, hiddenNote = true }: { href: string; children: ComponentChildren; hiddenNote?: boolean }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children}
      {hiddenNote ? <span class="visually-hidden"> {TEXT.opensNewTab}</span> : null}
    </a>
  );
}

/** "Data from Open Food Facts (ODbL)" — required on every product view. */
export function Attribution() {
  return (
    <p class="text-sm text-secondary">
      {TEXT.dataFrom} <ExternalLink href={OFF_URL}>{TEXT.offName}</ExternalLink> (<ExternalLink href={ODBL_URL}>ODbL</ExternalLink>)
    </p>
  );
}

export function Disclaimer({ full }: { full?: boolean }) {
  return (
    <div class="disclaimer stack-sm">
      <p>{TEXT.alwaysCheck} {full ? TEXT.notMedicalFull : TEXT.notMedical}</p>
      <Attribution />
    </div>
  );
}

export function AllergenPicker({ selected, onToggle }: { selected: AllergenId[]; onToggle: (id: AllergenId) => void }) {
  return (
    <div role="group" aria-label={TEXT.setup.group} class="chip-group">
      {ALLERGEN_CHIP_ORDER.map((id) => {
        const on = selected.includes(id);
        return (
          <button key={id} type="button" class={`chip${on ? " is-selected" : ""}`} role="checkbox" aria-checked={on} onClick={() => onToggle(id)}>
            {on ? <IconCheck /> : null}
            {ALLERGEN_CHIP_LABEL[id]}
          </button>
        );
      })}
    </div>
  );
}
