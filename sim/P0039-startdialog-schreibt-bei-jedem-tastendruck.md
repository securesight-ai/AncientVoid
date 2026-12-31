---
id: P0039
title: Startdialog schreibt bei jedem Tastendruck und rendert alle Felder
status: open
area: pwa
opened: 2026-12-28
updated: 2026-12-31
models: []
adr: []
skills: []
superseded_by:
---

# P0039: Startdialog schreibt bei jedem Tastendruck und rendert alle Felder

**Suspected cause:** Synchrones Speichern und Rendern des Elternformulars bei jeder Eingabe.

## Attempts

- V1 2026-12-28
  - **Context:** Codex, Chromium, Startdialog mit langem Text
  - **Change:** Eingabe isolieren und Speichern bündeln
  - **Why:** Tastatur reagiert langsam
  - **Hypothesis:** Synchrone Arbeit pro Zeichen verzögert die Anzeige
  - **Expected (before the test):** Keine synchronen Speicherzugriffe beim Tippen, Entwurf beim Schließen vorhanden. Latenz unbekannt, erste Messung.
  - **Result:** Vorher synchron und 20,7 ms p95. Nachher keine sofortige Speicherung, zuletzt mobil 18,6 ms und Desktop 20,6 ms. Mit drei parallelen Workern einmal 72,1 ms. Starker Verzug auf dem Nutzergerät ungeklärt.
  - **Decision:** adopted
  - **Evidence:** e2e/specs/startdialog.spec.ts, Chromium 10.000 Zeichen plus 30 Eingaben.

- V2 2026-12-31
  - **Context:** K2, AC-P129-1, omarchy, Node 26.15.1, Chromium, 10.000 Zeichen plus 30 Eingaben
  - **Change:** Vollständigen Entwurf nach Wiederöffnen prüfen. Last und p95 erfassen, bei expliziter Abnahme beide Grenzwerte erzwingen.
  - **Why:** Ein Längenvergleich erkennt einen Entwurf mit gleich vielen falschen Zeichen nicht. Der Messwert war nur eine Konsolenausgabe.
  - **Hypothesis:** Der Entwurf überlebt das Schließen vollständig, eine Messung bei hoher Last kann keine Abnahme sein.
  - **Expected (before the test):** Gegenprobe mit gleich langem falschen Ende rot, richtiger Inhalt grün. Bei Last ab 2 explizite Abnahme rot. Je Format ein Aufwärmlauf und drei serielle Funktionsproben, p95 unter 50 ms angestrebt.
  - **Result:** Beide Gegenproben rot, normal 8/8 plus Entwurfstest grün. Median der drei p95 mobil 17,2 ms und Desktop 17,3 ms. Last 8,48 bis 9,10. Auch Evo bei beiden Vorprüfungen über 2. Typecheck verlangte die Typzusicherung für den ersten Load-Wert, danach grün.
  - **Decision:** Prüfung übernehmen. Abnahme bis zum ruhigen Lauf offen, Gerätetest unter T000.88.
  - **Evidence:** docs/messlauf/2026-12-31-p129-eingabe.md und c83ed69d9
