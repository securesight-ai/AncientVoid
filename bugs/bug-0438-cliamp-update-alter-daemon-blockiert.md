---
id: BUG-0438
slug: cliamp-update-alter-daemon-blockiert
status: in-progress
severity: S3
area: hub
instance: dev
commit: "653b8c2fc"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1595"
epic: "EPIC-P104"
created: 2026-12-21
reporter: "Agent, 21.12.2026 (Rollout von PR #1589)"
---

# BUG-0438 — Nach einem cliamp-Update blockiert der alte Daemon den Neustart, und die Warnung nennt den Grund nicht

## Gesehen

Wird cliamp aktualisiert, während sein Daemon läuft, bleibt der Daemon in
der alten Version stehen (pacman beendet ihn nicht). Nach dem nächsten
Hub-Neustart scheitert die Abfrage am Protokollwechsel, der Hub versucht
den Daemon neu zu starten — und der neue Client antwortet „cliamp is
already running“, Exit 1. Das Journal sagt nur:

```text
cliamp-Neustart (Daemon) fehlgeschlagen (Erstzustand): Prozess endete mit Exit 1
cliamp-Neustart (Daemon) fehlgeschlagen (Pumpe): Prozess endete mit Exit 1
```

Der Player bleibt aus, bis jemand den alten Daemon von Hand beendet und
den Hub neu startet.

## Erwartet

Die Warnung sagt, was der Daemon geantwortet hat („cliamp is already
running (socket …)“) — Fail loud. Und ein Daemon, der nach einem Update
nicht mehr zur installierten Version passt, hält den Player nicht
unbegrenzt zu.

## Repro

Voraussetzung: cliamp 2.4.1 läuft als Daemon (vom Hub gestartet); dann
wird cliamp auf 3.1.0 aktualisiert (pacman -Sy / -U), ohne den Daemon zu
beenden.

1. `cliamp remote state` → `the server speaks protocol version 2, this client speaks version 3`
2. Hub neu starten (`systemctl --user restart ancientvoid-hub.service`).
3. `journalctl --user -u ancientvoid-hub.service --since '-2 min' | grep cliamp`
4. `GET /api/player` → `unavailable`.

**Ergebnis nach Schritt 4:** wie unter „Gesehen“. Am Live-Hub am
21.12.2026, 20:17Z (Repro-Weg: Journal, Hub-API). Häufigkeit: immer nach
einem Update mit laufendem Daemon.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (`127.0.0.1:7373`) |
| Commit | `653b8c2fc` |
| Node-Version | v26.13.1 |
| Adapter | keiner beteiligt |
| Repro-Weg | Journal, Hub-API |

## Logs

```text
2026-12-21T20:17:02.316Z warn cliamp-Neustart (Daemon) fehlgeschlagen (Erstzustand): Prozess endete mit Exit 1
2026-12-21T20:17:03.406Z warn cliamp-Neustart (Daemon) fehlgeschlagen (Pumpe): Prozess endete mit Exit 1

$ cliamp --daemon            (manuell, solange der alte Daemon lief)
cliamp is already running (socket /home/<user>/.config/cliamp/cliamp.sock)
```

## Tests

| Ring | Befehl / Datei | Stand |
|---|---|---|
| Integration | `apps/hub/test/features/player/player-daemon.integration.test.ts` | grün — kein Fall „Daemon endet sofort mit Meldung“ |

**Lücke:** Kein Test liest, was ein Daemon gesagt hätte, dessen Start scheiterte
gesagt hätte. Ein Test mit einer Fixture, die sofort mit Text auf stderr
endet, gehört zum Fix.

## Eingrenzung

Folge von PR #1556 (BUG-0429): `startProcess` in
`apps/hub/src/features/player/infrastructure/node-io.ts:65–66` startet den
Daemon mit `stdio: "ignore"` — die Meldung „cliamp is already running“
verloren. `application/bridge.ts` (`startDaemon`, `restartDaemonOnce`)
meldet nur den Exit-Code. Der Code kann einen überholten Daemon nicht
unterscheiden von einem, der nicht startet.

**Fix-Richtung (nicht umgesetzt):** die letzte Zeile von stderr des
gestarteten Daemons in die Warnung aufnehmen; bei „already running“ in
der Meldung und gescheitertem `remote state` im Journal sagen, dass ein
Daemon einer anderen Version läuft. Ob der Hub ihn beenden darf, ist eine
Entscheidung — er gehört nach PR #1556 dem Hub, kann aber vom Nutzer
gestartet sein.

**Workaround:** alten Daemon beenden (`kill <pid>`, nicht nach
Prozessname), Hub neu starten — am 21.12.2026 so gemacht.

## Behebung (28.12.2026, Teil)

- **Ursache:** `node-io.ts` (`startProcess`) startete den Daemon mit `stdio: "ignore"` — die
  Meldung des Starts ging verloren. `bridge.ts` (`startDaemon`, `restartDaemonOnce`) meldete nur
  den Exit-Code und setzte den Status auf eine feste Zeile ohne Grund.
- **Änderung:**
  - `node-io.ts`: stderr des gestarteten Daemons zeigt in eine offen gehaltene Datei, deren Name
    sofort wieder gelöscht wird — kein Rohr zum Hub (der Daemon überlebt ihn), kein Pfad, der
    liegen bleibt. Gelesen wird beim Ende der letzte Rest (4 KB).
  - `ports.ts`: `startProcess` und `startDaemon` melden neben dem Exit-Code, was der Start auf
    stderr sagte.
  - `bridge.ts`: `startDaemon` gibt den Grund eines Fehlstarts zurück — Frist oder Exit, die letzte
    Zeile von stderr und, was ein noch laufender Daemon auf `remote state` antwortet. Die Warnung
    im Journal enthält alles drei; der Status (`GET /api/player`, Player-Tab am Handy) nennt bei
    „already running“ den Ausweg. Antwortet der Daemon erst nach dem Ende des Starts, zählt er als
    da — kein falsches „unavailable“. `detail` bleibt im Contract (höchstens 300 Zeichen, endet
    mit „…“).
  - `docs/operations-runbook.md`: Abschnitt „Player „nicht verfügbar“ nach einem cliamp-Update“.
- **Tests:** `player-io.test.ts` (neu) und fünf Fälle in `player-daemon.integration.test.ts`,
  dazu die Attrappe `apps/hub/test/fixtures/cliamp-daemon.mjs`.

  ```text
  npx vitest run apps/hub/test/features/player     ohne Fix: 7 rot (4 Dateien) · mit Fix: 40 passed (7 Dateien)
  npm run typecheck · Lint · check:arch · check:di · check:architektur   grün
  ```

- **Nicht umgesetzt — Entscheidung des Menschen:** Der Hub beendet den alten Daemon nicht. Er
  kann nicht beweisen, dass es seiner ist, und am selben Socket hängt die interaktive
  cliamp-Sitzung. Damit bleibt die zweite Hälfte von „Erwartet“ offen: Der Player kommt zurück,
  sobald jemand den alten Daemon beendet und den Hub neu startet — jetzt mit der Meldung, die
  das sagt. Nicht am Live-Hub geprüft.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`) — [1595](https://github.com/securesight-ai/AncientVoid/issues/1595)
- [ ] `bugfix` — die Warnung nennt den Grund; ob der Hub den alten Daemon beenden darf, ist offen
