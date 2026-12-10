// Accessible modal on the native <dialog>, following the WAI-ARIA APG
// "Dialog (Modal)" pattern and MDN's <dialog> guidance:
// - showModal() makes the rest of the page inert and gives aria-modal="true";
// - focus goes to a sensible element inside (the heading by default, or [data-autofocus]);
// - Esc closes (browser fires "cancel" then "close"); we mirror that into onClose;
// - on close, focus returns to the element that opened it, if it still exists;
// - a visible close button is always in the tab order.
//
// The dialog is opened/closed in useLayoutEffect so the native state changes in
// the same commit as the content (before paint): no frame where the page is
// inert behind an empty dialog, or the content shows before the dialog is modal.
import type { ComponentChildren } from "preact";
import { useEffect, useId, useLayoutEffect, useRef } from "preact/hooks";

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  closeLabel?: string;
  children: ComponentChildren;
}

export function Modal({ open, onClose, title, closeLabel = "Close", children }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose; // latest callback without re-binding listeners
  const openRef = useRef(open);
  openRef.current = open;
  const headingId = useId();

  // Native close (Esc, form method="dialog", dialog.close()) -> tell the parent.
  useEffect(() => {
    const d = ref.current!;
    // The "close" event is queued, so it also fires after our own d.close(); only report
    // closes the parent doesn't know about yet (Esc, method="dialog").
    const onNativeClose = () => {
      if (openRef.current) onCloseRef.current();
    };
    d.addEventListener("close", onNativeClose);
    return () => d.removeEventListener("close", onNativeClose);
  }, []);

  useLayoutEffect(() => {
    const d = ref.current!;
    if (open && !d.open) {
      opener.current = document.activeElement as HTMLElement | null;
      d.showModal();
      const target = d.querySelector<HTMLElement>("[data-autofocus]") ?? d.querySelector<HTMLElement>("h2");
      target?.focus();
    } else if (!open && opener.current !== null) {
      // Also runs after an Esc close, when the native dialog is already closed.
      if (d.open) d.close();
      const back = opener.current;
      opener.current = null;
      if (back && back.isConnected && back !== document.body) back.focus();
    }
  }, [open]);

  return (
    <dialog ref={ref} aria-labelledby={headingId}>
      {open && (
        <>
          {/* tabIndex=-1: a static element at the top may take initial focus (APG note 1) */}
          <h2 id={headingId} tabIndex={-1}>
            {title}
          </h2>
          {children}
          <button type="button" onClick={onClose}>
            {closeLabel}
          </button>
        </>
      )}
    </dialog>
  );
}
