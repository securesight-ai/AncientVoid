/**
 * Feature-Texte Knowledge — generiert (EPIC-P112 T112.60 / R6, T112.104).
 * Quelle: scripts/i18n-catalog/features.json — nicht von Hand pflegen.
 * tKnowledge(key): Schlüssel geprüft vom Compiler. tKnowledgeDynamic(key): zur Laufzeit gebildete
 * Schlüssel, nur im Namensraum des Eigentümers. Gemeinsame Texte (common) bleiben bei shared `t`.
 */
// shared `t` gereicht: eine Importzeile für eigene und gemeinsame Texte.
import { translate, t, type I18nParams } from "../../shared/i18n/index.ts";
export { t };

const de = {
  "knowledge.attached_sources": "Angebundene Wissensquellen",
  "knowledge.auth": "Auth:",
  "knowledge.bearer_token": "Bearer-Token",
  "knowledge.check": "Prüfen",
  "knowledge.choose_source": "Quelle wählen …",
  "knowledge.connect_needed": ". Suchen und Schreiben brauchen die Verbindung.",
  "knowledge.doc_capped": "Dokument gekappt (32-KB-Grenze).",
  "knowledge.edges": "Kanten",
  "knowledge.edit": "Bearbeiten",
  "knowledge.fusion": "Fusion",
  "knowledge.graph_capped": "Graph gekappt — Knoten-/Kantengrenze erreicht.",
  "knowledge.header_name": "Header-Name",
  "knowledge.knowledge_source": "Wissens-Quelle",
  "knowledge.knowledge_sources": "Wissensquellen",
  "knowledge.librarian": "Librarian",
  "knowledge.mcp_address": "MCP-Adresse",
  "knowledge.mcp_attach":
    "MCP-Wissensserver anbinden, z. B. den Librarian. Der Hub fragt sie für dich ab; Inhalte sind nur Text zum Lesen.",
  "knowledge.mcp_placeholder": "https://…/mcp",
  "knowledge.minScore": "minScore",
  "knowledge.neighbors": "Nachbarn",
  "knowledge.neighbors_of": "Nachbarn von",
  "knowledge.no_match": "Kein Treffer.",
  "knowledge.no_source": "Noch keine Wissensquelle angebunden.",
  "knowledge.no_source_yet":
    "Noch keine Wissens-Quelle angebunden — in den Einstellungen unter „Wissensquellen“ anlegen (URL + Token).",
  "knowledge.no_write_tool": "Diese Quelle bietet kein Schreib-Tool (kb_add) — nur lesen.",
  "knowledge.none": "Keine",
  "knowledge.note_text": "Text der Notiz …",
  "knowledge.note_to": "Notiz an „",
  "knowledge.offline_saved": "Offline — gespeicherter Stand",
  "knowledge.own_header": "Eigener Header",
  "knowledge.own_ref": "eigene ref (optional, z. B. notes/idee.md)",
  "knowledge.queue_approval": "Zur Freigabe vormerken",
  "knowledge.quote_approval": "“ — nur mit Freigabe",
  "knowledge.reload": "Neu laden",
  "knowledge.reload_sources": "Quellen neu laden",
  "knowledge.remove_token": "Token entfernen",
  "knowledge.result_capped": "Ergebnis gekappt — topK/Snippet-Grenze erreicht.",
  "knowledge.rrf": "rrf",
  "knowledge.search_brain": "Im Brain suchen …",
  "knowledge.sequential": "sequential",
  "knowledge.show_neighbors": "Nachbarn anzeigen",
  "knowledge.signin": "Anmeldung",
  "knowledge.token": "Token",
  "knowledge.token_stays": "Das Token bleibt am Hub und wird nie wieder angezeigt.",
  "knowledge.topK": "topK",
  "knowledge.use_in_notes": "Im Notizen-Bereich benutzen",
  "knowledge.x_api_key": "X-Api-Key",
} as const;

const en: Record<keyof typeof de, string> = {
  "knowledge.attached_sources": "Attached knowledge sources",
  "knowledge.auth": "Auth: ",
  "knowledge.bearer_token": "Bearer token",
  "knowledge.check": "Check",
  "knowledge.choose_source": "Select source …",
  "knowledge.connect_needed": ". Search and writing need the connection.",
  "knowledge.doc_capped": "Document capped (32 KB limit).",
  "knowledge.edges": "Edges",
  "knowledge.edit": "Edit",
  "knowledge.fusion": "Fusion",
  "knowledge.graph_capped": "graph capped — node/edge limit reached.",
  "knowledge.header_name": "Header name",
  "knowledge.knowledge_source": "Knowledge source",
  "knowledge.knowledge_sources": "Knowledge sources",
  "knowledge.librarian": "Librarian",
  "knowledge.mcp_address": "MCP address",
  "knowledge.mcp_attach":
    "Attach an MCP knowledge server, e.g. the Librarian. The hub queries it for you; contents are text to read only.",
  "knowledge.mcp_placeholder": "https://…/mcp",
  "knowledge.minScore": "minScore",
  "knowledge.neighbors": "Neighbors",
  "knowledge.neighbors_of": "Neighbors of ",
  "knowledge.no_match": "No match.",
  "knowledge.no_source": "No knowledge source attached yet.",
  "knowledge.no_source_yet":
    "No knowledge source attached yet — create one in settings under “Knowledge sources” (URL + token).",
  "knowledge.no_write_tool": "This source offers no write tool (kb_add) — read only.",
  "knowledge.none": "None",
  "knowledge.note_text": "Note text…",
  "knowledge.note_to": "Note to “",
  "knowledge.offline_saved": "Offline — saved state",
  "knowledge.own_header": "Own header",
  "knowledge.own_ref": "own ref (optional, e.g. notes/idea.md)",
  "knowledge.queue_approval": "Queue for approval",
  "knowledge.quote_approval": "” — approval only",
  "knowledge.reload": "Reload",
  "knowledge.reload_sources": "Reload sources",
  "knowledge.remove_token": "Remove token",
  "knowledge.result_capped": "Result capped — topK/snippet limit reached.",
  "knowledge.rrf": "rrf",
  "knowledge.search_brain": "Search the brain…",
  "knowledge.sequential": "sequential",
  "knowledge.show_neighbors": "Show neighbors",
  "knowledge.signin": "Sign-in",
  "knowledge.token": "Token ",
  "knowledge.token_stays": "The token stays on the hub and is never shown again.",
  "knowledge.topK": "topK",
  "knowledge.use_in_notes": "Use in the notes area",
  "knowledge.x_api_key": "X-Api-Key",
};

const catalogs = { de, en };

export type KnowledgeI18nKey = keyof typeof de;
export type KnowledgeI18nPattern = `knowledge.${string}`;

export function tKnowledge(key: KnowledgeI18nKey, params?: I18nParams): string {
  return translate(catalogs, key, params);
}

export function tKnowledgeDynamic(key: KnowledgeI18nPattern, params?: I18nParams): string {
  return translate(catalogs, key, params);
}
