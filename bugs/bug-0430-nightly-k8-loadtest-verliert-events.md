---
id: BUG-0430
slug: nightly-k8-loadtest-verliert-events
status: done
severity: S2
area: hub
instance: ci
commit: "09ae75b20"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1561"
epic: ""
created: 2026-12-21
reporter: "Abschluss-Prüfung P96/P100/P105 (Agent)"
---

# BUG-0430 — Nightly-Job `k8` rot: der Hub wartet im Hauptthread bei jedem Ereignis auf die Platte

## Gesehen

Der Job `k8` im Workflow `nightly` war am 19.12.2026 zweimal und am 20.12. einmal rot, Schritt `npm run loadtest`:
„K8 FAILED: 3 of 21 checks lost events (20 sessions + total)“.

| Lauf | Commit | Durchsatz | Lücken im Strom | Ergebnis |
|---|---|---:|---:|---|
| 18.12. 10:46 UTC | `4cf39f86` | 550 ev/s | 0 | grün |
| 18.12. 20:46 UTC | `cad9cd8d` | 586 ev/s | 0 | grün |
| 19.12. 10:17 UTC | `e6f8bda4` | 402 ev/s | 0 | rot |
| 19.12. 19:56 UTC | `d936985e` | 279 ev/s | 0 | rot |
| 20.12. 10:23 UTC | `861e078d` | 539 ev/s | 0 | grün |
| 20.12. 20:16 UTC | `9ffc4270` | 501 ev/s | 0 | rot |

**Kein Ereignis ging verloren.** Die Meldung nannte jede Session unter ihrem Soll einen Verlust. Tatsächlich nahm der
Hub im Messfenster zu wenige Ereignisse an.

## Erwartet

Messlatte K8: 20 Sessions mit je 30 Ereignissen/s, kein Verlust, jede Session erreicht 90 % ihres Solls.

## Repro

Linux, `LD_PRELOAD`-Bibliothek, die jedes `fsync`/`fdatasync` um 3,5 ms verzögert, dann `node scripts/loadtest.mjs`:

| Stand | Verzögerung | Durchsatz | `fsync` im Hauptthread |
|---|---:|---:|---:|
| vor dem Fix | 0 ms | 582 ev/s | 6.748 |
| vor dem Fix | 1,7 ms | 339 ev/s | — |
| vor dem Fix | 3,5 ms | 217 ev/s | — |
| nach dem Fix | 0 ms | 593 ev/s | 368 |
| nach dem Fix | 3,5 ms | 578 ev/s | 372 |
| nach dem Fix | 10 ms | 535 ev/s | 376 |

## Ursache

`HubDatabase` (`apps/hub/src/composition/db.ts`) öffnet SQLite im WAL-Modus und setzt `synchronous` nicht. Der Standard
ist `FULL`: Jeder Commit wartet auf die Platte. `SessionEmit.emitEvents`
(`apps/hub/src/features/sessions/application/session-emit.ts`) schreibt nach jedem Ereignis die Session-Zeile, synchron im
Hauptthread. Der Durchsatz des ganzen Hubs hing damit an der Latenz der Platte, und die schwankt auf den gehosteten
Runnern. Das ist kein Rückschritt der letzten Tage: Im direkten Vergleich ist `a9962d4d2` so schnell wie `cad9cd8d`.

Die Sicherung war härter als ihre Quelle: Das Journal `events.jsonl` ist maßgeblich und wird gebündelt gesichert (alle
100 ms oder 50 Ereignisse). Der Wiederanlauf liest `lastSeq` aus dem Journal, nicht aus SQLite.

## Fix

- `SessionRepository.persistProgress` schreibt den Fortschritt im Ereignisstrom höchstens einmal je 100 ms mit voller
  Sicherung, dazwischen mit `synchronous = NORMAL`. Ein voll gesicherter Commit bringt alle früheren mit auf die Platte.
- Unverändert voll gesichert: Statuswechsel, Ereignisse mit Kosten und alle anderen Tabellen (Freigaben, Operationen,
  Tokens, Warteschlange).
- Der Lasttest unterscheidet „events lost“ und „too slow“ (`scripts/loadtest-result.mjs`). Beides bleibt rot, Last und
  Grenze sind unverändert.

**Was sich an der Haltbarkeit ändert:** Ein Absturz oder `kill -9` des Hubs verliert weiterhin nichts. Fällt der Strom aus,
kann die Session-Zeile (letzte Aktivität, geschätzte Tokens) um die Ereignisse seit der letzten vollen Sicherung
zurückliegen. Das Journal hatte dieses Fenster schon vorher.

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Integration | `apps/hub/test/features/sessions/persist-progress.test.ts` | rot |
| Unit | `scripts/loadtest-result.test.mjs` | nicht vorhanden |
| Messlauf | `npm run loadtest` mit gebremster Platte | rot |
| Messlauf | `npm run messlauf:p5-recovery`: zehnmal `kill -9`, null Abweichungen der bestätigten Folge | grün, bleibt grün |

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt
- [x] `bugfix`
