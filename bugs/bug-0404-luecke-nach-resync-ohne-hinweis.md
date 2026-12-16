---
id: BUG-0404
slug: luecke-nach-resync-ohne-hinweis
status: done
severity: S3
area: pwa
instance: dev
commit: "169b93c57"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1331"
epic: "EPIC-P113"
created: 2026-12-16
reporter: "Repo-Audit EPIC-P113 (Agent)"
---

# BUG-0404 — Nach erschöpftem Resync wird eine Lücke im Sitzungsverlauf ohne Hinweis angenommen

## Gesehen

Fehlt im Journal dauerhaft ein Ereignis (seq 4), sendet der Client fünf
Resyncs (0, 250, 750, 2000, 5000 ms, rund 8 s). Die sechste Antwort mit
derselben Lücke wird dann normal angehängt (`onEvents([5,6])`,
`onState("live")`). Es gibt kein Flag, keine Systemzeile, keinen Rückruf; der
Verlauf zeigt einen Sprung ohne Erklärung, abgeleitete Züge gruppieren über die
Lücke hinweg.

## Erwartet

Beim ersten angenommenen Paket mit Lücke nach den erschöpften Versuchen wird
die Lücke genau einmal gemeldet (Rückruf oder Systemzeile „n Ereignisse fehlen
(a → b)“).

## Repro

Einheit an der Verbindung (`ws.ts`); die Hub-Antwort lässt seq 4 dauerhaft
fehlen.

Ursprünglicher Lauf: Wegwerf-Spec der Audit-Runde (nicht im Repo) unter
`apps/pwa/test/p113/w5-w8-tail.test.ts`, gestartet mit
`npx vitest run apps/pwa/test/p113/w5-w8-tail.test.ts`.

1. Verbindungseinheit mit einer Fake-WebSocket aufsetzen; gesendete `resync`-Nachrichten, `onEvents` und `onState` aufzeichnen.
2. Hub-Seite zuerst seq 1, 2, 3 liefern; jede folgende Antwort lässt seq 4 dauerhaft fehlen (liefert 5, 6).
3. Mit Fake-Timern um mehr als 8 s vorspulen; jede Resync-Antwort hat dieselbe Lücke.
4. Gesendete Resyncs, gesehene seq und Zustände ausgeben.

**Ergebnis nach Schritt 3:** fünf Resyncs (0, 250, 750, 2000, 5000 ms).
**Ergebnis nach Schritt 4:** nach dem Aufgeben wird die Antwort mit derselben
Lücke normal angenommen — `seen: [1,2,3,5,6]`,
`states: ["connecting","live","live"]`; kein Rückruf, keine Systemzeile.

**Häufigkeit:** immer, sobald die Lücke alle Resync-Versuche übersteht

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (Vitest-Einheit an der Verbindung, Wegwerf-Spec) |
| Commit | `169b93c57` |
| Node-Version | 26.13.1 |
| Adapter | — |
| Repro-Weg | PWA (Einheit `ws.ts`, Fake-WebSocket und Fake-Timer) |

## Logs

Auszug aus dem Repro-Lauf (Testausgabe):

```text
W8 resyncs gesendet: 5 | seen: [1,2,3,5,6] | states: ["connecting","live","live"]
```

**Grenzen:** Ob ein Journal im Hub real Lücken hat, ist nur aus der Historie
belegt (BUG-0003: fehlende seq im persistierten Strom; BUG-0075); der
Adapter-Absturz-Fall wurde nicht gefahren.

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `apps/pwa/test/shared/ws-protocol.test.ts` | grün; kein Fall „Lücke nach erschöpften Resyncs wird gemeldet“ |

Ohne Fix rot müsste ein Test neben den ws-protocol-Tests
(`apps/pwa/test/shared/ws-protocol.test.ts`) — „Hub liefert seq 4 nie: Lücke
wird genau einmal gemeldet“. Verwandt: BUG-0075 (deckt nur das Aufgeben).

## Eingrenzung

`apps/pwa`, `apps/pwa/src/shared/session/ws-protocol.ts:18`
(`attempts >= RESYNC_BACKOFF_MS.length → false`, bewusst wegen BUG-0075) und
`apps/pwa/src/shared/session/ws.ts:126-143` — nach dem Aufgeben fällt
dasselbe Paket in den normalen Pfad;
`apps/pwa/src/features/session/application/tail-connection.ts:47-56` hängt es
einfach an (`onEvents` schiebt das Paket zustandslos in die Warteschlange, der
Flush fügt es an die Ereignisse an).

Zeilen gelten für den Beobachtungsstand `169b93c57` wie für `main`
(`d92a8f62e`): die genannten Dateien sind dazwischen unverändert.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (URL in `forge:`)
- [x] `bugfix`

## Fix (16.12.2026)

**Ursache:** `apps/pwa/src/shared/session/ws-protocol.ts:195` gibt nach fünf Versuchen
bewusst `false` zurück (BUG-0075), und `apps/pwa/src/shared/session/ws.ts:138-144` lässt
das Paket danach in den normalen Pfad fallen — `onState("live")`, `onEvents`, ohne dass die
Lücke (`first.seq > lastSeq + 1`) irgendwo gemeldet wird.

**Änderung:** Die Verbindung meldet die Lücke beim ersten angenommenen Paket genau einmal über
den neuen, optionalen Rückruf `TailOptions.onGap({ from, to })` (`from` = erste fehlende seq,
`to` = erste seq danach). `tail-connection.ts` legt daraus vor dem Paket eine Systemzeile
(`type: "system"`, `kind: "session.tail_gap"`, seq = erste fehlende seq) in dieselbe
Warteschlange; `showInChat` zeigt sie in jedem Filter. Kein Contract- und keine
Hub-Änderung. Der Verbindungszustand bleibt „live“ (die Leitung ist es ja) — sichtbar ist
die Lücke als Zeile im Chat.

**Test:** `apps/pwa/test/shared/ws-client.test.ts` („hub never delivers seq 4 …“, rot ohne
Fix: `expected [] to deeply equal [{ from: 4, to: 5 }]`), `apps/pwa/test/features/session/
tail-gap.test.ts` (Systemzeile, Filter, Züge), E2E `e2e/specs/chat-luecke-nach-resync.spec.ts`
(ohne Anzeige-Wiring rot: Zeile `toHaveCount(1)` → `Received: 0`).

**Gates:** 11 Vitest-Dateien (79 Tests) grün; `chat-luecke-nach-resync.spec.ts` +
`session.spec.ts` mit `--workers=1` grün (31); `npm -w @ancientvoid/pwa run build`,
`npm run lint`, `npm run typecheck`, `npm run check:max-lines`, `npm run check:ids` grün.

**PR:** [#1357](https://github.com/securesight-ai/AncientVoid/pull/1357)
