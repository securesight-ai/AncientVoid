# 0193: Der Chat kennt die Gegend des Menschen, nicht seinen Standort; Orte und Fußwege sucht der Hub

- **Status:** angenommen (Nutzerauftrag 30.12.2026), mit dem Merge
- **Date:** 2026-12-30
- **Evidence:** [P0072](../../sim/P0072-chat-kennt-den-standort-nicht.md)
- **Ergänzt:** [ADR-0164](0164-meldeweg-arbeit-die-nur-der-agent-kennt.md) (Zugang der Session),
  [ADR-0170](0170-chat-fassade-zweite-oberflaeche-mit-hub-schalter.md), [ADR-0180](0180-to-do-liste-und-learning-loop-gelten.md)

## Context

„Wo gibt es hier den besten Döner?“ konnte der Chat nicht beantworten: Er wusste nicht, wo „hier“ ist, und Entfernungen hätte das
Modell geschätzt. Ein Standort ist zugleich das Persönlichste, was das Handy hergibt. Er darf weder im Journal liegen (K7: es
wird nie gelöscht) noch nebenbei an einen Modellanbieter gehen.

## Decision

1. **Der Mensch schaltet den Standort am Gerät ein**, mit der Stecknadel in der Eingabe. Vorher steht da, wohin er geht. Bei
   einer Frage nach etwas in der Nähe bietet der Chat das von selbst an, einmal abgelehnt bis zum nächsten Öffnen nicht wieder.
2. **Der Standort reist als eigenes Feld neben der Frage** (`position` bei Anlegen und Steuern). Der Hub hält je Session nur den
   letzten, nur im Speicher, höchstens zwei Stunden. Er steht in keinem Prompt, keinem Ereignis und keiner Datenbank.
   Ausschalten schickt `null` und löscht ihn.
3. **Das Modell erfährt die Gegend** („Altstadt, Münster“) und einen Befehl: `hubctl umkreis <session> "Döner"`. Er läuft mit dem
   Zugang der Session (ADR-0164) und gilt nur für sie.
4. **Der Hub sucht und rechnet, das Modell wertet.** Der Befehl liefert Orte mit echtem Fußweg, Öffnungszeiten nach der Uhr des
   Geräts und Kartenlink, dazu die nächsten Schritte: Bewertungen im Netz nachschlagen, Note, Stimmenzahl und Quelle nennen.
5. **Freie Dienste ohne Schlüssel, jeder mit Ersatz:** Orte aus Overpass, dann Nominatim; Wege von OSRM, dann Valhalla (beide
   FOSSGIS), dann aus der Luftlinie geschätzt und so benannt; Gegend von Photon, dann Nominatim. Trödelt ein Dienst, läuft der
   nächste mit. Den genauen Punkt bekommt nur der Wegedienst, alle anderen einen auf rund 100 m gerundeten.

## Verworfen

- **Koordinaten in den Prompt schreiben:** Sie lägen für immer in Journal, Suchindex und beim Modellanbieter, und Modelle rechnen
  Entfernungen falsch.
- **Bewertungen im Hub auslesen:** In der Probe trug nur knapp die Hälfte der Orte eine sicher zugeordnete Note, und die
  Suchmaschine sperrte nach rund 40 Anfragen. Das Modell liest Bestenlisten besser und nennt die Quelle.
- **Google Places:** beste Daten, 1000 Suchen im Monat frei, braucht aber ein Google-Konto mit Zahlungsmittel. Als weitere
  Ortsquelle später möglich, ohne den Rest zu ändern.
- **Eigene Karten- und Wegedaten auf dem Hub:** Dutzende GB und regelmäßige Pflege für wenige Anfragen am Tag.

## Consequences

- Öffentliche Dienste sehen die IP-Adresse des Hubs und, was gesucht wird, der Wegedienst auch den genauen Punkt.
- Was der Agent antwortet, steht wie jede Antwort im Verlauf: Aus Entfernungen zu genannten Läden lässt sich die Gegend ablesen.
- Die Weisung verbietet dem Agenten, den Standort in Notizen festzuhalten. Erzwingen kann der Hub das nicht.
- Fehlt ein Laden in OpenStreetMap, findet ihn erst seine Adresse. Öffnungszeiten an Feiertagen kennt der Hub nicht.
- Eine Frage wartet höchstens 3,5 s auf den Standort, direkt nach dem Einschalten 8 s, und geht dann ohne ihn hinaus.
