/**
 * EPIC-P112 T112.32 — öffentliche Tür von terminal (D4).
 * TerminalIo-Defaults (node:* hinter Ports); Shell-/herdr-/PTY-Logik ohne presentation-I/O.
 */
import { setTerminalIoDefaults } from "./application/io-defaults.ts";
import type { TerminalIo } from "./application/ports.ts";
import { createNodeTerminalIo } from "./infrastructure/node-io.ts";
import { registerTerminalRoutes } from "./presentation/terminal.routes.ts";

/** Feature-Tür bindet node:*-Defaults, bevor Module ohne explizite Ports laufen. */
export function defaultTerminalIo(): TerminalIo {
  return createNodeTerminalIo();
}

setTerminalIoDefaults(defaultTerminalIo());

/** D4: genau ein Parameter, Felder Pflicht (kein `?`). */
export interface TerminalFeatureDeps {
  /** Datei-/Prozess-/Crypto-I/O — infrastructure liefert `createNodeTerminalIo()`. */
  io: TerminalIo;
}

/** D4: genau ein Parameter — setzt IO-Defaults für Shells/herdr/PTY/Routen. */
export function createTerminalFeature(deps: TerminalFeatureDeps): { io: TerminalIo } {
  setTerminalIoDefaults(deps.io);
  return { io: deps.io };
}

export type { TerminalIo } from "./application/ports.ts";
export { detectLocalShells, mergeLocalShells } from "./application/local-shells.ts";
export { findHerdrOnPath, herdrTerminalTarget } from "./application/herdr-target.ts";
export { registerTerminalRoutes };
export { type TerminalConfigEntry } from "./presentation/terminal.routes.ts";
