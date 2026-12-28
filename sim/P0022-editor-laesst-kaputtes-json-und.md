---
id: P0022
title: Editor lässt kaputtes JSON und Python durch und kennt den Formatter des Projekts nicht
status: solved
area: pwa
opened: 2026-12-28
updated: 2026-12-28
models: []
adr: []
skills: []
superseded_by:
---

# P0022: Editor lässt kaputtes JSON und Python durch und kennt den Formatter des Projekts nicht

**Suspected cause:** Der Editor schickt den Text ungeprüft an den Hub. Prüfer gibt es nur für gespeicherte Dateien und nur auf Klick, einen Weg zu einem Formatter gar nicht.

## Attempts

- V1 2026-12-28
  - **Context:** Dateieditor der PWA, `features/diagnostics` im Hub, Projekt-Freigabe nach ADR-0058
  - **Change:** `POST /api/code/format` prüft und formatiert den Text aus dem Editor, ohne zu schreiben. JSON eingebaut, Python mit ruff oder black, Web-Dateien mit prettier oder biome des Projekts nach Freigabe. Speichern hält eine saubere Datei sauber und hält bei Syntaxfehlern an.
  - **Why:** Wunsch vom 28.12.2026: Geänderte Dateien sollen sauber bleiben, vor allem Python und JSON
  - **Hypothesis:** Wer beim Speichern prüft und nur bereits saubere Dateien automatisch formatiert, verhindert kaputte Dateien, ohne fremde Dateien umzubauen.
  - **Expected (before the test):** kaputtes JSON und Python werden in allen Testfällen vor dem Schreiben gemeldet (heute 0); über alle gültigen JSON-Dateien des Repos bleibt der Inhalt gleich und zweimal formatieren ändert nichts (0 Abweichungen); eine vorher unsaubere Datei ändert sich beim Speichern nur dort, wo getippt wurde
  - **Result:** kaputtes JSON und Python in allen Testfällen vor dem Schreiben gemeldet; über alle gültigen JSON-Dateien des Repos bis 512 KiB 0 Abweichungen; unsaubere Datei bleibt bis auf das Getippte gleich. Echte Werkzeuge antworten samt Vergleich mit dem alten Stand in 42 ms (ruff) bis 382 ms (black).
  - **Decision:** adopted
  - **Evidence:** apps/hub/test/features/diagnostics/format.test.ts, apps/pwa/test/features/files/use-file-editor.test.ts, e2e/specs/file-viewers.spec.ts

- V2 2026-12-28
  - **Context:** wie V1, dazu die Formatter im Suchpfad des Hubs
  - **Change:** Katalog mit 15 Sprachen, 11 Programmen und eingebautem JSON, Wahl je Sprache unter Einstellungen → Formatter
  - **Why:** Wunsch vom 28.12.2026: Jede Sprache soll den richtigen Formatter haben, einstellbar
  - **Hypothesis:** V1 kannte nur JSON, Python und Web-Dateien, weil die Werkzeuge fest im Code standen. Ein Katalog mit Wahl deckt die übrigen Sprachen ab.
  - **Expected (before the test):** unknown, first measurement (vor dem Test nicht notiert)
  - **Result:** 19 von 21 Beispieldateien formatiert, zweites Formatieren ändert nichts (0 Abweichungen), 0 bis 1771 ms (taplo beim ersten Start, sonst höchstens 352 ms). Go und Rust melden im Hub „fehlt“, gofmt und rustfmt sind dort nicht installiert; einzeln geprüft laufen beide.
  - **Decision:** adopted
  - **Evidence:** apps/hub/test/features/diagnostics/format.test.ts, e2e/specs/formatter-settings.spec.ts
