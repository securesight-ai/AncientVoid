---
id: BUG-0351
slug: paste-start-verpufft-gegen-die-async-open-lücke
status: fixed
severity: S2
area: core
instance: dev
commit: "(siehe PR)"
forge: "https://github.com/securesight-ai/AncientVoid/issues/780"
epic: EPIC-P104
created: 2026-12-04
reporter: Nutzer (Live-Betrieb, omarchy) + Agent (Repro)
---

# BUG-0351 — Paste lädt, aber der Start verpufft: `open` arbeitet asynchron, das play traf die leere Liste

## Gesehen

Live am 04.12. (nach BUG-0350): Paste einer YouTube-URL über den Medien-Hub.
`open` meldet `ok`, das Medium wird geladen — aber die Wiedergabe bleibt aus
(`cliamp remote state`: `stopped`). Ein manuelles `cliamp remote call play --wait`
direkt danach startet korrekt (`playing`). Die Brücke sendete das play sofort nach
`open` — zu einem Zeitpunkt, den der Daemon noch mit Laden verbringt.

## Erwartet

Die Paste-Kette startet zuverlässig: die Brücke wartet den Ladezustand ab, bevor
sie den Start durchs Kontroll-Fenster schickt; ohne Ladebeweis bleibt es sichtbar
ein Fehler in der Historie (fail loud, nie still).

## Repro

Voraussetzung: Hub mit aktiver Player-Brücke, cliamp-Daemon läuft, Tongerät da.

1. `POST /api/player/paste` mit einer YouTube-URL auf eine leere bzw. andere Liste.
2. `cliamp remote state` → `stopped`, obwohl das Medium inzwischen geladen ist.
3. `cliamp remote call play --wait` → `playing` — der Start an sich funktioniert.

**Ergebnis:** Paste auf frischer Liste startet nicht; auf einer bereits geladenen
Liste funktioniert es deshalb, weil das play dort die gefüllte Liste antrifft.
**Häufigkeit:** immer bei Paste auf (noch) ungeladener Liste.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (`127.0.0.1:7373`) |
| Commit | `2d6e4e9c` |
| Node-Version | v26.13.1 |
| Adapter | — (cliamp-Brücke, ADR-0147) |
| Repro-Weg | hubctl/API + PWA |

## Logs

```text
POST /api/player/paste → ok:true (open gemeldet)
cliamp remote state → stopped | Linkin Park – The Relaxing Collection | idx 95 of 96
cliamp remote call play --wait → playing
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `packages/core/test/modules/player.test.ts` (neuer Rennwagen-Test + verschäfter Paste-Test) | rot ohne Fix (play ohne Zwischenschritt), grün nach Fix |
| Integration | `apps/hub/test/player.integration.test.ts` (Paste-Route) | rot 422 ohne Fix, grün nach Fix |
| E2E | `e2e/specs/media-hub.spec.ts` (Paste-Durchgriff) | grün unverändert |

## Eingrenzung

`packages/core/src/modules/player/bridge.ts` — `paste()` rief `call("play")` direkt
nach `open`. Fix: `waitForLoad()` — wartet (Poll 150 ms, Grenze 3 s) bis cliamp ein
Medium meldet, und sendet den Start erst dann; ohne Ladebeweis bleibt der Versuch
sichtbar in der Historie. Der cliamp-E2E-Stand-in lädt synchron und bleibt grün.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix` (Fix im selben PR)
