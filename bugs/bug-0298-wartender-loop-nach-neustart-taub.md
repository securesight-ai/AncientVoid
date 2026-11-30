---
id: BUG-0298
slug: wartender-loop-nach-neustart-taub
status: done
severity: S2
area: core
instance: dev
commit: "ebb7cf94"
forge: "https://github.com/securesight-ai/AncientVoid/issues/513"
epic: "P54"
created: 2026-11-29
reporter: "Agent-Session (EPIC-P91 Spur A, E2E zum Hub-Neustart)"
---

# BUG-0298 — Wartender Loop-Lauf wird nach Hub-Neustart nicht wieder aufgenommen

## Gesehen

Ein `ralph-hub`-Lauf (`goal-gate`), der beim Hub-Neustart im Status `idle` auf
seine Agent-Review wartet, meldet danach nichts mehr: weder „Agent-Review grün“
noch „wartet auf Abnahme“. Die Review-Session selbst läuft zu Ende.

## Erwartet

Nach dem Neustart liest der Arbeitslauf das Review-Urteil und meldet es, wie
ohne Neustart (K7, [`docs/loops.md`](../docs/loops.md): „nach Hub-Neustart
nimmt der Lauf aus State-Datei + Session-Snapshot wieder auf“).

## Repro

Test-Hub (`e2e/support/hub.ts`, `ralphHub`, Prozess-Runner) auf zufälligem
Port. Agent ist eine Attrappe: Der Arbeitszug setzt die State-Datei sofort auf
`wartend`, der Review-Zug wartet 12 s und setzt dann `wartend`.

1. `POST /api/sessions` mit `loop: { id: "ralph-hub", options: { target, command } }`.
2. Warten, bis `loop.review` „gestartet“ erscheint und der Arbeitslauf `idle` ist.
3. Hub mit SIGKILL beenden und mit demselben Datenordner neu starten.
4. 30 s warten, dann `hubctl sessions` und `hubctl events <id>`.

**Ergebnis nach Schritt 4:** Beide Sessions stehen auf `idle`. Im Arbeitslauf
folgt auf `session.recovered` kein `loop.*`-Event mehr. Gegenprobe ohne
Schritt 3: „Agent-Review grün“ und „wartet auf Abnahme“ erscheinen nach 12 s.

**Häufigkeit:** immer (1 von 1 Durchlauf mit Neustart, 1 Gegenprobe)

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal, Test-Hub (`127.0.0.1`, zufälliger Port) |
| Commit | `ebb7cf94` |
| Node-Version | v26.12.0 |
| Adapter | `loop:ralph-hub` (Agent-Attrappe) |
| Repro-Weg | `hubctl` |

## Logs

`hubctl events <id>`, Zeiten UTC am 29.11.2026. Neustart 19:54:50 bis 19:54:51.

```text
19:54:49 #7   system   ralph-hub: Agent-Review gestartet (Session 12dadf79…, ADR-0113)
19:54:50 #9   system   session.turn_end
19:54:51 #10  system   session.recovered
(30 s später: keine weiteren Events)
```

Ohne Neustart:

```text
19:54:16 #7   system   ralph-hub: Agent-Review gestartet (Session 741b05a6…, ADR-0113)
19:54:16 #9   system   session.turn_end
19:54:28 #10  system   ralph-hub: Agent-Review grün: Review-Attrappe: grün.
19:54:28 #11  system   ralph-hub: Gate grün, Agent-Review grün — wartet auf Abnahme
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `packages/core/test/modules/loops/` | kein Test zur Wiederaufnahme im Status `idle` |
| E2E | `e2e/specs/ralph-hub.spec.ts` | kein Neustart-Fall für `goal-gate` |

Rot ohne Fix müsste ein Core-Test sein: `loop:`-Session im Status `idle`,
neuer `SessionManager`, `recoverAll()` ruft `start` des Connectors wieder auf.

## Eingrenzung

- `packages/core/src/modules/sessions/session-manager-lifecycle.ts:906`: Für
  Sessions ohne persistenten Worker im Status `idle` oder `parked` ruft die
  Recovery `adapter.recover()` nicht auf (BUG-0092, ADR-0050). Ein Loop-Lauf
  wartet aber ohne eigenen Prozess weiter.
- Achtung beim Fix: `packages/loops/ralph-hub/src/index.ts:87` speichert die
  laufende Review nicht im Cursor. Nimmt man den Lauf nur wieder auf, startet
  er vermutlich eine zweite Review-Session (aus dem Code gelesen, nicht
  reproduziert).
- `parked` (pausierter Loop) läuft durch denselben Zweig; nicht reproduziert.
- Teilfix für die Betriebsart `dark` in
  [PR #507](https://github.com/securesight-ai/AncientVoid/pull/507)
  (`resumesWhileIdle`); `goal-gate` blieb dort absichtlich unverändert.

## Fix

[ADR-0133](../docs/adr/0133-dark-factory-autonom.md) §1 (EPIC-P91 T91.13): Der
Connector meldet je Lauf über `resumesAfterRestart`, ob er weitermachen muss;
`ralph-hub` führt dafür `open` und die laufende Review im Cursor. Rot ohne Fix:
`packages/core/test/modules/loops/dark-recovery.test.ts` und
`packages/loops/ralph-hub/test/ralph-hub.resume.test.ts` „goal-gate übersteht
den Neustart“. Läufe, die vor dem Fix begonnen haben, kennen `open` nicht und
bleiben wie zuvor liegen.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt: https://github.com/securesight-ai/AncientVoid/issues/513
- [x] `bugfix`
