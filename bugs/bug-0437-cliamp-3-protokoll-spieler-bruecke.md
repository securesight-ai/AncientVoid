---
id: BUG-0437
slug: cliamp-3-protokoll-spieler-bruecke
status: done
severity: S2
area: hub
instance: dev
commit: "653b8c2fc"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1594"
epic: "EPIC-P104"
created: 2026-12-21
reporter: "Agent, 21.12.2026 (Rollout von PR #1589)"
---

# BUG-0437 — Nach dem Update auf cliamp 3.1.0 versteht die Spieler-Brücke das Protokoll nicht mehr

## Gesehen

Mit cliamp 3.1.0 am Hub-Rechner meldet die Brücke `running`, liest aber
keine Fähigkeiten, kein Gerät und keinen Zustand: `GET /api/player` →
`capabilities: []`, `device: "none"`, `snapshot: null`. Der Mini-Player
zeigt keinen Titel, jeder Befehl wird mit „cliamp meldet die Operation
nicht — nichts gesendet“ abgewiesen. Beim Start des Hubs steht
`cliamp-Neustart (Daemon) fehlgeschlagen (Pumpe): Prozess endete mit Exit 1`.

Am Live-Hub gesehen am 21.12.2026, 20:19Z, unmittelbar nach dem Rollout von
PR #1589 — unabhängig von diesem PR: cliamp war um 20:20 CET (pacman,
Install Date) von 2.4.1 auf 3.1.0 aktualisiert worden.

## Erwartet

Der Player funktioniert mit der installierten cliamp-Version — oder die
Brücke sagt deutlich, dass sie diese Version nicht spricht, statt
`running` zu melden.

## Repro

Voraussetzung: cliamp 3.1.0 installiert, `player.enabled` und
`player.startDaemon` im Standard.

1. Hub neu starten (startet `cliamp --daemon` der Version 3).
2. `GET /api/player` → `status.status: "running"`, `capabilities: []`,
   `device: "none"`, `snapshot: null`.
3. `cliamp remote state` → `{"revision":2,"player":{…},"track":…,"queue":{…},"settings":{…}}`
   — kein `snapshot`, kein `ok`.
4. `cliamp remote capabilities` → `{"protocol":3,"methods":[{ "name": "app.quit", … }, …], "topics":["state","player","queue","settings","job"]}`
   — kein `result`.

**Ergebnis nach Schritt 2:** Player ohne Funktion. Häufigkeit: immer.

### Wo die Brücke Version 2 voraussetzt

| Aufruf der Brücke | erwartet (v2) | cliamp 3 liefert |
|---|---|---|
| `remote state` (`bridge.ts:83`) | `{ok, snapshot}` | `{revision, player, track, queue, settings}` |
| `remote capabilities` (`bridge.ts:68–76`) | `{result:[{name}]}` | `{protocol, methods:[{name,description,params}], topics}` |
| `remote call <op>` mit `play`, `toggle`, `volume.adjust` … (`bridge.ts:110`, `PLAYER_CONTROL_OPS`) | op-Name | `unknown method "toggle": cliamp 3 uses player.toggle` |
| `remote events runtime.state runtime.job` (`bridge.ts:281`) | Themen `runtime.state`, `runtime.job` | `unknown topic "runtime.state": cliamp 3 uses state` |

Methoden in v3 heißen `player.toggle`, `player.play`, `player.volume`,
`device.list`, `device.set`, `queue.list`, `queue.add` … (68 Methoden).

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (`127.0.0.1:7373`) |
| Commit | `653b8c2fc` (Live-Stand beim Befund) |
| Node-Version | v26.13.1 |
| Adapter | keiner beteiligt |
| Repro-Weg | Hub-API, `cliamp remote` |

## Logs

```text
GET /api/player → status: running | device: none | capabilities: 0 | snapshot: null

2026-12-21T20:19:41.152Z warn cliamp-Neustart (Daemon) fehlgeschlagen (Pumpe): Prozess endete mit Exit 1

$ cliamp remote events runtime.state runtime.job
unknown topic "runtime.state": cliamp 3 uses state
$ cliamp remote call toggle
{"code":"unknown_method","message":"unknown method \"toggle\": cliamp 3 uses player.toggle"}
```

## Tests

| Ring | Befehl / Datei | Stand |
|---|---|---|
| Integration | `apps/hub/test/features/player/player-daemon.integration.test.ts` (Fixture `test/fixtures/cliamp-daemon.mjs`) | grün — bildet das v2-IPC nach |
| E2E | `e2e/support/bin/cliamp` | grün — bildet das v2-IPC nach |

**Lücke:** Kein Test sprach das echte Protokoll der installierten Version.
Mit dem Fix: echte Aufnahmen von 3.1.0 unter `apps/hub/test/fixtures/cliamp-v3/`
und beide Attrappen mit einem Schalter für Protokoll 3.

| Ring | Befehl / Datei | Stand |
|---|---|---|
| Einheit | `apps/hub/test/features/player/player-dialekt.test.ts` — Fähigkeiten, Zustand, 27 Befehle, Fehlergrund, Ereignisse, `open`, Durchreichen für 2, Versionswechsel | rot ohne Fix (Import), grün |
| Integration | `apps/hub/test/features/player/player-dialekt.integration.test.ts` — echter Spawn gegen die Attrappe in 3 | **rot ohne Fix:** `running`, `capabilities: []`, `device: none` — der Live-Befund |
| E2E | `e2e/specs/media-hub-cliamp-3.spec.ts` — Oberfläche gegen die Attrappe in 3 | grün (Handy, Desktop) |
| E2E | `e2e/specs/media-hub.spec.ts`, `media-mini.spec.ts` — dieselbe Attrappe in 2 | unverändert grün |

## Eingrenzung

`apps/hub/src/features/player` war auf das v2-IPC gebaut
([ADR-0147](../docs/adr/0147-medien-hub-cliamp-bruecke-tabs.md): „v2-IPC,
live beobachtet an cliamp 2.4.1“) — ohne Übersetzung dazwischen: `application/bridge.ts` (state,
capabilities, call, events), `application/transport.ts`,
`packages/contracts/src/player/player.ts` (`PLAYER_CONTROL_OPS`,
`PlayerEventSchema`), `features/media/presentation/PlayerTab.tsx` und der
Mini-Player in der PWA. cliamp 3.1.0 ändert Zustand, Fähigkeiten, Methoden-
und Themennamen; der v3-Client versteht einen v2-Daemon nicht und umgekehrt.

**Ursache:** `application/bridge.ts` liest Schlüssel und Namen, die Protokoll 3
nicht mehr hat — `caps.result` (Zeile 74), `res.snapshot` (83), `res.job`
(114) und die Themen `runtime.state`/`runtime.job` (281). Ohne `result`
bleibt die Fähigkeitenmenge leer; ohne die Fähigkeit `device` meldet
`checkDevice` „none“; ohne `snapshot` gibt es keinen Zustand. Der v2-Client
des alten Daemons verstand den v3-Client nicht und umgekehrt.

**Behoben mit [PR #1619](https://github.com/securesight-ai/AncientVoid/pull/1619):**
Der Transport spricht beide Versionen. `createCliampTransport` legt
`mitCliampDialekt` (`application/dialekt.ts`) um den Prozess; er übersetzt
in beide Richtungen nach den Karten von cliamp selbst (`docs/upgrading-ipc-v3.md`
in `bjarneo/cliamp`: Method Map, State Map, Topic Map). Vertrag
(`PLAYER_CONTROL_OPS`), Ereignis-Schema und Oberfläche sind unverändert.
Welche Version der Daemon spricht, liest der Transport aus der Gestalt der
Antwort — nach einem Update des Daemons gleich in der nächsten. Was cliamp
ablehnt, steht jetzt im Satz („cliamp-Befehl fehlgeschlagen: … — <code>:
<message>“). Damit ist auch die Entscheidung getroffen: weder Pin noch
Contract-Bruch. Nachtrag in [ADR-0147](../docs/adr/0147-medien-hub-cliamp-bruecke-tabs.md).

**Grenzen:** `queue.list` ist in 3 seitenweise (standardmäßig 100); ohne
Vorgabe fragt der Transport die größte Seite (500). `open` wartet in 3 auf
das Laden — Frist 60 s. Ein Protokoll 4 kennt der Transport nicht; es
reicht durch wie 2 und scheitert sichtbar.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`) — [1594](https://github.com/securesight-ai/AncientVoid/issues/1594)
- [x] `bugfix` — [PR #1619](https://github.com/securesight-ai/AncientVoid/pull/1619)
