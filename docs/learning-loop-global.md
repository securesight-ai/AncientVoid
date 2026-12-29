# Globale Learning-Loop

**Art:** referenz

Diese Datei enthält nur Regeln, die in jedem Projekt gleich sind. Projektbezogene Orte,
Bereiche, Werkzeuge und Beispiele gehören in `docs/learning-loop.md` des jeweiligen Projekts.

## Grundprinzip

Jedes Projekt lernt an vier getrennten Orten:

| Ort | Frage | wann schreiben |
|---|---|---|
| `PROGRESS.md` oder `docs/PROGRESS.md` | Wo stehen wir gerade? | am Ende der Arbeit, eine Seite, überschreiben |
| `sim/` | Was wurde versucht? | vor und nach jedem Test; nichts löschen |
| `docs/adr/` | Welche Entscheidung gilt künftig? | wenn ein übernommenenes Ergebnis künftige Arbeit bindet |
| `.agents/skills/` | Wie geht man vor? | wenn dieselben Schritte wieder gebraucht werden |

## Ablauf

1. Zuerst `PROGRESS.md` und `sim/INDEX.md` lesen. Bei Modell-, Werkzeug- oder Datenwechsel
   erneut prüfen, ob frühere Ergebnisse gelten.
2. Passt keine vorhandene Problemakte, eine neue mit einer überprüfbaren vermuteten Ursache öffnen.
3. Vor dem Test eine Erwartung aufschreiben: „Wenn X die Ursache ist, führt Y zu Z.“ Z muss
   prüfbar sein; ohne Grundlage ausdrücklich „unbekannt, erste Messung“ schreiben.
4. Testen, Ergebnis und Entscheidung dokumentieren. Fehlschläge bleiben erhalten.
5. Übernehmen:
   - Setzt das Ergebnis eine künftige Regel, Architektur, Werkzeug- oder Modellentscheidung?
     Dann ein ADR.
   - Werden dieselben Schritte wieder gebraucht? Dann einen Skill anlegen oder verbessern.
6. Status und Datum der Problemakte aktualisieren, den Index neu bauen und `PROGRESS.md`
   überschreiben.

## Versuchsfeld

Jeder Versuch enthält: Kontext, Änderung, Grund, Hypothese, vorab notierte Erwartung, Ergebnis,
Entscheidung und Beleg. Ein Tool-Hinweis ohne Zustandsänderung ist kein Beleg.

## Harness

Pi, FreeHand, Claude und jeder andere Harness lesen dieselbe globale Loop und die Projektdatei.
Der Hub nennt beide zu Beginn und nach Kontextverdichtung und legt fehlende aus der Vorlage an.
Mehrschrittige Arbeit führt jeder Harness als To-do-Liste: im eigenen Aufgaben-Werkzeug, sonst mit
dem Befehl, den der Hub nennt.
