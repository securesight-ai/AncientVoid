import { t } from "../../../shared/i18n/index.ts";
import { createPortal } from "preact/compat";
import type { ComponentChildren } from "preact";
import { useLayoutEffect } from "preact/hooks";
import { Button } from "../../../shared/ui/index.ts";
import { useOverlayFocus } from "./use-overlay-focus.ts";
import { tAttachments } from "../i18n.ts";

/**
 * Das Vollbild-geruest. Es liegt — wie der Datei-Betrachter und die Medien-Lupe — im `body`:
 * nur dann liegt es ueber allen Flaechebenen (Schiene, Kopfzeile, Statusleiste) statt in der
 * Stapelung des Composers stecken zu bleiben.
 */
export function LightboxShell({
  title,
  meta,
  onClose,
  download,
  children,
}: {
  title: string;
  meta?: string;
  onClose: () => void;
  download?: { href: string; name: string };
  children: ComponentChildren;
}) {
  const { ref } = useOverlayFocus<HTMLDivElement>(true);
  // Vor dem Zeichnen: sonst geht ein Escape gleich nach dem Öffnen ins Leere.
  useLayoutEffect(() => {
    const auf = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", auf);
    return () => document.removeEventListener("keydown", auf);
  }, [onClose]);
  return createPortal(
    <div
      ref={ref}
      class="attachment-lightbox"
      data-testid="attachment-lightbox"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      tabindex={-1}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div class="attachment-lightbox-bar">
        <span class="attachment-lightbox-name">
          <strong>{title}</strong>
          {meta ? <span class="dim"> {meta}</span> : null}
        </span>
        <span class="attachment-lightbox-actions">
          {download && (
            <a class="attachment-lightbox-dl" href={download.href} download={download.name}>
              {tAttachments("attachments.download")}
            </a>
          )}
          <Button onClick={onClose} aria-label={t("common.close")}>
            ✕
          </Button>
        </span>
      </div>
      <div class="attachment-lightbox-stage">{children}</div>
    </div>,
    document.body,
  );
}
