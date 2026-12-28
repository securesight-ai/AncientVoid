---
id: P0021
title: Automationen verstecken Fehler und zeigen Folgetermine erst nach dem Speichern
status: solved
area: pwa
opened: 2026-12-28
updated: 2026-12-28
models: []
adr: []
skills: []
superseded_by:
---

# P0021: Automationen verstecken Fehler und zeigen Folgetermine erst nach dem Speichern

**Suspected cause:** Die Liste folgt der Anlagereihenfolge, und Termine rechnet der Hub erst für gespeicherte Pläne. Pausierte Pläne zeigen denselben „nächsten Termin“ wie aktive.

## Attempts

- V1 2026-12-28
  - **Context:** `features/automations` in Hub und PWA, Europe/Berlin, Umstellung am 29.03.2026 und 25.10.2026
  - **Change:** Hub rechnet die Vorschau eines ungespeicherten Zeitplans mit derselben Funktion wie der Scheduler; Liste in drei Gruppen (Braucht Aufmerksamkeit, Im Zeitplan, Pausiert) mit den letzten sieben Läufen; Wiederholung mit Bestätigung; Leerzustand mit inaktivem Beispiel
  - **Why:** AC-P128-6 und Entwurf A
  - **Hypothesis:** Rechnen Vorschau und Scheduler mit derselben Funktion, stimmen beide Termine auch über die Umstellung hinweg.
  - **Expected (before the test):** über beide Umstellungen starten genau die zwei vorhergesagten Termine, null Abweichungen; pausierte Pläne zeigen keinen nächsten Start
  - **Result:** null Abweichungen in vier Fällen (02:30 und 08:00, Frühjahr und Herbst), Uhr im Minutentakt durchlaufen; im Frühjahr entfällt der 29.03. um 02:30 in Vorschau und Start. Pausierte Pläne zeigen „kein Start geplant“ und starten nicht.
  - **Decision:** adopted
  - **Evidence:** apps/hub/test/features/automations/preview.test.ts, apps/pwa/test/features/automations/overview.test.ts, e2e/specs/automations.spec.ts
