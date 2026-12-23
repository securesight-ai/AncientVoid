/**
 * EPIC-P115 — Kopie aus features/settings/parts (kein Feature→Feature-Import, wie features/access).
 */
import type { ComponentChildren } from "preact";

export function SettingsSection({ title, class: cls, testid, children }: { title: string; class?: string; testid?: string; children: ComponentChildren }) {
  return (
    <section class={`card settings-section${cls ? ` ${cls}` : ""}`} data-testid={testid}>
      <header>
        <h3>{title}</h3>
      </header>
      <div class="settings-body form-grid">{children}</div>
    </section>
  );
}
