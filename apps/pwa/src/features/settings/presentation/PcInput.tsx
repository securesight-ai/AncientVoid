import type { ComponentChildren } from "preact";
import { t } from "../../../shared/i18n/index.ts";
import { useState } from "preact/hooks";

/**
 * EPIC-P34 T34.1: der Zugang "Am PC eintippen" liegt in den Einstellungen.
 * Der Inhalt wird erst beim Aufklappen eingehängt — DesktopPage fragt sekündlich
 * den Hub ab, das soll nur laufen, solange jemand hinsieht.
 * Desktop-UI kommt aus app/ (kein Feature→Feature-Import, T112.64).
 */
export function PcInput({ desktop }: { desktop: ComponentChildren }) {
  const [open, setOpen] = useState(false);
  return (
    <details class="setting-details" data-testid="pc-input" onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}>
      <summary>{t("settings.pc_input")}</summary>
      {open && desktop}
    </details>
  );
}
