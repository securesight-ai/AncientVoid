---
id: P0024
title: Hub-Neustart beendet laufende Sessions, weil Wiederanlauf lebende Worker nicht behaelt
status: solved
area: hub
opened: 2026-12-28
updated: 2026-12-28
models: []
adr: []
skills: []
superseded_by:
---

# P0024: Hub-Neustart beendet laufende Sessions, weil Wiederanlauf lebende Worker nicht behaelt

**Suspected cause:** `recoverAll()` räumt jeden Worker weg, den kein Zweig von `recoverOneSession` behalten hat.
Zweige, die früh zurückkehren, beenden damit laufende Agenten.

## Attempts

- V1 2026-12-28
  - **Context:** `a2d1c36ac`, Test-Hub mit tmux-Runner und Claude-Attrappe
  - **Change:** keine; harter Hub-Neustart in sechs Zuständen und drei Mal mit zusätzlich beendetem tmux-Server
  - **Why:** die Zusage „Sessions werden nach Neustart oder Absturz wiederaufgenommen“ nachmessen
  - **Hypothesis:** frühe Rückkehr im Wiederanlauf verliert Worker
  - **Expected (before the test):** unbekannt, erste Messung
  - **Result:** 4 von 6 Absturzfällen ok; Manifest-Freigabe und externe Arbeit verlieren den Worker. Rechner-Neustart mit
    offener Freigabe hängt dauerhaft.
  - **Decision:** open
  - **Evidence:** Probe-Specs (Ergebnisse in `bugs/bug-0497-hub-neustart-beendet-sessions.md`)
- V2 2026-12-28
  - **Context:** wie V1
  - **Change:** lebende Worker immer übernehmen; ohne Worker unterbrechen und fortsetzen; Wiederaufnahme erst nach dem
    Räumschritt; Räumschritt behält alles seit dem Start Laufende
  - **Why:** V1
  - **Hypothesis:** wie V1
  - **Expected (before the test):** 8 von 8 neuen Integrationstests grün (vorher 1); alle Absturzfälle behalten dieselbe
    Prozess-ID; offene Freigabe wird nach Rechner-Neustart fortgesetzt
  - **Result:** 8/8; 6/6 Absturzfälle mit gleicher Prozess-ID; Freigabe fortgesetzt. Zwei bestehende Tests schützen eine
    wartende Session ohne persistenten Worker — die Freigabe-Regel gilt deshalb nur für persistente Worker.
  - **Decision:** adopted
  - **Evidence:** `recovery-keeps-sessions.integration.test.ts`, `e2e/specs/recovery-sessions.spec.ts`

## Offen

Adapter ohne persistenten Worker: eine offene Freigabe bleibt nach dem Neustart stehen (unverändert, nicht gemessen).
