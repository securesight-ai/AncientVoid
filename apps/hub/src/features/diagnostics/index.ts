/**
 * EPIC-P106 T106.43 / EPIC-P112 T112.43 — die Fabrik des Features `diagnostics` (EPIC-P101 §3.9 D4).
 * Die Composition ist der einzige Ort, der sie aufruft; Verbraucher arbeiten auf `DiagnosticsApi`.
 * DiagnosticsIo-Defaults (node:* hinter Ports).
 */
import type { DiagnosticsApi } from "./application/api.ts";
import { setDiagnosticsIoDefaults } from "./application/io-defaults.ts";
import type { CodeProbePort, DiagnosticsIo, TrustDb } from "./application/ports.ts";
import { runDiagnostics, tscProjectDiagnostics } from "./application/run.ts";
import { ProjectTrustStore } from "./infrastructure/trust-store.ts";
import { createNodeDiagnosticsIo } from "./infrastructure/node-io.ts";

/** Feature-Tür bindet node:*-Defaults, bevor Module ohne explizite Ports laufen. */
export function defaultDiagnosticsIo(): DiagnosticsIo {
  return createNodeDiagnosticsIo();
}

setDiagnosticsIoDefaults(defaultDiagnosticsIo());

interface DiagnosticsPorts {
  /** Der Blick auf `code` — solange `code` in core wohnt, reicht ihn die Composition durch. */
  code: CodeProbePort;
  /** Die eine Hub-Datenbank für die Projekt-Freigaben (Weg B1). */
  db: TrustDb;
  /** Datei-/Prozess-I/O — infrastructure liefert `createNodeDiagnosticsIo()`. */
  io: DiagnosticsIo;
}

/** D4: genau ein Pflicht-Parameter. */
export function createDiagnosticsFeature(ports: DiagnosticsPorts): DiagnosticsApi {
  setDiagnosticsIoDefaults(ports.io);
  return {
    // Die Verfahren bleiben freie Funktionen; hier werden sie an die Häfen gebunden.
    runDiagnostics: (root, path, opts) => runDiagnostics(ports.code, root, path, { ...opts, io: ports.io }),
    tscProjectDiagnostics: (root, tsconfigs, opts) => tscProjectDiagnostics(root, tsconfigs, { ...opts, io: ports.io }),
    trust: new ProjectTrustStore(ports.db),
  };
}

export type { DiagnosticsIo } from "./application/ports.ts";
