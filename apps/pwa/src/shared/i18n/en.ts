// EPIC-P61 (ADR-0101): Katalog Englisch — typgeprüft gegen de.ts; fehlt ein
// Key, ist das ein tsc-Fehler. Bereichs-Dateien in en/ werden hier aggregiert.
// Glossar (EPIC-P61 T61.11): festgelegte Terminologie — de -> en.
// Session->session, Hub->hub, Harness->harness, Adapter->adapter, Provider->provider,
// Freigabe->approval, Flotte->fleet, Zug->turn, Übergabe->hand over (Nomen: handover),
// Auftrag->command (Kommandozeile/Command Bar) bzw. prompt (was an den Agenten geht),
// Ablage->shelf, Frage->question, Antwort->answer/reply, Gerät->device, Host->host,
// Fenster->window, Karte->card, Leiste->bar, Taste (Tastatur)->key, Entwurf->draft,
// Vorlage->template, Pflicht->required. Neue Schlüssel aus den Katalogen folgen dem Glossar.
import type { de } from "./de.ts";
import { en as common } from "./en/common.ts";

export const en: Record<keyof typeof de, string> = {
  ...common,
};
