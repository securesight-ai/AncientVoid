---
id: P0016
title: Kürzel-Hinweise lehren kaum: wenige Knöpfe angebunden, Lernstand vergisst beim Neuladen
status: open
area: pwa
opened: 2026-12-28
updated: 2026-12-28
models: []
adr: []
skills: []
superseded_by:
---

# P0016: Kürzel-Hinweise lehren kaum: wenige Knöpfe angebunden, Lernstand vergisst beim Neuladen

**Suspected cause:** Kaum ein Knopf ist mit seinem Kürzel verknüpft, und der Lernstand liegt nur im Speicher.

## Attempts

- V1 2026-12-27
  - **Context:** PWA im Demo-Modus, 1440 × 900 px und Handybreite, Browser-Probe
  - **Change:** keine, Bestandsaufnahme der Einstellung „Shortcut-Hinweise“
  - **Why:** Der Nutzer fragt, ob die Einstellung noch sauber läuft und beim Lernen hilft.
  - **Hypothesis:** Der Schalter wirkt, aber die Hinweise erreichen nur wenige Aktionen.
  - **Expected (before the test):** unknown, first measurement
  - **Result:** Ab Werk an, abschaltbar, 15 Unit- und 20 E2E-Tests grün. Nur 5 von 72 sichtbaren Knöpfen tragen ein Kürzel. Nach Neuladen ist der Lernstand weg. Am Handy erscheint „Strg+K“.
  - **Decision:** open, Umbau in EPIC-P128 T128.10 bis T128.14 geplant
  - **Evidence:** epics/EPIC-P128-arbeitsplatz.md, Abschnitt „Tastatur und Sprache lernen“
