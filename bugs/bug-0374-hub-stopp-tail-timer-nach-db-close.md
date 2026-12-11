---
id: BUG-0374
slug: hub-stopp-tail-timer-nach-db-close
status: done
severity: S3
area: server
instance: live
commit: "b1edefe1"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1020"
epic: ""
created: 2026-12-10
reporter: "Agent (Auslieferung des NetBird-Zugangswegs, 10.12.2026)"
---

# BUG-0374 — Hub-Stopp endet mit Exit 1: Widerrufs-Check eines Tail-Sockets trifft die geschlossene DB

## Gesehen

Ein geplanter Neustart des Hubs (`SIGTERM`) beendete den alten Prozess mit
`status=1/FAILURE`: `Error: database is not open` aus einem `setInterval`-Callback in
`tail-access.ts`. Der Neustart selbst klappte, die PID-Lock-Datei blieb liegen.

## Erwartet

Ein geplanter Stopp endet mit Exit 0 und nichts fragt eine geschlossene Datenbank.

## Repro

Voraussetzung: Hub läuft, ein Client hält einen Tail-Socket offen (PWA in einer
Session-Ansicht oder `hubctl tail <id> -f`).

1. `systemctl --user restart ancientvoid-hub`
2. `journalctl --user -u ancientvoid-hub.service -n 40 --no-pager`

**Ergebnis nach Schritt 2** (10.12.2026, 12:24:16 UTC): `Error: database is not open`,
danach `Main process exited, code=exited, status=1/FAILURE`.
**Häufigkeit:** manchmal — ein Race. Von zwei Stopps am 10.12.2026 traf einer (12:24 UTC),
der andere nicht (16:25 UTC).

Sicherer Repro: `apps/hub/test/features/sessions/tail-access.test.ts` auf einem Arbeitsbaum
ohne den Fix — rot mit demselben Fehler.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | live (systemd-User-Unit, `KillMode=process`) |
| Commit | `b1edefe1` |
| Node-Version | 26.13.1 |
| Adapter | beliebiger (Tail-Socket ist adapterunabhängig) |
| Repro-Weg | journalctl, Unit-Test |

## Logs

```text
12:24:16.169Z  {"level":"info","msg":"shutting down","signal":"SIGTERM"}
12:24:16.229Z  {"level":"info","msg":"stopping hub","keepWorkers":true}
12:24:16.338Z  Error: database is not open
                   at HubDatabase.prepare (packages/core/src/platform/db.ts:774)
                   at TokenService.hasHash (apps/hub/src/features/identity/infrastructure/tokens.ts:66)
                   at Timeout._onTimeout (apps/hub/src/features/sessions/presentation/tail-access.ts:60)
                 code: 'ERR_INVALID_STATE'
12:24:16.385Z  ancientvoid-hub.service: Main process exited, code=exited, status=1/FAILURE
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `apps/hub/test/features/sessions/tail-access.test.ts` | nicht vorhanden; nach Anlage rot (`database is not open` nach `app.close()` und `db.close()`) |
| Unit | `apps/hub/test/composition.test.ts` (`httpThenDb`) | nicht vorhanden |
| Composition | `apps/hub/test/composition-shutdown.test.ts` | nicht vorhanden; nach Anlage rot (kein Stopp-Schritt `http`) |
| E2E | `e2e/specs/recovery.spec.ts`, `e2e/specs/automations.spec.ts` (Neustart per SIGTERM) | grün — sie decken das Race nicht: von außen ist der Takt des Checks nicht erzwingbar |

## Eingrenzung

Zwei Ursachen, beide nötig:

1. `apps/hub/src/features/sessions/presentation/tail-access.ts:59-63` — der Widerrufs-Check
   (ADR-0017, alle 2 s) endet nur mit dem `close`-Event seines Sockets. Beim Hub-Stopp schließt
   aber kein Socket.
2. `apps/hub/src/composition/legacy.ts` (Stopp-Liste) — `db` schließt, ohne dass die App je
   geschlossen wird. Danach wartet der Stopp noch zwei Dateioperationen lang auf die Freigabe
   des PID-Locks. Fällt in dieses Fenster ein Takt des Checks, wirft `hasHash` — ungefangen, Exit 1.

Gemessen an der echten Composition (Sonde vom 10.12.2026, nicht im Repo; dummy-Adapter, ein
offener Tail-Socket): nach `stopAll(hub.shutdown)` feuert der Check nach 1,7 s und 3,7 s
`database is not open`.

Die übrigen `setInterval`-Stellen des Hubs enden in der Stopp-Liste, mit der App oder fassen die
Hub-DB nicht (device-service, memory-watch).

## Fix

- `TailAccess` räumt seine Widerrufs-Checks im `preClose`-Hook ab, neben den Tickets.
- Der Schluss der Stopp-Liste ist das Paar `httpThenDb` (`composition/lifecycle.ts`): `stopAll`
  schließt erst die App (Schritt `http`), dann die Datenbank (`db`).
- Das Schließen wartet höchstens 2 s: Ein stummer Peer (Handy im Standby, VPN-Wechsel) beantwortet
  den Close-Frame nicht und hielt `app.close()` in der Sonde 30 002 ms (ws-Close-Timeout).
  `server.closeAllConnections()` hilft dort nicht — ein Upgrade zählt nicht mehr als Verbindung
  des HTTP-Servers. Fehler beim Schließen und Fristablauf werden als Warnung gemeldet, sie halten
  den Stopp nicht auf.

Nach dem Fix (dieselbe Sonde): antwortender Peer 9 ms mit sauberem Close (1005), stummer Peer
2005 ms mit Warnung — in beiden Fällen keine Ausnahme nach dem Stopp.

## Nicht Teil des Fixes

`teamListener.close()` wartet unbegrenzt auf die Close-Handshakes der Team-Peers (gleiche
Mechanik; Peers sind Hub-Instanzen, keine Handys). Behoben mit BUG-0376 — derselbe Stopp-Schritt
mit Frist.
