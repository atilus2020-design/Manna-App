import { useState } from "preact/hooks";
import type { Ref } from "preact";
import { IconAlertTriangle } from "./icons";
import { TEXT } from "../lib/copy";
import { isValidBarcode, normalizeBarcode } from "../lib/off-client";

interface Props {
  onSubmit: (code: string) => void;
  initial?: string;
  inputRef?: Ref<HTMLInputElement>;
  id?: string;
  label?: string;
  submitLabel?: string;
}

/** Barcode typed by hand. Always visible on Scan. Validates 8, 12, 13 or 14 digits with a check digit. */
export function ManualEntry({ onSubmit, initial = "", inputRef, id = "manual-barcode", label = TEXT.scan.manualLabel, submitLabel = TEXT.scan.lookUp }: Props) {
  const [value, setValue] = useState(initial);
  const [error, setError] = useState(false);
  const errId = `${id}-error`;
  return (
    <form
      class="stack-sm"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const code = normalizeBarcode(value);
        if (!isValidBarcode(code)) {
          setError(true);
          return;
        }
        setError(false);
        onSubmit(code);
      }}
    >
      <div class="field">
        <label for={id}>{label}</label>
        <input
          id={id}
          ref={inputRef}
          class="input"
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete="off"
          maxLength={14}
          placeholder={TEXT.scan.manualPlaceholder}
          value={value}
          aria-invalid={error ? "true" : undefined}
          aria-describedby={error ? errId : undefined}
          onInput={(e) => {
            setValue((e.target as HTMLInputElement).value.replace(/[^\d\s-]/g, ""));
            if (error) setError(false);
          }}
        />
        {error ? (
          <p id={errId} class="field-error" role="alert">
            <IconAlertTriangle />
            <span>
              {TEXT.scan.invalidTitle}. {TEXT.scan.invalidBody}
            </span>
          </p>
        ) : null}
      </div>
      <button type="submit" class="btn btn-primary btn-block">
        {submitLabel}
      </button>
    </form>
  );
}
