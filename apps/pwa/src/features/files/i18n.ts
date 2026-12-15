/**
 * Feature-Texte Files — generiert (EPIC-P112 T112.60 / R6, T112.104).
 * Quelle: scripts/i18n-catalog/features.json — nicht von Hand pflegen.
 * tFiles(key): Schlüssel geprüft vom Compiler. tFilesDynamic(key): zur Laufzeit gebildete
 * Schlüssel, nur im Namensraum des Eigentümers. Gemeinsame Texte (common) bleiben bei shared `t`.
 */
// shared `t` gereicht: eine Importzeile für eigene und gemeinsame Texte.
import { translate, t, type I18nParams } from "../../shared/i18n/index.ts";
export { t };

const de = {
  "files.approve_project": "Projekt für Prüfer freigeben",
  "files.binary_no_preview": "Binärinhalt — kein Textvorschau für diesen Blob.",
  "files.byte_offset": "Byte-Offset",
  "files.bytes": "Bytes",
  "files.bytes_frag": "· Bytes",
  "files.case": "Groß/klein",
  "files.characters": "Zeichen (Text unverändert).",
  "files.choose_session_project": "Wähle eine Session oder ein Projekt.",
  "files.choose_source": "Quelle wählen …",
  "files.close_files": "Dateien schließen",
  "files.codec_missing":
    "Dieser Browser kann die Datei nicht abspielen/anzeigen (Codec/Format). Download oder Hex zeigen die Originalbytes.",
  "files.detach_tree": "Herauslösen: ein Fenster mit Baum und allen offenen Dateien",
  "files.diagnose": "Diagnose",
  "files.download": "Download",
  "files.drag_out_tree":
    "Aus dem Fenster ziehen: ein Fenster mit Baum und allen offenen Dateien",
  "files.edit": "Bearbeiten",
  "files.edit_content": "Dateiinhalt",
  "files.edit_discard": "Ungespeicherte Änderungen verwerfen?",
  "files.edit_load_failed": "Datei konnte nicht vollständig geladen werden.",
  "files.edit_save_failed": "Datei konnte nicht gespeichert werden.",
  "files.empty": "leer",
  "files.empty_file": "Leere Datei (0 Bytes).",
  "files.entries": "Einträge",
  "files.feedback_open": "Feedback (",
  "files.file_as_of": "Stand der Datei:",
  "files.file_changed":
    "Die Datei hat sich geändert (Agent oder Editor). Bisher gelesene Abschnitte passen nicht mehr zusammen.",
  "files.file_changed_check":
    "Die Datei hat sich seit dieser Prüfung geändert — Ergebnis veraltet, bitte neu prüfen.",
  "files.file_source": "Dateiquelle",
  "files.find": "Suchen",
  "files.findings_need_session":
    "Befunde gesammelt — Feedback braucht eine Session als Quelle (nicht ein Projektordner).",
  "files.further": "Weitere",
  "files.hex": "Hex",
  "files.hex_original": "— Hex zeigt die Originalbytes.",
  "files.hex_original_quote": "— „Hex“ zeigt die Originalbytes.",
  "files.hex_reads_to2": "). Die Hex-Ansicht liest die Datei bis zum letzten Byte.",
  "files.history_at": "Historie @",
  "files.ignored": "Ignoriertes",
  "files.ignored_hidden": "ignorierte Einträge ausgeblendet",
  "files.into_composer": "In den Composer",
  "files.jump_byte": "Zu Byte-Offset springen",
  "files.jump_line": "Zu Zeile springen",
  "files.line": "Zeile",
  "files.lines": "Zeilen",
  "files.list_truncated": "Liste gekürzt.",
  "files.load_entries": "Einträge laden",
  "files.loading_history": "lädt Historie …",
  "files.mermaid_diagram": "Mermaid-Diagramm",
  "files.mermaid_not_rendered": "Mermaid nicht gerendert:",
  "files.mermaid_rendering": "Diagramm wird gerendert …",
  "files.more_lines": "weitere Zeilen — „Text“ liest die Datei vollständig.",
  "files.more_messages": "weitere Meldungen in anderen Dateien des Projektchecks.",
  "files.next_section": "Nächster Abschnitt",
  "files.no_download": "kein Download",
  "files.no_inline_pdf":
    "Dieser Browser zeigt PDFs nicht inline an — bitte „Download“ nutzen.",
  "files.no_valid_json": "Kein gültiges JSON:",
  "files.no_valid_yaml": "Kein gültiges YAML:",
  "files.note": "Anmerkung",
  "files.open_hex": "Hex öffnen",
  "files.outdated": "Veraltet:",
  "files.packed": "gepackt",
  "files.prev_section": "Voriger Abschnitt",
  "files.preview": "Vorschau",
  "files.read_only":
    "Nur Lesen — es wird nichts ausgeführt, HTML-/Skript-Ausgaben werden nicht dargestellt.",
  "files.reload": "Neu laden",
  "files.remove_finding": "Befund entfernen",
  "files.remove_reselect": "— Befund entfernen und neu auswählen.",
  "files.resize_width": "Breite ändern",
  "files.revision_frag": "· Revision",
  "files.revision_state": "— Stand dieser Revision (nicht der aktuelle Worktree)",
  "files.search_in_file": "In Datei suchen",
  "files.search_whole": "Suchen (ganze Datei)",
  "files.secured_preview":
    "Gesicherte Vorschau: keine Skripte, kein Netzwerk, keine Formulare.",
  "files.send_session": "An Session senden",
  "files.sheet_truncated":
    "Tabelle gekürzt — mehr als 2.000 Zeilen oder 200 Spalten; die ganze Datei steht im Download.",
  "files.size": "Größe",
  "files.source_code": "— Quelltext:",
  "files.syntax_off": "Syntaxfarben aus: Abschnitt größer als",
  "files.text": "Text",
  "files.text_unchanged": ". „Text“ zeigt die Datei unverändert.",
  "files.to_feedback": "zum Feedback",
  "files.toc_no_unpacking": "Inhaltsverzeichnis — es wird nichts entpackt.",
  "files.too_big_hex": "Zu groß für den Browser-Speicher — Hex liest bis zum letzten Byte",
  "files.too_large_preview": "ist zu groß für eine Vorschau (Grenze",
  "files.tree": "Baum",
  "files.tree_open_move": "Baum und offene Dateien in eigenes Fenster",
  "files.tree_open_own": "Baum und offene Dateien in eigenem Fenster",
  "files.tsc_project":
    "tsc kommt aus dem Projekt (node_modules) — Projektcode darf nur mit Freigabe laufen.",
  "files.view": "Ansicht",
  "files.word_wrap": "Umbruch",
} as const;

const en: Record<keyof typeof de, string> = {
  "files.approve_project": "Approve project for checkers",
  "files.binary_no_preview": "Binary content — no text preview for this blob.",
  "files.byte_offset": "Byte offset",
  "files.bytes": "Bytes ",
  "files.bytes_frag": "· Bytes ",
  "files.case": "Case",
  "files.characters": "characters (text unchanged).",
  "files.choose_session_project": "Select a session or a project.",
  "files.choose_source": "Select source …",
  "files.close_files": "Close files",
  "files.codec_missing":
    "This browser cannot play/display this file (codec/format). Download or hex shows the original bytes.",
  "files.detach_tree": "Detach: a window with the tree and all open files",
  "files.diagnose": "Diagnostics",
  "files.download": "Download",
  "files.drag_out_tree": "Drag out of the window: a window with the tree and all open files",
  "files.edit": "Edit",
  "files.edit_content": "File contents",
  "files.edit_discard": "Discard unsaved changes?",
  "files.edit_load_failed": "Could not load the complete file.",
  "files.edit_save_failed": "Could not save the file.",
  "files.empty": "empty",
  "files.empty_file": "Empty file (0 bytes).",
  "files.entries": "Entries",
  "files.feedback_open": "Feedback (",
  "files.file_as_of": "File as of: ",
  "files.file_changed":
    "The file has changed (agent or editor). Previously read sections no longer line up.",
  "files.file_changed_check":
    "The file has changed since this check — result outdated, please re-check.",
  "files.file_source": "File source",
  "files.find": "Search",
  "files.findings_need_session":
    "Findings collected — feedback needs a session as source (not a project folder).",
  "files.further": "Further ",
  "files.hex": "Hex",
  "files.hex_original": "— hex shows the original bytes.",
  "files.hex_original_quote": "— “Hex” shows the original bytes.",
  "files.hex_reads_to2": "). The hex view reads the file up to the last byte.",
  "files.history_at": "History @ ",
  "files.ignored": "Ignored entries",
  "files.ignored_hidden": "ignored entries hidden",
  "files.into_composer": "Into the composer",
  "files.jump_byte": "Jump to byte offset",
  "files.jump_line": "Jump to line",
  "files.line": "Line",
  "files.lines": "Lines",
  "files.list_truncated": "List truncated.",
  "files.load_entries": "Load entries",
  "files.loading_history": "loading history…",
  "files.mermaid_diagram": "Mermaid diagram",
  "files.mermaid_not_rendered": "Mermaid not rendered: ",
  "files.mermaid_rendering": "Rendering diagram…",
  "files.more_lines": "more lines — “Text” reads the file completely.",
  "files.more_messages": "more messages in other files of the project check.",
  "files.next_section": "Next section",
  "files.no_download": "no download",
  "files.no_inline_pdf": "This browser does not show PDFs inline — please use “Download”.",
  "files.no_valid_json": "No valid JSON: ",
  "files.no_valid_yaml": "No valid YAML: ",
  "files.note": "Note",
  "files.open_hex": "Open hex",
  "files.outdated": "Outdated: ",
  "files.packed": "packed",
  "files.prev_section": "Previous section",
  "files.preview": "Preview",
  "files.read_only": "Read only — nothing is executed, HTML/script output is not rendered.",
  "files.reload": "Reload",
  "files.remove_finding": "Remove finding",
  "files.remove_reselect": "— remove the finding and re-select.",
  "files.resize_width": "Resize width",
  "files.revision_frag": "· Revision ",
  "files.revision_state": "— state of this revision (not the current worktree)",
  "files.search_in_file": "Search in file",
  "files.search_whole": "Search (whole file)",
  "files.secured_preview": "Secured preview: no scripts, no network, no forms.",
  "files.send_session": "Send to session",
  "files.sheet_truncated":
    "Sheet cut — more than 2,000 rows or 200 columns; the full file is in the download.",
  "files.size": "Size",
  "files.source_code": "— source code:",
  "files.syntax_off": "Syntax colors off: section larger than ",
  "files.text": "Text",
  "files.text_unchanged": ". “Text” shows the file unchanged.",
  "files.to_feedback": "to feedback",
  "files.toc_no_unpacking": "Table of contents — nothing is unpacked.",
  "files.too_big_hex": "Too big for browser memory — hex reads up to the last byte",
  "files.too_large_preview": "is too large for a preview (limit ",
  "files.tree": "Tree",
  "files.tree_open_move": "Tree and open files to their own window",
  "files.tree_open_own": "Tree and open files in their own window",
  "files.tsc_project":
    "tsc comes from the project (node_modules) — project code may only run with approval.",
  "files.view": "View",
  "files.word_wrap": "Word wrap",
};

const catalogs = { de, en };

export type FilesI18nKey = keyof typeof de;
export type FilesI18nPattern = `files.${string}`;

export function tFiles(key: FilesI18nKey, params?: I18nParams): string {
  return translate(catalogs, key, params);
}

export function tFilesDynamic(key: FilesI18nPattern, params?: I18nParams): string {
  return translate(catalogs, key, params);
}
