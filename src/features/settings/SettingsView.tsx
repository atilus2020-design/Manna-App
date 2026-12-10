import { useEffect, useState } from "preact/hooks";
import { ConfirmDialog, Modal } from "../../components/Modal";
import { AllergenPicker, Attribution, ViewHeading } from "../../components/parts";
import { TEXT, formatDate } from "../../lib/copy";
import { canPromptInstall, isIos, isStandalone, onInstallAvailabilityChange, promptInstall } from "../../lib/pwa";
import { clearHistory, isStorageAvailable, resetAll, setDiet, toggleAllergen, useStore } from "../../lib/store";
import { useRiskTable } from "../risk/table";

declare const __APP_VERSION__: string | undefined;

export function SettingsView() {
  const { profile } = useStore();
  const table = useRiskTable();
  const [saved, setSaved] = useState("");
  const [score, setScore] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [, bump] = useState(0);
  useEffect(() => onInstallAvailabilityChange(() => bump((n) => n + 1)), []);

  const flash = () => setSaved(TEXT.settings.saved);
  useEffect(() => {
    if (!saved) return;
    const t = setTimeout(() => setSaved(""), 2000);
    return () => clearTimeout(t);
  }, [saved]);

  const n = profile.allergens.length;
  const standalone = isStandalone();
  const storageOk = isStorageAvailable();
  const version = typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "0.1.0";

  return (
    <div class="stack-lg">
      <ViewHeading title={TEXT.settings.h1} />
      {!storageOk ? (
        <div class="banner" role="status"><div><strong>{TEXT.settings.storageH}</strong><br />{TEXT.settings.storageBody}</div></div>
      ) : null}

      <section class="stack" aria-labelledby="s-allergies">
        <h2 id="s-allergies" class="h2">{TEXT.settings.allergies}</h2>
        <AllergenPicker selected={profile.allergens} onToggle={(id) => { toggleAllergen(id); flash(); }} />
        <p class="text-sm">{n ? TEXT.settings.selected(n) : TEXT.settings.none}</p>
        <p class="visually-hidden" role="status" aria-live="polite">{saved}</p>
      </section>

      <section class="stack" aria-labelledby="s-diet">
        <h2 id="s-diet" class="h2">{TEXT.settings.diet}</h2>
        {(["vegan", "vegetarian"] as const).map((k) => (
          <label key={k} class="row-nowrap" style={{ gap: "0.75rem", minHeight: "2.75rem", alignItems: "center" }}>
            <input type="checkbox" role="switch" checked={!!profile[k]} style={{ width: "1.5rem", height: "1.5rem" }} onChange={(e) => { setDiet(k, (e.target as HTMLInputElement).checked); flash(); }} />
            <span>{TEXT.settings[k]}</span>
          </label>
        ))}
      </section>

      <section class="stack-sm" aria-labelledby="s-about">
        <h2 id="s-about" class="h2">{TEXT.settings.about}</h2>
        <Attribution />
        {table ? <p class="text-sm">{TEXT.additives.asOf(formatDate(table.generatedAt))}</p> : null}
        <button type="button" class="btn btn-secondary" onClick={() => setScore(true)} aria-haspopup="dialog">{TEXT.settings.howScore}</button>
      </section>

      {!standalone ? (
        <section class="stack-sm" aria-labelledby="s-install">
          <h2 id="s-install" class="h2">{TEXT.settings.install}</h2>
          {canPromptInstall() ? (
            <button type="button" class="btn btn-primary" onClick={() => void promptInstall()}>{TEXT.settings.installButton}</button>
          ) : isIos() ? (
            <p>{TEXT.settings.installIos}</p>
          ) : null}
        </section>
      ) : null}

      <section class="stack-sm" aria-labelledby="s-data">
        <h2 id="s-data" class="h2">{TEXT.settings.data}</h2>
        <p>{TEXT.settings.privacy}</p>
        <button type="button" class="btn btn-secondary" onClick={() => setConfirmClear(true)}>{TEXT.history.clear}</button>
        <button type="button" class="btn btn-danger" onClick={() => setConfirmReset(true)}>{TEXT.settings.reset}</button>
      </section>

      <footer class="text-sm text-secondary stack-sm">
        <p>{TEXT.settings.version} {version}</p>
        <p>{TEXT.notMedical}</p>
      </footer>

      <Modal open={score} onClose={() => setScore(false)} title={TEXT.score.sheetTitle}><p>{TEXT.score.sheetBody}</p></Modal>
      <ConfirmDialog open={confirmClear} title={TEXT.history.clearTitle} body={TEXT.history.clearBody} confirmLabel={TEXT.history.clear} onCancel={() => setConfirmClear(false)} onConfirm={() => { clearHistory(); setConfirmClear(false); }} />
      <ConfirmDialog open={confirmReset} title={TEXT.settings.resetTitle} body={TEXT.settings.resetBody} confirmLabel={TEXT.settings.reset} onCancel={() => setConfirmReset(false)} onConfirm={() => { resetAll(); setConfirmReset(false); }} />
    </div>
  );
}
