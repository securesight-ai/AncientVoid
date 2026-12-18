/**
 * EPIC-P112 T112.32 — öffentliche Tür von terminal (D4).
 * TerminalIo als Parameter (node:* hinter Ports); Shell-/herdr-/PTY-Logik ohne presentation-I/O.
 */
import type { TerminalIo } from "./application/ports.ts";
import { createNodeTerminalIo } from "./infrastructure/node-io.ts";
import { registerTerminalRoutes } from "./presentation/terminal.routes.ts";

/** Node-Implementierung des I/O-Ports; die Composition reicht sie durch. */
export function defaultTerminalIo(): TerminalIo {
  return createNodeTerminalIo();
}

/** D4: genau ein Parameter, Felder Pflicht (kein `?`). */
export interface TerminalFeatureDeps {
  /** Datei-/Prozess-/Crypto-I/O — infrastructure liefert `createNodeTerminalIo()`. */
  io: TerminalIo;
}

/** D4: genau ein Parameter — reicht das I/O für Shells/herdr/PTY/Routen durch. */
export function createTerminalFeature(deps: TerminalFeatureDeps): { io: TerminalIo } {
  return { io: deps.io };
}

export type { TerminalIo } from "./application/ports.ts";
export { detectLocalShells, mergeLocalShells } from "./application/local-shells.ts";
export { findHerdrOnPath, herdrTerminalTarget } from "./application/herdr-target.ts";
export { registerTerminalRoutes };
export { type TerminalConfigEntry } from "./presentation/terminal.routes.ts";
