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

- V3 2026-12-31
  - **Context:** Evo, Ryzen AI MAX+ 395, Node 26.12.0, System-Chromium 155, b36ade614. Last nun 1,79.
  - **Change:** Befristetes git archive in tmpfs, npm offline. P129_K2=1 mobil und Desktop seriell, jeweils ein Aufwärmlauf und drei Messungen. Last alle zehn Sekunden.
  - **Why:** Der lokale Arbeitsplatz hält die Grenze nicht ein.
  - **Hypothesis:** Mit niedriger Ausgangslast kann der Lauf die Ruhegrenze einhalten.
  - **Expected (before the test):** 8/8 vollständig wiederhergestellt, p95 unter 50 ms, Last durchgehend unter 2. Verfügbarkeit der Offline-Pakete unbekannt.
  - **Result:** Einrichtung vor der Messung abgebrochen, typescript-eslint 8.77.0 fehlte im Offline-Cache.
  - **Decision:** Frische Offline-Installation aus demselben Lockfile lokal erstellen und nur diese Abhängigkeiten über den Vermittler übertragen.
  - **Evidence:** npm ci ENOTCACHED, keine Messwerte.

- V4 2026-12-31
  - **Context:** Gleicher Prüfstand, npm-Pakete aus lokalem Cache.
  - **Change:** Frische Installation in leerem Verzeichnis übertragen und System-Chromium auswählen. Video aus, identische Spec.
  - **Why:** Fehlende Paketversion im Evo-Cache.
  - **Hypothesis:** Lockfile und Plattform stimmen überein.
  - **Expected (before the test):** 8/8, Last unter 2, p95 unter 50 ms, Stichproben wie V3.
  - **Result:** 681 Pakete installiert, Workspace-Links korrekt. Vite vermisst tsconfig.base.json im Teilarchiv.
  - **Decision:** Datei aus demselben Commit ergänzen und Build vor dem Messfenster abschließen.
  - **Evidence:** Vite 8.4.1 Tsconfig not found.

- V5 2026-12-31
  - **Context:** Wie V4 mit vollständiger TS-Konfiguration.
  - **Change:** Playwright-globalSetup vorab, danach die acht Durchgänge ohne zweiten Build.
  - **Why:** Build-Last von Eingabemessung trennen.
  - **Hypothesis:** Mit vollständiger Konfiguration läuft die unveränderte Spec.
  - **Expected (before the test):** 8/8, p95 unter 50 ms, Last alle zehn Sekunden unter 2.
  - **Result:** Last beim Start 1,85, Aufwärmen 17,0 ms bei 1,86. Erster gewerteter Lauf 17,1 ms bei 2,11, daher nach zwei Durchgängen beendet. Entwurf beide Male korrekt.
  - **Decision:** Keine Abnahme. Für einen neuen Versuch mehr Abstand zur Ruhegrenze abwarten. Keine fremden Prozesse anhalten.
  - **Evidence:** Chromium 155.0.8059.84, 20:03:43–20:03:53 UTC, startdialog.spec.ts.
