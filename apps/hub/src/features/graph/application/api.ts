import type { ProjectPathGuard } from "./ports.ts";

/**
 * EPIC-P106 T106.75: öffentliche Tür des graph-Features. Datei-Graph und
 * Projekt-Prüfer sind reine Verfahren ohne Instanzen; der einzige Hafen ist die
 * Pfadprüfung des Workspace. Verbraucher sind die Routen **desselben** Features
 * (`presentation/graph.routes.ts`) und die Composition. Andere Features dürften
 * hier nicht hereingreifen (D1) — sie müssten über `RouteContext` erschlossen werden.
 */
export { buildFileGraph } from "./scan.ts";
export { diagnoseGraph } from "./diagnose.ts";

export interface GraphApi {
  /** Darf dieser Projektpfad betreten werden (Wurzeln aus der Konfiguration)? */
  isPathAllowed: ProjectPathGuard;
}
