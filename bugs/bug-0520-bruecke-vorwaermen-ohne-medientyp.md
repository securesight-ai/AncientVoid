---
id: BUG-0520
slug: bruecke-vorwaermen-ohne-medientyp
status: done
severity: S2
area: scripts
instance: live
commit: "6b2ae5c44"
forge: "https://github.com/securesight-ai/AncientVoid/issues/2119"
epic: "EPIC-P131"
created: 2027-01-01
reporter: "Agent (GLM-5.4, OpenCode)"
---

# BUG-0520 — Vorwärmen meldet „nicht verfügbar“, während Halogen weicht

## Gesehen

Der erste Vorwärm-Auftrag für ein Pool-Modell, nachdem die Brücke Halogen für laufend hielt, bekam
in der App den Fehler „Evo-Brücke oder Modell nicht verfügbar“ (HTTP 503 aus der Hub-Route
`/api/inference/evo`). Das Modell lud trotzdem und war nach wenigen Sekunden bereit; der zweite
Vorwärm-Auftrag lief normal.

## Erwartet

Die Hub-Route leitet den Vorwärmstrom durch (200, `application/x-ndjson`) — auch wenn die Brücke
zuerst Halogen anhält und die Zeile „Halogen wird angehalten“ vor dem Pool schickt.

## Repro

Voraussetzung: Die Brücke läuft und hält Halogen für laufend (`state.up` — nach einer Halogen-Antwort
über die Brücke, oder weil Halogen außerhalb der Brücke angehalten wurde und sie es nicht neu
prüfte); kein Pool-Modell geladen.

1. Test-Hub mit `inference.engines` = `{ "kind": "pool", "url": "<Brücke>", "label": "Evo" }` starten,
   Statistik → Inferenz öffnen.
2. `POST /api/inference/evo` mit `{ "model": "gemma-4-12b" }` (derselbe Weg wie die Oberfläche).
3. Dasselbe noch einmal für ein zweites Modell.

**Ergebnis nach Schritt 2:** HTTP 503, `{"error":"Evo-Brücke oder Modell nicht verfügbar"}`; das
Pool-Journal zeigt den Start und 4,4 s später `ready`. **Nach Schritt 3:** HTTP 200 mit den
Ereignissen bis `{"ready":true}`.

**Häufigkeit:** immer, sobald die Brücke Halogen für laufend hält — also bei jedem Wechsel von
Halogen auf ein Pool-Modell.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (Test-Hub aus dem E2E-Werkzeug gegen die echte Brücke und das echte Evo) |
| Commit | `6b2ae5c44` (Brücke im Betrieb: Stand vom 29.12.2026, gleiche Stelle) |
| Node-Version | 26.15.1 |
| Adapter | — (Inferenz-Seite, Brücke `scripts/evo/bridge.mjs`) |
| Repro-Weg | Hub-Route `/api/inference/evo` (dieselbe wie die PWA) |

## Logs

Brücken-Journal (Hub-Rechner) und Pool-Journal (Evo), 2027-01-01:

```text
07:38:12.009Z evo-bridge halogen stop
07:38:12.257Z evo start gemma-4-12b
07:38:16.622Z evo ready gemma-4-12b 4395 ms, belegt 7.4 GiB
```

Kein `fehler` und kein `refuse` in der Brücke: Sie hat 200 geliefert und ordentlich gestreamt.
Hub-Route: 503 am ersten Auftrag, 200 am zweiten; der Fehler der Route wird nicht protokolliert
(`catch` liefert `null`).

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `npx vitest run scripts/evo/bridge.test.mjs` | „Weiß die Brücke, dass Halogen läuft, weicht es vor dem ersten Versuch“ prüfte nur die Zeilen — grün. Mit `expect(answer.type).toBe(ndjson)` rot: `expected undefined to be 'application/x-ndjson'` |
| Contract | — | — |

## Eingrenzung

`scripts/evo/bridge.mjs`, `yieldHalogen()` (aufgerufen aus `forwardPool`): Bei einem Vorwärm-Auftrag
schreibt sie die Zeile mit `res.write(...)`, bevor je ein Kopf gesetzt wurde. Node schickt den Kopf
dann implizit — Status 200, aber ohne `Content-Type`. Die Hub-Route
(`apps/hub/src/features/inference/presentation/inference.routes.ts`) verlangt einen Inhaltstyp
beginnend mit `application/x-ndjson` und antwortet sonst 503. Der zweite Weg (der Pool lehnt ab,
Halogen weicht danach) ist nicht betroffen: Dort hatte `forwardWarm` den Kopf schon gesetzt.

## Fix

`yieldHalogen` setzt bei einem Vorwärm-Auftrag den Kopf (200, `application/x-ndjson`), bevor die
Zeile geht. Beide Vorwärm-Fälle mit Anhalten prüfen jetzt den Medientyp (26/26).
