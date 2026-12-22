import { useEffect, useState } from "preact/hooks";
import type { VaultBrowse, VaultState } from "@ancientvoid/contracts";
import { Button } from "../../../shared/ui/index.ts";
import { useVaultActions } from "../application/use-vault-actions.ts";
import { tv } from "../i18n.ts";

/** Serverseitiger Verzeichnis-Browser zur Root-Wahl (ADR-0063 §2). */
export function VaultPicker({
  onDone,
  currentRoot = null,
}: {
  onDone: (state: VaultState) => void;
  currentRoot?: string | null;
}) {
  const [browse, setBrowse] = useState<VaultBrowse | null>(null);
  const [path, setPath] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [manualPath, setManualPath] = useState("");
  const [applying, setApplying] = useState(false);
  const vault = useVaultActions();

  useEffect(() => {
    vault
      .browse(path ?? undefined)
      .then((b) => {
        setError("");
        setBrowse(b);
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Ordnerliste nicht erreichbar."));
  }, [path, vault]);

  const choose = () => {
    if (!path || busy || applying) return;
    setBusy(true);
    vault
      .setRoot(path)
      .then((s) => {
        setBusy(false);
        onDone(s);
      })
      .catch((err: unknown) => {
        setBusy(false);
        setError(err instanceof Error ? err.message : "Ordner nicht wählbar.");
      });
  };

  const applyPath = () => {
    const p = manualPath.trim();
    if (p === "" || busy || applying) return;
    setApplying(true);
    vault
      .setRoot(p)
      .then((s) => {
        setApplying(false);
        onDone(s);
      })
      .catch((err: unknown) => {
        setApplying(false);
        setError(err instanceof Error ? err.message : "Ordner nicht wählbar.");
      });
  };

  return (
    <div class="vault-picker" data-testid="vault-picker">
      <h2>{tv("vault.choose_target")}</h2>
      <p class="dim">{tv("vault.vault_markdown")}</p>
      {error && <div class="files-error" role="alert">{error}</div>}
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
            <Button onClick={choose} disabled={busy} data-testid="vault-choose" class="vault-choose">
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
              applyPath();
            }
          }}
        />
        <Button onClick={applyPath} disabled={applying || manualPath.trim() === ""} data-testid="vault-path-apply">
          {applying ? "Wähle …" : "Pfad übernehmen"}
        </Button>
      </div>
      {!browse && !error && <div class="ui-empty">{tv("vault.load_folder")}</div>}
    </div>
  );
}
