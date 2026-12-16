---
id: BUG-0397
slug: eventstore-fsync-fehler-verschluckt
status: done
severity: S2
area: server
instance: dev
commit: "c26b2962d"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1320"
epic: "EPIC-P113"
created: 2026-12-16
reporter: "Repo-Audit EPIC-P113 (Agent)"
---

# BUG-0397 — fsync-Fehler beim EventStore wird still verschluckt

## Gesehen

Wirft `FileHandle.sync()` mit EIO, liefern `append()` und `flush()` normal, ohne
Logzeile, Metrik oder Prozess-Signal. Der Eintrag verlässt `pending`; ein zweiter
`flush()` versucht es nicht erneut. Der Aufrufer sieht „gespeichert“.

## Erwartet

Ein fehlgeschlagenes Synchronisieren wird gemeldet (Logger und Zähler mit
Session-ID und Fehler) und der Eintrag bleibt für einen erneuten Versuch liegen.

## Repro

Einheit am EventStore über den echten Weg `append → flushOne`; nur `sync` wird
zum Werfen gebracht.

1. EventStore in einem Wegwerf-Verzeichnis aufsetzen; Logger-Spy und Prozess-Signale mitführen.
2. `sync()` am `FileHandle`-Prototyp so ersetzen, dass es mit `EIO` ablehnt (Prototyp-Injektion).
3. `append()` für Session `s1` aufrufen, dann `flush()`.
4. Logger-Spy, gemeldete Fehler, Prozess-Signale, `pending` und Replay auswerten.
5. `flush()` ein zweites Mal aufrufen.

**Ergebnis nach Schritt 3:** `append()` und `flush()` lösen normal auf; `sync()`
wurde einmal gerufen.
**Ergebnis nach Schritt 4:** nichts gemeldet, `pending` nach Flush 0, Replay
liest 2 Events.
**Ergebnis nach Schritt 5:** kein erneuter Versuch.

**Häufigkeit:** immer, sobald `sync()` ablehnt

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (Einheitstest, Wegwerf-Spec) |
| Commit | `c26b2962d` |
| Node-Version | 26.13.1 |
| Adapter | — |
| Repro-Weg | Einheit (EventStore), Prototyp-Injektion am `FileHandle` |

## Logs

Auszug aus dem Repro-Lauf (Testausgabe):

```text
[T1] append+flush: aufgelöst (kein Fehler); sync()-Aufrufe=1; Prozess-Signale=[]
console-Aufrufe=0; reported=[]; pending nach Flush=0; replay liest 2 Events
AssertionError: expected [] to deeply equal [ { sessionId: 's1', code: 'EIO' } ]
```

**Grenze:** Kein echtes EIO/ENOSPC vom Kernel; der Verlust nach Absturz ist nur
geschlossen, nicht beobachtet.

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `apps/hub/test/features/sessions/eventstore.test.ts` | grün; kein Fall „`sync()` lehnt ab“ |

Ohne Fix rot müsste ein neuer Test neben den EventStore-Tests
(`apps/hub/test/features/sessions/eventstore*.test.ts`) — „sync() schlägt mit EIO
fehl: der Fehler wird gemeldet“. Verwandt: BUG-0003 (Flush-Reihenfolge, done).

## Eingrenzung

`apps/hub`, `apps/hub/src/features/sessions/infrastructure/eventstore.ts:211-213`
— `.catch(() => undefined)` auf `sync` und `close`, danach `pending.delete`;
der Store hat weder Logger noch Metrik.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (URL in `forge:`)
- [x] `bugfix` erledigt (PR #1345)

## Fix (16.12.2026)

**Ursache:** `apps/hub/src/features/sessions/infrastructure/eventstore.ts`, `flushOne` —
`.catch(() => undefined)` auf `sync()` und `close()`, danach `pending.delete`. Der Store
hatte weder Logger noch Metrik, ein Fehler erreichte niemanden.

**Änderung:** `EventStoreOptions.onFlushError(sessionId, err)` (optional). Ein
abgelehnter `sync()` wird gemeldet und der Eintrag bleibt in `pending` — der nächste
Append, die Debounce-Uhr oder ein expliziter `flush()` versuchen es erneut. Der Fehler
plant keinen eigenen Timer (keine Wiederholungsschleife auf toter Platte). Ein
abgelehnter `close()` wird gemeldet; der Eintrag fällt weg, weil das Journal dann
durable ist und Node das Handle bereits geschlossen hat. Die Composition
(`boot-platform.ts`) bindet `logger.error` (Session-ID, Fehler) und den Zähler
`events_flush_failed`.

**Test:** `apps/hub/test/features/sessions/eventstore-flush-failure.test.ts` (3 Fälle:
sync-Fehler gemeldet + erneut versucht; kein eigener Retry-Timer; nur close scheitert).
Ohne Fix rot (`Tests 3 failed (3)`, `expected [] to deeply equal [ { sessionId: 's1', code: 'EIO' } ]`),
mit Fix grün.

**Gates:** `eventstore-flush-failure` + `eventstore` 15 passed; `recovery-parallel` passed;
`npm run lint` grün; `npm run typecheck` grün. Nicht gefahren: `npm test`, `npm run gate`,
`test:e2e`.

**PR:** https://github.com/securesight-ai/AncientVoid/pull/1345
