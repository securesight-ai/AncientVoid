---
id: BUG-0371
slug: k8-demo-seed-ohne-core-klassen
status: done
severity: S2
area: server
instance: dev
commit: "b1edefe1"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1010"
epic: "EPIC-P106"
created: 2026-12-10
reporter: "Agent (Nightly-Lauf-Ticket #928)"
---

# BUG-0371 — K8-Messlauf und Demo-Seed sterben beim Start: ihre Klassen und Bindungen liegen nicht mehr in core

## Gesehen

`node scripts/loadtest.mjs` bricht sofort mit `TypeError: OperationStore is not a constructor` in
`scripts/loadtest.mjs:35`. Im Nightly ist der Job `k8` im letzten Lauf (09.12.2026, `6b6685d8`)
an dieser Zeile rot; die vier Läufe davor scheiterten schon an anderen Jobs (`prepare`,
`vitest-full`). `npm run demo:seed` bricht mit `Error: SessionsOptions.queue fehlt` in
`scripts/demo-seed.ts:144`.

## Erwartet

Der K8-Lastlauf (20 Sessions × 30 ev/s) startet und misst. Der Demo-Hub startet und zeigt vier
Sessions.

## Repro

Voraussetzung: Arbeitsbaum auf `main` (`b1edefe1`), `node_modules` installiert.

1. `node scripts/loadtest.mjs`
2. `node scripts/demo-seed.ts --data <temporärer Ordner> --port 4599`

**Ergebnis nach Schritt 1:** Abbruch vor dem ersten Session-Start.
**Ergebnis nach Schritt 2:** Abbruch in `new SessionsService`.
**Häufigkeit:** immer.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (Messskript, kein Hub nötig) |
| Commit | `b1edefe1` |
| Node-Version | 26.13.1 |
| Adapter | dummy |
| Repro-Weg | CLI |

## Logs

```text
TypeError: OperationStore is not a constructor
    at file:///…/scripts/loadtest.mjs:35:20

Error: SessionsOptions.queue fehlt — wireSessions / createSessionManager setzen createSessionQueue
    at new SessionRuntime (file:///…/apps/hub/src/features/sessions/application/session-runtime.ts:187:28)
    at file:///…/scripts/demo-seed.ts:144:20
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit (schneller Gate) | `scripts/loadtest.test.mjs` — Startprobe: zwei Sessions, kein Messfenster | nicht vorhanden; nach Anlage rot (`OperationStore is not a constructor`) |
| Messlauf | `npm run loadtest` | rot (Abbruch) → grün: 6114 Ereignisse in 10,2 s, 598 ev/s, „K8 PASSED: no session lost events“ |
| Demo-Seed | `node scripts/demo-seed.ts --data … --port …` | rot (Abbruch) → grün: `/api/ready` meldet ok, vier Sessions |

## Eingrenzung

Zwei Umzüge aus EPIC-P106 haben den Stand der Skripte überholt: T106.46 (#890) legte
`OperationStore` nach `features/approvals`, T106.64 (#1005) legte `SessionsService` nach
`features/sessions` und verlangt `queue` und `redactEvent` als Bindung. `.mjs` läuft nicht durch
den Typecheck, `verify` fährt keine Messskripte — der Bruch war im PR unsichtbar.

Gleiche Ursache, nicht Teil dieses Fixes: `scripts/k2-frame-lag.mjs`, `scripts/k2-tiles.mjs`,
`scripts/k2-windows.mjs`, `scripts/messlauf-approve-latency.mjs`,
`scripts/messlauf-hubctl-latency.mjs` und `scripts/messlauf-desktop.mjs`. Sie holen zusätzlich
`ApprovalService` und `bindSessionsFeature` aus verschwundenen Orten und brauchen Chromium unter
`/usr/bin/chromium` bzw. sway — das gehört zu T106.66 (übrige Nutzer von core).

## Fix

Beide Skripte holen `SessionsService` und `OperationStore` aus ihren Features und binden `queue`
und `redactEvent` wie `wireSessions` und `createSessionManager`. Die Startprobe in
`scripts/loadtest.test.mjs` läuft im schnellen Gate und fängt die nächste verschobene Klasse beim
PR.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt
- [x] `bugfix`
