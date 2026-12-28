---
id: BUG-0505
slug: evo-grund-verloren-oder-ohne-ursache
status: done
severity: S3
area: server,scripts
instance: dev
commit: ""
forge: "https://github.com/securesight-ai/AncientVoid/issues/1924"
epic: ""
created: 2026-12-28
reporter: "Nutzerrückmeldung vom 28.12.2026 („lokale Modelle im neuen Session-Modal nicht mehr sauber auswählbar“), Hub-Log, Journal der Evo-Brücke, av-zugang check"
---

# BUG-0505 — Der Grund eines gescheiterten Evo-Starts geht im Formular verloren oder kommt ohne Ursache an

## Gesehen

Der Evo ist über den Vermittler nicht erreichbar. Im Formular „Neue Session“ (Adapter pi)
laufen am 28.12.2026 zwischen 12:28:14 und 12:28:23 drei Vorwärm-Anfragen: Zwei enden mit
503 (je 1,1 s — ein Modell des Pools, ein ssh-Weg), eine mit 200 (2,3 s — Halogen, der Satz
kommt als Stromzeile). Im Formular stehen für denselben Ausfall zwei Sätze:

- Modell des Pools: „Evo-Brücke oder Modell nicht verfügbar“,
- Halogen: „über den Vermittler nicht erreichbar (Zugänge evo, evo-securesight und evo-qwen
  sowie den Pool-Dienst auf dem Evo prüfen).“

Keiner nennt die Ursache. Die Zeile der Brücke im Journal lautet für jeden Versuch nur
`evo-bridge fehler`, ohne Text; was ssh meldete, steht lose davor. Die beiden Sätze sind im
E2E-Hub gegen die laufende Brücke nachgestellt (Wegwerf-Spec, Handy 412 × 915).

## Erwartet

Alle Modelle des Evo nennen denselben Grund, und der Satz sagt, was der Vermittler gemeldet
hat — hier, dass ssh den Evo nicht erreicht. Die Zeile der Brücke im Journal trägt
dieselbe Ursache.

## Repro

Voraussetzung: Hub und Brücke laufen, der Evo ist über den Vermittler nicht erreichbar
(`av-zugang check evo` meldet `FAIL`).

1. PWA öffnen, „Neue Session“ wählen, Adapter pi.
2. Unter Modell `av-evo/gemma-4-12b` wählen.
3. `av-evo/halogen-qwen3.8-flash-next-uncensored-iq4xs` wählen.

**Ergebnis nach Schritt 2:** rote Zeile „Evo-Brücke oder Modell nicht verfügbar“.
**Nach Schritt 3:** der Weg-Satz der Brücke.

Ohne PWA: `POST /v1/warm` der Brücke (`http://127.0.0.1:18340`) antwortet für Gemma 502 mit
`{"error":{"message":"Evo: über den Vermittler nicht erreichbar (…)"}}`; `POST /api/inference/evo`
des Hubs macht daraus 503 `{"error":"Evo-Brücke oder Modell nicht verfügbar"}`.

**Häufigkeit:** immer, solange der Weg zum Evo nicht trägt; beobachtet am 28.12.2026 ab 10:25 Uhr.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | Tailscale (Handy), Hub auf dem Arbeitsrechner |
| Commit | `a2d1c36ac` |
| Node-Version | 26.13.1 |
| Adapter | pi |
| Repro-Weg | PWA, Hub-Log, Journal der Brücke |

## Logs

Hub-Log, 28.12.2026 (Ortszeit), Handy:

```text
12:27:56 GET  /api/adapters/claude/models      200
12:28:01 GET  /api/adapters/pi/models          200
12:28:14 POST /api/inference/evo               503  1182 ms
12:28:17 POST /api/inference/evo               503  1134 ms
12:28:23 POST /api/inference/evo               200  2323 ms
```

Journal der Brücke (`journalctl --user -u ancientvoid-evo`):

```text
2026-12-28T10:25:28+01:00 ssh: Timeout, server <evo> not responding.
2026-12-28T12:28:14+01:00 ssh: connect to host <evo> port 22: No route to host
2026-12-28T12:28:14+01:00 evo-bridge fehler
2026-12-28T12:28:25+01:00 ssh: connect to host <evo> port 22: No route to host
2026-12-28T12:28:25+01:00 evo-bridge fehler
```

`av-zugang check`:

```text
FAIL  ssh   evo              ssh: connect to host <evo> port 22: No route to host
FAIL  ssh   evo-securesight  ssh: connect to host <evo> port 22: No route to host
FAIL  http  evo-qwen         target not reachable (ETIMEDOUT)
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `apps/hub/test/features/inference/routes.test.ts` | rot ohne Fix (503 mit dem Satz des Hubs statt dem der Brücke) |
| Unit | `scripts/evo/bridge.test.mjs` | rot ohne Fix (Satz ohne die Zeile des Vermittlers) |

## Eingrenzung

- `apps/hub/src/features/inference/presentation/inference.routes.ts` (`POST /api/inference/evo`):
  Jede Antwort der Brücke, die kein NDJSON-Strom ist, wird zu „Evo-Brücke oder Modell nicht
  verfügbar“ — auch 502 (der Weg steht nicht) und 507 (die Brücke lehnt vor dem ersten Strom
  ab, etwa „antwortet noch in einer anderen Session“).
- `scripts/evo/bridge.mjs` (`stream()`): Die Fehlerausgabe des Vermittlers war vererbt und
  ungelesen; `head()` warf einen Fehler ohne Text, und der Weg-Satz war eine feste Ratehilfe.

## Behebung

- Der Hub reicht den Satz der Brücke durch (JSON `{ error: { message } }` ab „Evo: “) und
  behält seinen eigenen nur, wenn die Brücke nicht antwortet oder keinen solchen Satz nennt.
- Die Brücke liest die Fehlerausgabe, schreibt die letzte Zeile als Grund in ihre Journalzeile
  und hängt sie an den Weg-Satz — für den Chat (502) und fürs Vorwärmen (Stromzeile `error`).

Nicht Teil dieser Akte: warum der Weg stand. Das Mesh-Netz führte den Evo als „Idle“ ohne
Handshake seit 10:24 Uhr, während der Rechner im Netz und im zweiten Mesh antwortete — Betrieb,
kein Code.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix`
