---
id: BUG-0400
slug: reap-orphans-fehler-start-verschluckt
status: done
severity: S4
area: server
instance: dev
commit: "c26b2962d"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1323"
epic: "EPIC-P113"
created: 2026-12-16
reporter: "Repo-Audit EPIC-P113 (Agent)"
---

# BUG-0400 — `reapOrphans`-Fehler beim Start wird verschluckt

## Gesehen

Lehnt `runner.reapOrphans` ab, löst `recoverAll()` trotzdem mit `reaped: []`
auf, ohne Warnung; der Aufrufer protokolliert „recovery finished … reaped: 0“.
Mit den mitgelieferten Runnern ist der Ablehnungspfad heute nicht erreichbar
(`ProcessRunner` liefert `[]`, `TmuxRunner.reapOrphans` fängt selbst ab) — der
Mangel ist latent.

## Erwartet

Ein fehlgeschlagener Waisen-Räumlauf wird im Log gemeldet.

## Repro

Einheit an `recoverAll` mit Logger-Spy.

1. `recoverAll` mit einem Wegwerf-Runner aufsetzen, dessen `reapOrphans` ablehnt; Logger-Spy mitführen.
2. `recoverAll()` aufrufen.
3. Rückgabewert und `logger.warn` auswerten.

**Ergebnis nach Schritt 3:** `{"recovered":0,"failed":0,"reaped":[],"uncontrolled":0}`;
`logger.warn` nicht gerufen.

**Häufigkeit:** immer im Einheitstest; produktiv latent (Ablehnungspfad mit den
mitgelieferten Runnern nicht erreichbar)

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (Einheitstest, Wegwerf-Runner) |
| Commit | `c26b2962d` |
| Node-Version | 26.13.1 |
| Adapter | — |
| Repro-Weg | Einheit (`recoverAll`) |

## Logs

Auszug aus dem Repro-Lauf (Testausgabe):

```text
[H5] recoverAll → {"recovered":0,"failed":0,"reaped":[],"uncontrolled":0}; logger.warn=0
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit/Integration | `apps/hub/test/features/sessions/recovery-*.test.ts` | grün; kein Fall „`reapOrphans` lehnt ab“ |

Ohne Fix rot müsste ein Test neben den Recovery-Tests
(`apps/hub/test/features/sessions/recovery-*.test.ts`) — „reapOrphans lehnt ab:
der Fehler wird im Log gemeldet“. Verwandt: BUG-0019, BUG-0387.

## Eingrenzung

`apps/hub`, `apps/hub/src/features/sessions/application/session-recover.ts:62-64`
— `.catch(() => [])`.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (URL in `forge:`)
- [x] `bugfix` erledigt (PR #1349)

## Fix (16.12.2026)

**Ursache:** `apps/hub/src/features/sessions/application/session-recover.ts`, `recoverAll` —
`.catch(() => [])` auf `runner.reapOrphans`: eine Ablehnung wurde zu `reaped: []`, ohne Logzeile.

**Änderung:** Die Ablehnung wird als `logger.warn("orphan reap failed", { err })` gemeldet; das
Ergebnis bleibt bei `reaped: []`, damit der Start nicht an einem Räumlauf scheitert. Der
Ablehnungspfad ist mit den mitgelieferten Runnern weiterhin nicht erreichbar (latent).

**Test:** `apps/hub/test/features/sessions/recovery-reap-failure.test.ts` (Spy auf
`ProcessRunner.reapOrphans`, Logger-Spy am SessionManager). Ohne Fix rot
(`Tests 1 failed (1)`, `expected [] to deep equally contain { level: 'warn', … }`), mit Fix grün.

**Gates:** `recovery-reap-failure` + `recovery-parallel` 4 passed; `npm run lint` grün;
`npm run typecheck` grün. Nicht gefahren: `npm test`, `npm run gate`, `test:e2e`.

**PR:** https://github.com/securesight-ai/AncientVoid/pull/1349
