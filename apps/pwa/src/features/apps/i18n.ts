/**
 * Feature-Texte Apps — generiert (EPIC-P112 T112.60 / R6, T112.104).
 * Quelle: scripts/i18n-catalog/features.json — nicht von Hand pflegen.
 * tApps(key): Schlüssel geprüft vom Compiler. tAppsDynamic(key): zur Laufzeit gebildete
 * Schlüssel, nur im Namensraum des Eigentümers. Gemeinsame Texte (common) bleiben bei shared `t`.
 */
// shared `t` gereicht: eine Importzeile für eigene und gemeinsame Texte.
import { translate, t, type I18nParams } from "../../shared/i18n/index.ts";
export { t };

const de = {
  "apps.add": "Hinzufügen",
  "apps.cancel": "Abbrechen",
  "apps.change": "Ändern",
  "apps.defect": "Eintrag {index} ist beschädigt ({reason}) und wird übersprungen.",
  "apps.defect_desktop": "Starter-Kennung",
  "apps.defect_duplicate": "doppelte Kennung",
  "apps.defect_field": "Felder",
  "apps.defect_icon": "Symbol",
  "apps.defect_id": "Kennung",
  "apps.defect_kind": "Art",
  "apps.defect_name": "Name",
  "apps.defect_root": "Notizen-Ordnung",
  "apps.defect_template": "Vorlage",
  "apps.defect_url": "Ziel",
  "apps.defect_vault": "Vault",
  "apps.defects_remove": "Beschädigte Einträge entfernen",
  "apps.desktop_again": "Erneut öffnen",
  "apps.desktop_failed": "„{name}“ ist nicht aufgegangen: {detail}",
  "apps.desktop_failed_plain": "„{name}“ ist nicht aufgegangen.",
  "apps.desktop_hint":
    "Öffnet am Rechner des Hubs, wie im Starter. Am Handy getippt, erscheint das Fenster am PC.",
  "apps.desktop_missing": "„{name}“ fehlt im Starter am Rechner des Hubs.",
  "apps.desktop_remove": "Eintrag entfernen",
  "apps.desktop_starting": "„{name}“ wird am Rechner des Hubs geöffnet …",
  "apps.desktop_unavailable":
    "Der Rechner des Hubs hat keinen Starter: Dort lässt sich keine App öffnen.",
  "apps.device_hint":
    "Öffnet den Vault „{vault}“ in Obsidian auf diesem Gerät. Passiert nichts, fehlt Obsidian hier oder es kennt den Vault nicht.",
  "apps.embed_grant_invalid": "Die Freigabe zum Einbetten hat ungültige Einträge: {entries}",
  "apps.embed_not_granted":
    "Einbetten ist nicht freigegeben. Apps lassen sich dann nur als externer Link eintragen.",
  "apps.empty": "Noch keine Apps.",
  "apps.error_icon": "Wähle ein Symbol.",
  "apps.error_incomplete": "Der Eintrag ist unvollständig und wurde nicht gespeichert.",
  "apps.error_invalid_list": "Die App-Liste ist beschädigt und wird nicht gelesen.",
  "apps.error_name": "Der Name braucht 1 bis 64 Zeichen.",
  "apps.error_unavailable":
    "Der Browserspeicher ist nicht verfügbar. Apps lassen sich hier nicht speichern.",
  "apps.error_unsupported":
    "Die App-Liste stammt von einer neueren Version und bleibt unverändert.",
  "apps.error_vault":
    "Gib den Namen des Vaults ein, wie Obsidian ihn kennt: 1 bis 256 Zeichen ohne Steuerzeichen.",
  "apps.error_write":
    "Die Apps konnten nicht gespeichert werden. Der zuletzt gespeicherte Stand bleibt.",
  "apps.form_add": "App hinzufügen",
  "apps.form_change": "App ändern",
  "apps.hidden": "ausgeblendet",
  "apps.icon": "Symbol",
  "apps.intro": "Einträge gelten für diesen Browser. Entfernen löscht nur die Verknüpfung.",
  "apps.kind_app": "Programm",
  "apps.kind_terminal": "Terminal",
  "apps.kind_webapp": "Web-App",
  "apps.launcher_failed": "Der Starter am Rechner des Hubs ist nicht lesbar.",
  "apps.launcher_intro":
    "Die Apps, die der Starter am Rechner des Hubs führt. Übernommene stehen unter „Apps“ und öffnen am Rechner des Hubs — getippt am Handy, erscheint das Fenster am PC.",
  "apps.launcher_none": "Keine App passt zur Suche.",
  "apps.launcher_search": "App suchen",
  "apps.launcher_select_all": "Alle gefundenen auswählen",
  "apps.launcher_take": "Vom Starter übernehmen",
  "apps.launcher_take_n": "Ausgewählte übernehmen",
  "apps.launcher_taken": "übernommen",
  "apps.mapping": "Zuordnung zu den Notizen",
  "apps.mapping_hint":
    "Mit Zuordnung öffnet jede Notiz dieses Ordners von dort in Obsidian. Die Zuordnung gilt für dieses Gerät.",
  "apps.mapping_none": "Keine — der Menüeintrag öffnet nur den Vault",
  "apps.mapping_other": "Notizen: {root} (der Hub meldet diesen Ordner derzeit nicht)",
  "apps.mapping_vault": "Notizen: {label}",
  "apps.move_down": "{name} nach unten",
  "apps.move_up": "{name} nach oben",
  "apps.name": "Name",
  "apps.notice_icon": "Eintrag {index}: Symbol unbekannt und ersetzt.",
  "apps.open_external": "Extern öffnen",
  "apps.open_failed":
    "Der Browser hat den neuen Tab blockiert. Erlaube Popups für AncientVoid und versuche es erneut.",
  "apps.open_obsidian": "In Obsidian öffnen",
  "apps.opens_as": "Öffnungsart",
  "apps.opens_desktop": "Am Rechner des Hubs",
  "apps.opens_device": "App auf diesem Gerät",
  "apps.opens_embed": "Hier eingebettet",
  "apps.opens_external": "Extern",
  "apps.opens_external_hint":
    "Extern geöffnet hat die App einen eigenen Browserspeicher: eine andere Zeichnung als eingebettet.",
  "apps.opens_same_site_hint":
    "Die App liegt auf demselben Rechner und Schema wie AncientVoid: Ihr eigener Tab und der Rahmen teilen sich den Browserspeicher — dieselbe Zeichnung.",
  "apps.page_fix": "Das Ziel lässt sich unter Einstellungen → Apps ändern.",
  "apps.page_removed":
    "Diese App ist nicht mehr eingerichtet. Der Eintrag wurde entfernt oder gehört zu einem anderen Browser.",
  "apps.problem_control": "Die Adresse enthält Steuerzeichen.",
  "apps.problem_fragment": "Eingebettet öffnet nur die Adresse ohne Anker.",
  "apps.problem_host": "Das ist keine Adresse.",
  "apps.problem_hub": "AncientVoid selbst lässt sich nicht einbetten.",
  "apps.problem_not_allowed": "Dieser Ursprung ist nicht zum Einbetten freigegeben.",
  "apps.problem_path": "Eingebettet öffnet nur die Ursprungsadresse mit `/`.",
  "apps.problem_query": "Eingebettet öffnet nur die Adresse ohne Query.",
  "apps.problem_scheme":
    "Nur HTTPS-Adressen oder HTTP auf diesem Rechner (127.0.0.1, localhost, [::1]).",
  "apps.problem_userinfo": "Keine Zugangsdaten in der Adresse.",
  "apps.remove": "Entfernen",
  "apps.remove_running_body":
    "{name} hat gerade einen offenen Editor. Entfernen lässt den Editor offen, beendet aber seine Verknüpfung.",
  "apps.remove_running_title": "App ist offen",
  "apps.replace_running_body":
    "{name} hat gerade einen offenen Editor. Nach dem Wechsel öffnet ein Klick das neue Ziel; der offene Editor verliert seine Verknüpfung.",
  "apps.replace_running_title": "Das Ziel wechselt bei offenem Editor",
  "apps.reset": "Zurücksetzen",
  "apps.save": "Speichern",
  "apps.show": "{name} anzeigen",
  "apps.target": "Ziel",
  "apps.target_hint": "HTTPS-Adresse oder http://127.0.0.1:Port",
  "apps.target_hint_embed": "Ursprung deiner Excalidraw-Instanz, nur mit `/`",
  "apps.template": "Vorlage",
  "apps.template_desktop": "Aus dem Starter (öffnet am Rechner des Hubs)",
  "apps.template_excalidraw": "Excalidraw (hier eingebettet)",
  "apps.template_obsidian": "Obsidian (App auf diesem Gerät)",
  "apps.template_weblink": "Weblink (öffnet extern)",
  "apps.title": "Apps",
  "apps.try": "Ausprobieren",
  "apps.vault": "Vault in Obsidian",
  "apps.vault_hint": "Name des Vaults, wie Obsidian ihn auf diesem Gerät kennt",
  "apps.window_blocked":
    "Der Browser hat das Fenster blockiert. Die App bleibt hier offen — versuche es erneut.",
  "apps.window_focused": "Das Fenster war schon offen und ist jetzt im Vordergrund.",
  "apps.window_opened":
    "Die App ist jetzt auch im eigenen Fenster offen. Diese Ansicht bleibt, bis du entscheidest.",
  "apps.window_take_back": "Hier weiter, Fenster schließen",
  "apps.window_take_over": "Im Fenster weiter, diese Ansicht schließen",
} as const;

const en: Record<keyof typeof de, string> = {
  "apps.add": "Add",
  "apps.cancel": "Cancel",
  "apps.change": "Edit",
  "apps.defect": "Entry {index} is damaged ({reason}) and is skipped.",
  "apps.defect_desktop": "launcher identifier",
  "apps.defect_duplicate": "duplicate identifier",
  "apps.defect_field": "fields",
  "apps.defect_icon": "icon",
  "apps.defect_id": "identifier",
  "apps.defect_kind": "kind",
  "apps.defect_name": "name",
  "apps.defect_root": "notes folder",
  "apps.defect_template": "template",
  "apps.defect_url": "target",
  "apps.defect_vault": "vault",
  "apps.defects_remove": "Remove damaged entries",
  "apps.desktop_again": "Open again",
  "apps.desktop_failed": "“{name}” did not open: {detail}",
  "apps.desktop_failed_plain": "“{name}” did not open.",
  "apps.desktop_hint":
    "Opens on the hub's computer, like in the launcher. Tapped on the phone, the window appears on the PC.",
  "apps.desktop_missing": "“{name}” is missing from the launcher on the hub's computer.",
  "apps.desktop_remove": "Remove entry",
  "apps.desktop_starting": "“{name}” is opening on the hub's computer…",
  "apps.desktop_unavailable":
    "The hub's computer has no launcher: no app can be opened there.",
  "apps.device_hint":
    "Opens vault \"{vault}\" in Obsidian on this device. If nothing happens, Obsidian is missing here or it does not know the vault.",
  "apps.embed_grant_invalid": "The embedding allow-list has invalid entries: {entries}",
  "apps.embed_not_granted":
    "Embedding is not enabled. Apps can then only be added as an external link.",
  "apps.empty": "No apps yet.",
  "apps.error_icon": "Choose an icon.",
  "apps.error_incomplete": "The entry is incomplete and was not saved.",
  "apps.error_invalid_list": "The app list is damaged and is not read.",
  "apps.error_name": "The name needs 1 to 64 characters.",
  "apps.error_unavailable": "Browser storage is not available. Apps cannot be saved here.",
  "apps.error_unsupported": "The app list comes from a newer version and stays untouched.",
  "apps.error_vault":
    "Enter the vault name as Obsidian knows it: 1 to 256 characters without control characters.",
  "apps.error_write": "The apps could not be saved. The last saved state remains.",
  "apps.form_add": "Add app",
  "apps.form_change": "Edit app",
  "apps.hidden": "hidden",
  "apps.icon": "Icon",
  "apps.intro": "Entries apply to this browser. Removing deletes only the link.",
  "apps.kind_app": "Application",
  "apps.kind_terminal": "Terminal",
  "apps.kind_webapp": "Web app",
  "apps.launcher_failed": "The launcher on the hub's computer cannot be read.",
  "apps.launcher_intro":
    "The apps the launcher has on the hub's computer. Ones you take over appear under “Apps” and open on the hub's computer — tapped on the phone, the window appears on the PC.",
  "apps.launcher_none": "No app matches the search.",
  "apps.launcher_search": "Search apps",
  "apps.launcher_select_all": "Select all found",
  "apps.launcher_take": "Take over from launcher",
  "apps.launcher_take_n": "Take over selected",
  "apps.launcher_taken": "taken over",
  "apps.mapping": "Link to notes",
  "apps.mapping_hint":
    "With a link, every note in this folder opens in Obsidian from there. The link applies to this device.",
  "apps.mapping_none": "None — the menu entry only opens the vault",
  "apps.mapping_other": "Notes: {root} (the hub does not currently report this folder)",
  "apps.mapping_vault": "Notes: {label}",
  "apps.move_down": "Move {name} down",
  "apps.move_up": "Move {name} up",
  "apps.name": "Name",
  "apps.notice_icon": "Entry {index}: icon unknown and replaced.",
  "apps.open_external": "Open externally",
  "apps.open_failed":
    "The browser blocked the new tab. Allow pop-ups for AncientVoid and try again.",
  "apps.open_obsidian": "Open in Obsidian",
  "apps.opens_as": "Opens as",
  "apps.opens_desktop": "On the hub's computer",
  "apps.opens_device": "App on this device",
  "apps.opens_embed": "Embedded here",
  "apps.opens_external": "Externally",
  "apps.opens_external_hint":
    "Opened externally the app has its own browser storage: a different drawing than embedded.",
  "apps.opens_same_site_hint":
    "The app is on the same device and scheme as AncientVoid: its own tab and the frame share browser storage — the same drawing.",
  "apps.page_fix": "Change the target under Settings → Apps.",
  "apps.page_removed":
    "This app is no longer set up. Its entry was removed or belongs to another browser.",
  "apps.problem_control": "The address contains control characters.",
  "apps.problem_fragment": "Embedded opens the address without a fragment only.",
  "apps.problem_host": "This is not an address.",
  "apps.problem_hub": "AncientVoid itself cannot be embedded.",
  "apps.problem_not_allowed": "This origin is not enabled for embedding.",
  "apps.problem_path": "Embedded opens the origin address with `/` only.",
  "apps.problem_query": "Embedded opens the address without a query only.",
  "apps.problem_scheme":
    "HTTPS addresses only, or HTTP on this device (127.0.0.1, localhost, [::1]).",
  "apps.problem_userinfo": "No credentials in the address.",
  "apps.remove": "Remove",
  "apps.remove_running_body":
    "{name} has an open editor right now. Removing keeps the editor open but ends its link.",
  "apps.remove_running_title": "App is open",
  "apps.replace_running_body":
    "{name} has an open editor right now. After the change a click opens the new target; the open editor loses its link.",
  "apps.replace_running_title": "The target changes with an open editor",
  "apps.reset": "Reset",
  "apps.save": "Save",
  "apps.show": "Show {name}",
  "apps.target": "Target",
  "apps.target_hint": "HTTPS address or http://127.0.0.1:Port",
  "apps.target_hint_embed": "Origin of your Excalidraw instance, with `/` only",
  "apps.template": "Template",
  "apps.template_desktop": "From the launcher (opens on the hub's computer)",
  "apps.template_excalidraw": "Excalidraw (embedded here)",
  "apps.template_obsidian": "Obsidian (app on this device)",
  "apps.template_weblink": "Web link (opens externally)",
  "apps.title": "Apps",
  "apps.try": "Try",
  "apps.vault": "Vault in Obsidian",
  "apps.vault_hint": "Vault name as Obsidian knows it on this device",
  "apps.window_blocked":
    "The browser blocked the window. The app stays open here — try again.",
  "apps.window_focused": "The window was already open and is now in front.",
  "apps.window_opened":
    "The app is now also open in its own window. This view stays until you decide.",
  "apps.window_take_back": "Continue here, close the window",
  "apps.window_take_over": "Continue in the window, close this view",
};

const catalogs = { de, en };

export type AppsI18nKey = keyof typeof de;
export type AppsI18nPattern = `apps.${string}`;

export function tApps(key: AppsI18nKey, params?: I18nParams): string {
  return translate(catalogs, key, params);
}

export function tAppsDynamic(key: AppsI18nPattern, params?: I18nParams): string {
  return translate(catalogs, key, params);
}
