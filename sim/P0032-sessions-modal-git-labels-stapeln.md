---
id: P0032
title: Sessions-Modal: Git-Labels stapeln sich, weil unsichtbare Zeilenaktionen den Platz belegen
status: solved
area: pwa
opened: 2026-12-28
updated: 2026-12-28
models: []
adr: []
skills: []
superseded_by:
---

# P0032: Sessions-Modal: Git-Labels stapeln sich, weil unsichtbare Zeilenaktionen den Platz belegen

**Suspected cause:** `.vcs-rail` darf umbrechen; die unsichtbaren `.row-action`-Textknöpfe belegen in der 320-px-Karte die Breite.

## Attempts

- V1 2026-12-28
  - **Context:** E2E-Test-Hub, Chromium 1440×900, Projekt mit GitHub-Remote (Kürzel git, gh, et)
  - **Change:** im Modal die Textaktionen aus dem Fluss nehmen (`display: none` ohne `actions-open`), Leiste mit `flex: none`
  - **Why:** Nutzerwunsch: Kürzel nebeneinander
  - **Hypothesis:** die unsichtbaren Knöpfe drücken die Leiste auf eine Kürzelbreite
  - **Expected (before the test):** 1 Zeile statt 3
  - **Result:** 1 Zeile (vorher 3); `sessions-modal.spec.ts` 6 von 6 grün
  - **Decision:** adopted
  - **Evidence:** `apps/pwa/src/app/styles/66-sessions-modal.css`, `e2e/specs/sessions-modal.spec.ts` (BUG-0510)
