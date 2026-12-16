---
id: BUG-0398
slug: shutdown-ohne-frist-doppeltes-signal
status: done
severity: S3
area: server
instance: dev
commit: "c26b2962d"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1321"
epic: "EPIC-P113"
created: 2026-12-16
reporter: "Repo-Audit EPIC-P113 (Agent)"
---

# BUG-0398 — Shutdown-Schritt „sessions“ hat keine Frist; zweites Signal startet einen zweiten Stopp

## Gesehen

Ein nie endender `sessions.shutdown` hält `stopAll` an; `db` wird nie
geschlossen, nichts warnt (Gegenprobe: hängendes `app.close()` endet nach 2 s mit
Warnung). Echter Hub mit einem Adapter, dessen `stop()` nie endet: nach SIGTERM
kein Exit in 10 s, im Log nur „shutting down“ und „stopping hub“. Das zweite
Signal (SIGINT) startet einen zweiten, parallelen `stopAll`; der Prozess endet
nach etwa 30 ms mit Exit 1 (Absturz „database is not open“ beim Schließen von
HostMetrics), kein geordneter Stopp.

## Erwartet

Der Schritt endet nach einer Frist mit Warnung (wie `http`, `db`, `teamListener`),
und ein zweites Signal startet keinen zweiten Stopp.

## Repro

Voraussetzung: Wegwerf-Adapter, dessen `stop()` nie auflöst. Zwei Wege: (a)
Einheit an `stopAll`, (b) echter Hub aus `e2e/support/hub.ts`.

1. (a) `stopAll` mit einer Stopp-Liste, deren `sessions.shutdown` nie auflöst, mit Frist abwarten.
2. (a) Erreichte Schritte, `warn`-Ausgaben und `db`-Zustand auswerten.
3. (b) TestHub mit dem Wegwerf-Adapter starten und eine Session anlegen.
4. (b) SIGTERM senden und 10 s warten.
5. (b) SIGINT senden, Ende und Exit-Code messen.

**Ergebnis nach Schritt 2:** `stopAll` endet nicht; erreicht sind die Schritte
hinter `sessions` (…, `mainSyncScheduler`, `browser`), keine Warnung, `db` nicht
geschlossen.
**Ergebnis nach Schritt 4:** Prozess nach 10 s nicht beendet; im Log nur
„shutting down“ und „stopping hub“.
**Ergebnis nach Schritt 5:** Prozess endet nach 28 ms mit Exit 1; Absturz
„database is not open“ in `HostMetricsHistoryStore.close`.

**Häufigkeit:** immer

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (Einheit und TestHub aus `e2e/support/hub.ts`, Wegwerf-Spec) |
| Commit | `c26b2962d` |
| Node-Version | 26.13.1 |
| Adapter | Wegwerf-Adapter mit nie endendem `stop()` |
| Repro-Weg | Einheit (`stopAll`) und Signale an den TestHub |

## Logs

Auszug aus dem Repro-Lauf (Testausgabe):

```text
[T3] stopAll endete=false; erreicht=[…,"mainSyncScheduler","browser"]; warn=[]
SIGTERM: Prozess beendet innerhalb 10 s? false (10010 ms)
zweites Signal SIGINT: beendet? true (28 ms) — Exit 1
Error: database is not open at HostMetricsHistoryStore.close
```

**Grenze:** Der hängende Provider ist ein Wegwerf-Adapter; produktiv
(tmux-Runner, `keepWorkers`) ruft der Stopp keinen Adapter, dort ist der
Schritt kurz.

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit/Integration | `apps/hub/test/composition.test.ts` | grün; kein Fall „hängender Sessions-Stopp“, kein Fall „zweites Signal“ |

Ohne Fix rot müsste ein Test in `apps/hub/test/composition.test.ts` — „ein
hängender Sessions-Stopp endet nach der Frist mit Warnung“; zweiter Fall für das
doppelte Signal. Gleiche Familie: BUG-0374 (http), BUG-0376 (teamListener),
beide done.

## Eingrenzung

`apps/hub`, vier Stellen:
`apps/hub/src/composition/boot-lifecycle.ts:64-72` (Stopp ohne Frist, anders als
`:62` `closeBounded("teamListener", …)`);
`apps/hub/src/composition/lifecycle.ts:26-30` (wartet je Schritt);
`apps/hub/src/features/sessions/application/session-halt.ts:71` und `:197`
(wartet unbegrenzt auf `adapter.stop`);
`apps/hub/src/main.ts:26-27` (je Signal ein weiterer paralleler Stopp).

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (URL in `forge:`)
- [ ] `bugfix` oder offen lassen

## Fix (16.12.2026)

**Ursache.** Zwei Stellen: `apps/hub/src/composition/boot-lifecycle.ts` — der Schritt `sessions`
wartete ohne Frist auf `sessions.shutdown` (anders als `teamListener` direkt darüber), ein
hängender Adapter-`stop()` hielt damit `stopAll`, `db` und das PID-Lock; und
`apps/hub/src/main.ts:21-27` — die Signal-Handler riefen je Signal ein eigenes `stopAll`, das
zweite Signal lief parallel zum ersten und schloss die DB zweimal (Exit 1). #1318 (BUG-0392)
deckt nur die Ebene darunter (gleichzeitige `session.stop` → ein `session.stopped`) — ergänzend,
keine Überschneidung.

**Änderung.** `sessionsStop` in `boot-lifecycle.ts`: der Schritt läuft über `closeBounded` mit
eigener Frist `SESSIONS_STOP_FRIST_MS = 10 000` (sauberes Stoppen ist Arbeit: je Session
Adapter-Stopp, Workspace-Dienste, Worktree — das Fünffache der Schließ-Frist); nach der Frist
geht der Stopp weiter mit `warn("sessions: nicht innerhalb der Frist geschlossen …")`, Fehler
werden gemeldet statt verschluckt. `shutdownOnce` in `lifecycle.ts`: das erste Signal startet
`stopAll`, jedes weitere meldet „shutting down — Stopp läuft bereits“ und bekommt dasselbe
Versprechen. `closeBounded` nimmt die Frist als Parameter (Standard unverändert 2 s).

**Test.** `apps/hub/test/composition.test.ts` („sessionsStop … BUG-0398“): hängender Stopp endet
nach 10 s mit Warnung, danach http → db → pidLock — ohne Fix rot (Import-Fehler `sessionsStop`;
live: Hub nach SIGTERM 10 s ohne Exit, Log ohne Warnung). `apps/hub/test/composition-signal.test.ts`:
zweites Signal während des laufenden Stopps — mit dem alten Verhalten (je Signal ein `stopAll`)
rot: `[sessions, sessions, db, db]` statt `[sessions, db]`. `apps/hub/test/composition-shutdown.test.ts`:
Erfolgspfad am echten Aufbau — laufende Session wird gestoppt, EventStore gespült, erst dann die
DB geschlossen (ohne Fix grün, bleibt grün).

Echter Hub (Wegwerf-Adapter mit nie endendem `stop()`, Session läuft): vorher Exit 1 nach dem
zweiten Signal („database is not open“); jetzt SIGTERM → Exit 0 nach 10,04 s mit genau einer
Warnung, SIGINT während des Stopps nur meldend, PID-Lock freigegeben.

**Gates.** `npx vitest run apps/hub/test/composition*.test.ts` (5 Dateien, 21 Tests grün),
`npm run lint`, `npm run typecheck` grün.

PR: [#1347](https://github.com/securesight-ai/AncientVoid/pull/1347) — `Fixes #1321`.
