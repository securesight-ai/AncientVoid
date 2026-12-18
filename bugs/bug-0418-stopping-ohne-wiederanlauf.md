---
id: BUG-0418
slug: stopping-ohne-wiederanlauf
status: done
severity: S2
area: server
instance: dev
commit: "ba852b808"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1394"
epic: "EPIC-P117"
created: 2026-12-17
reporter: "Abschlussbericht T117.4 (Agent)"
---

# BUG-0418 — Hub geht während `stopping` weg: die Session bleibt nach dem Neustart unbrauchbar

## Gesehen

Geht der Hub weg, während er eine Session stoppt — `stopping` ist geschrieben, der
Adapter-`stop()` läuft noch —, steht die Session nach dem Neustart weiter auf `stopping`;
`recoverAll()` zieht den Stand nicht nach. Ein normaler Prompt scheitert danach mit
`illegal session transition stopping → working` (`POST /api/sessions/:id/steer` → HTTP 500),
Resume wird abgelehnt, ein erneuter Stop meldet `ok`, ohne etwas zu tun, und Löschen wird mit
„Die Session wird gerade gestoppt. Bitte danach erneut löschen.“ verweigert. Die Session lässt
sich über den Hub weder fortsetzen noch aufräumen.

## Erwartet

Der Wiederanlauf beendet den abgebrochenen Stopp: Niemand stoppt die Session mehr, also steht
sie nach `recoverAll()` nicht länger auf `stopping` (K7 — der Zustand kommt aus Journal und
Snapshot, nicht aus einem toten Prozess). Ein Prompt startet sie dann wie jede gestoppte Session
(`stopped → working` ist erlaubt), Stoppen und Löschen greifen wieder.

## Repro

Voraussetzung: kein laufender Hub. Integrationstest am `SessionManager` (Wegwerf-Test, nicht
committet) nach dem Muster von
`apps/hub/test/features/sessions/interrupted-session.integration.support.ts`: Adapter-Doppel mit
`stop()` an einem Tor, das nie öffnet (`stopGate`), Worker-Runner-Stub, **DB als Datei**
(`hub.db`) statt `:memory:`. **Nicht über PWA oder `hubctl` gegen einen eigenen Hub-Prozess
gefahren.**

1. Session anlegen (`create` mit Prompt „work“) und `working` abwarten.
2. `stop(id, "phone")` aufrufen, nicht abwarten — der Adapter-`stop()` wartet auf das Tor.
   Status: `stopping`.
3. Der Hub geht weg: `shutdown({ keepWorkers: true })`, danach DB schließen (Varianten a und b)
   bzw. `shutdown()` ohne Option (Variante c).
4. Neustart: neuer Manager auf demselben DB-Datei-Pfad und Journalverzeichnis, `recoverAll()`.
5. Prompt senden — am Manager (`steer`) und als `POST /api/sessions/:id/steer` über die Hub-App
   (`app.inject`).

**Ergebnis nach Schritt 4** (a, c): `{"recovered":0,"failed":0,"reaped":[],"uncontrolled":1}`,
`status=stopping`, `controlMode=observed`; das Journal endet mit `session.recovered`, es gibt
kein `session.stopped` und keine Unterbrechung.

**Ergebnis nach Schritt 5** (a, c): `steer` verwirft mit
`illegal session transition stopping → working (<id>)`, die Route antwortet HTTP 500 mit
derselben Meldung. Danach `resume` → `{"ok":false,"detail":"Session ist nicht unterbrochen."}`,
`stop` → `{"ok":true}` (ohne Wirkung), `delete` →
`{"ok":false,"detail":"Die Session wird gerade gestoppt. Bitte danach erneut löschen."}`.

**Variante b** — `recover()` liefert ein Handle (so der Claude-Adapter bei bekannter nativer ID,
`packages/adapters/claude/src/index.ts:229-237`): Schritt 4 ergibt `recovered: 1`,
`controlMode=managed`, der Status bleibt aber `stopping`; der Prompt wird mit `{"ok":true}` bzw.
HTTP 200 bestätigt, ohne dass die Session den Status verlässt. Was ein echter Adapter mit diesem
Prompt anfängt, ist nicht geprüft.

**Häufigkeit:** immer — fünf Läufe, a und b in jedem davon, c in den letzten zwei.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (Integrationstest, Hub-App per `app.inject`) |
| Commit | `ba852b808` |
| Node-Version | 26.13.1 |
| Adapter | Test-Doppel (ohne `recover()`-Handle: a, c; mit Handle: b) |
| Repro-Weg | Test — `SessionManager` und Route `POST /api/sessions/:id/steer` |

## Logs

`npx vitest run <Wegwerf-Datei>` am Commit `ba852b808`, Lauf vom 17.12.2026 16:32:55:
`Tests 3 failed (3)`. Auszug (Session-IDs gekürzt):

```text
[a] 1. Status vor dem Absturz: stopping
[a] 2. recoverAll: {"recovered":0,"failed":0,"reaped":[],"uncontrolled":1}
[a] 3. Status nach Wiederanlauf: status=stopping controlMode=observed
[a] 4. Journal (letzte 5): 1:session.no_worktree_isolation 2:session.created 3:session.prompt 4:session.started 5:session.recovered
[a] 5. Prompt: thrown=illegal session transition stopping → working (d1b8e56d-…)
[a] 6. Resume: ack={"ok":false,"detail":"Session ist nicht unterbrochen."}
[a] 7. Stop: {"ok":true}
[a] 8. Delete: {"ok":false,"detail":"Die Session wird gerade gestoppt. Bitte danach erneut löschen."}
[a] 9. Status am Ende: status=stopping controlMode=observed adapterStarts=1
[a] 10. Route POST /api/sessions/:id/steer: HTTP 500 {"statusCode":500,"error":"Internal Server Error","message":"illegal session transition stopping → working (<sessionId>)"}

[b] 2. recoverAll: {"recovered":1,"failed":0,"reaped":[],"uncontrolled":0}
[b] 3. Status nach Wiederanlauf: status=stopping controlMode=managed
[b] 5. Prompt: ack={"ok":true}
[b] 8. Delete: {"ok":false,"detail":"Die Session wird gerade gestoppt. Bitte danach erneut löschen."}
[b] 9. Status am Ende: status=stopping controlMode=managed adapterStarts=1
[b] 10. Route POST /api/sessions/:id/steer: HTTP 200 {"ok":true}

[c] 2. recoverAll: {"recovered":0,"failed":0,"reaped":[],"uncontrolled":1}
[c] 5. Prompt: thrown=illegal session transition stopping → working (3dc794e8-…)
[c] 10. Route POST /api/sessions/:id/steer: HTTP 500 {"statusCode":500,"error":"Internal Server Error","message":"illegal session transition stopping → working (<sessionId>)"}

 FAIL  … > a) recover() liefert kein Handle
AssertionError: Prompt nach Wiederanlauf darf nicht werfen: expected 'thrown=illegal session transition sto…' to match /^ack=\{"ok":true/
 FAIL  … > b) recover() liefert ein Handle
AssertionError: nach dem Wiederanlauf darf keine Session auf stopping stehen: expected 'stopping' not to be 'stopping'
```

Hub-Log zum Routenaufruf in Variante a (`"time":"2026-12-17T15:32:57.053Z"`, ohne `hostname`
und `pid`, Pfade ab `features/sessions/`):

```text
{"level":50,"req":{"method":"POST","url":"/api/sessions/<id>/steer"},"res":{"statusCode":500},
 "msg":"illegal session transition stopping → working (<id>)",
 "stack":"at SessionEmit.setStatus (application/session-emit.ts:329:13)
         at SessionRuntime.setStatus (application/session-runtime.ts:309:94)
         at Object.setStatus (application/sessions-service.ts:133:55)
         at SessionOpen.continueStopped (application/session-open.ts:319:21)
         at async SessionSteer.submitAndWait (application/session-steer.ts:343:21)
         at async SessionSteer.steerNow (application/session-steer.ts:257:24)"}
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `apps/hub/test/features/sessions/interrupted-status.test.ts` (legt `VALID_TRANSITIONS` fest) | grün — `stopping` kommt nur als „ohne Unterbrechung“ vor, kein Neustart-Fall |
| Integration | `apps/hub/test/features/sessions/interrupted-session.integration.test.ts` („dead workers after restart …“) | grün — deckt `interrupted`, `parked`, `waiting_approval` nach dem Neustart ab, nicht `stopping` |
| Integration | `apps/hub/test/features/sessions/session-halt.test.ts` (BUG-0392) | grün — Stop ohne Neustart |
| Integration | `apps/hub/test/features/sessions/turn-state.test.ts` („a planned shutdown that keeps workers leaves sessions as they are“) | grün — deckt nur `working` |
| Contract (`adapter-testkit`) | — | nicht betroffen (rein hub-seitig) |

`npx vitest run` über die vier Dateien: 4 Dateien, 40 Tests grün — keiner fährt „Hub weg während
`stopping`“.

Ohne Fix rot sein müsste eine neue Datei, Vorschlag
`apps/hub/test/features/sessions/stopping-crash.integration.test.ts` (Muster
`interrupted-session.integration.support.ts` mit `stopGate`, DB als Datei): nach `recoverAll()`
steht keine Session mehr auf `stopping`, und ein Prompt wird angenommen. Den roten Test schreibt
`bugfix`.

## Eingrenzung

`apps/hub/src/features/sessions/`:

- `domain/session-state.ts:260-280` — `VALID_TRANSITIONS`; Zeile 267:
  `stopping: ["stopped", "error"]`. Nach dem Neustart will nur `working` folgen, und das ist von
  hier aus nicht erlaubt.
- `application/session-halt.ts:85-95` — `claim()` schreibt `stopping`, bevor etwas vom Teardown
  gelaufen ist; `stopped` fällt nur im `finally` von `teardown()` (`:158`), also nach dem
  Adapter-`stop()` (`:103-108`). Geht der Hub dazwischen weg, bleibt `stopping` gespeichert.
- `application/session-halt.ts:209-233` — `shutdown()` wartet den laufenden Stopp nie ab: mit
  `keepWorkers` kehrt sie nach dem Flush zurück (`:213-216`), sonst überspringt sie Sessions auf
  `stopping` (`:217-222`).
- `application/session-recover-one.ts` — der Wiederanlauf verzweigt nach Status: `stopped`
  (`:23`), `waiting_approval` (`:125`), `interrupted` (`:136`), `error` (`:143`),
  `idle`/`parked` (`:172-187`). Einen Zweig für `stopping` gibt es nicht; die Unterbrechung für
  abgeschnittene Läufe greift nur bei `working`/`starting` (`:228-232`). Am Ende bleibt es beim
  gespeicherten `stopping` — ohne Handle als `observed`/`uncontrolled` (`:244-256`), mit Handle
  als `recovered` (`:257-262`).
- `application/session-open.ts:319` — `continueStopped()` ruft `setStatus(session, "working")`
  außerhalb des `try` (`:326`); `application/session-emit.ts:326-332` wirft. Erreicht über
  `application/session-steer.ts:246` (`reopening`, weil `!session.handle`) und `:255-264`. Mit
  Handle geht derselbe Prompt an `adapter.steer` (`:269-284`), ohne Statuswechsel.
- `application/session-halt.ts:90-91` — ein zweiter Stop sieht `stopping` und antwortet
  `{ ok: true }`, ohne zu tun; `application/archive-session.ts:155` lehnt desshalb das Löschen ab,
  `application/resume-session.ts:144` das Resume.
- `presentation/session-steer.routes.ts:75` — `api.steer` wird ungefangen awaited, die Ausnahme
  wird zum HTTP 500.

Außerhalb des Features:

- `apps/hub/src/composition/boot-lifecycle.ts:31-33` — mit dem tmux-Runner läuft jeder
  reguläre Hub-Stopp über `keepWorkers: true`. Der Auslöser ist also nicht nur ein Absturz,
  sondern jedes Hub-Ende während eines laufenden Stoppes (am Code gelesen, im Test so
  nachgestellt).
- Nebenbei: `apps/hub/src/composition/recovery.ts:14` meldet `recovered`, `failed` und `reaped`,
  nicht aber `uncontrolled` — eine hängende Session taucht in der Startzeile „recovery finished“
  nicht auf.

Offen für den Fix (hier keine Entscheidung): ob der Wiederanlauf den Stopp nur für beendet
erklärt (`stopped`) oder zu Ende führt, und wie ein Worker behandelt wird, der den Hub überlebt
hat (tmux) und deshalb weder adoptiert noch weitergeführt werden darf.

Nicht geprüft: Verhalten echter Adapter in Variante b, PWA-Sicht, `hubctl`.

**Schwere S2:** Kernfunktion für die betroffene Session dauerhaft verloren — kein Fortsetzen,
kein Aufräumen über den Hub; der Rest des Hubs läuft weiter (nicht S1).

Fund außerhalb der Karte [EPIC-P117](../epics/EPIC-P117-multi-modell-sessions.md) T117.4. Die
Lücke ist vorbestehend und unabhängig von der Einmalwahl; die arbeitet über Stopp und Neustart
und würde das Fenster häufiger treffen.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt ([#1394](https://github.com/securesight-ai/AncientVoid/issues/1394), URL in `forge:`)
- [x] offen lassen — kein Fix in diesem Lauf; `bugfix` übernimmt

## Behoben

`recoverOneSession` beendet einen beim Absturz laufenden Stopp: `setStatus(stopped)`, Lease frei, genau ein `session.stopped` (`recovered: true`). Ein zweiter Wiederanlauf ändert nichts. Test: `stopping-recovery.integration.test.ts` (ohne Fix rot). Variante b (Adapter liefert ein Handle bei `stopping`) endet ebenfalls auf `stopped`; der Adapter-Prozess wird beim Aufräumen der Waisen (`reapOrphans`) beendet.
