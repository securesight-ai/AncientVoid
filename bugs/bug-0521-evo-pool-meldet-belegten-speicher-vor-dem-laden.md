---
id: BUG-0521
slug: evo-pool-meldet-belegten-speicher-vor-dem-laden
status: done
severity: S4
area: scripts
instance: live
commit: "6b2ae5c44"
forge: "https://github.com/securesight-ai/AncientVoid/issues/2121"
epic: "EPIC-P131"
created: 2027-01-01
reporter: "Agent (GLM-5.4, OpenCode)"
---

# BUG-0521 — Tafel meldet beim Laden „belegt 0,0 GiB“ statt nichts

## Gesehen

Während ein Modell des Pools lud, zeigte die Inferenz-Seite (390×844): „Zustand des Modells:
lädt · belegt 0,0 GiB von 24 GiB Plan · seit 07:38:12 UTC“. Nach dem Laden stand dort die
Messung (7,4 GiB).

## Erwartet

Bis der Grafikspeicher nach dem Laden gemessen ist, meldet die Tafel `giB.belegt: null`; die
Seite zeigt dann nur den Planwert. ADR-0023 gilt auch hier: `null` ist „—“, nie 0.

## Repro

1. Inferenz-Seite am Handy-Format öffnen; kein Modell geladen.
2. Ein Modell wählen (Vorwärmen über `/api/inference/evo`).
3. Während der Ladezeit (3–8 s) die Zustandszeile lesen.

**Ergebnis nach Schritt 3:** „lädt · belegt 0,0 GiB von 24 GiB Plan“.

**Häufigkeit:** immer, solange ein Modell lädt.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (Test-Hub aus dem E2E-Werkzeug gegen die echte Brücke und das echte Evo; Screenshot des Live-Nachweises EPIC-P131) |
| Commit | `6b2ae5c44` (Pool im Betrieb: Stand vom 29.12.2026, gleiche Stelle) |
| Node-Version | 26.15.1 |
| Adapter | — (Inferenz-Seite, Pool `scripts/evo/server.mjs`) |
| Repro-Weg | PWA (Screenshot) und `GET /status` am Pool-Socket (Test) |

## Logs

Aus der Liste der Quellen des Test-Hubs (`GET /api/inference/sources`), 2027-01-01, relative
Zeit ab Testbeginn — der Zustand wechselt korrekt, nur die Zahl steht zu früh da:

```text
  3,0 s  gemma-4-12b  verfügbar
  4,0 s  gemma-4-12b  lädt
  6,5 s  gemma-4-12b  aktiv
Pool-Journal: 07:38:12.257Z evo start gemma-4-12b · 07:38:16.622Z evo ready gemma-4-12b 4395 ms, belegt 7.4 GiB
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `npx vitest run scripts/evo/server.test.mjs -t BUG-0521` | neu; rot: `expected { belegt: +0, plan: 24 } to deeply equal { belegt: null, plan: 24 }` |
| Contract | — | — |

## Eingrenzung

`scripts/evo/server.mjs`, `kurz()`: `giB: { belegt: w ? runde(w.used) : null, plan: cfg.limit }`.
Der Worker entsteht mit `used: 0` (Start) und bekommt die Messung erst nach dem Probelauf
(`worker.used = …`, `bereit = true`). Zwischen beiden meldet die Tafel die 0 als Messung.

## Fix

`belegt: w?.bereit ? runde(w.used) : null` — die Zahl kommt mit „aktiv“. Der Stellvertreter des
Tests hält mit `$HOME/holdprove` den Probelauf offen; der Fall liest die Tafel im Zustand „lädt“.
