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
  "vault.back_to_list": "← Liste",
  "vault.change_folder": "Ordner wechseln",
  "vault.choose_target": "Zielordner für Notizen wählen",
  "vault.copied": "Kopiert",
  "vault.copy": "Kopieren",
  "vault.copy_binary": "Kein Text — nicht kopierbar",
  "vault.copy_too_large": "Zu groß zum Kopieren",
  "vault.create": "Anlegen",
  "vault.edit": "Bearbeiten",
  "vault.entry_points": "Startpunkte",
  "vault.file_in_own_window": "Datei in eigenes Fenster",
  "vault.knowledge": "Wissen",
  "vault.list_capped": "Liste gekappt — sehr viele Dateien im Vault-Ordner.",
  "vault.load_folder": "Ordner laden …",
  "vault.new_note": "Neue Notiz",
  "vault.new_note_md": "Neue Notiz (nur .md)",
  "vault.not_allowed": "nicht erlaubt",
  "vault.note_changed":
    "Die Notiz hat sich unterdessen geändert — neu laden und erneut versuchen (kein stiller Verlust).",
  "vault.notes": "Notizen",
  "vault.notes_area": "Notizen-Bereich",
  "vault.obsidian_hint":
    "Öffnet diese Notiz im Vault „{vault}“ in Obsidian auf diesem Gerät. Passiert nichts, fehlt Obsidian hier oder es kennt den Vault nicht — die Notiz bleibt offen.",
  "vault.offline_locked": "Offline — Speichern gesperrt, der Text bleibt im Fenster.",
  "vault.open_in_obsidian": "In Obsidian öffnen",
  "vault.or_absolute": "… oder absoluten Pfad eingeben, z. B. /home/dev/notizen",
  "vault.own_window": "⧉ Eigenes Fenster",
  "vault.parent_folder": "← übergeordneter Ordner",
  "vault.search_note": "Notiz suchen",
  "vault.search_note2": "Notiz suchen…",
  "vault.vault_loading": "Vault lädt…",
  "vault.vault_markdown":
    "Der Knowledge Vault legt und bearbeitet ausschließlich Markdown-Dateien in diesem Ordner.",
  "vault.vault_path": "Vault-Ordner als Pfad eingeben",
  "vault.view": "Ansehen",
} as const;

const en: Record<keyof typeof de, string> = {
  "vault.back_to_list": "← List",
  "vault.change_folder": "Change folder",
  "vault.choose_target": "Choose target folder for notes",
  "vault.copied": "Copied",
  "vault.copy": "Copy",
  "vault.copy_binary": "Not text — cannot copy",
  "vault.copy_too_large": "Too large to copy",
  "vault.create": "Create",
  "vault.edit": "Edit",
  "vault.entry_points": "Entry points",
  "vault.file_in_own_window": "File in own window",
  "vault.knowledge": "Knowledge",
  "vault.list_capped": "List capped — very many files in the vault folder.",
  "vault.load_folder": "Load folder …",
  "vault.new_note": "New note",
  "vault.new_note_md": "New note (.md only)",
  "vault.not_allowed": "not allowed",
  "vault.note_changed":
    "The note changed in the meantime — reload and try again (no silent loss).",
  "vault.notes": "Notes",
  "vault.notes_area": "Notes area",
  "vault.obsidian_hint":
    "Opens this note in vault \"{vault}\" in Obsidian on this device. If nothing happens, Obsidian is missing here or does not know the vault — the note stays open.",
  "vault.offline_locked": "Offline — saving locked, the text stays in the window.",
  "vault.open_in_obsidian": "Open in Obsidian",
  "vault.or_absolute": "… or enter an absolute path, e.g. /home/dev/notes",
  "vault.own_window": "⧉ Own window",
  "vault.parent_folder": "← parent folder",
  "vault.search_note": "Search note",
  "vault.search_note2": "Search note…",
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
