---
id: BUG-0376
slug: team-listener-stopp-wartet-unbegrenzt
status: done
severity: S3
area: server
instance: dev
commit: "0a15dd93"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1038"
epic: ""
created: 2026-12-11
reporter: "Agent (Nacharbeit zu BUG-0374, 11.12.2026)"
---

# BUG-0376 — Hub-Stopp wartet auf einen stummen Team-Peer: `teamListener.close()` ohne Frist

## Gesehen

Ruft die Stopp-Liste `close()` des Team-Listeners auf, während ein Peer verbunden ist und den
Close-Frame nicht beantwortet, kehrt der Schritt nicht zurück. Gemessen am echten Listener mit
einem Peer, der nach dem Öffnen nichts mehr liest: nach 5 000 ms noch nicht zurück (ws wartet
30 s). Ein antwortender Peer: 5 ms.

## Erwartet

Der Stopp des Hubs endet auch dann, wenn ein Team-Peer stumm ist — wie das App-Schließen seit
BUG-0374 nach 2 s mit Warnung.

## Repro

Voraussetzung: `team.listen` konfiguriert, ein Peer verbunden.

1. Listener starten, Peer wählen (beidseitiges TLS, gepinnt).
2. Beim Peer das Socket anhalten (`pause()`), sodass er den Close-Frame nicht liest.
3. `listener.close()` aufrufen und die Zeit messen.

**Ergebnis nach Schritt 3:** nach 5 000 ms nicht zurück.
**Häufigkeit:** immer.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (Loopback, echter TLS-Listener) |
| Commit | `0a15dd93` |
| Node-Version | 26.13.1 |
| Adapter | — |
| Repro-Weg | Integrationstest, Sonde |

## Logs

```text
listener.close() nach 5 ms (hellhörig)
listener.close() hängt nach 5000 ms (stumm)     ← ws-Close-Timeout: 30 s
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Integration | `apps/hub/test/features/team/team-listener-close.integration.test.ts` | nicht vorhanden; nach Anlage rot (`closeBounded is not a function`) |
| Unit | `apps/hub/test/composition.test.ts` (`closeBounded`) | nicht vorhanden |

Eigene Testdatei: `link.integration.test.ts` ist für den Modul-Umzug eingefroren
(`check:core-migration`, Regel 6).

## Eingrenzung

`apps/hub/src/composition/legacy.ts`, Stopp-Schritt `teamListener`:
`await team.listener?.close().catch(() => undefined)` — unbegrenzt, und ein Fehler wird still
verschluckt. Die Ursache ist dieselbe wie bei BUG-0374: `@fastify/websocket` schließt die
Verbindungen per Close-Frame, und `app.close()` wartet, bis der Peer antwortet — bei einem stummen
Peer 30 s (ws-Close-Timeout). `server.closeAllConnections()` erreicht upgrade-Sockets nicht
(gemessen in BUG-0374).

Betroffen ist nur ein Hub mit `team.listen` und einem offenen Team-Link im Moment des Stopps.

## Fix

Der Schritt nutzt `closeBounded` in `composition/lifecycle.ts` — dieselbe Frist von 2 s wie das
App-Schließen: `closeBounded("teamListener", () => team.listener?.close(), logger.warn)`. Die
Frist aus BUG-0374 heißt jetzt `closeBounded` (vorher `httpStop`), die Meldungen stehen unter dem
Namen des Schritts. Fehler beim Schließen werden gemeldet statt verschluckt. Der Test am echten
Listener fährt den stummen Peer über die gefälschte Uhr und kehrt nach 2 s zurück.
