/**
 * Quellen einer Antwort (Plan Punkt 3): was zwischen Frage und Antwort im Netz geöffnet wurde und
 * welche Unterlagen gelesen wurden. Die Liste nennt **erkannte** Quellen, nicht alle: liest ein
 * Skript eine Datei, deren Name nirgends auftaucht, kann sie nicht genannt werden.
 */
export interface ChatQuelleNetz {
  /** Nur http(s) — andere Schemata gehören nicht in eine Quellenliste. */
  url: string;
  domain: string;
  /** `geoeffnet` = Adresse wurde abgerufen; `suchtreffer` = Adresse erschien nur in einem Suchergebnis. */
  grund: "geoeffnet" | "suchtreffer";
  /** Titel, wenn das Werkzeug ihn liefert (Suchtreffer, Seitentitel) — sonst leer. */
  titel: string;
}

export interface ChatQuelleDatei {
  pfad: string;
  /** Nur der Name für die Anzeige; der Pfad bleibt die Angabe für den Betrachter. */
  name: string;
  /** Öffnen darf die Fläche nur, was in einem freigegebenen Ordner liegt. */
  offnenErlaubt: boolean;
}

export interface ChatQuellen {
  netz: ChatQuelleNetz[];
  unterlagen: ChatQuelleDatei[];
  /** Immer `false`: die Liste ist eine Erkennung, keine Vollständigkeitszusage. */
  vollstaendig: false;
  /** Zahl der geprüften Werkzeugschritte — die Fläche zeigt, wie breit gesucht wurde. */
  schritte: number;
}

/**
 * Antwort auf die Zusatzanfrage (Plan Schritt 9): die Weiterfragen und, wenn es keine gibt, der Grund
 * in Alltagssprache-Schlagworten — damit die Fläche weiß, dass nichts fehlt, sondern nichts zu holen war.
 */
export interface ChatFolgefragen {
  folgefragen: string[];
  grund: string | null;
}
