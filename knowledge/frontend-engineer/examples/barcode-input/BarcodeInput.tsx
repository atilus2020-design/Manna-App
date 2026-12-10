// Manual barcode entry: a controlled <input> that only ever holds digits, validated
// on submit (EAN-8, UPC-A 12, EAN-13; GS1 check digit). Errors go to a role="alert"
// element that is always in the DOM (MDN: establish live regions before updating them;
// role="alert" content is announced). The input points at it with aria-describedby and
// sets aria-invalid only after a failed submit, so typing isn't interrupted.
//
// Preact note (preactjs.com/guide/v11/forms): a controlled input is only re-synced when
// the component re-renders. If a keystroke is rejected (e.g. a letter), state doesn't
// change, nothing re-renders, and the DOM keeps the bad character. So we write the
// cleaned value back to the DOM through a ref when it differs.
import { useId, useRef, useState } from "preact/hooks";

export type BarcodeError = "empty" | "length" | "checksum";

export const MESSAGES: Record<BarcodeError, string> = {
  empty: "Enter the numbers under the barcode.",
  length: "Barcodes have 8, 12 or 13 digits. Check you typed them all.",
  checksum: "That number doesn't look right. Check the digits and try again.",
};

/** GS1 mod-10 check digit, valid for EAN-8, UPC-A (12) and EAN-13. */
export function hasValidCheckDigit(code: string): boolean {
  const digits = [...code].map(Number);
  const check = digits.pop()!;
  let sum = 0;
  for (let i = digits.length - 1, w = 3; i >= 0; i--, w = w === 3 ? 1 : 3) sum += digits[i] * w;
  return (10 - (sum % 10)) % 10 === check;
}

export function validateBarcode(code: string): BarcodeError | null {
  if (code === "") return "empty";
  if (![8, 12, 13].includes(code.length)) return "length";
  if (!hasValidCheckDigit(code)) return "checksum";
  return null;
}

export function BarcodeInput({ onSubmit }: { onSubmit: (code: string) => void }) {
  const [value, setValue] = useState("");
  const [error, setError] = useState<BarcodeError | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const id = useId();
  const errorId = `${id}-error`;

  const onInput = (e: Event) => {
    const el = e.currentTarget as HTMLInputElement;
    const clean = el.value.replace(/\D+/g, "").slice(0, 13);
    if (clean !== el.value) el.value = clean; // keep the DOM in step even if state doesn't change
    setValue(clean);
    if (error) setError(null); // clear the old message once the user edits
  };

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const err = validateBarcode(value);
        setError(err);
        if (err) inputRef.current?.focus();
        else onSubmit(value);
      }}
    >
      <label for={id}>Barcode number</label>
      <input
        ref={inputRef}
        id={id}
        value={value}
        onInput={onInput}
        inputMode="numeric"
        autoComplete="off"
        aria-invalid={error ? "true" : undefined}
        aria-describedby={errorId}
      />
      <p id={errorId} role="alert">
        {error ? MESSAGES[error] : ""}
      </p>
      <button type="submit">Look up</button>
    </form>
  );
}
