/**
 * EPIC-P106 T106.43 / EPIC-P112 T112.43 — die Fabrik des Features `diagnostics` (EPIC-P101 §3.9 D4).
 * Die Composition ist der einzige Ort, der sie aufruft; Verbraucher arbeiten auf `DiagnosticsApi`.
 */
import type { DiagnosticsApi } from "./application/api.ts";
import type { CodeProbePort, DiagnosticsIo, TrustDb } from "./application/ports.ts";
import { formatText } from "./application/format.ts";
import { formatterView, readFormatterSettings, saveFormatterSettings, type SettingsPort } from "./application/formatters.ts";
import { runDiagnostics, tscProjectDiagnostics } from "./application/run.ts";
import { ProjectTrustStore } from "./infrastructure/trust-store.ts";
import { createNodeDiagnosticsIo } from "./infrastructure/node-io.ts";

export function defaultDiagnosticsIo(): DiagnosticsIo {
  return createNodeDiagnosticsIo();
}

interface DiagnosticsPorts {
  /** Der Blick auf `code` — solange `code` in core wohnt, reicht ihn die Composition durch. */
  code: CodeProbePort;
  /** Die eine Hub-Datenbank für die Projekt-Freigaben (Weg B1). */
  db: TrustDb;
  /** Einstellungen des Hubs, hier die Formatter. */
  settings: SettingsPort;
  /** Datei-/Prozess-I/O — infrastructure liefert `createNodeDiagnosticsIo()`. */
  io: DiagnosticsIo;
  /** Prozessumgebung des Hubs; tsc bekommt daraus nur PATH und HOME (siehe RunOptions). */
  env: NodeJS.ProcessEnv;
}

/** D4: genau ein Pflicht-Parameter. */
export function createDiagnosticsFeature(ports: DiagnosticsPorts): DiagnosticsApi {
  const tscLocks = new Map<string, Promise<unknown>>();
  return {
    // Die Verfahren bleiben freie Funktionen; hier werden sie an die Häfen gebunden.
    runDiagnostics: (root, path, opts) => runDiagnostics(ports.code, root, path, { ...opts, io: ports.io, env: ports.env, tscLocks }),
    tscProjectDiagnostics: (root, tsconfigs, opts) => tscProjectDiagnostics(root, tsconfigs, { ...opts, io: ports.io, env: ports.env, tscLocks }),
    formatText: (root, path, draft, opts) => formatText(ports.code, root, path, draft, { ...opts, io: ports.io, env: ports.env, settings: readFormatterSettings(ports.settings) }),
    formatters: {
      view: () => formatterView(ports.io, ports.env, readFormatterSettings(ports.settings)),
      save: (next) => saveFormatterSettings(ports.settings, next),
    },
    trust: new ProjectTrustStore(ports.db),
  };
}

export type { DiagnosticsIo } from "./application/ports.ts";
