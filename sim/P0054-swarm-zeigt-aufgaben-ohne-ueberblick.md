---
id: P0054
title: Swarm zeigt Aufgaben ohne Überblick über alle Akteure
status: solved
area: pwa
opened: 2026-12-29
updated: 2026-12-29
models: []
adr: []
skills: []
superseded_by:
---

# P0054: Swarm zeigt Aufgaben ohne Überblick über alle Akteure

**Suspected cause:** Die Liste trennt Status und Phase nicht, im Detail fehlt die Zuordnung der Sessions zum Aufgabenfluss.

## Attempts
- V1 2026-12-29
  - **Context:** Codex, Playwright, lokaler Dummy-Hub. PR-Startcheck ohne Swarm-Treffer, Sessions 403.
  - **Change:** Swarm-Leitstand, Phasen, Startschritte und Aufgabenkarte mit Abhängigkeiten.
  - **Why:** Laufende und wartende Akteure auf einen Blick erkennen.
  - **Hypothesis:** Mit dem bestehenden Swarm-Stand lassen sich alle Planaufgaben und ihre Sessions darstellen.
  - **Expected (before the test):** Vorher keine Karte, danach zwei Knoten, zwei Lieferungen und erfolgreicher Start über drei Schritte. Lint und Typprüfung grün. P117 Offline-Beleg in drei Ansichten, Ausgang unbekannt.
  - **Result:** 0 statt 2 Knoten, dann 2/2 Ansichten grün für den Plan. Start 2/2 rot, Koordinator bleibt nach Korrekturfrage im Plan.
  - **Decision:** Karte behalten, Doppel für zweiten Zug ergänzen.
  - **Evidence:** swarm.spec.ts, Dummy.steer quittiert nur, coordinator.readPlan wartet auf neue Sequenz.
- V2 2026-12-29
  - **Context:** Codex, lokaler E2E-Hub, P103 D/E
  - **Change:** Testadapter mit Folgeantwort, kompakter Kopf, Automation mit Was/Wann/Sichern, Tagesleiste und globalem Einstieg.
  - **Why:** Zweiter Zug und Zeitplan müssen erreichbar sein.
  - **Hypothesis:** Mit einer zweiten unlesbaren Antwort öffnet sich die Rückfrage. Zeitplan und Bestätigung fehlen bisher als eigene Schritte.
  - **Expected (before the test):** Swarm-Start grün, Automation zunächst ohne Weiter, danach Anlage über drei Schritte und externe Jobs aufklappbar.
  - **Result:** Automation rot am fehlenden Weiter, danach alle 22 mobilen Fälle inkl. Swarm-Start grün. T117.22 alle 12 grün. Typprüfung und Lint grün.
  - **Decision:** übernehmen, Automatik bleibt wegen fehlendem positivem Vergleich aus.
  - **Evidence:** swarm, automations, automations-lifecycle, external-jobs sowie second-opinion und session-continuation mit Filter T117.22.
- V3 2026-12-29
  - **Context:** Codex, Chromium, P83-Pins und Swarm-Dispatches
  - **Change:** Partnerkarte und Versuchshistorie, Mehrfachfragen-Test.
  - **Why:** Frühere Versuche und bereits gekoppelte Hubs bleiben sonst schwer zuzuordnen.
  - **Hypothesis:** Die vorhandenen Projektionen reichen für Partneridentität und Versuchsverlauf.
  - **Expected (before the test):** Partnerkarte zunächst fehlt, dann ein Partner mit Datum, zwei Fragen ohne Direktantwort, Navigation zur Aufgabe per Fokus.
  - **Result:** Partnername erst fehlend, dann 17/17 fokussierte Browserfälle mit zwei Vorschauen bestanden. i18n zuerst 8 Dateien über Baseline, nach Katalogpflege grün. Desktop-Spalte in der ersten Aufnahme zu eng, nach CSS-Korrektur in der Vorschau lesbar.
  - **Decision:** übernehmen, inklusive kompakter Projektanzeige.
  - **Evidence:** team-pairing.spec.ts, swarm.spec.ts, 32 Unit-Tests, check:i18n, check:di, check:arch und check:knip.
- V4 2026-12-29
  - **Context:** Codex, origin/main 8f9d0d060, Vitest und Playwright
  - **Change:** Älteren unklaren Start vor jüngeren Fehler sortieren und Schaltzustand auszeichnen.
  - **Why:** Ein ungeklärter Start braucht zuerst eine Entscheidung.
  - **Hypothesis:** Bisher gewinnt allein das Datum.
  - **Expected (before the test):** Vorher rot vor unklar, danach unklar vor rot. Aktivieren zeigt den Schaltzustand und den Tagesmarker.
  - **Result:** Zuerst rot vor unklar, danach alle 38 Unit-Tests grün. Schaltzustand und Termin im mobilen Browser bestätigt. Lint, Typprüfung, Build, check:epics grün. check:context zuerst über Zeilenbudget und ohne CLI-Ausgabe, nach Kürzung außerhalb der Sandbox grün. check:architektur in Sandbox festgefahren, außerhalb grün, ersten Prozess beendet.
  - **Decision:** übernehmen. Netzfreigaben und Modellauswahl bleiben getrennte offene Voraussetzungen.
  - **Evidence:** overview.test.ts, automations-lifecycle.spec.ts („bestehende Automation“), P103, P111, P117.
