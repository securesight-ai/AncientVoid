/**
 * Feature-Texte Vault (T101.15) — Laufzeit aus shared/i18n, Katalog hier.
 * session/common-Strings, die nur diese Fläche braucht, sind mitkopiert (ADR-0146).
 */
import { resolveLanguage, type LanguageCode } from "../../shared/i18n/index.ts";

const de = {
  "vault.back_to_list": "← Liste",
  "vault.change_folder": "Ordner wechseln",
  "vault.choose_target": "Zielordner für Notizen wählen",
  "vault.copy_binary": "Kein Text — nicht kopierbar",
  "vault.copy_too_large": "Zu groß zum Kopieren",
  "vault.create": "Anlegen",
  "vault.edit": "Bearbeiten",
  "vault.entry_points": "Startpunkte",
  "vault.knowledge": "Wissen",
  "vault.list_capped": "Liste gekappt — sehr viele Dateien im Vault-Ordner.",
  "vault.load_folder": "Ordner laden …",
  "vault.new_note": "Neue Notiz",
  "vault.new_note_md": "Neue Notiz (nur .md)",
  "vault.note_changed":
    "Die Notiz hat sich unterdessen geändert — neu laden und erneut versuchen (kein stiller Verlust).",
  "vault.notes_area": "Notizen-Bereich",
  "vault.offline_locked": "Offline — Speichern gesperrt, der Text bleibt im Fenster.",
  "vault.or_absolute": "… oder absoluten Pfad eingeben, z. B. /home/dev/notizen",
  "vault.parent_folder": "← übergeordneter Ordner",
  "vault.search_note": "Notiz suchen",
  "vault.search_note2": "Notiz suchen…",
  "vault.vault_loading": "Vault lädt…",
  "vault.vault_markdown":
    "Der Knowledge Vault legt und bearbeitet ausschließlich Markdown-Dateien in diesem Ordner.",
  "vault.vault_path": "Vault-Ordner als Pfad eingeben",
  "vault.view": "Ansehen",
  "vault.copy": "Kopieren",
  "vault.copied": "Kopiert",
  "vault.not_allowed": "Nicht erlaubt",
  "vault.file_in_own_window": "Datei in eigenem Fenster",
  "vault.own_window": "Eigenes Fenster",
  "vault.notes": "Notizen",
} as const;

const en: Record<keyof typeof de, string> = {
  "vault.back_to_list": "← List",
  "vault.change_folder": "Change folder",
  "vault.choose_target": "Choose target folder for notes",
  "vault.copy_binary": "Not text — cannot copy",
  "vault.copy_too_large": "Too large to copy",
  "vault.create": "Create",
  "vault.edit": "Edit",
  "vault.entry_points": "Entry points",
  "vault.knowledge": "Knowledge",
  "vault.list_capped": "List capped — very many files in the vault folder.",
  "vault.load_folder": "Load folder …",
  "vault.new_note": "New note",
  "vault.new_note_md": "New note (.md only)",
  "vault.note_changed":
    "The note changed in the meantime — reload and try again (no silent loss).",
  "vault.notes_area": "Notes area",
  "vault.offline_locked": "Offline — saving locked, the text stays in the window.",
  "vault.or_absolute": "… or enter an absolute path, e.g. /home/dev/notes",
  "vault.parent_folder": "← parent folder",
  "vault.search_note": "Search note",
  "vault.search_note2": "Search note…",
  "vault.vault_loading": "Vault loading…",
  "vault.vault_markdown":
    "The knowledge vault stores and edits Markdown files in this folder only.",
  "vault.vault_path": "Enter vault folder as path",
  "vault.view": "View",
  "vault.copy": "Copy",
  "vault.copied": "Copied",
  "vault.not_allowed": "Not allowed",
  "vault.file_in_own_window": "File in its own window",
  "vault.own_window": "Own window",
  "vault.notes": "Notes",
};

const catalogs: Record<LanguageCode, Record<keyof typeof de, string>> = { de, en };

export type VaultI18nKey = keyof typeof de;

export function tv(key: VaultI18nKey): string {
  const code = resolveLanguage();
  const chain: LanguageCode[] = code === "en" ? ["en", "de"] : [code, "en", "de"];
  for (const c of chain) {
    const v = catalogs[c][key];
    if (v !== undefined) return v;
  }
  return key;
}
