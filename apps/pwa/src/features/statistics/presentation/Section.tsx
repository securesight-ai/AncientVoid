import type { ComponentChildren } from "preact";
import { Card } from "../../../shared/ui/index.ts";

/** EPIC-P66 T66.1: eine klappbare Sektion — Kopf-Button mit aria-expanded, Inhalt nur offen im DOM. */
export function Section({ id, title, note, collapsed, onToggle, children }: { id: string; title: string; note?: string; collapsed: boolean; onToggle: () => void; children: ComponentChildren }) {
  return (
    <Card aria-label={`Statistik ${title}`} role="region">
      <button type="button" class="stat-section-head" aria-expanded={!collapsed} aria-controls={`stat-sec-${id}`} onClick={onToggle}>
        <strong>{title}</strong>
        {note !== undefined && <small class="stat-section-note">{note}</small>}
        <span class="stat-chevron" aria-hidden="true">{collapsed ? "▸" : "▾"}</span>
      </button>
      {!collapsed && <div id={`stat-sec-${id}`} class="stat-section-body">{children}</div>}
    </Card>
  );
}
