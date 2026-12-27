---
id: BUG-0456
slug: fleet-wartet-auf-toten-partner
status: done
severity: S2
area: server
instance: dev
commit: "62595b931"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1720"
epic: ""
created: 2026-12-23
reporter: "Nutzerrückmeldung und Auswertung des Hub-Logs, 23.12.2026"
---

# BUG-0456 — Die Übersicht wartet bei jedem Abruf auf einen abgeschalteten Partner-Hub

## Gesehen

Ist ein Partner-Hub aus, dauert jeder Abruf von `/api/fleet` rund 3 Sekunden. Die App wirkt dadurch hängend.

## Erwartet

Ein Partner, der zuletzt nicht antwortete, bremst den Abruf nicht: Sein letzter Stand kommt sofort, die Prüfung läuft im Hintergrund.

## Repro

1. Hub mit einem Partner in der Fleet starten.
2. Den Partner-Rechner abschalten.
3. `/api/fleet` mehrmals abrufen und die Dauer messen.

**Ergebnis:** jede Antwort braucht die volle Partner-Frist.

**Häufigkeit:** immer, solange der Partner aus ist

## Logs

```text
Hub-Log, 24 h, 23.12.2026: /api/fleet p50 3,0 s (Partner aus)
```

## Tests

`apps/hub/test/features/fleet/fleet-aggregate.test.ts` — ohne die Änderung rot.

## Eingrenzung

`apps/hub/src/features/fleet/presentation/fleet.routes.ts`

## Behebung

Je Partner läuft höchstens eine Anfrage. War er beim letzten Mal weg, liefert der Hub sofort den gemerkten Stand (30 s gültig) und prüft im Hintergrund weiter.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue oder PR in `forge:`
