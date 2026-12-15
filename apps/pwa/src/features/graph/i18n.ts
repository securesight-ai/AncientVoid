/**
 * Feature-Texte Graph — generiert (EPIC-P112 T112.60 / R6, T112.104).
 * Quelle: scripts/i18n-catalog/features.json — nicht von Hand pflegen.
 * tGraph(key): Schlüssel geprüft vom Compiler. tGraphDynamic(key): zur Laufzeit gebildete
 * Schlüssel, nur im Namensraum des Eigentümers. Gemeinsame Texte (common) bleiben bei shared `t`.
 */
// shared `t` gereicht: eine Importzeile für eigene und gemeinsame Texte.
import { translate, t, type I18nParams } from "../../shared/i18n/index.ts";
export { t };

const de = {
  "graph.categories": "Kategorien",
  "graph.check_failed": "Prüfung fehlgeschlagen:",
  "graph.check_graph": "Graph prüfen",
  "graph.dead_files": "Tote Dateien",
  "graph.dead_only": "Nur tote",
  "graph.errors_in": "Fehler in",
  "graph.errors_only": "Nur Fehler",
  "graph.exit_fullscreen": "Vollbild verlassen",
  "graph.exit_fullscreen_esc": "Vollbild verlassen (Esc)",
  "graph.exit_fullscreen_x": "✕ Vollbild verlassen",
  "graph.expand_list": "Liste aufklappen",
  "graph.files": "Dateien",
  "graph.files_shown": "Dateien gezeigt — Filter verfeinern.",
  "graph.filter": "Filter",
  "graph.fit": "Einpassen",
  "graph.fullscreen": "Vollbild",
  "graph.galaxy": "Galaxie",
  "graph.graph_capped": "Graph gekappt:",
  "graph.graph_not_loadable": "Graph nicht ladbar:",
  "graph.incoming_arrow": "eingehend, Pfeil zur Auswahl",
  "graph.inflow_frag": "· Zufluss",
  "graph.loading_graph": "Lade Graph …",
  "graph.location": "Ort",
  "graph.low_framerate": "Bildrate zu niedrig — Namen, Pulse und Leuchten reduziert",
  "graph.no_files_target": "Keine Dateien im Ziel gefunden.",
  "graph.no_match": "Kein Treffer",
  "graph.none": "keine",
  "graph.open": "Öffnen",
  "graph.open_file": "Datei öffnen",
  "graph.outgoing_arrow": "ausgehend, Pfeil zum Nachbarn",
  "graph.outgoing_frag": "· Ausgehend",
  "graph.repo": "Repo",
  "graph.search_file": "Datei suchen",
  "graph.search_files": "Dateien suchen",
  "graph.selection": "Auswahl",
  "graph.show_entire": "Ganze Galaxie zeigen",
  "graph.simplified": "Vereinfacht",
  "graph.systems": "Systeme",
  "graph.two_steps": "2 Schritte",
  "graph.used": "Verwendet",
  "graph.used_by": "Wird verwendet von",
} as const;

const en: Record<keyof typeof de, string> = {
  "graph.categories": "Categories",
  "graph.check_failed": "Check failed: ",
  "graph.check_graph": "Check graph",
  "graph.dead_files": "Dead files ",
  "graph.dead_only": "Dead only",
  "graph.errors_in": "errors in ",
  "graph.errors_only": "Errors only",
  "graph.exit_fullscreen": "Exit full screen",
  "graph.exit_fullscreen_esc": "Exit full screen (Esc)",
  "graph.exit_fullscreen_x": "✕ Exit full screen",
  "graph.expand_list": "Expand list",
  "graph.files": "Files",
  "graph.files_shown": "files shown — refine filters.",
  "graph.filter": "Filter",
  "graph.fit": "Fit",
  "graph.fullscreen": "Full screen",
  "graph.galaxy": "Galaxy",
  "graph.graph_capped": "Graph capped: ",
  "graph.graph_not_loadable": "Graph not loadable: ",
  "graph.incoming_arrow": "incoming, arrow to the selection",
  "graph.inflow_frag": "· Inflow ",
  "graph.loading_graph": "Loading graph …",
  "graph.location": "Location",
  "graph.low_framerate": "Frame rate too low — names, pulses, and glow reduced",
  "graph.no_files_target": "No files found in the target.",
  "graph.no_match": "No match",
  "graph.none": "none",
  "graph.open": "Open",
  "graph.open_file": "Open file",
  "graph.outgoing_arrow": "outgoing, arrow to the neighbor",
  "graph.outgoing_frag": "· Outgoing ",
  "graph.repo": "Repo",
  "graph.search_file": "Search file",
  "graph.search_files": "Search files",
  "graph.selection": "Selection",
  "graph.show_entire": "Show entire galaxy",
  "graph.simplified": "Simplified",
  "graph.systems": "Systems ",
  "graph.two_steps": "2 steps",
  "graph.used": "Used",
  "graph.used_by": "Used by",
};

const catalogs = { de, en };

export type GraphI18nKey = keyof typeof de;
export type GraphI18nPattern = `graph.${string}`;

export function tGraph(key: GraphI18nKey, params?: I18nParams): string {
  return translate(catalogs, key, params);
}

export function tGraphDynamic(key: GraphI18nPattern, params?: I18nParams): string {
  return translate(catalogs, key, params);
}
