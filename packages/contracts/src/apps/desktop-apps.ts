/** EPIC-P125 (ADR-0167): Apps des Rechners — die Einträge, die der Starter des Desktops führt. Der Hub liest sie und startet sie auf Verlangen des Menschen. */

/**
 * Kennung eines Starter-Eintrags: Pfad unter den `applications`-Verzeichnissen ohne `.desktop`, `/` als `-`.
 * Der Starter von Omarchy benennt Web-Apps nach ihrem Namen, Leerzeichen eingeschlossen („Google Maps“).
 * Ausgeschlossen sind Pfad-Trenner und Steuerzeichen, ein führender Punkt oder Bindestrich (kein Schalter
 * für den Starter) und alles über 128 Zeichen.
 */
export const DESKTOP_APP_ID = /^[A-Za-z0-9(][A-Za-z0-9 ._+@()-]{0,127}$/;

/** Wie der Starter den Eintrag öffnet: Web-App (`omarchy-launch-webapp`, `--app=`), Terminal-Eintrag (`Terminal=true`) oder Programm. */
export type DesktopAppKind = "webapp" | "app" | "terminal";

export interface DesktopApp {
  id: string;
  /** Name in der Sprache der Sitzung; ohne Namen die Kennung. */
  name: string;
  comment: string | null;
  /** `Icon=` des Eintrags — Name im Icon-Thema oder Pfad; null ohne Symbol. */
  icon: string | null;
  kind: DesktopAppKind;
}

/** `no-launcher`: Der Hub kann nichts starten, sein Rechner hat keinen Starter (`gtk-launch` fehlt). */
export type DesktopAppsState = { available: true; apps: DesktopApp[] } | { available: false; reason: "no-launcher" };

/** `failed`: Der Prozess startete nicht oder endete sofort mit einem Fehler; `detail` sagt warum, soweit bekannt. */
export type DesktopAppStart =
  | { ok: true; app: DesktopApp }
  | { ok: false; reason: "not-found" | "unavailable" | "failed"; detail: string | null };
