/**
 * P101 T101.13 — Kopie aus features/settings/parts (kein Feature→Feature-Import).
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

export function SettingRow({ label, hint, children }: { label: string; hint?: string; children?: ComponentChildren }) {
  return (
    <div class="setting-row">
      <div class="setting-label">
        <span class="setting-title">{label}</span>
        {hint && <span class="dim setting-hint">{hint}</span>}
      </div>
      <div class="setting-control">{children}</div>
    </div>
  );
}
