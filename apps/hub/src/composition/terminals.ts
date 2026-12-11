/**
 * Composition: Terminal-Ziele des Hubs (aus legacy.ts gelöst, EPIC-P106 T106.67).
 * ADR-0087 Nachtrag 2026-11-28: herdr aus PATH (Nutzerentscheid — läuft als TUI im Terminal-Tab,
 * die Panes hält der herdr-Server) steht vor den Shells, damit es ohne Config-Ziele Standard ist;
 * config first bleibt. ADR-0087 Nachtrag 2026-11-23: installierte Shells des Hub-Hosts werden
 * automatisch angeboten — config first, Duplikate überspringen.
 */
import type { HubConfig } from "./config.ts";
import { detectLocalShells, mergeLocalShells } from "../features/terminal/presentation/local-shells.ts";
import { findHerdrOnPath, herdrTerminalTarget } from "../features/terminal/presentation/herdr-target.ts";

export function wireTerminals(config: Pick<HubConfig, "terminals" | "terminalAutodetect">) {
  const herdr = config.terminalAutodetect ? herdrTerminalTarget(config.terminals, findHerdrOnPath(process.env.PATH ?? "")) : null;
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
