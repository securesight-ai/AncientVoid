---
id: P0040
title: Statusseite liest nach Hub-Neustart kein Kontingent und zeigt keinen Strom lokaler Engines, weil der Kontingentstand nur im Speicher liegt und der P81-Verlauf dort nicht angeschlossen ist
status: solved
area: status
opened: 2026-12-28
updated: 2026-12-28
models: []
adr: [0178]
skills: []
superseded_by:
---

# P0040: Statusseite liest nach Hub-Neustart kein Kontingent und zeigt keinen Strom lokaler Engines, weil der Kontingentstand nur im Speicher liegt und der P81-Verlauf dort nicht angeschlossen ist

**Suspected cause:** `usageByAdapter` (ADR-0004) lebt nur im Speicher und wird nur durch ein `usageQuota`-Ereignis einer Session gefüllt. Nach jedem Hub-Neustart ist sie leer; die Karte zeigt „Noch keine Messung“, obwohl der letzte Stand bekannt war. Für lokale Engines kennt die Statusseite nur den Text „Lokal, ohne Kontingent“; den P81-Stromverlauf (`/api/hostmetrics/history`) liest sie nicht.

## Attempts

- V1 2026-12-28
  - **Context:** Hub-Sessionkern, vitest, Test-Adapter `usage-restart` mit zwei Hub-Läufen auf derselben Datei
  - **Change:** `usage-snapshots.json` im Datenordner (`createUsageSnapshotFile`), geschrieben bei jeder Kontingentmeldung, beim Start in `usageByAdapter` geladen
  - **Why:** AC-P95-10 / AC-P95-6: nach dem Neustart alte Meldung mit Alter, nie „kein Kontingent“ aus Leere
  - **Hypothesis:** Die Leere nach dem Neustart kommt allein vom fehlenden Speicher; der Lesepfad (`getAdapterUsage`, Alter aus `observedAt`) ist richtig
  - **Expected (before the test):** Der zweite Hub-Lauf liefert ohne neue Meldung genau `{quota, observedAt}` des ersten; eine kaputte Datei ergibt 0 Einträge und 1 Logzeile
  - **Result:** beide Fälle grün (`session-manager-lifecycle.test.ts`, „AC-P95-10 …“), 3 von 3 inkl. ADR-0004-Fall
  - **Decision:** adopted
  - **Evidence:** `apps/hub/src/features/sessions/infrastructure/usage-snapshot-file.ts`, `apps/hub/test/features/sessions/session-manager-lifecycle.test.ts`
- V2 2026-12-28
  - **Context:** PWA Statusseite, vitest, P81-Verlauf mit 5-min-Schritten
  - **Change:** Engine → Rechner über den ersten Namensteil der Engine-Adresse (Loopback = Hub, IP = keiner); Ø-Watt und kWh für 5 h (aus 24-h-Verlauf) und 7 d; Kontingentbalken mit Rest und Neustart absolut + relativ mit Zeitzone
  - **Why:** AC-P95-3, AC-P95-5, AC-P95-11
  - **Hypothesis:** Der vorhandene Verlauf reicht; eine zweite Messquelle ist nicht nötig, Lücken lassen sich über die gemessene Zeit benennen
  - **Expected (before the test):** 2 h gemessen in einem 5-h-Fenster mit 100 W ergibt Ø 100 W, 0,2 kWh und den Lückentext; eine nackte IP ordnet keinen Rechner zu
  - **Result:** 5 von 5 grün (`apps/pwa/test/features/status/engine-power.test.ts`)
  - **Decision:** adopted; Grenze: Engines, deren Adresse eine nackte IP ist, bleiben „nicht zugeordnet“ (gewollt, AC-P95-11)
  - **Evidence:** `apps/pwa/src/features/status/domain/engine-power.ts`, `presentation/QuotaMeter.tsx`

<!-- Next attempt; replace this comment with it:
- V1 YYYY-MM-DD
  - **Context:** <model, tool, data>
  - **Change:** <what exactly>
  - **Why:** <the reason for trying>
  - **Hypothesis:** <the cause this test checks>
  - **Expected (before the test):** <a checkable outcome, ideally a number>
  - **Result:** <only after the test>
  - **Decision:** <adopted / rejected / open>
  - **Evidence:** <file, commit or measurement>
-->
