# Richtung — Swarms & Automationen

Abgeleitet aus dem, was die App schon ist: dunkle Flächen, Void-Violett als Akzent, Amber nur für
„du bist dran“, Session-Karten mit Statuskante. Jede Richtung bleibt in diesem Vokabular und
ändert nur wenige Tokens.

Heutige Schwächen, die jede Richtung lösen muss:

- Statuswörter kleben aneinander („arbeitetplant“), Fortschritt „0/0“ sagt nichts.
- Eine offene Rückfrage des Koordinators verschwindet in der Detailansicht.
- Das Startformular zeigt alle Felder auf einmal (Koordinator als Freitext, Modelle als Komma-Liste).
- Automationen mischen Liste, Ad-hoc-Session, externe Jobs und Formular auf einer Spalte.

## Richtung 1 — Leitstand

- Charakter: ein ruhiger Kontrollraum — jede Zeile ist eine Spur mit klaren Phasen.
- Stimmung/Material: dunkles Glas auf `--bg-elev`, Haarlinien, tabellarische Ziffern.
- Farbmomente: Violett nur auf der aktiven Phase; Amber-Leiste oben, sobald etwas auf dich wartet.
- Signature-Detail: die **Phasen-Schiene** pro Swarm (Plan → Arbeit → Prüfung → Lieferung), die
  aktive Phase atmet leise; bei Automationen eine **Zeitleiste der nächsten 24 h** mit Lauf-Markern.
- Typografie: kompakte Kapitälchen-Labels, Zahlen tabellarisch, Titel normal gewichtet.
- Token-Diff: `--radius: 10px` · `--bg-elev: color-mix(in srgb, var(--accent) 4%, var(--gray-850))`

## Richtung 2 — Konstellation

- Charakter: der Swarm als Sternbild — Koordinator in der Mitte, Aufgaben als Knoten, Abhängigkeiten
  als Linien; Automationen als Umlaufbahnen auf einem 24-h-Zifferblatt.
- Stimmung/Material: tiefes Void-Schwarz, leuchtende Knoten, feines Raster wie eine Sternkarte;
  ägyptischer Anklang über Glyphen-Rahmen an Kanten (nur Linie, kein Ornament-Bild).
- Farbmomente: Knoten leuchten im Akzent, fertige Knoten in `--ok`, wartende pulsieren Amber.
- Signature-Detail: der **lebende Abhängigkeitsgraph** oben im Swarm-Detail; am Handy klappt er zu
  einer Perlenkette (Knoten in Reihe) zusammen.
- Typografie: weit gesperrte Überschriften, Monospace für IDs.
- Token-Diff: `--bg: #050409` · `--radius: 14px` · `--accent: #9d7bff`

## Richtung 3 — Was jetzt?

- Charakter: aufgabenzuerst — die Seite beantwortet zuerst „muss ich etwas tun?“, dann „was läuft?“.
- Stimmung/Material: matte Karten wie die Session-Karten, keine neue Bildsprache.
- Farbmomente: Amber-Karten für Rückfragen ganz oben, sonst neutral; Violett nur auf der Primäraktion.
- Signature-Detail: **Antwort-Knöpfe direkt in der Karte** — eine Rückfrage des Koordinators lässt sich
  aus der Liste mit einem Tipp beantworten; Start als **3-Schritt-Assistent** (Ziel → Team → Los).
- Typografie: wie der Rest der App, nichts Neues.
- Token-Diff: keiner (nutzt die vorhandenen Tokens unverändert)

## Empfehlung

**1 Leitstand** als Grundgerüst plus die Antwort-Knöpfe aus 3: am professionellsten, passt zur App,
bleibt am Handy lesbar. 2 ist der Show-Effekt, kostet aber Klarheit am Handy und Bauaufwand.

## Icons (unabhängig von der Richtung)

Heute nutzen Swarms und Fabric beide `teams` (`TabIcon.tsx`). Kandidaten stehen auf `screens/icons.lo.html`:

- Swarm: **S1 Wabe** (drei Waben, Koordinatorpunkt) · S2 Formation (Kern + drei Knoten) · S3 Zugvögel (V-Formation)
- Fabric: **F1 Pyramide** (Schichten, ägyptischer Anklang, „baut selbstständig“) · F2 Gewebe · F3 Fabrikdach
- Empfehlung: **S1 + F1** — klar unterscheidbar, auch bei 22 px.
