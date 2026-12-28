---
id: P0012
title: E2E-Hub-Start kostet je Test fast zwei Sekunden
status: solved
area: e2e
opened: 2026-12-27
updated: 2026-12-27
models: []
adr: []
skills: []
superseded_by:
---

# P0012: E2E-Hub-Start kostet je Test fast zwei Sekunden

**Suspected cause:** Jeder Test startet für sein Token einen `hubctl`-Prozess, der eine leere Datenbank mit 47 Migrationen (je ein fsync) anlegt.

## Attempts

- V1 2026-12-27
  - **Context:** Node 26, `TestHub.start` in `e2e/support/hub.ts`, Median aus 20 Starts im Wechsel; `TMPDIR` auf Platte (wie CI) und im RAM, 4 Kerne (`taskset`)
  - **Change:** Datenbank einmal je Worker migrieren und kopieren; Token im Testprozess über `wireIdentity` ausstellen statt über `hubctl`
  - **Why:** `hubctl token issue` kostet 575 ms auf Platte, davon 212 ms Migrationen
  - **Hypothesis:** Prozessstart und Migrationen sind der größte vermeidbare Teil des Hub-Starts
  - **Expected (before the test):** Start auf Platte mindestens 25 % schneller; Specs unverändert grün; jeder Hub weiterhin mit eigenem Token
  - **Result:** Start auf Platte 2040 → 1353 ms (−34 %), im RAM 1521 → 1198 ms (−21 %), 20 von 20 Tokens verschieden. Teilmenge auth, session, fleet (3 Runden im Wechsel): 177 → 156 s (−12 %), CPU −12 %, geschrieben 960 → 690 MB (−28 %). Voller Lauf: 1338 grün, 5 rot, 60 übersprungen, 3781 s, 6606 CPU-s, 18,8 GB (früherer Lauf auf älterem Stand mit 67 Tests weniger: 4072 s, 8337 CPU-s, 24,7 GB; nicht im Wechsel gemessen)
  - **Decision:** adopted
  - **Evidence:** die 5 roten Tests je 8-mal wiederholt: neuer Aufbau 17 rot, alter 16 rot; sie liegen also nicht am Aufbau
- V2 2026-12-27
  - **Context:** wie V1, 4 Kerne
  - **Change:** Bereitschaftsabfrage des Hubs alle 25 ms statt alle 100 ms
  - **Why:** Die Wartezeit nach dem Start ist im Mittel das halbe Intervall
  - **Hypothesis:** Das grobe Intervall kostet je Start spürbar Zeit
  - **Expected (before the test):** unbekannt, erste Messung
  - **Result:** nur 18–29 ms (2 %) je Start
  - **Decision:** rejected, Intervall bleibt 100 ms
  - **Evidence:** 20 Starts im Wechsel
- V3 2026-12-27
  - **Context:** `e2e/specs/session.spec.ts:16` @desktop, `--repeat-each=40`, 2 Worker, 4 Kerne; vorher 16/40 rot mit neuem, 9/40 mit altem Aufbau
  - **Change:** den Zwischentext „Ich lese zuerst die README.“ auf der Chat-Stufe „Verlauf“ prüfen statt unter „Details“; die Schlussantwort weiter unter „Details“
  - **Why:** Der Fehler-Schnappschuss zeigt „Zug beendet“; die Stufe „Details“ (Schritte) blendet den Zwischentext dann aus
  - **Hypothesis:** Die Prüfung läuft gegen das Zugende um die Wette; am Testaufbau liegt es nicht
  - **Expected (before the test):** 0 von 40 rot
  - **Result:** 0 von 40 rot; ohne den Fix auf demselben Stand 13 von 40
  - **Decision:** adopted
  - **Evidence:** `--repeat-each=40`, Projekt desktop
