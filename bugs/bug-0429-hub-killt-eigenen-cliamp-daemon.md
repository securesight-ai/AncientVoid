---
id: BUG-0429
slug: hub-killt-eigenen-cliamp-daemon
status: done
severity: S3
area: hub
instance: dev
commit: "5cd78fd1f"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1551"
epic: "EPIC-P104"
created: 2026-12-21
reporter: "Hub-Rollout vom 21.12.2026 (Agent)"
---

# BUG-0429 — Hub-Start killt den eigenen cliamp-Daemon, der Player bleibt „nicht verfügbar“

## Gesehen

Nach jedem Hub-Start, wenn noch kein cliamp-Daemon läuft, meldet das Journal
zweimal im Abstand von 11 s `cliamp-Neustart (Daemon) fehlgeschlagen: Error:
cliamp-Aufruf zu langsam: --daemon`. Danach läuft kein cliamp-Daemon, und
`hubctl player status` liefert `status=unavailable`. Der Medien-Player ist bis
zum nächsten Hub-Start nicht benutzbar.

## Erwartet

Bei der Standard-Einstellung (`player.startDaemon: true`) startet der Hub
cliamp einmal headless, wartet, bis `cliamp remote state` antwortet, und die
Brücke steht auf `running`. cliamp selbst funktioniert auf dem Rechner.

## Repro

Voraussetzung: lokaler Hub, cliamp v2.4.1 als `cliamp` im PATH, kein
cliamp-Daemon läuft, `player`-Config im Standard. Kein Adapter beteiligt.

1. Hub neu starten (`systemctl --user restart ancientvoid-hub.service`).
2. 15 s warten.
3. `pgrep -a -x cliamp` — kein Treffer.
4. `journalctl --user -u ancientvoid-hub.service --since '-2 min' | grep cliamp`
5. `hubctl player status`

**Ergebnis nach Schritt 5:** `status=unavailable device=ok`, `capabilities=-`
(Repro-Weg hubctl, 21.12.2026 gegen den Live-Hub).

**Häufigkeit:** immer — zwei von zwei Hub-Starts (20.12. und 21.12.2026) mit
demselben Bild.

### Was der Hub genau falsch macht (am selben Rechner gemessen)

`cliamp --help` zu `--daemon`: „run headless (no TUI), serving IPC for
scripts/Waybar“ — der Prozess **ist** der Daemon und beendet sich nicht.

1. `timeout -s TERM 14 cliamp --daemon &` — Ausgabe: `cliamp: running headless
   (socket: ~/.config/cliamp/cliamp.sock)`.
2. Nach 4 s: der Prozess lebt; `cliamp remote state` antwortet mit gültigem
   JSON (`{"version":2,"id":"cliamp","ok":true,…}`), Exit 0.
3. Nach 14 s beendet erst `timeout` den Prozess (Exit 124).
4. Ohne Daemon: `cliamp is not running (no socket at …)`, Exit 1.

Der Hub dagegen ruft `--daemon` über `transport.ok()` auf und wartet auf den
**Exit** des Prozesses. Der kommt nie, also greift nach 10 s der Timeout mit
`SIGKILL` — auf den Daemon, der gerade läuft.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (`127.0.0.1:7373`) |
| Commit | `e7705887a` (dasselbe Bild am 20.12.2026 auf `6392d1599`) |
| Node-Version | v26.13.1 |
| Adapter | keiner beteiligt (Feature `player`) |
| Repro-Weg | hubctl |

## Logs

`journalctl --user -u ancientvoid-hub.service`, Hub-Start am 21.12.2026; die
erste Warnung folgt 11 s nach `listening` (1 s Backoff + 10 s Timeout), die
zweite 11 s später (zweiter Versuch aus der Pumpe):

```text
2026-12-21T01:21:53.041Z info  listening  {"host":"127.0.0.1","port":"7373"}
2026-12-21T01:22:04.069Z warn  cliamp-Neustart (Daemon) fehlgeschlagen: Error: cliamp-Aufruf zu langsam: --daemon
2026-12-21T01:22:15.149Z warn  cliamp-Neustart (Daemon) fehlgeschlagen: Error: cliamp-Aufruf zu langsam: --daemon
```

Dasselbe beim Start am 20.12.2026 (`14:54:07.712Z`, `14:54:18.816Z`).

`hubctl player status` (21.12.2026, nach dem Start):

```text
status=unavailable device=ok
capabilities=-
```

`GET /api/player`, Feld `status`:

```json
{"status": "unavailable", "capabilities": [], "device": "ok",
 "detail": "cliamp nicht erreichbar — ein Neustart mit Backoff, zweiter Fehlversuch: sichtbar."}
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `apps/hub/test/features/player/player.test.ts` (Attrappen-Transport, `ok(["--daemon"])` löst sofort auf) | grün |
| Integration | `apps/hub/test/features/player/player-daemon.integration.test.ts` — die Fixture `apps/hub/test/fixtures/cliamp-daemon.mjs` beendet `--daemon` mit `process.exit(0)` | grün |
| E2E | `e2e/support/bin/cliamp` — `--daemon` schreibt den Zustand und endet mit Exit 0 | grün |

Alle drei Attrappen bilden den Aufruf als Kurzläufer ab; das echte cliamp
läuft weiter. **Ohne Fix rot sein müsste:** ein Fall in
`player-daemon.integration.test.ts`, dessen Fixture-Daemon nach `--daemon`
im Vordergrund bleibt und `remote state` bedient (wie cliamp 2.4.1) — erwartet
`bridge.status().status === "running"`; heute endet die Brücke `unavailable`,
und die Fixture bekommt nach der Timeout-Frist `SIGKILL`.

## Eingrenzung

`apps/hub/src/features/player`:

- `application/bridge.ts:220` — `restartDaemonOnce()` ruft
  `this.deps.transport.ok(["--daemon"])`.
- `application/transport.ts:35` — `ok()` wartet auf den Exit des Prozesses;
  Frist `DEFAULT_TIMEOUT_MS = 10_000` (`transport.ts:22`).
- `infrastructure/node-io.ts:20` — nach der Frist `child.kill("SIGKILL")`.

Danach: `probe()` → falsch, Warnung; `startPump()` → die Pumpe endet sofort
(kein Socket) → `restartDaemonOnce("Pumpe")` → zweites Bild; `startPump()`
wird nicht erneut aufgerufen. Die Brücke bleibt `unavailable` bis zum nächsten
Hub-Start — ein späterer `refresh()` ohne Pumpe gibt es nicht.

**Workaround (bis zum Fix; aus dem Code abgeleitet, am Live-Hub nicht verifiziert):**
`cliamp --daemon` manuell im Hintergrund starten, bevor der Hub startet —
dann greift `probe()` am Anfang von `start()`, und die Brücke läuft ohne
Neustartversuch hoch.

**Behoben mit [PR #1556](https://github.com/securesight-ai/AncientVoid/pull/1556):** Die
Brücke startet `--daemon` über das neue `transport.startDaemon()` ohne Endabwartung
(stdio lose, `unref`) und wartet bis zu 10 s auf die Antwort von `remote state`. Ein
Fehlstart (nicht installiert, Exit ≠ 0) ist sofort sichtbar, ein späterer Absturz wird
geloggt; die Pumpe bleibt der Supervisor (ein Neustart mit Backoff, AC-P104-1). Der
gestartete Daemon überlebt den Hub wie die Worker. Test: ein Fixture-Daemon, der wie
cliamp 2.4.1 im Vordergrund bleibt (ohne Fix nach 10 s `kill ESRCH`). Am Live-Hub nach
dem Rollout am 21.12.2026 (07:02Z): `cliamp --daemon` läuft als Kind des Hub, keine
Warnung im Journal, `hubctl player status` → `status=running`.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`) — [#1551](https://github.com/securesight-ai/AncientVoid/issues/1551)
- [x] `bugfix` — [PR #1556](https://github.com/securesight-ai/AncientVoid/pull/1556), gemergt als `23e16b80b`
