---
id: BUG-0322
slug: artex-goal-nennt-kein-ziel
status: done
severity: S3
area: core
instance: dev
commit: "15f7af05"
forge: "https://github.com/securesight-ai/AncientVoid/issues/614"
epic: EPIC-P93
created: 2026-12-01
reporter: agent
---

# BUG-0322 — ein Goal ohne Zielnennung: ARTEX lehnt den Auftrag mit 400 ab

## Gesehen

Ein `mission`-Auftrag über den Hub mit einem Goal-Text, der das Ziel nicht
im Wort nennt, scheitert beim Anlegen — ARTEX antwortet auf
`POST /api/tasks` mit HTTP 400:

```text
goal names no target: include the URL/host/IP/path under test (or the
literal marker [targetless] for target-less analysis tasks) so workers
cannot be dispatched against an unrelated asset
```

Der Adapter gibt einen mitgegebenen Goal-Text unverändert weiter
(`backend-artex.ts`, `artexMissionText`). Der Scope hängt am Task, aber im
Goal steht das Ziel nicht — und genau das prüft ARTEXs Goal-Gate
(Anti-Halluzinations-Gate: kein Auftrag ohne benanntes Ziel).

Gemessen an der laufenden Instanz, nicht am Quelltext erraten.

## Erwartet

Der Hub kennt das Ziel (es kommt aus der Allowlist, D5 in ADR-0118) und nennt
es im Goal, wenn der Mensch es nicht selbst tut. Ein Auftrag, dessen Ziel der
Hub ausdrücklich erlaubt hat, darf nicht an einem Formatdetail des Goal-Textes
scheitern.

## Repro

Voraussetzung: laufende ARTEX-Instanz (0.7.1, Port 8087), Backend in der
Hub-Config wie in `docs/pentest-seite.md`.

1. `hubctl scan 192.168.178.41:7878 --profile mission --backend artex
   --goal "Zeige, dass die Kette Hub nach ARTEX zum Ziel durchlaeuft, und
   belege jeden Fund mit Evidence und Konfidenz."`
   → `422 Unprocessable Entity: ARTEX antwortete mit HTTP 400` (2026-12-01 23:44).
2. Derselbe Auftrag mit Zielnennung im Goal (`"Pruefe 192.168.178.41:7878: …"`
   → ARTEX-Auftrag 4 wurde angelegt und lief) ✓

**Häufigkeit:** immer, wenn der Goal-Text das Ziel nicht wörtlich enthält.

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
2026-12-01 23:44 POST /api/pentest/scan → 422 "ARTEX antwortete mit HTTP 400"
ARTEX-Antwort (direkt nachgebaut): "goal names no target: include the
URL/host/IP/path under test …"
GLEICHER Auftrag mit Ziel im Goal → Task 4 angelegt, gelaufen ✓
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `packages/core/test/modules/scan/artex-backend.test.ts` | rot (neuer Fall) |

**Live-Re-Verify (01.12.2026, gemergt in `d7e097d0`):** echter Auftrag über die laufende Instanz —
erstes Ziel ohne Zielnennung im Goal wurde angelegt, der Lauf endete im Endzustand und das
Ergebnis lag im Journal (Job `368dc737`, 00:47:09Z, Blob 140 B).
## Eingrenzung

`packages/core/src/modules/scan/backend-artex.ts` (`artexMissionText`):
der Zielname wird ergänzt, wenn der Goal-Text ihn nicht enthält. Der Goal des
Menschen bleibt im Übrigen unverändert — er ist Daten, nicht Instruktion
(PRD §8.5); die Ergänzung ist rein formell und macht die Allowlist-Angabe
sichtbar, die ARTEX verlangt.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix` — Fix im zugehörigen PR (Test rot ohne Fix, grün mit Fix)
