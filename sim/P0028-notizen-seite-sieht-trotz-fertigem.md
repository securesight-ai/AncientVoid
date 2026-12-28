---
id: P0028
title: Notizen-Seite sieht trotz fertigem Epic alt aus
status: solved
area: pwa
opened: 2026-12-28
updated: 2026-12-28
models: []
adr: []
skills: []
superseded_by:
---

# P0028: Notizen-Seite sieht trotz fertigem Epic alt aus

**Suspected cause:** T128.6 hat nur die Funktionen gebaut (Vorschau, Anheften, Konflikt). Der gewählte Aufbau, Entwurf B am PC und A am Handy, stand in keiner Aufgabe.

## Attempts

- V1 2026-12-28
  - **Context:** PWA, PC 1440 × 900 und 1280 × 720, Handy, Ordner mit vier Notizen
  - **Change:** Sammlungskopf mit „Neue Notiz“, Index mit Gruppen als eigene Karte, Notiz als Blatt. Die Aufteilung folgt der Breite der Seite statt des Fensters.
  - **Why:** Rückmeldung vom 28.12.2026: Die Seite wirkt wie der alte Stand
  - **Hypothesis:** Nicht die Auslieferung ist alt, sondern der Aufbau wurde nie umgesetzt.
  - **Expected (before the test):** Bildvergleich mit den Entwürfen zeigt Kopf, Index und Blatt; bei 1280 px stehen Liste und Notiz nebeneinander
  - **Result:** Live lief der aktuelle Stand, der Aufbau fehlte wirklich. Die erste Schwelle (840 px) ließ bei 1280 px nur die schmale Ansicht zu, `vault.spec.ts` schlug an; mit 640 px stehen beide nebeneinander
  - **Decision:** adopted
  - **Evidence:** e2e/specs/vault.spec.ts, `docs/mockups/2026-12-27_arbeitsplatz/`
