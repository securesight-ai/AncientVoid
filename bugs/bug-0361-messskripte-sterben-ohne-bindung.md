---
id: BUG-0361
slug: messskripte-sterben-ohne-bindung
status: done
severity: S2
area: server
instance: dev
commit: "731fca64"
forge: "https://github.com/securesight-ai/AncientVoid/issues/839"
epic: "EPIC-P106 T106.4"
created: 2026-12-06
reporter: "Pi (K8-Messlauf nach Merge)"
---

# BUG-0361 — Messskripte (u. a. K8-Loadtest) sterben beim Start, seit die Composition bindet

## Gesehen

`node scripts/loadtest.mjs` bricht sofort mit `TypeError: Cannot read properties of undefined
(reading 'operations')` in `apps/hub/src/composition/session-collaborators.ts:74`.

## Erwartet

Der K8-Lastlauf (20 Sessions × 30 ev/s) startet und misst. Fehlt eine Composition-Bindung,
kommt ein klar benannter Fehler statt eines Tieflauf-Fehlers aus dem Workspace-Code.

## Repro

Voraussetzung: Arbeitsbaum auf `main` (`731fca64`), `node_modules` installiert.

1. `node scripts/loadtest.mjs`
2. `node scripts/k2-frame-lag.mjs` (ebenfalls)

**Ergebnis nach Schritt 1:** Abbruch in `createSessionCollaborators`, kein einziger Session-Start.
**Häufigkeit:** immer.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (Messskript, kein Hub nötig) |
| Commit | `731fca64` |
| Node-Version | 26.13.1 |
| Adapter | dummy (Lastskript) |
| Repro-Weg | CLI |

## Logs

```text
TypeError: Cannot read properties of undefined (reading 'operations')
    at createSessionCollaborators (file:///…/apps/hub/src/composition/session-collaborators.ts:74:35)
    at file:///…/scripts/loadtest.mjs:36:53
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `apps/hub/test/composition-session-collaborators.test.ts` | nicht vorhanden; nach Anlage rot („bind.events.directory is not a function“) → grün nach Guard |
| Messlauf | `node scripts/loadtest.mjs` | rot (Abbruch) → grün: 6084 Ereignisse in 10,1 s, 603 ev/s, rss 220 MB, „K8 PASSED: no session lost events“ |

Ohne Fix rot: der neue Unit-Test (fehlende Bindung) und jeder Messlauf. `verify` fährt keine
Messskripte, `.mjs` läuft nicht durch den Typecheck — der Bruch war in CI unsichtbar.

## Eingrenzung

`apps/hub/src/composition/session-collaborators.ts` (T106.4, Merge `471494b7`) machte
`createSessionCollaborators(bind)` verpflichtend. Sieben Verbraucher riefen weiter ohne Argument:
`scripts/loadtest.mjs`, `scripts/k2-frame-lag.mjs`, `scripts/k2-tiles.mjs`,
`scripts/k2-windows.mjs`, `scripts/messlauf-approve-latency.mjs`, `scripts/messlauf-desktop.mjs`,
`scripts/messlauf-hubctl-latency.mjs`.

## Fix

Alle sieben Skripte binden explizit — `{ db, events, operations }`, wobei `operations` die **eine**
`OperationStore` des Laufes ist (Weg B1: auch ein Messlauf ist eine Composition). Zusätzlich wirft
`createSessionCollaborators` bei fehlender Bindung einen benannten Fehler (Fail loud, AGENTS.md 6).

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt: https://github.com/securesight-ai/AncientVoid/issues/839
- [x] `bugfix` — Fix in PR (Fixes #839)
