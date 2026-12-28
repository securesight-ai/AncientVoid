/**
 * Feature-Texte Vault — generiert (EPIC-P112 T112.60 / R6, T112.104).
 * Quelle: scripts/i18n-catalog/features.json — nicht von Hand pflegen.
 * tv(key): Schlüssel geprüft vom Compiler. tvDynamic(key): zur Laufzeit gebildete
 * Schlüssel, nur im Namensraum des Eigentümers. Gemeinsame Texte (common) bleiben bei shared `t`.
 */
// shared `t` gereicht: eine Importzeile für eigene und gemeinsame Texte.
import { translate, t, type I18nParams } from "../../shared/i18n/index.ts";
export { t };

const de = {
  "vault.change_folder": "Ordner wechseln",
  "vault.choose_target": "Zielordner für Notizen wählen",
  "vault.collection": "Sammlung",
  "vault.conflict_show": "Andere Fassung ansehen",
  "vault.copied": "Kopiert",
  "vault.copy": "Kopieren",
  "vault.copy_binary": "Kein Text — nicht kopierbar",
  "vault.copy_failed": "Kopie konnte nicht angelegt werden. Dein Text steht weiter im Editor.",
  "vault.copy_kept": "Deine Fassung liegt jetzt in „{name}“.",
  "vault.copy_suffix": "Kopie",
  "vault.copy_too_large": "Zu groß zum Kopieren",
  "vault.count_many": "{count} Notizen",
  "vault.count_one": "1 Notiz",
  "vault.count_pinned": "{count} angeheftet",
  "vault.create": "Anlegen",
  "vault.draft_found": "Auf diesem Gerät liegt ungespeicherter Text zu dieser Notiz.",
  "vault.draft_resume": "Weiterschreiben",
  "vault.edit": "Bearbeiten",
  "vault.edited_at": "Zuletzt bearbeitet {time}",
  "vault.editor_view": "Ansicht im Editor",
  "vault.entry_points": "Startpunkte",
  "vault.file_in_own_window": "Datei in eigenes Fenster",
  "vault.format_markdown": "Markdown",
  "vault.group_all": "Alle Notizen",
  "vault.group_more": "Weitere Notizen",
  "vault.group_pinned": "Angeheftet",
  "vault.keep_both": "Beide behalten",
  "vault.keep_mine": "Meine speichern",
  "vault.knowledge": "Wissen",
  "vault.list_capped": "Liste gekappt — sehr viele Dateien im Vault-Ordner.",
  "vault.load_folder": "Ordner laden …",
  "vault.new_note": "Neue Notiz",
  "vault.new_note_md": "Neue Notiz (nur .md)",
  "vault.not_allowed": "nicht erlaubt",
  "vault.note_changed":
    "Die Notiz hat sich unterdessen geändert. Beide Fassungen sind noch da, gespeichert wird erst nach deiner Wahl.",
  "vault.notes": "Notizen",
  "vault.notes_area": "Notizen-Bereich",
  "vault.nothing_open": "Wähle eine Notiz aus der Liste oder lege eine neue an.",
  "vault.obsidian_hint":
    "Öffnet diese Notiz im Vault „{vault}“ in Obsidian auf diesem Gerät. Passiert nichts, fehlt Obsidian hier oder es kennt den Vault nicht — die Notiz bleibt offen.",
  "vault.offline_locked":
    "Offline. Speichern gesperrt, dein Text bleibt auf diesem Gerät und geht danach von selbst hinaus.",
  "vault.open_in_obsidian": "In Obsidian öffnen",
  "vault.or_absolute": "… oder absoluten Pfad eingeben, z. B. /home/dev/notizen",
  "vault.own_window": "Eigenes Fenster",
  "vault.pane_preview": "Vorschau",
  "vault.pane_text": "Text",
  "vault.parent_folder": "← übergeordneter Ordner",
  "vault.pin": "Anheften",
  "vault.pinned": "Angeheftet",
  "vault.recent_folders": "Zuletzt genutzt",
  "vault.search_note": "Notiz suchen",
  "vault.search_note2": "Notiz suchen…",
  "vault.status_conflict": "Konflikt, nicht gespeichert",
  "vault.status_dirty": "ungespeichert",
  "vault.status_draft": "ungespeichert, Entwurf auf diesem Gerät",
  "vault.status_saved": "gespeichert",
  "vault.status_saving": "speichere …",
  "vault.switch_note": "{folder} · Notizen wechseln",
  "vault.take_theirs": "Andere übernehmen",
  "vault.unpin": "Nicht mehr anheften",
  "vault.vault_loading": "Vault lädt…",
  "vault.vault_markdown":
    "Der Knowledge Vault legt und bearbeitet ausschließlich Markdown-Dateien in diesem Ordner.",
  "vault.vault_path": "Vault-Ordner als Pfad eingeben",
  "vault.view": "Ansehen",
} as const;

const en: Record<keyof typeof de, string> = {
  "vault.change_folder": "Change folder",
  "vault.choose_target": "Choose target folder for notes",
  "vault.collection": "Collection",
  "vault.conflict_show": "View the other version",
  "vault.copied": "Copied",
  "vault.copy": "Copy",
  "vault.copy_binary": "Not text — cannot copy",
  "vault.copy_failed": "Could not create the copy. Your text is still in the editor.",
  "vault.copy_kept": "Your version is now in “{name}”.",
  "vault.copy_suffix": "Copy",
  "vault.copy_too_large": "Too large to copy",
  "vault.count_many": "{count} notes",
  "vault.count_one": "1 note",
  "vault.count_pinned": "{count} pinned",
  "vault.create": "Create",
  "vault.draft_found": "This device holds unsaved text for this note.",
  "vault.draft_resume": "Continue writing",
  "vault.edit": "Edit",
  "vault.edited_at": "Last edited {time}",
  "vault.editor_view": "Editor view",
  "vault.entry_points": "Entry points",
  "vault.file_in_own_window": "File in own window",
  "vault.format_markdown": "Markdown",
  "vault.group_all": "All notes",
  "vault.group_more": "More notes",
  "vault.group_pinned": "Pinned",
  "vault.keep_both": "Keep both",
  "vault.keep_mine": "Save mine",
  "vault.knowledge": "Knowledge",
  "vault.list_capped": "List capped — very many files in the vault folder.",
  "vault.load_folder": "Load folder …",
  "vault.new_note": "New note",
  "vault.new_note_md": "New note (.md only)",
  "vault.not_allowed": "not allowed",
  "vault.note_changed":
    "The note changed in the meantime. Both versions are still here, nothing is saved until you choose.",
  "vault.notes": "Notes",
  "vault.notes_area": "Notes area",
  "vault.nothing_open": "Pick a note from the list or create a new one.",
  "vault.obsidian_hint":
    "Opens this note in vault \"{vault}\" in Obsidian on this device. If nothing happens, Obsidian is missing here or does not know the vault — the note stays open.",
  "vault.offline_locked":
    "Offline. Saving is locked, your text stays on this device and is sent once you are back.",
  "vault.open_in_obsidian": "Open in Obsidian",
  "vault.or_absolute": "… or enter an absolute path, e.g. /home/dev/notes",
  "vault.own_window": "Own window",
  "vault.pane_preview": "Preview",
  "vault.pane_text": "Text",
  "vault.parent_folder": "← parent folder",
  "vault.pin": "Pin",
  "vault.pinned": "Pinned",
  "vault.recent_folders": "Recently used",
  "vault.search_note": "Search note",
  "vault.search_note2": "Search note…",
  "vault.status_conflict": "Conflict, not saved",
  "vault.status_dirty": "unsaved",
  "vault.status_draft": "unsaved, draft on this device",
  "vault.status_saved": "saved",
  "vault.status_saving": "saving …",
  "vault.switch_note": "{folder} · Switch notes",
  "vault.take_theirs": "Take theirs",
  "vault.unpin": "Unpin",
  "vault.vault_loading": "Vault loading…",
  "vault.vault_markdown":
    "The knowledge vault stores and edits Markdown files in this folder only.",
  "vault.vault_path": "Enter vault folder as path",
  "vault.view": "View",
};

const catalogs = { de, en };

export type VaultI18nKey = keyof typeof de;
export type VaultI18nPattern = `vault.${string}`;

export function tv(key: VaultI18nKey, params?: I18nParams): string {
  return translate(catalogs, key, params);
}

export function tvDynamic(key: VaultI18nPattern, params?: I18nParams): string {
  return translate(catalogs, key, params);
}
