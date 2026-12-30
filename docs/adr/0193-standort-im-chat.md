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

## Nachtrag 30.12.2026: Die Adresse und die nächsten Orte gehören zum Hinweis

Kai im Chat: „wo genau befinde ich mich“. Die Antwort nannte Stadt, Kreis und Lage und sagte ehrlich dazu:
„Welche Straße oder welches Haus das genau ist, sehe ich daraus aber nicht.“ Es fehlte nicht der Wille des
Modells – es bekam keine Adresse (§3 trug nur die Gegend). Auftrag: direkt mit der genauen Adresse antworten,
und – wenn es nahezu dasselbe kostet – sagen, was sich in direkter Nähe befindet.
Beleg: [P0075](../../sim/P0075-die-standortantwort-nennt-keine-adresse.md).

1. **Zu §3 – was das Modell erfährt.** Der Hinweis trägt zusätzlich die Adresse aus den Kartendaten
   („Rathausstraße, 59555 Lippstadt“) und die benannten Orte im Umkreis von 300 m: höchstens vier, nächste
   zuerst, Entfernung als Luftlinie und als solche benannt. Auf „Wo bin ich?“ oder „Was ist hier in der
   Nähe?“ antwortet das Modell damit direkt, ohne erst `umkreis` aufzurufen. Für einen bestimmten Zweck
   (Essen, Läden, Ärzte, Wege) bleibt es beim Befehl mit echtem Fußweg.
2. **Zu §5 – eine Ausnahme.** Die Adresse braucht der Rückwärts-Dienst am **genauen** Punkt: ein auf 100 m
   gerundeter Punkt führt an einer Kreuzung in die falsche Straße. Er geht an diesen einen Dienst und an
   sonst nirgends hin; Ortssuche (100 m) und Wegedienst bleiben wie bisher. Koordinaten stehen weiterhin in
   keinem Prompt, keinen Ereignissen und keiner Datenbank.
3. **Quellen.** Adresse zuerst bei Nominatim (`zoom=18`: Straße, Hausnummer wo die Karte sie kennt,
   Postleitzahl, Ort), Ersatz Photon nennt mindestens die Straße – dann steht auch nur die Straße da. Ohne
   Straße gibt es keine Adresszeile; der Ort steht schon in der Gegend.
4. **Zeit und Kosten (gemessen 30.12.2026, Punkt auf dem Lippstädter Marktplatz).** Gegend, Adresse und
   Nachbarschaft laufen nebeneinander in derselben Frist (1,5 s bzw. 2,2 s je Dienst). Die erste Frage einer
   Unterhaltung zahlte dafür 400 ms insgesamt – zuvor war die Gegend allein bis 1,5 s erlaubt. Jede weitere
   Frage 0 ms aus dem Vorrat (200 Punkte). Der Hinweis wächst nur bei eingeschaltetem Standort um rund 40
   Wörter je Frage.
5. **Folgen.** Straße und – wo vorhanden – Hausnummer gehen damit an den Modellanbieter und stehen im
   Verlauf, wie jede Antwort. Das ist die bewusste Folge des Auftrags. Die Messgenauigkeit steht im Hinweis
   dazu: bei 10 m ist die Straßenangabe verlässlich, bei 500 m nicht, und das sagt der Text dem Modell mit.

