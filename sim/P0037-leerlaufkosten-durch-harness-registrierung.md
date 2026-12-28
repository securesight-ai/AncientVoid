---
id: P0037
title: Leerlaufkosten durch Harness-Registrierung
status: solved
area: hub
opened: 2026-12-28
updated: 2026-12-28
models: []
adr: []
skills: []
superseded_by:
---

# P0037: Leerlaufkosten durch Harness-Registrierung

**Suspected cause:** Ein vorzeitiger Import kann Ressourcen für jeden inaktiven Adapter belegen.

## Attempts

- V1 2026-12-28
  - **Context:** Lokales Node, je fünf frische Prozesse mit 1 bzw. 50 OpenCode-Konfigurationen.
  - **Change:** AdapterRegistry.loadAll lädt die Beschreibung.
  - **Why:** Ein großer Katalog soll beim Öffnen keinen Agenten starten.
  - **Hypothesis:** Derselbe Deskriptor reicht für alle Registrierungen.
  - **Expected (before the test):** 0 Laufzeitimporte und 0 Kindprozesse, Zeit, RSS und CPU unbekannt.
  - **Result:** Node 26.13.1, Median bei 1/50 Einträgen 4,09/6,09 ms Wandzeit, 5,78/8,44 ms CPU, 1,75/2,63 MiB RSS-Zuwachs. Jeweils ein Deskriptor, 0 Laufzeitimporte und 0 Kindprozesse.
  - **Decision:** adopted
  - **Evidence:** apps/hub/test/features/harness/registry.test.ts, ergänzend pro Prozess nach Registry-Import für loadAll über performance.now, process.cpuUsage und process.memoryUsage.rss gemessen. node:module registerHooks zählt index.ts und descriptor.ts, diagnostics_channel zählt child_process. Keine Aussage über K8 oder heterogene CLI-Last.

- V2 2026-12-28
  - **Context:** omarchy, Node 26.13.1, Dummy, zwei K8-Funktionsproben unter Fremdlast
  - **Change:** Vollständiger Hub mit bedarfsgeladenem Dummy
  - **Why:** Reale Sessionverwaltung nach dem Umbau prüfen
  - **Hypothesis:** Verzögertes Laden beeinträchtigt den Eventstrom nicht.
  - **Expected (before the test):** Beide Läufe ohne Sequenzlücken und mit mindestens 90 % der Sollrate.
  - **Result:** Beide Läufe ohne verlorene Events, 578 und 579 ev/s bei Ein-Minuten-Last über 9. Nur Funktionsprobe.
  - **Decision:** adopted
  - **Evidence:** docs/messlauf/2026-12-28-p129-katalog.md
