---
id: BUG-0321
slug: artex-zeitgrenze-laeuft-gleich-wie-die-hub-leine
status: done
severity: S3
area: core
instance: dev
commit: "15f7af05"
forge: "https://github.com/securesight-ai/AncientVoid/issues/615"
epic: EPIC-P93
created: 2026-12-01
reporter: agent
---

# BUG-0321 — ARTEX bekommt dieselbe Zeitgrenze wie der Hub: die Leine zieht immer zuerst

## Gesehen

Der Adapter schreibt ARTEX als `timeout_seconds` exakt die Zeitgrenze des Hubs
(`opts.timeoutMs`) ein. Beide laufen damit **gleichzeitig** ab — und weil
ARTEX nach dem Limit erst noch in die Settle-Runde muss (finaler
Planer-Durchlauf, Zielurteil; `server/engine_timeout.go`), verliert ARTEX das
Rennen stets: der Hub bricht mit der K9-Meldung ab, obwohl das Backend gesund
und noch am Arbeiten war.

Live gemessen (2026-12-01): Hub-Job 23:02:58Z mit `jobTimeoutMs` 1800000,
ARTEX-Auftrag 4 mit `timeout_seconds` 1800 → der Hub brach um **23:32:31Z** ab
(„Auftrag 4 endete nicht innerhalb der Zeitgrenze des Hubs (K9)"), ARTEX
arbeitete zu dem Zeitpunkt noch und hatte die Settle-Runde nicht erreicht.
Ohne diesen Fix kann der Hub den Endzustand `timeout` — für den BUG-0314 extra
geöffnet wurde — bei langen Aufträgen nie sehen, und die Funde kommen nie an.

## Erwartet

Dem Hub bleibt Luft hinter ARTEXs eigener Grenze: ARTEX darf sein Limit
erreichen, die Settle-Runde durchlaufen und **sichtbar** enden (`done` oder
`timeout` samt Funden); erst danach darf die Hub-Leine greifen.

## Repro

Voraussetzung: laufende ARTEX-Instanz, Backend mit `jobTimeoutMs` in der
Hub-Config.

1. `hubctl scan <erlaubtes Ziel> --profile mission --backend artex --goal "<Goal mit Zielnennung>"`
2. Warten, bis die Zeitgrenze naht.

**Ergebnis:** Hub-Job `failed` mit K9-Meldung; ARTEX-Auftrag weiterhin
`running` (Settle-Runde läuft danach noch an).

**Häufigkeit:** immer, wenn ein Auftrag die Zeitgrenze erreicht (`done` vorab
natürlich nicht).

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (`127.0.0.1:8087`, Docker Compose, Per-Task-Sandbox) |
| Commit | `15f7af05` (AncientVoid), ARTEX `5bd3dd2` (0.7.1) |
| Node-Version | 22.x |
| Adapter | artex |
| Repro-Weg | hubctl gegen den laufenden Hub |

## Logs

```text
Job 8aea7675: createdAt 23:02:58Z, finishedAt 23:32:31Z, state failed,
  error "Auftrag 4 endete nicht innerhalb der Zeitgrenze des Hubs (K9)."
ARTEX task 4: completed_at 23:34:41Z, status timeout — die Settle-Runde
  brauchte ~110 s nach dem 1800-s-Limit; der Hub war um 23:32:31Z abgesprungen
Aufträge 1–3 (kleinere Grenze, direkt bei ARTEX): endete jeweils `timeout` ✓
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `packages/core/test/modules/scan/artex-backend.test.ts` | rot (neuer Fall) |

**Live-Re-Verify (01.12.2026, gemergt in `d7e097d0`):** ein echter Auftrag lief bis an die
Settle-Grenze und endete im Endzustand — der Hub sah ihn und schrieb das Ergebnis (Job
`368dc737`, 00:47:09Z). Vor dem Fix brach hier immer der Hub ab.

## Eingrenzung

`packages/core/src/modules/scan/backend-artex.ts`: `timeout_seconds` bekommt
eine Settle-Luft abgezogen (Anteil der Hub-Grenze, gedeckelt), damit ARTEXs
Endzustand vor der Hub-Leine eintritt. An der Hub-Seite ändert sich nichts —
die Leine ist bewusst die K9-Obergrenze.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix` — Fix im zugehörigen PR (Test rot ohne Fix, grün mit Fix)
