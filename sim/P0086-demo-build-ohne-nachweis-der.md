---
id: P0086
title: Demo-Build ohne Nachweis der Inventarwege
status: solved
area: e2e
opened: 2026-12-31
updated: 2026-12-31
models: []
adr: []
skills: []
superseded_by:
---

# P0086: Demo-Build ohne Nachweis der Inventarwege

**Suspected cause:** Die Demo prüft einzelne Szenarien, während nur der echte Hub die Inventarwege ausführt.

## Attempts

- V1 2026-12-31
  - **Context:** P109, ac3dd552e, Playwright und dist-demo
  - **Change:** Dieselben Inventarwege gegen die vier aufgezeichneten Sitzungen ausführen.
  - **Why:** Einzelne Demo-Szenarien erkennen fehlende Wege nicht.
  - **Hypothesis:** Ohne Marker scheitert die Vollständigkeitsprüfung, mit allen Wegen fallen Lücken in der Aufzeichnung auf.
  - **Expected (before the test):** 78 fehlende Marker, Anzahl erreichbarer Wege unbekannt.
  - **Result:** 78 fehlende Marker. Mit allen Markern beide PC-Gruppen grün, Session mobil misst vor dem ersten Laden die falsche Breite. Am Desktop überdeckt der Hinweis S02. Beide globalen Gruppen bei G27 abgebrochen, da der Filter erst ab fünf Sitzungen erscheint.
  - **Decision:** Breite nach Navigation bestimmen, Platz für den Hinweis reservieren, Seed und echte Funktionsgrenzen trennen.
  - **Evidence:** Playwright S02, S19, S28, OverviewHead.tsx:76

- V2 2026-12-31
  - **Context:** demo-inventory, mobile und Desktop
  - **Change:** Breite im geladenen Dokument messen, Adapter aus Seed prüfen, gefüllte Freigaben berücksichtigen, Desktop-Arbeitsfläche kürzen.
  - **Why:** Reale Steuerelemente dürfen nicht überdeckt sein.
  - **Hypothesis:** Mit eigener Zeile ist S02 erreichbar. Die übrigen Lücken lassen sich je Weg zuordnen.
  - **Expected (before the test):** Kein Klick auf S02 wird vom Banner blockiert, beide globalen Gruppen erreichen das Ende.
  - **Result:** Beide Global-Gruppen durchgelaufen. S02 klickbar, im Bild noch knapp am Tastenrand. 69 Wege erreichbar. G04/G18/G24/G27/G30/G31/G58/G85 und S28 fehlen.
  - **Decision:** Gründe pro Zeile festhalten. Platz am PC von 54 auf 80 px erhöhen.
  - **Evidence:** Demo-Aufzeichnung, Playwright beide Formate, Desktop-Bild S02

- V3 2026-12-31
  - **Context:** AC-P109-3, dist-demo unter dem Echoes-Unterpfad
  - **Change:** Nur für die Gegenprobe GET /api/sessions aus der Aufzeichnung entfernen und danach wiederherstellen.
  - **Why:** Ein gültiger Marker allein darf keine fehlende Funktion verdecken.
  - **Hypothesis:** Ohne Sitzungen ist G28 nicht erreichbar.
  - **Expected (before the test):** Globale Gruppe rot mit G28. Nach Rückbau alle sieben Prüfungen grün.
  - **Result:** Global blieb grün. Die Übersicht benutzt /api/fleet, nicht die separat gelieferte Sitzungsliste.
  - **Decision:** Als Gegenprobe ungeeignet. Original wiederhergestellt.
  - **Evidence:** apps/pwa/src/features/demo/domain/state.ts:128

- V4 2026-12-31
  - **Context:** Gleicher Build, Socket der Demo-Sitzung
  - **Change:** Nur die aufgezeichnete Ereignisfolge der Migrationsaufgabe entfernen.
  - **Why:** S01 prüft die tatsächlich angezeigte Antwort.
  - **Hypothesis:** Ohne die Folge fehlt die Antwort im Chat.
  - **Expected (before the test):** Session-Gruppe rot mit S01, nach Wiederherstellung alle sieben Fälle grün.
  - **Result:** Ohne Folge S01, S19 und S31 rot. Nach bytegleicher Wiederherstellung und Neubau 7/7 grün. 69 Wege geprüft und neun Grenzen dokumentiert.
  - **Decision:** Gemeinsame Wege mit expliziten Demo-Markern übernehmen.
  - **Evidence:** e2e/specs/demo-inventory.spec.ts, docs/funktionsinventar.md

- V5 2026-12-31
  - **Context:** Gemeinsame Inventarwege und Demo-Server
  - **Change:** Bestehenden Inventar-Spec am Test-Hub sowie Demo-Freigaben nach Auslagerung prüfen.
  - **Why:** Änderungen der Testdaten dürfen die bisherige Abdeckung nicht mindern.
  - **Hypothesis:** Der identische Weg funktioniert mit den ursprünglichen Sitzungen weiter.
  - **Expected (before the test):** Mobil alle drei Gruppen plus Dokumentprüfung und T109.8 grün.
  - **Result:** 5/5 grün, darunter alle drei Bereiche am Test-Hub und T109.8.
  - **Decision:** Gemeinsame Wege und gemeinsamen Server übernehmen.
  - **Evidence:** funktionsinventar.spec.ts und demo-build.spec.ts, mobil

- V6 2026-12-31
  - **Context:** T109.7, nightly.yml und ci-pipeline.test.mjs
  - **Change:** Das Demo-Bündel im ersten E2E-Shard explizit bauen und einmal als Artefakt für Echoes sichern.
  - **Why:** Ein geprüftes Bündel soll ohne erneuten Build abrufbar sein.
  - **Hypothesis:** Der bestehende Shard-Lauf nimmt den neuen Spec mit. Für das Artefakt fehlt der Upload.
  - **Expected (before the test):** Neuer Workflow-Test zunächst rot, anschließend alle Fälle der CI-Datei grün. Manifest im lokalen Bündel vorhanden.
  - **Result:** Vorher 52 grün und ein fehlender Bauschritt. Nachher 53/53 grün. Expliziter Build mit Manifest und PC-Inventar mit DEMO_REUSE=1 bestanden.
  - **Decision:** Als Entwurf zur Kreuzprüfung einreichen. Nur aus insgesamt grünen Läufen übernehmen.
  - **Evidence:** scripts/ci-pipeline.test.mjs, .github/workflows/nightly.yml, demo-inventory.spec.ts
