import { useState } from "preact/hooks";
import { Modal } from "../../components/Modal";
import { AllergenPicker } from "../../components/parts";
import { TEXT } from "../../lib/copy";
import { markSetupDone, setProfile, setSetupOpen, useStore } from "../../lib/store";
import type { AllergenId } from "../../types";

/** First-run allergy profile (skippable, <= 3 taps). Also opened from "Set up allergies". */
export function SetupSheet() {
  const { setupOpen, profile } = useStore();
  const [sel, setSel] = useState<AllergenId[]>([]);
  const close = () => {
    markSetupDone();
    setSetupOpen(false);
  };
  const save = () => {
    if (sel.length) setProfile({ ...profile, allergens: [...new Set([...profile.allergens, ...sel])] });
    setSel([]);
    close();
  };
  return (
    <Modal open={setupOpen} onClose={() => { setSel([]); close(); }} title={TEXT.setup.h1} headingLevel={1} noDone>
      <p>{TEXT.setup.body}</p>
      <AllergenPicker selected={sel} onToggle={(id) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))} />
      <div class="stack-sm">
        <button type="button" class="btn btn-primary btn-block" onClick={save}>{TEXT.setup.save}</button>
        <button type="button" class="btn btn-secondary btn-block" onClick={() => { setSel([]); close(); }}>{TEXT.setup.skip}</button>
      </div>
      <p class="text-sm text-secondary">{TEXT.setup.foot}</p>
    </Modal>
  );
}
