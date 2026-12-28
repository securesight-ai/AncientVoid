import type { VaultFile } from "@ancientvoid/contracts";
import { EmptyState } from "../../../shared/ui/index.ts";
import { tv } from "../i18n.ts";
import { formatBytes } from "../domain/format-bytes.ts";

/** Notizliste mit Roving-Fokus (aus VaultPane, T112.121). Angeheftete stehen als eigene Gruppe oben. */
export function VaultNoteList({ files, selected, filter, pins, onOpen }: { pins: readonly string[]; files: VaultFile[] | null; selected: string | null; filter: string; onOpen: (path: string) => void }) {
  const pinned = (files ?? []).filter((f) => pins.includes(f.path));
  const rest = (files ?? []).filter((f) => !pins.includes(f.path));
  const group = (title: string, rows: VaultFile[]) => rows.length > 0 && (
    <section aria-label={title}>
      <h3 class="vault-eyebrow">{title}</h3>
      <ul role="list">
        {rows.map((f) => (
          <li key={f.path}>
            <button type="button" class={`vault-row${selected === f.path ? " active" : ""}`} aria-current={selected === f.path ? "true" : undefined} onClick={() => onOpen(f.path)}>
              <span class="vault-name">{f.path.includes("/") ? <span class="dim">{f.path.slice(0, f.path.lastIndexOf("/") + 1)}</span> : null}{f.path.split("/").pop()}</span>
              <span class="dim vault-meta">{f.editable ? "" : "Ansehen · "}{formatBytes(f.bytes)}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
  return (
    <div
      class="vault-list"
      onKeyDown={(e) => {
        // EPIC-P51 T51.6: Roving — ↑/↓ bewegen den Fokus zwischen den Notizen.
        if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
        const rows = [...(e.currentTarget as HTMLElement).querySelectorAll<HTMLButtonElement>("button.vault-row")];
        const idx = rows.findIndex((r) => r === document.activeElement);
        if (idx === -1) return;
        const next = rows[idx + (e.key === "ArrowDown" ? 1 : -1)];
        if (!next) return;
        e.preventDefault();
        next.focus();
      }}
    >
      {group(tv("vault.group_pinned"), pinned)}
      {group(tv(pinned.length ? "vault.group_more" : "vault.group_all"), rest)}
      {files !== null && files.length === 0 && <EmptyState text={filter.trim() ? "keine Treffer" : "noch keine Dateien — lege eine Notiz an"} />}
    </div>
  );
}
