---
id: P0064
title: Toasts überdecken das offene Benachrichtigungs-Panel, weil der Toast-Stapel über der Panel-Ebene liegt und beim Öffnen stehen bleibt
status: solved
area: pwa
opened: 2026-12-29
updated: 2026-12-29
models: []
adr: []
skills: []
superseded_by:
---

# P0064: Toasts überdecken das offene Benachrichtigungs-Panel, weil der Toast-Stapel über der Panel-Ebene liegt und beim Öffnen stehen bleibt

**Suspected cause:** `.toast-stack` liegt auf `--z-toast` (200), das Panel auf `--z-sheet` (60). `NotificationCenter` zeigt den Stapel unabhängig davon, ob das Panel offen ist, und räumt ihn beim Öffnen nicht ab. Am Handy verdecken zwei Fehler-Toasts die obere Hälfte des Panels (Messung vom 29.12.2026, Pixel 7, Zoom 1.3). Dabei stehen dieselben Meldungen ohnehin im Panel.

## Attempts

- V1 2026-12-29
  - **Context:** Claude Opus 5.5, Chromium (Pixel 7, Tablet, Desktop), Test-Hub mit opencode-Attrappe (KONTINGENT, SERVERFEHLER).
  - **Change:** Beim Öffnen des Panels werden die Toasts geleert. Solange das Panel offen ist, rendert `NotificationCenter` keinen Toast-Stapel; neue Meldungen erscheinen dann nur in der Liste. Nach dem ersten Lauf ergänzt: `useNotificationFeed` erzeugt bei offenem Panel keine Toasts.
  - **Why:** Nutzerwunsch: Was mir auffällt, gleich mit beheben. Im Screenshot zur P0062-Messung verdecken die Toasts das Panel.
  - **Hypothesis:** Die Überdeckung kommt allein daher, dass der Stapel beim offenen Panel weiter gerendert wird, nicht von einer falschen Ebene des Panels.
  - **Expected (before the test):** Vorher sind bei offenem Panel mindestens 1 `.toast` sichtbar (Messung: 2). Nachher sind es 0, auch wenn währenddessen eine neue Meldung eintrifft. Der Punkt in der Mitte der Panel-Überschrift gehört zum Panel (`elementFromPoint`). Nach dem Schließen kommen die alten Toasts nicht zurück.
  - **Result:** Erster Lauf rot in allen drei Projekten. Beim Öffnen waren die Toasts weg, aber eine Meldung, die bei offenem Panel eintraf, kam nach dem Schließen als Toast hoch. Deshalb erzeugt `useNotificationFeed` bei offenem Panel keinen Toast mehr (`panelOpen.current`). Danach `toasts-unter-panel.spec.ts` 3/3 grün (0 Toasts bei offenem Panel, Überschrift trifft das Panel, 0 nach dem Schließen). `notifications.spec.ts` und `benachrichtigung-breite.spec.ts` 32/32, Vitest notifications 50/50. Screenshot am Handy: Das Panel ist frei.
  - **Decision:** adopted.
  - **Evidence:** e2e/specs/toasts-unter-panel.spec.ts, apps/pwa/src/features/notifications/presentation/NotificationCenter.tsx, apps/pwa/src/features/notifications/application/use-notification-feed.ts
