---
id: P0074
title: Die Denkstufen-Auswahl braucht am Handy eine eigene Zeile und nimmt Leseraum
status: solved
area: chat
opened: 2026-12-30
updated: 2026-12-30
models: [qwen3.8-flash-next-iq3_s]
adr: [0158]
skills: []
superseded_by:
---

# P0074: Die Denkstufen-Auswahl braucht am Handy eine eigene Zeile und nimmt Leseraum

**Gemeldet (Kai, 30.12.2026):** „die denken box nimmt auf dem handy zu viel platz weg … was mich am
meisten stoert, dass es eine extra zeile benoetigt … kannst du da nicht auf dem handy irgendwie so ein
Icon machen“ – die Auswahl soll sie loesen koennen, sie gefaellt ihr („ganz gut geloest“).

**Vermutung (vor der Messung):** Die Extra-Zeile ist keine Launenentscheidung, sondern erzwungen: die
Eingabezeile traegt auf 390 px schon vier Bedienelemente, fuer ein fuenftes ist nachweislich kein Platz.

## Versuche

- V1 2026-12-30 – Ist-Zustand gemessen (Produkt-Hub, Viewport 390x844, Fassung von #2074)
  - **Aenderung:** keine, nur Rechtecke und Beschriftungen abgelesen (deutsch erzwungen, weil breiter).
  - **Erwartung (vor dem Test):** weniger als 50 px frei in der Steuerzeile, damit ein 44-px-Icon dort
    nicht hingehoert.
  - **Ergebnis:** Steuerzeile 86 px (zwei Zeilen), Denkbox 36x201 px, Composer 208 px, Verlauf 412 px.
    Reihenbreite 329 px; Kinder 44 + 176 + 44 + 44 = 308 plus 3x6 px Abstand → **3 px frei** (englisch 15 px).
    Prototyp „Icon in der Zeile“: Zeile 94 px, Ueberlauf 39 px.
  - **Entscheidung:** Icon in der bestehenden Zeile ist ohne Eingriff in die Antwortlaenge-Knoepfe nicht
    moeglich; die Antwortlaenge ist der meistgenutzte Knopf und bleibt unangetastet.
- V2 2026-12-30 – Prototyp: Icon in der Eingabekarte neben dem Standort-Pin
  - **Ergebnis:** Composer 162 px (eine Zeile weniger), aber die Schreibbreite faellt von 283 auf 241 px
    (-15 %), weil das Auswahlfeld in der Karte einen Streifen der Eingabe blockiert.
  - **Entscheidung:** verworfen – Tippen wiegt schwerer als ein naeher liegendes Icon.
- V3 2026-12-30 – Prototyp: Icon in der Kopfzeile der Chat-Flaeche
  - **Ergebnis:** Composer 162 px, Steuerzeile einzeilig (44 px), Schreibbreite unveraendert; Kopf-Werkzeuge
    90 → 136 px, Titelflaeche 214 → 168 px (der Titel war schon vorher gekuerzt).
  - **Entscheidung:** Ort gewaehlt. Die Stufe gehoert zum Gespraech (sie sitzt am Session-Record, ADR-0158),
    nicht zur einzelnen Nachricht.
- V4 2026-12-30 – Umsetzung nachgemessen (Zweig, Viewport 390x844, deutsch)
  - **Aenderung:** Kopf-Icon bis 639 px (dasselbe `<select>`, deckgleich), Wertwort am Icon, wenn eine Stufe
    gesetzt ist (am Handy gibt es keinen Tooltip); keine eigene Zeile mehr in der Eingabe.
  - **Ergebnis:** Kopf-Icon 44x44, Steuerzeile 44 px (einzeilig, Kinder 44/176/44/44 = 308 ≤ 329),
    Composer 162 px (**-46 px**), Verlauf 442 px (**+30 px** Sichtflaeche), horizontaler Ueberlauf 0.
    Gewaehlt-Zustand: Chip 74 px, Stufe „Mittel“ als Wort in Akzentfarbe, `session.configured`-Pfad unveraendert.
    Desktop 1280x720 und 640–1024 px unveraendert (beschriftete Auswahl am Eingabefeld, Zeile 44 px).
  - **Entscheidung:** uebernommen. Grenze 639 px = dieselbe wie in `68-chat.css`.

## Nebenbefund (nicht Gegenstand dieser Akte)

Auf 640–700 px bricht die Hauptzweig-Version die Antwortlaenge-Gruppe auf 8 px zusammen
(Hauptzweig und Zweig identisch gemessen, 640 px: `chat-styles` 8 px bei Zeilenbreite 556 px).
Bestehender Defekt ausserhalb dieses Auftrags, eigene Akte noetig.
