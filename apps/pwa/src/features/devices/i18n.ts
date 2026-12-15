/**
 * Feature-Texte Devices — generiert (EPIC-P112 T112.60 / R6, T112.104).
 * Quelle: scripts/i18n-catalog/features.json — nicht von Hand pflegen.
 * tDevices(key): Schlüssel geprüft vom Compiler. tDevicesDynamic(key): zur Laufzeit gebildete
 * Schlüssel, nur im Namensraum des Eigentümers. Gemeinsame Texte (common) bleiben bei shared `t`.
 */
// shared `t` gereicht: eine Importzeile für eigene und gemeinsame Texte.
import { translate, t, type I18nParams } from "../../shared/i18n/index.ts";
export { t };

const de = {
  "devices.android_devices": "Android-Geräte",
  "devices.android_test_devices": "Android-Testgeräte",
  "devices.api": "API",
  "devices.as_of": "Stand",
  "devices.ascii_type": "ASCII-Text tippen (Leerzeichen erlaubt, % nicht)",
  "devices.attachment_id": "Anhang-ID (sha256)",
  "devices.attachment_id_session": "Anhang-ID (sha256) aus einem Session-Anhang",
  "devices.avd": "AVD",
  "devices.avd_choose": "AVD wählen",
  "devices.avd_create": "AVD anlegen (Simulator-Einrichtung)",
  "devices.avd_create_btn": "Anlegen",
  "devices.avd_created": "AVD angelegt:",
  "devices.avd_home": "AVD im AVD-Home des Hubs (devices.avdHome)",
  "devices.avd_image": "System-Image",
  "devices.avd_name": "AVD-Name (z. B. av-test)",
  "devices.avd_profile": "Geräteprofil",
  "devices.confirm_usb": "USB-Debugging bestätigen",
  "devices.device_test_json": "Geräte-Testfall (JSON)",
  "devices.devices_close": "Geräte schließen",
  "devices.devices_host":
    "Die Testgeräte laufen auf dem Host der Session. Für Sessions anderer Maschinen sind sie nicht erreichbar.",
  "devices.devices_own_window": "Geräte in eigenes Fenster",
  "devices.every_10s": "alle 10 s",
  "devices.foreign_emulator": "fremder Emulator — wird nie von AV beendet",
  "devices.generation": "Generation",
  "devices.geometry_frag": "· Geometrie",
  "devices.get_control": "Steuerung holen",
  "devices.held_by": "belegt von „",
  "devices.host_loopback": "http://10.0.2.2:PORT/ (10.0.2.2 = Host-Loopback)",
  "devices.install": "Installieren",
  "devices.install_apk": "APK aus Session-Anhang installieren",
  "devices.landscape": "Querformat",
  "devices.load_a11y": "Accessibility-Baum laden",
  "devices.load_logcat": "Logcat laden",
  "devices.no_devices":
    "Keine Geräte — einen Emulator starten oder Gerät anstecken (nur sichtbar).",
  "devices.no_image": "Noch kein Bild — Gerät bereit? Standbild kommt alle 0,7 s.",
  "devices.no_runs": "Noch keine Testläufe auf diesem Gerät.",
  "devices.not_ready": "Nicht bereit:",
  "devices.offline": "Offline — kein Start/Stop und keine Eingaben.",
  "devices.open": "Öffnen",
  "devices.open_url_emulator": "URL im Emulator öffnen",
  "devices.orientation": "Ausrichtung",
  "devices.physical_view": "physisch — nur sichtbar, keine Steuerung (EPIC-P42 Out)",
  "devices.portrait": "Hochformat",
  "devices.px": "px",
  "devices.quit": "Beenden",
  "devices.referenced_only":
    "Nur referenzierte Artefakte mit Hash-Prüfung — keine URL-Downloads (EPIC-P42 §3.3).",
  "devices.registered_steps":
    "Registrierte Schritte (openUrl, tap, swipe, text, key, rotate, expectText, wait) — kein freier Code. Der Lauf hält selbst die Lease und hält Image/API/Auflösung fest. 10.0.2.2 ist der Host aus Emulatorsicht.",
  "devices.screenshot": "Screenshot",
  "devices.seq_frag": "· Seq",
  "devices.setup_done": "SDK bereit — AVD anlegen und starten",
  "devices.setup_failed": "Setup fehlgeschlagen",
  "devices.setup_hint":
    "Installiert JDK, Android-cmdline-tools und System-Image im Zielordner — mehrere GB Download, dauert Minuten. Vorhandene Teile werden übersprungen.",
  "devices.setup_log": "Setup-Log (gekürzt)",
  "devices.setup_phase_jdk": "JDK",
  "devices.setup_phase_licenses": "Lizenzen",
  "devices.setup_phase_none": "—",
  "devices.setup_phase_packages": "Pakete",
  "devices.setup_phase_tools": "cmdline-tools",
  "devices.setup_running": "Setup läuft",
  "devices.setup_start": "SDK einrichten",
  "devices.setup_target": "Zielordner (absoluter Pfad, z. B. /mnt/data/toolchain/android-sdk)",
  "devices.setup_title": "Simulator einrichten",
  "devices.start_emulator": "Emulator starten",
  "devices.start_test": "Test starten",
  "devices.swipe_down": "Runterwischen",
  "devices.swipe_up": "Hochwischen",
  "devices.tap": "Tippen",
  "devices.type_on_device": "Text auf dem Gerät tippen",
  "devices.view_only":
    "Nur Ansicht — für Eingaben die Steuerung (Lease) holen. Jeder Tap wird an das angezeigte Bild gebunden.",
} as const;

const en: Record<keyof typeof de, string> = {
  "devices.android_devices": "Android devices",
  "devices.android_test_devices": "Android test devices",
  "devices.api": "API ",
  "devices.as_of": "As of ",
  "devices.ascii_type": "Type ASCII text (spaces allowed, % not)",
  "devices.attachment_id": "Attachment ID (sha256)",
  "devices.attachment_id_session": "Attachment ID (sha256) from a session attachment",
  "devices.avd": "AVD",
  "devices.avd_choose": "Select AVD",
  "devices.avd_create": "Create AVD (simulator setup)",
  "devices.avd_create_btn": "Create",
  "devices.avd_created": "AVD created:",
  "devices.avd_home": "AVD in the AVD home of the hub (devices.avdHome)",
  "devices.avd_image": "System image",
  "devices.avd_name": "AVD name (e.g. av-test)",
  "devices.avd_profile": "Device profile",
  "devices.confirm_usb": "Confirm USB debugging",
  "devices.device_test_json": "Device test case (JSON)",
  "devices.devices_close": "Close devices",
  "devices.devices_host":
    "The test devices run on the host of the session. They are not reachable for sessions on other machines.",
  "devices.devices_own_window": "Devices to their own window",
  "devices.every_10s": "every 10 s",
  "devices.foreign_emulator": "foreign emulator — never terminated by AV",
  "devices.generation": "Generation ",
  "devices.geometry_frag": "· Geometry ",
  "devices.get_control": "Get control",
  "devices.held_by": "held by “",
  "devices.host_loopback": "http://10.0.2.2:PORT/ (10.0.2.2 = host loopback)",
  "devices.install": "Install",
  "devices.install_apk": "Install from session attachment",
  "devices.landscape": "Landscape",
  "devices.load_a11y": "Load accessibility tree",
  "devices.load_logcat": "Load logcat",
  "devices.no_devices": "No devices — start an emulator or plug in a device (view only).",
  "devices.no_image": "No image yet — device ready? Still image comes every 0.7 s.",
  "devices.no_runs": "No test runs on this device yet.",
  "devices.not_ready": "Not ready: ",
  "devices.offline": "Offline — no start/stop and no inputs.",
  "devices.open": "Open",
  "devices.open_url_emulator": "Open URL in the emulator",
  "devices.orientation": "Orientation",
  "devices.physical_view": "physical — view only, no control (EPIC-P42 Out)",
  "devices.portrait": "Portrait",
  "devices.px": "px",
  "devices.quit": "Quit",
  "devices.referenced_only":
    "Only referenced artifacts with hash check — no URL downloads (EPIC-P42 §3.3).",
  "devices.registered_steps":
    "Registered steps (openUrl, tap, swipe, text, key, rotate, expectText, wait) — no free code. The run holds the lease itself and pins image/API/resolution. 10.0.2.2 is the host from the emulator's point of view.",
  "devices.screenshot": "Screenshot",
  "devices.seq_frag": "· Seq ",
  "devices.setup_done": "SDK ready — create and start an AVD",
  "devices.setup_failed": "Setup failed",
  "devices.setup_hint":
    "Installs JDK, Android cmdline-tools and a system image into the target folder — several GB of downloads, takes minutes. Existing parts are skipped.",
  "devices.setup_log": "Setup log (truncated)",
  "devices.setup_phase_jdk": "JDK",
  "devices.setup_phase_licenses": "licenses",
  "devices.setup_phase_none": "—",
  "devices.setup_phase_packages": "packages",
  "devices.setup_phase_tools": "cmdline-tools",
  "devices.setup_running": "Setup running",
  "devices.setup_start": "Install SDK",
  "devices.setup_target":
    "Target folder (absolute path, e.g. /mnt/data/toolchain/android-sdk)",
  "devices.setup_title": "Set up simulator",
  "devices.start_emulator": "Start emulator",
  "devices.start_test": "Start test",
  "devices.swipe_down": "Swipe down",
  "devices.swipe_up": "Swipe up",
  "devices.tap": "Tap",
  "devices.type_on_device": "Type text on the device",
  "devices.view_only":
    "View only — get control (lease) for inputs. Every tap is bound to the displayed image.",
};

const catalogs = { de, en };

export type DevicesI18nKey = keyof typeof de;
export type DevicesI18nPattern = `devices.${string}`;

export function tDevices(key: DevicesI18nKey, params?: I18nParams): string {
  return translate(catalogs, key, params);
}

export function tDevicesDynamic(key: DevicesI18nPattern, params?: I18nParams): string {
  return translate(catalogs, key, params);
}
