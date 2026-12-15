import { useLayoutEffect, useRef } from "preact/hooks";
import type { ComponentChildren } from "preact";
import { useOverlayFocus } from "./overlay-focus.ts";

/**
 * EPIC-P63 T63.8: Blatt-Baustein — Overlays mit Hinterlegung, Fokusfalle
 * (Tab bleibt im Blatt, Fokus kehrt zum Auslöser zurück) und Esc. Baut auf
 * shared/ui/overlay-focus.ts (T51.6; seit T112.104 im ui-Ordner) auf; Stile: styles/ui/sheet.css.
 *
 * `variant="sheet"` (Standard): unten am Rand (Skill/Nyx/Mehr).
 * `variant="modal"`: zentrierte Karte (Sammelversand, Modell-Dialog, Trace).
 */

// BUG-0291/0303: One Escape closes one sheet, even before its next render.
const escStack: (() => void)[] = [];

function closeTopSheet(event: KeyboardEvent): void {
  if (event.key !== "Escape" || event.defaultPrevented) return;
  const close = escStack.pop();
  if (!close) return;
  event.preventDefault();
  close();
}

export interface SheetProps {
  open: boolean;
  onClose: () => void;
  /** Name für Screenreader (aria-label des Dialogs). */
  label: string;
  variant?: "sheet" | "modal";
  /** Element, das beim Öffnen den Fokus bekommen soll (z. B. die erste Taste). */
  preferred?: () => HTMLElement | null;
  /** Testanker für E2E-Specs. */
  testid?: string;
  class?: string;
  children?: ComponentChildren;
}

export function Sheet({ open, onClose, label, variant = "sheet", preferred, testid, class: cls, children }: SheetProps) {
  const { ref } = useOverlayFocus<HTMLDivElement>(open, { preferred });
  // BUG-0291: onClose über Ref — die Stapelreihenfolge (oben = zuletzt
  // geöffnet) darf durch Neu-Render mit neuer Callback-Identität nicht
  // umsortiert werden.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useLayoutEffect(() => {
    if (!open) return;
    const close = () => closeRef.current();
    escStack.push(close);
    document.addEventListener("keydown", closeTopSheet);
    return () => {
      const index = escStack.indexOf(close);
      if (index >= 0) escStack.splice(index, 1);
      if (escStack.length === 0) document.removeEventListener("keydown", closeTopSheet);
    };
  }, [open]);
  if (!open) return null;
  const classes = ["ui-sheet", variant === "modal" ? "ui-sheet--modal" : null, cls].filter(Boolean).join(" ");
  return (
    <>
      {/* window-backdrop: gemeinsame Marke aller Fenster-Hinterlegungen (61-depth3d.css). */}
      <div class="ui-sheet-backdrop window-backdrop" onClick={onClose} aria-hidden="true" />
      <div
        ref={ref as never}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabindex={-1}
        class={classes}
        data-testid={testid}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </>
  );
}
