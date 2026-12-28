import { useState } from "preact/hooks";
import type { VaultState } from "@ancientvoid/contracts";
import { Button } from "../../../shared/ui/index.ts";
import { useVaultPicker } from "../application/use-vault-picker.ts";
import { tv } from "../i18n.ts";

/** Serverseitiger Verzeichnis-Browser zur Root-Wahl (ADR-0063 §2). */
export function VaultPicker({
  onDone,
  currentRoot = null,
  recent,
}: {
  onDone: (state: VaultState) => void;
  currentRoot?: string | null;
  /** Zuletzt genutzte Ordner dieses Geräts. */
  recent: readonly string[];
}) {
  const [manualPath, setManualPath] = useState("");
  const { browse, error, busy, applying, setPath, choose, applyPath } = useVaultPicker(onDone);

  return (
    <div class="vault-picker" data-testid="vault-picker">
      <h2>{tv("vault.choose_target")}</h2>
      <p class="dim">{tv("vault.vault_markdown")}</p>
      {error && <div class="files-error" role="alert">{error}</div>}
      {recent.some((path) => path !== currentRoot) && (
        <section aria-label={tv("vault.recent_folders")}>
          <h3 class="vault-recent-title">{tv("vault.recent_folders")}</h3>
          <ul class="vault-list">
            {recent.filter((path) => path !== currentRoot).map((path) => (
              <li key={path}>
                <button type="button" class="vault-row" disabled={applying} title={path} onClick={() => void applyPath(path)}>
                  <span class="vault-name">🕘 {path.split("/").pop() || path}</span>
                  <span class="dim vault-meta">{path}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {browse && (
        <>
          <div class="vault-crumbs">
            {browse.path === "" ? (
              <span class="dim">{tv("vault.entry_points")}</span>
            ) : (
              <Button onClick={() => setPath(browse.parent)}>{tv("vault.parent_folder")}</Button>
            )}
            {browse.path !== "" && <code class="vault-path">{browse.path}</code>}
          </div>
          <ul class="vault-list">
            {browse.roots.map((r) => (
              <li key={r.path}>
                <button type="button" class="vault-row" onClick={() => setPath(r.path)}>
                  <span class="vault-name">📁 {r.name}</span>
                  <span class="dim vault-meta">{r.path === currentRoot ? "Aktueller Ordner" : "Startpunkt"}</span>
                </button>
              </li>
            ))}
            {browse.dirs.map((d) => (
              <li key={d.path}>
                <button type="button" class="vault-row" onClick={() => setPath(d.path)}>
                  <span class="vault-name">📁 {d.name}</span>
                </button>
              </li>
            ))}
          </ul>
          {browse.path !== "" && (
            <Button onClick={() => void choose()} disabled={busy} data-testid="vault-choose" class="vault-choose">
              {busy ? "Wähle …" : "Diesen Ordner verwenden"}
            </Button>
          )}
        </>
      )}
      <div class="vault-manual">
        <input
          type="text"
          placeholder={tv("vault.or_absolute")}
          aria-label={tv("vault.vault_path")}
          data-testid="vault-path-input"
          value={manualPath}
          onInput={(e) => setManualPath((e.target as HTMLInputElement).value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void applyPath(manualPath);
            }
          }}
        />
        <Button onClick={() => void applyPath(manualPath)} disabled={applying || manualPath.trim() === ""} data-testid="vault-path-apply">
          {applying ? "Wähle …" : "Pfad übernehmen"}
        </Button>
      </div>
      {!browse && !error && <div class="ui-empty">{tv("vault.load_folder")}</div>}
    </div>
  );
}
