---
id: P0016
title: Kürzel-Hinweise lehren kaum: wenige Knöpfe angebunden, Lernstand vergisst beim Neuladen
status: solved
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
- V2 2026-12-28
  - **Context:** Chromium 1440 × 900 px, Terminal mit Fokus, Host mit Hyprland; vor dem Umbau
  - **Change:** keine, Messung der Alt-Tasten und Prüfung der Fensterverwaltung
  - **Why:** Neue Kürzel dürfen weder dem Rechner noch der Shell etwas wegnehmen.
  - **Hypothesis:** Das Terminal nimmt jede Alt-Taste an sich.
  - **Expected (before the test):** unknown, first measurement
  - **Result:** Alle Alt-Kombinationen und Strg+K gingen an die Shell, nur Strg+Umschalt+E an die App. Der Rechner belegt keine der neuen Kombinationen.
  - **Decision:** adopted, Alt+1–4 und Alt+S gehen vor dem Terminal an die App, alles andere bleibt bei der Shell
  - **Evidence:** docs/tastatur-kollisionen.md
- V3 2026-12-28
  - **Context:** Umbau T128.10 bis T128.14, gleiche Ansicht
  - **Change:** Aktionskatalog, gespeicherter Lernstand mit Vergessen, Hinweis mit Aktion, Taste und Satz, Übungsblatt, Befehl sprechen
  - **Why:** V1 zeigte zu wenige Anbindungen und einen flüchtigen Lernstand.
  - **Hypothesis:** Mit Kürzeln an den Knöpfen und gespeichertem Lernstand kommt der Hinweis dort, wo geklickt wird.
  - **Expected (before the test):** alle elf Aktionen der Kürzeltabelle an einem Knopf, genau ein Hinweis nach drei Klicks auf Gelerntes auch nach Neuladen, am Handy keine Taste (AC-P128-8, -9)
  - **Result:** Alle elf angebunden, 23 von 67 sichtbaren Knöpfen tragen ein Kürzel (vorher 5 von 72). Unit- und E2E-Tests zu AC-P128-8 bis -12 grün. Offen ist nur die Zeit bis zum Text mit echtem Mikrofon.
  - **Decision:** adopted
  - **Evidence:** e2e/specs/kuerzel-lernen.spec.ts, apps/pwa/test/app/key-learning.test.ts, T000.84
