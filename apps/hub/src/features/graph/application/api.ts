import type { GraphDiagFile, GraphDiagSource, GraphReport } from "@ancientvoid/contracts";
import type { TscProvider } from "./diagnose.ts";
import type { ProjectPathGuard } from "./ports.ts";
import type { GraphScanOptions } from "./scan.ts";

/**
 * EPIC-P106 T106.75 / T106.71-Nachzug: öffentliche Tür des graph-Features.
 * Scan und Diagnose sind Verfahren hinter gebundenen Häfen (`GraphIo` in
 * infrastructure); die Routen desselben Features und die Composition erreichen
 * sie über `GraphApi`. Andere Features dürften hier nicht hereingreifen (D1).
 */
export interface GraphApi {
  /** Darf dieser Projektpfad betreten werden (Wurzeln aus der Konfiguration)? */
  isPathAllowed: ProjectPathGuard;
  buildFileGraph(root: string, opts?: GraphScanOptions): Promise<GraphReport>;
  diagnoseGraph(
    root: string,
    paths: readonly string[],
    opts: { trusted: boolean; tsc?: TscProvider },
  ): Promise<{ sources: GraphDiagSource[]; byFile: GraphDiagFile[] }>;
  /** Trust-Schlüssel: realpath, sonst Eingabe (I/O hinter GraphIo). */
  canonicalPath(path: string): Promise<string>;
}
