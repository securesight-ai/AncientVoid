/**
 * EPIC-P112 T112.32 — Composition verdrahtet die terminal-Tür (D4).
 * ADR-0087 Nachtrag 2026-11-28: herdr aus PATH (Nutzerentscheid — läuft als TUI im Terminal-Tab,
 * die Panes hält der herdr-Server) steht vor den Shells, damit es ohne Config-Ziele Standard ist;
 * config first bleibt. ADR-0087 Nachtrag 2026-11-23: installierte Shells des Hub-Hosts werden
 * automatisch angeboten — config first, Duplikate überspringen.
 * I/O hinter TerminalIo; Production: defaultTerminalIo().
 */
import type { HubConfig } from "./config.ts";
import {
  createTerminalFeature,
  defaultTerminalIo,
  detectLocalShells,
  findHerdrOnPath,
  herdrTerminalTarget,
  mergeLocalShells,
  type TerminalConfigEntry,
  type TerminalIo,
} from "../features/terminal/index.ts";

export interface WireTerminalInput {
  /** Tests können den Port überschreiben; Production: defaultTerminalIo(). */
  io?: TerminalIo;
}

/** Setzt TerminalIo-Defaults (N9-Tür); Aufruf vor Routen/Autodetect. */
function wireTerminal(input: WireTerminalInput = {}): { io: TerminalIo } {
  return createTerminalFeature({ io: input.io ?? defaultTerminalIo() });
}

/**
 * Allowlist + Autodetect (herdr, lokale Shells) für HubAppDeps.terminals.
 * Ruft wireTerminal, damit Defaults stehen, bevor detect/find laufen.
 */
export function wireTerminals(
  config: Pick<HubConfig, "terminals" | "terminalAutodetect">,
  input: WireTerminalInput = {},
): TerminalConfigEntry[] {
  wireTerminal(input);
  const herdr = config.terminalAutodetect
    ? herdrTerminalTarget(config.terminals, findHerdrOnPath(process.env.PATH ?? ""))
    : null;
  return [
    ...config.terminals.map((t) => ({
      id: t.id,
      label: t.label,
      ...(t.ssh ? { ssh: t.ssh } : {}),
      ...(t.local ? { local: true as const } : {}),
      ...(t.local && t.shell ? { shell: t.shell } : {}),
    })),
    ...(herdr ? [herdr] : []),
    ...(config.terminalAutodetect ? mergeLocalShells(config.terminals, detectLocalShells()) : []),
  ];
}
