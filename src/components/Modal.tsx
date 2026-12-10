import type { ComponentChildren } from "preact";
import { useEffect, useLayoutEffect, useRef } from "preact/hooks";
import { TEXT } from "../lib/copy";

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  /** "sheet" = bottom sheet, "dialog" = centred confirm. */
  variant?: "sheet" | "dialog";
  headingLevel?: 1 | 2;
  /** Hide the "Done" button (the content has its own actions). */
  noDone?: boolean;
  children: ComponentChildren;
}

/** Modal `<dialog>`: focus to the heading (or a [data-autofocus] control), Esc closes, focus returns to the opener. */
export function Modal({ open, onClose, title, variant = "sheet", headingLevel = 2, noDone, children }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<Element | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const id = useRef(`m-${Math.random().toString(36).slice(2, 8)}`).current;

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    const onNative = () => closeRef.current();
    d.addEventListener("close", onNative);
    return () => d.removeEventListener("close", onNative);
  }, []);

  // Layout effect: open/close the native dialog in the same commit that adds/removes its content,
  // so the page is never left inert behind an empty modal.
  useLayoutEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      opener.current = document.activeElement;
      if (typeof d.showModal === "function") d.showModal();
      else d.setAttribute("open", "");
      const target = d.querySelector<HTMLElement>("[data-autofocus]") ?? d.querySelector<HTMLElement>("[data-modal-heading]");
      target?.focus({ preventScroll: true });
    } else if (!open && d.open) {
      if (typeof d.close === "function") d.close();
      else d.removeAttribute("open");
      const back = opener.current as HTMLElement | null;
      if (back && back !== document.body && back.isConnected) back.focus?.();
      opener.current = null;
    }
  }, [open]);

  const H = headingLevel === 1 ? "h1" : "h2";
  return (
    <dialog
      ref={ref}
      class={variant === "sheet" ? "sheet" : "dialog"}
      aria-labelledby={id}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      {open && (
        <div class="stack">
          {variant === "sheet" && <div class="sheet-grabber" aria-hidden="true" />}
          <div class={variant === "sheet" ? "sheet-header" : ""}>
            <H id={id} class="h2" tabIndex={-1} data-modal-heading>
              {title}
            </H>
            {variant === "sheet" && !noDone && (
              <button type="button" class="btn btn-secondary" onClick={onClose}>
                {TEXT.done}
              </button>
            )}
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}

interface ConfirmProps {
  open: boolean;
  title: string;
  body: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({ open, title, body, confirmLabel, onConfirm, onCancel }: ConfirmProps) {
  return (
    <Modal open={open} onClose={onCancel} title={title} variant="dialog">
      <p>{body}</p>
      <div class="stack-sm">
        <button type="button" class="btn btn-danger btn-block" onClick={onConfirm}>
          {confirmLabel}
        </button>
        <button type="button" class="btn btn-secondary btn-block" data-autofocus onClick={onCancel}>
          {TEXT.cancel}
        </button>
      </div>
    </Modal>
  );
}
