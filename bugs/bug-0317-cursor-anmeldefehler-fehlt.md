---
id: BUG-0317
slug: cursor-anmeldefehler-fehlt
status: done
severity: S2
area: adapter-cursor, server, pwa
instance: dev
commit: "2e2c8a89"
forge: "https://github.com/securesight-ai/AncientVoid/issues/598"
epic: ""
created: 2026-11-30
reporter: "Nutzerbericht"
---

# BUG-0317 — Cursor zeigt einen Anmeldefehler als Prozessabbruch

## Gesehen

Mit Cursor CLI `2026.11.22-e9042b2` meldet ein Start ohne Anmeldung
`Authentication required` auf stderr. stdout bleibt leer, sodass kein
nativer Chat zum Fortsetzen angelegt wird. Der Modellkatalog der CLI
fordert dieselbe Anmeldung.

## Ursache und Erwartung

Der Adapter hat bisher nur stdout und den Exit-Code ausgewertet. Die
Modellroute verschluckte den Fehler des Katalogabrufs, sodass das
Startformular ohne Erklärung nur ein freies Modellfeld zeigte.
Die Meldung soll vor der Verarbeitung des Exit-Codes als Providerfehler
der Kategorie `auth` im Journal und im Chat stehen. Angemeldete Sessions
verwenden den kontogebundenen CLI-Katalog für die Modellwahl beim Start.
Scheitert der Abruf, nennt das Startformular die Fehlerart (`catalogError`,
ohne die Ausgabe der CLI). Das Modell bleibt frei eintippbar.

## Tests

- `packages/adapters/cursor/test/adapter.test.ts`
- `apps/hub/test/modules/harness/custom-models.test.ts`
- `e2e/specs/harness.spec.ts`
