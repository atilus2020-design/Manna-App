import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "preact";
import { act } from "preact/test-utils";
import { BarcodeInput, MESSAGES, hasValidCheckDigit, validateBarcode } from "./BarcodeInput";

describe("validateBarcode", () => {
  it("accepts real EAN-13 / UPC-A / EAN-8 codes", () => {
    expect(validateBarcode("3017624010701")).toBeNull(); // EAN-13 used in docs/01
    expect(validateBarcode("036000291452")).toBeNull(); // UPC-A
    expect(validateBarcode("96385074")).toBeNull(); // EAN-8
  });
  it("rejects empty, wrong length and bad check digit", () => {
    expect(validateBarcode("")).toBe("empty");
    expect(validateBarcode("12345")).toBe("length");
    expect(validateBarcode("3017624010702")).toBe("checksum");
    expect(hasValidCheckDigit("3017624010702")).toBe(false);
  });
});

describe("<BarcodeInput>", () => {
  let root: HTMLDivElement;
  afterEach(() => {
    render(null, root);
    root.remove();
  });

  function mount() {
    const onSubmit = vi.fn();
    root = document.createElement("div");
    document.body.append(root);
    act(() => render(<BarcodeInput onSubmit={onSubmit} />, root));
    const input = root.querySelector("input")!;
    const alert = root.querySelector('[role="alert"]')!;
    const form = root.querySelector("form")!;
    const type = (v: string) =>
      act(() => {
        input.value = v;
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
    const submit = () =>
      act(() => {
        form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      });
    return { input, alert, type, submit, onSubmit };
  }

  it("has a label and an always-present, empty alert region", () => {
    const { input, alert } = mount();
    expect(root.querySelector(`label[for="${input.id}"]`)!.textContent).toBe("Barcode number");
    expect(input.getAttribute("aria-describedby")).toBe(alert.id);
    expect(alert.textContent).toBe("");
    expect(input.hasAttribute("aria-invalid")).toBe(false);
  });

  it("strips non-digits from the DOM even when state does not change", () => {
    const { input, type } = mount();
    type("301");
    type("301a"); // cleaned value equals current state: no re-render, so the ref write is what fixes the DOM
    expect(input.value).toBe("301");
    type(" 30-17 62 ");
    expect(input.value).toBe("301762");
  });

  it("shows a role=alert message, marks the field invalid and keeps focus on it", () => {
    const { input, alert, type, submit, onSubmit } = mount();
    type("3017624010702");
    submit();
    expect(alert.textContent).toBe(MESSAGES.checksum);
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(input);
    expect(onSubmit).not.toHaveBeenCalled();
    type("301762401070"); // editing clears the error
    expect(alert.textContent).toBe("");
    expect(input.hasAttribute("aria-invalid")).toBe(false);
  });

  it("submits a valid code", () => {
    const { type, submit, onSubmit, alert } = mount();
    type("3017624010701");
    submit();
    expect(onSubmit).toHaveBeenCalledWith("3017624010701");
    expect(alert.textContent).toBe("");
  });
});
