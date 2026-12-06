/**
 * EPIC-P106 T106.43 — die Fabrik des Features `diagnostics` (EPIC-P101 §3.9 D4).
 * Die Composition ist der einzige Ort, der sie aufruft; Verbraucher arbeiten auf `DiagnosticsApi`.
 */
import type { DiagnosticsApi } from "./application/api.ts";
import type { CodeProbePort, TrustDb } from "./application/ports.ts";
import { runDiagnostics, tscProjectDiagnostics } from "./application/run.ts";
import { ProjectTrustStore } from "./infrastructure/trust-store.ts";

interface DiagnosticsPorts {
  /** Der Blick auf `code` — solange `code` in core wohnt, reicht ihn die Composition durch. */
  code: CodeProbePort;
  /** Die eine Hub-Datenbank für die Projekt-Freigaben (Weg B1). */
  db: TrustDb;
}

/** D4: genau ein Pflicht-Parameter. */
export function createDiagnosticsFeature(ports: DiagnosticsPorts): DiagnosticsApi {
  return {
    // Die Verfahren bleiben freie Funktionen; hier werden sie an die Häfen gebunden.
    runDiagnostics: (root, path, opts) => runDiagnostics(ports.code, root, path, opts),
    tscProjectDiagnostics,
    trust: new ProjectTrustStore(ports.db),
  };
}
