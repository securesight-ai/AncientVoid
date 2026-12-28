import type { TerminalTarget } from "@ancientvoid/contracts";
import { t } from "../../../shared/i18n/index.ts";
import { Button } from "../../../shared/ui/index.ts";
import type { ConnState } from "../application/use-terminal-connection.ts";
import { tTerminal } from "../i18n.ts";

interface Props {
  targets: TerminalTarget[] | null;
  selected: string;
  state: ConnState;
  coarse: boolean;
  mac: boolean;
  hasSelection: boolean;
  copied: boolean;
  /** Host und Pfad, wie die Shell sie meldet. */
  place: string;
  searchOpen: boolean;
  selectMode: boolean;
  onSelect: (target: string) => void;
  onConnect: () => void;
  onEnd: () => void;
  onPaste: () => void;
  onCopy: () => void;
  onToggleSearch: () => void;
  onToggleSelect: () => void;
  onShowText: () => void;
  onOpenFiles: () => void;
}

export function TerminalToolbar({ targets, selected, state, coarse, mac, hasSelection, copied, place, searchOpen, selectMode, onSelect, onConnect, onEnd, onPaste, onCopy, onToggleSearch, onToggleSelect, onShowText, onOpenFiles }: Props) {
  const empty = targets !== null && targets.length === 0;
  // BUG-0335: Die Leisten-Tasten lassen den Fokus im Terminal (sonst schließt sich die Bildschirmtastatur) — wie die Tastenleiste.
  const hold = (e: { preventDefault(): void }) => e.preventDefault();
  return (
    <>
    <header class="terminal-toolbar">
      <label class="terminal-target">
        <span class="sr-only">{t("newsession.target")}</span>
        <select
          value={selected}
          disabled={!targets?.length || state === "connecting" || state === "open"}
          onChange={(e) => onSelect((e.target as HTMLSelectElement).value)}
          aria-label={tTerminal("terminal.terminal_target")}
        >
          {(targets ?? []).map((t) => (
            <option key={t.id} value={t.id}>{t.label}</option>
          ))}
          {empty && <option value="">{tTerminal("terminal.no_targets2")}</option>}
        </select>
      </label>
      {state === "open" || state === "connecting" ? (
        <Button onClick={onEnd} disabled={state === "connecting"}>{tTerminal("terminal.quit")}</Button>
      ) : (
        <Button variant="primary" onClick={onConnect} disabled={!selected || empty}>
          {t("common.connect")}
        </Button>
      )}
      {/* ADR-0087 Nachtrag 2026-11-23: Einfügen/Kopieren auch ohne
          Tastatur (Handy) — Shortcuts decken den PC ab. */}
      <Button size="sm" onPointerDown={hold} onClick={onPaste} disabled={state !== "open"}>{tTerminal("terminal.paste")}</Button>
      <Button
        size="sm"
        onPointerDown={hold}
        onClick={onCopy}
        disabled={state !== "open" || !hasSelection}
        data-tip={coarse ? undefined : tTerminal(mac ? "terminal.copy_shortcut_mac" : "terminal.copy_shortcut")}
        aria-keyshortcuts={mac ? "Meta+Shift+C" : "Control+Shift+C"}
      >
        {tTerminal(copied ? "terminal.copied" : "terminal.copy")}
      </Button>
      {!coarse && (
        <Button size="sm" aria-expanded={searchOpen} disabled={state !== "open"} onClick={onToggleSearch}>
          {tTerminal("terminal.search")}
        </Button>
      )}
      {coarse && (
        <Button
          size="sm"
          variant={selectMode ? "primary" : undefined}
          aria-pressed={selectMode}
          title={tTerminal("terminal.select_mode_hint")}
          disabled={state !== "open"}
          onPointerDown={hold}
          onClick={onToggleSelect}
        >
          {tTerminal("terminal.select_mode")}
        </Button>
      )}
      <Button size="sm" title={tTerminal("terminal.as_text_hint")} disabled={state === "idle"} onClick={onShowText}>{tTerminal("terminal.as_text")}</Button>
      <Button size="sm" title={tTerminal("terminal.open_files_hint")} onClick={onOpenFiles}>{tTerminal("terminal.open_files")}</Button>
    </header>
    <p class="terminal-status">
      <span class="terminal-state dim" aria-live="polite">
        {state === "idle" && "bereit"}
        {state === "connecting" && "verbinde…"}
        {state === "open" && "verbunden"}
        {state === "closed" && "getrennt"}
        {state === "error" && "Fehler"}
      </span>
      {place && state === "open" && <span class="terminal-place" data-testid="terminal-place" title={place}>{place}</span>}
    </p>
    </>
  );
}
