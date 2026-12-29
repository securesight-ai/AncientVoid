---
id: P0049
title: Chat-Flaeche — sechs Funde aus der Nutzung (Uhrzeit, Statuszeile, Erklaerung, Vorlesen, Mitrollen, Fragezeichen)
status: solved
area: pwa
opened: 2026-12-29
updated: 2026-12-29
models: []
adr: []
skills: []
superseded_by:
severity: 2
---

## Worum es geht

Die Chat-Flaeche ist fuer Menschen ohne Technikkenntnisse. Die Nutzung auf dem Schreibtisch
hat sechs Stellen gezeigt, an denen die Flaeche zu duenn oder falsch still ist.

## Was gefunden wurde

1. **Keine Zeit an den Blasen.** Niemand sieht, wann eine Frage gestellt und wann sie
   beantwortet wurde — in einer Unterhaltung ueber mehrere Tage ist das der wichtigste Halt.
2. **Die Statuszeile war ein einziges „Ich pruefe etwas“.** Sie wechselt mit den Ereignissen,
   nennt aber nie, *was* gerade passiert. Fuer die Flaeche ist das Rauschen.
3. **“Why this answer?” war eine Technikerliste.** Adapter, Arbeitsordner als Pfad,
   Sitzungs-Kennung: fuer die Zielgruppe kein Nutzen, fuer die Nachschau aber wertvoll.
4. **Vorlesen war stumm.** Am Hub ist kein Sprachdienst eingerichtet; die Auskunft
   „nicht verfuegbar“ kam ehrlich zurueck, aber die Taste tat nichts.
5. **Am Schreibtisch rollte die Flaeche nicht nach.** Nach dem Absenden stand die Antwort
   unterhalb des sichtbaren Bereichs, wenn jemand vorher hoeher gelesen hatte.
6. **Vorschlaege trugen Fragezeichen an Wuenschen.** „Explained it more detail?“ — das Modell
   setzt Zeichen, obwohl der Vorschlag kein Fragesatz ist.

## Wie es jetzt ist

1. Uhrzeit an Frage und Antwort: am selben Tag nur die Uhr, sonst mit Datum (volle Jahreszahl
   nur ueber Jahresgrenzen). Neue Pruefdatei `moment.test.ts`.
2. Die Status-Domäne ordnet einen Werkzeug-Schritt in Alltagssprache ein: suchen / lesen /
   ausfuehren; der Werkzeugname selbst bleibt aussen vor. Neue Pruefdatei `status.test.ts`.
3. „Woher diese Antwort?“ zuerst in Alltagsworten, was der Zug getan hat (belegt aus den
   Ereignissen, nicht erfunden), dann die nutzbaren Zeilen; Adapter, Ordner und Kennung
   dahinter ausgeklappt.
4. Vorlesen faellt auf die Stimme des Geraets zurueck, wo der Hub keinen Sprachdienst hat;
   hat auch das Geraet keine Stimme, bleibt der ehrliche Grund stehen.
5. Eine frisch gestellte Frage rollt die Flaeche nach, unabhaengig davon, wie weit vorher
   gelesen wurde.
6. Ein Vorschlag ohne Fragesatz traegt kein Fragezeichen mehr; echte Fragen behalten es.

## Noch dazu (derselbe Nutzungsbericht)

7. **Quellen waren Knöpfe, keine Adressen.** Ein Klick führte nur in die Quellenliste. Jetzt
   sind die Pills echte Links (neuer Tab, `rel=noopener`), und Pfade aus dem Arbeitsordner der
   Unterhaltung werden über denselben Weg klickbar, den die klassische Fläche schon nutzt —
   Bilder daraus erscheinen direkt in der Antwort.
9. **Bilder.** Dieselbe Verkabelung liefert eingebettete Bilder: was der Hub für diese
   Unterhaltung ausliefert, wird geladen; sonst bleibt ein Dateilink statt einer kaputten Kachel.
10. **Videos.** Eine angesprochene Video-Adresse (YouTube: normal, Kurzlink, Einbettung) wird
    zu einer Karte. Der Spieler lädt erst nach dem Klick — und dann von der Cookie-freien
    Adresse, nicht still aus der Antwort heraus.

## Beleg

Browserlauf gegen den laufenden Hub: Zeiten an beiden Blasen, Erklaerung mit
„Im Netz gesucht“ und ausgeklappten technischen Einzelheiten, Vorlesen ueber die
Geraetestimme (0 → 1 Aussprache), nach dem Senden am unteren Rand (Abstand unten 0),
Vorschlaege ohne Fragezeichen. Pruefungen: `status.test.ts` (3), `moment.test.ts` (3),
`followup-line.test.ts` (7), `readout.test.ts` (13), `readout-device.test.ts` (2),
`conversation.test.ts` (16), `markdown.test.ts` 26/26 (videokarte vor/nach Klick).
