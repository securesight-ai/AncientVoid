/**
 * EPIC-P106 T106.43 — die öffentlichen Formen des Features `diagnostics`.
 * Verbraucher (app-Ebene, presentation, andere Features über `RouteContext`) importieren **nur**
 * diese Typen; `index.ts` und `infrastructure/` bleiben ihnen versperrt (EPIC-P101 §3.9 D2).
 */
import type { Diagnostic, DiagnosticsResult, FormatRequest, FormatResult, FormatterSettings, FormatterView, ProjectTrust } from "@ancientvoid/contracts";
import type { DiagnosticsOptions } from "./run.ts";

/** Zustand eines Prüfers im Bericht (derselbe Vorrat wie in `run.ts`). */
type ProviderSourceState = "ok" | "errors" | "not_configured" | "untrusted" | "timeout" | "failed";

/** Bericht eines Projekt-Prüfers: ein Zustand pro Provider, Meldungen über alle Dateien. */
interface ProjectDiagnosticsReport {
  source: { name: string; state: ProviderSourceState; detail: string | null };
  diagnostics: Diagnostic[];
}

/** Projekt-Freigabe für Prüfer, die Projektcode starten (ADR-0058 §9, nur ein Mensch setzt sie). */
export interface ProjectTrustPort {
  get(project: string): ProjectTrust;
  set(project: string, trusted: boolean, by: string | null): ProjectTrust;
}

/** Die Verfahren dieses Features — an die Ports der Composition gebunden. */
export interface DiagnosticsApi {
  runDiagnostics(root: string, path: string, opts: DiagnosticsOptions): Promise<DiagnosticsResult | null>;
  tscProjectDiagnostics(
    root: string,
    tsconfigs: readonly string[],
    opts: DiagnosticsOptions,
  ): Promise<ProjectDiagnosticsReport>;
  /** Prüft und formatiert Text aus dem Editor; schreibt nie. `null`: Datei nicht im Arbeitsordner. */
  formatText(root: string, path: string, draft: FormatRequest, opts: DiagnosticsOptions): Promise<FormatResult | null>;
  /** Welcher Formatter je Sprache gilt und was auf dem Hub installiert ist. */
  formatters: { view(): Promise<FormatterView>; save(next: FormatterSettings): void };
  trust: ProjectTrustPort;
}
