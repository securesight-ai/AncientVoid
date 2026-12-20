---
id: BUG-0427
slug: zeitgrenzen-tests-unter-last
status: done
severity: S4
area: hub
instance: ci
commit: "f263cd9db"
forge: ""
epic: "EPIC-P112"
created: 2026-12-20
reporter: Agent (PR #1489)
---

# BUG-0427 — `recovery-parallel` und `history` reißen unter Runner-Last ihre Zeitgrenzen

## Gesehen

Im PR-Gate von #1489 war `verify` rot, drei Dateien gleichzeitig (Lauf 50557940368): `recovery-parallel.test.ts` („zwölf Sessions brauchen nicht zwölf Wartezeiten“: `expected 1643 to be less than 1080`), `history.test.ts` („90 Tage bleiben unter 200 MB und 720 Punkten“, Standard-Testlimit) und ein Test in `notifications.test.ts`. Der PR änderte nur PWA-Code. Nach Neustart des Jobs: siehe PR.

## Erwartet

Beide Tests bestehen unabhängig von der Last auf dem Runner.

## Repro

Nur im CI-Lauf gesehen, lokal grün; Integrationstests, über PWA oder `hubctl` nicht erreichbar.

**Häufigkeit:** einmalig

## Eingrenzung

`recovery-parallel` prüfte die Parallelität zusätzlich an der Wanduhr (`< 0,6 × sequenziell`); `inFlight.max > 1` belegt sie schon deterministisch, die Uhr-Zeile fällt weg. `history` füllt 1440 Minuten × 70 Reihen in SQLite mit dem 5-s-Standardlimit; Fix: 60 s. Der `notifications`-Fall ist nicht belegt (Log nach dem Neustart nicht mehr lesbar) und bleibt offen, falls er wiederkehrt.
