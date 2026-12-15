import type { KeyModifiers, SpecialKey } from "../domain/terminal-keys.ts";
import { tTerminal, type TerminalI18nKey } from "../i18n.ts";

/**
 * ADR-0087 Nachtrag 2026-11-28: Terminal-Tastenleiste im Termux-Muster —
 * zwei Reihen unter dem Terminal bei primärer Touch-Eingabe. Die Leiste
 * belegt schon vor dem Verbinden Platz für einen stabilen Fit. Rein darstellend:
 * die Seite (TerminalPage) besitzt Codierung, Sticky-Zustand und Versand.
 * pointerdown wird nie fokussiert — der Fokus bleibt in xterms Textarea,
 * sonst schließt jede Taste die Bildschirmtastatur.
 */

interface KeyDef {
  kind: "key" | "mod";
  key: SpecialKey | null;
  mod: "ctrl" | "alt" | null;
  label: string;
  /** i18n-Key für den aria-label (Pfeile/Enter); lateinische Kürzel tragen sich selbst. */
  ariaKey?: TerminalI18nKey;
}

const ROWS: KeyDef[][] = [
  [
    { kind: "key", key: "esc", mod: null, label: "Esc" },
    { kind: "key", key: "tab", mod: null, label: "Tab" },
    { kind: "mod", key: null, mod: "ctrl", label: "Ctrl" },
    { kind: "mod", key: null, mod: "alt", label: "Alt" },
    { kind: "key", key: "pgup", mod: null, label: "PgUp" },
    { kind: "key", key: "pgdn", mod: null, label: "PgDn" },
    { kind: "key", key: "home", mod: null, label: "Home" },
    { kind: "key", key: "end", mod: null, label: "End" },
  ],
  [
    { kind: "key", key: "left", mod: null, label: "←", ariaKey: "terminal.key_left" },
    { kind: "key", key: "up", mod: null, label: "↑", ariaKey: "terminal.key_up" },
    { kind: "key", key: "down", mod: null, label: "↓", ariaKey: "terminal.key_down" },
    { kind: "key", key: "right", mod: null, label: "→", ariaKey: "terminal.key_right" },
    { kind: "key", key: "ins", mod: null, label: "Ins" },
    { kind: "key", key: "del", mod: null, label: "Del" },
    { kind: "key", key: "bksp", mod: null, label: "Bksp" },
    { kind: "key", key: "enter", mod: null, label: "⏎", ariaKey: "terminal.key_enter" },
  ],
];

interface TerminalKeysProps {
  disabled: boolean;
  sticky: KeyModifiers;
  onToggleSticky: (mod: "ctrl" | "alt") => void;
  onKey: (key: SpecialKey) => void;
}

export function TerminalKeys({ disabled, sticky, onToggleSticky, onKey }: TerminalKeysProps) {
  const hold = (e: { preventDefault(): void }) => e.preventDefault();
  return (
    <div class="terminal-keys" data-testid="terminal-keys" role="group" aria-label={tTerminal("terminal.keys_row")}>
      {ROWS.map((row, i) => (
        <div class="terminal-keys-row" key={i}>
          {row.map((def) =>
            def.kind === "mod" ? (
              <button
                key={def.label}
                type="button"
                class={`terminal-key terminal-key-mod${sticky[def.mod!] ? " armed" : ""}`}
                data-testid={`terminal-key-${def.mod}`}
                disabled={disabled}
                aria-pressed={sticky[def.mod!]}
                aria-label={def.mod === "ctrl" ? tTerminal("terminal.key_ctrl") : tTerminal("terminal.key_alt")}
                onPointerDown={hold}
                onContextMenu={hold}
                onClick={() => onToggleSticky(def.mod!)}
              >
                {def.label}
              </button>
            ) : (
              <button
                key={def.label}
                type="button"
                class="terminal-key"
                data-testid={`terminal-key-${def.key}`}
                disabled={disabled}
                aria-label={def.ariaKey ? tTerminal(def.ariaKey) : def.label}
                onPointerDown={hold}
                onContextMenu={hold}
                onClick={() => onKey(def.key!)}
              >
                {def.label}
              </button>
            ),
          )}
        </div>
      ))}
    </div>
  );
}
