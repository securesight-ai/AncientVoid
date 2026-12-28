---
id: BUG-0499
slug: hub-neustart-beendet-sessions
status: fixed
severity: S1
area: hub
instance: dev
commit: "3ea0419f2"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1916"
epic: ""
created: 2026-12-28
reporter: "Claude Code"
---

# BUG-0499 — Hub-Neustart beendet laufende Sessions oder lässt sie hängen

## Gesehen

Nach einem harten Neustart des Hubs wurde bei manchen Sessions der laufende Agent beendet; nach einem
Rechner-Neustart hing eine offene Freigabe für immer.

## Erwartet

Ein Neustart oder Absturz beendet keine laufende Session: lebende Worker werden übernommen, abgeschnittene
Züge wiederaufgenommen. Beendet wird nur Veraltetes (gestoppte, gelöschte, unbekannte Sessions).

## Repro

Test-Hub mit tmux-Runner und Claude-Attrappe (`e2e/specs/recovery-sessions.spec.ts`).

1. Session in einem Projekt mit `ancientvoid.workspace.json` bis zur Werkzeug-Freigabe laufen lassen.
2. Hub mit SIGKILL neu starten.

**Ergebnis nach Schritt 2:** Der tmux-Worker ist weg, die Session zeigt weiter „wartet auf Freigabe“.
Ebenso bei laufender externer Hintergrundarbeit (Worker weg, Status `working`). Mit zusätzlich beendetem
tmux-Server (Rechner-Neustart) bleibt eine offene Freigabe `waiting_approval`, ein Prompt wird nur vorgemerkt.

**Häufigkeit:** immer

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | Test-Hub |
| Commit | `a2d1c36ac` |
| Adapter | claude (Attrappe), Test-Adapter |
| Repro-Weg | E2E |

## Ursache

`recoverAll()` räumt am Ende alle Worker weg, die kein Zweig behalten hat. Vier Zweige in
`session-recover-one.ts` kehrten zurück, ohne einen lebenden Worker zu übernehmen (Manifest-Freigabe,
externe Arbeit, Status `error`); ein Fehler in `adapter.recover` ließ die Session auf `error` liegen; die
automatische Wiederaufnahme konnte vor dem Räumschritt starten.

## Fix

- Kein Zweig übergeht einen lebenden Worker.
- Ohne Worker werden laufender Zug und offene Freigabe unterbrochen und automatisch fortgesetzt.
- Wiederaufnahmen starten erst nach dem Räumschritt; der Räumschritt behält alles, was seit dem Start läuft.

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `apps/hub/test/features/sessions/recovery-keeps-sessions.integration.test.ts` | 7 von 8 rot |
| E2E | `e2e/specs/recovery-sessions.spec.ts` | 3 von 3 rot |

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt
- [x] `bugfix`
