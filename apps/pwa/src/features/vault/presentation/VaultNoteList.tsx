import type { VaultFile } from "@ancientvoid/contracts";
import { EmptyState } from "../../../shared/ui/index.ts";
import { tv } from "../i18n.ts";
import { formatBytes } from "../domain/format-bytes.ts";

/** Notizliste mit Roving-Fokus (aus VaultPane, T112.121). */
export function VaultNoteList({ files, selected, filter, pins, onOpen }: { pins: readonly string[]; files: VaultFile[] | null; selected: string | null; filter: string; onOpen: (path: string) => void }) {
  return (
    <ul
      class="vault-list"
      role="list"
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
      {(files ?? []).map((f) => (
        <li key={f.path}>
          <button
            type="button"
            class={`vault-row${selected === f.path ? " active" : ""}`}
            onClick={() => onOpen(f.path)}
          >
            <span class="vault-name">{pins.includes(f.path) && <span role="img" aria-label={tv("vault.pinned")}>📌 </span>}{f.path.includes("/") ? <span class="dim">{f.path.slice(0, f.path.lastIndexOf("/") + 1)}</span> : null}{f.path.split("/").pop()}</span>
            <span class="dim vault-meta">{f.editable ? "" : "Ansehen · "}{formatBytes(f.bytes)}</span>
          </button>
        </li>
      ))}
      {files !== null && files.length === 0 && <EmptyState text={filter.trim() ? "keine Treffer" : "noch keine Dateien — lege eine Notiz an"} />}
    </ul>
  );
}
