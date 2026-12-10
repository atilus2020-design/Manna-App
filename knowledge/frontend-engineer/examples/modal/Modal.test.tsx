// vitest + jsdom. jsdom (v31) does NOT implement HTMLDialogElement.showModal/close
// (typeof === "undefined"), so this file installs a minimal polyfill that models only
// what the component relies on: the `open` attribute, and a queued "close" event.
// It does not model inertness, the top layer, or the browser's own focus handling;
// check those in a real browser (Playwright + axe), not here.
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { render } from "preact";
import { act } from "preact/test-utils";
import { useState } from "preact/hooks";
import { Modal } from "./Modal";

beforeAll(() => {
  const proto = HTMLDialogElement.prototype as HTMLDialogElement & Record<string, unknown>;
  if (typeof proto.showModal !== "function") {
    proto.showModal = function (this: HTMLDialogElement) {
      if (this.open) throw new DOMException("already open", "InvalidStateError");
      this.setAttribute("open", "");
    };
    proto.close = function (this: HTMLDialogElement) {
      if (!this.open) return;
      this.removeAttribute("open");
      // Spec: the close event is queued as a task, not fired synchronously.
      setTimeout(() => this.dispatchEvent(new Event("close")));
    };
  }
});

/** What a browser does on Esc for a modal dialog: "cancel" (cancelable), then close(). */
function pressEscape(d: HTMLDialogElement) {
  if (d.dispatchEvent(new Event("cancel", { cancelable: true }))) d.close();
}
const tick = () => act(() => new Promise<void>((r) => setTimeout(r, 0)));

let root: HTMLDivElement;
afterEach(() => {
  render(null, root);
  root.remove();
});

function Harness({ onClose }: { onClose: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button id="opener" onClick={() => setOpen(true)}>
        Allergens
      </button>
      <Modal
        open={open}
        title="Your allergens"
        onClose={() => {
          onClose();
          setOpen(false);
        }}
      >
        <p>Pick the ones that apply.</p>
      </Modal>
    </>
  );
}

function mount(onClose = vi.fn()) {
  root = document.createElement("div");
  document.body.append(root);
  act(() => render(<Harness onClose={onClose} />, root));
  const opener = root.querySelector<HTMLButtonElement>("#opener")!;
  const dialog = root.querySelector("dialog")!;
  return { opener, dialog, onClose };
}

describe("Modal", () => {
  it("opens with showModal in the layout phase, before passive effects run", () => {
    root = document.createElement("div");
    document.body.append(root);
    const spy = vi.spyOn(HTMLDialogElement.prototype, "showModal");
    // No act(): passive effects (useEffect) are NOT flushed yet, layout effects are.
    render(<Modal open title="T" onClose={() => {}}>body</Modal>, root);
    const d = root.querySelector("dialog")!;
    expect(spy).toHaveBeenCalledTimes(1);
    expect(d.open).toBe(true);
    expect(d.textContent).toContain("body"); // content and open state arrive in the same commit
    spy.mockRestore();
  });

  it("is labelled by its visible heading and moves focus into the dialog", () => {
    const { opener, dialog } = mount();
    opener.focus();
    act(() => opener.click());
    const heading = dialog.querySelector("h2")!;
    expect(dialog.open).toBe(true);
    expect(dialog.getAttribute("aria-labelledby")).toBe(heading.id);
    expect(heading.textContent).toBe("Your allergens");
    expect(document.activeElement).toBe(heading);
    expect(dialog.querySelector("button")!.textContent).toBe("Close"); // visible close control
  });

  it("closes from its button and returns focus to the opener", async () => {
    const { opener, dialog, onClose } = mount();
    opener.focus();
    act(() => opener.click());
    act(() => dialog.querySelector("button")!.click());
    await tick(); // let the queued native "close" event fire
    expect(dialog.open).toBe(false);
    expect(document.activeElement).toBe(opener);
    expect(onClose).toHaveBeenCalledTimes(1); // our own close() is not reported twice
    expect(dialog.querySelector("h2")).toBeNull(); // content unmounted
  });

  it("Esc (cancel -> close) calls onClose once and returns focus", async () => {
    const { opener, dialog, onClose } = mount();
    opener.focus();
    act(() => opener.click());
    pressEscape(dialog);
    await tick();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(dialog.open).toBe(false);
    expect(document.activeElement).toBe(opener);
  });
});
