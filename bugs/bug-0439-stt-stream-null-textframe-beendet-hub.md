---
id: BUG-0439
slug: stt-stream-null-textframe-beendet-hub
status: done
severity: S2
area: hub
instance: dev
commit: "5630668a5"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1634"
epic: ""
created: 2026-12-21
reporter: "Agent, 21.12.2026 (Review von PR #1621, EPIC-P112 T112.144)"
---

# BUG-0439 — Ein `null`-Textframe auf dem STT-Stream beendet den Hub-Prozess

## Gesehen

Sendet ein Diktat auf dem Socket `/api/stt/stream` den Textframe `null`, endet der
Hub-Prozess mit Exit 1. Dasselbe geschieht, wenn die lokale Erkennung (Upstream)
`null` sendet. Der Socket schließt mit 1006; alle Verbindungen gehen damit verloren.

## Erwartet

Das Diktat scheitert am Socket — `error`-Event, Close 1011 „local STT stream
failed" — wie bei jedem anderen ungültigen Frame. Der Hub läuft weiter.

## Repro

Voraussetzung: Hub mit `stt.streaming` und Gerätetoken einer Person. Wegwerf-Skript
(nicht im Repo): ein Hub im Kindprozess, als Erkennung eine WebSocket-Attrappe.

1. Ticket holen: `POST /api/stt/stream-ticket` → 201.
2. Socket `GET /api/stt/stream?ticket=…` öffnen. Die Attrappe antwortet auf
   `session.update` mit `session.updated`, der Hub meldet `ready`.
3. Vom Diktat den Textframe `null` senden.
4. Gegenprobe in einem neuen Diktat: den Textframe `{kaputt` senden.

**Ergebnis nach Schritt 3:** Socket `code=1006`, Kindprozess `code=1`.

```text
  apps/hub/src/features/voice/presentation/stt-stream.ts:181
  TypeError: Cannot read properties of null (reading 'type')
```

**Zweite Richtung** — die Attrappe sendet statt `session.updated` den Textframe
`null`, das Diktat sendet nichts: `stt-stream.ts:130`, gleiche Ausnahme, Kindprozess
`code=1`.

**Ergebnis nach Schritt 4 (Kontrolle):** Socket `code=1011
reason="local STT stream failed"`, der Hub lebt noch nach 8 s.

**Häufigkeit:** immer

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (`127.0.0.1`, Port 0) |
| Commit | `5630668a5` |
| Node-Version | v26.13.1 |
| Adapter | keiner (keine Session beteiligt) |
| Repro-Weg | Socket-Client gegen den Hub |

## Logs

Ausnahme auf stderr des Hub-Prozesses, unmittelbar nach Schritt 3 — siehe den
Auszug oben. Keine weitere Meldung, kein geordneter Stopp.

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Integration | `apps/hub/test/modules/voice/stt-routes.test.ts` | Fall „ein `null`-Textframe scheitert am Socket … (BUG-0439)" rot: `TypeError: Cannot read properties of null (reading 'type')`, `stt-stream.ts:181` |

## Ursache

`apps/hub/src/features/voice/presentation/stt-stream.ts`: `JSON.parse` wirft für
den Text `null` nicht, es liefert `null`. Der Zugriff auf `.type` direkt danach
(`:130` für die Antwort der Erkennung, `:181` für das Diktat) wirft — im
`message`-Listener des Sockets, außerhalb des `try` um das Parsen. Die Ausnahme ist
unbehandelt und beendet den Prozess. Ein kaputtes JSON lief denselben Weg durch den
`catch`; nur der Wert `null` fiel durch.

`parseFrame` im Terminal hatte die Prüfung schon
(`features/terminal/presentation/terminal.routes.ts:41`: `!parsed || typeof parsed !== "object"`),
der STT-Stream nicht. Die übrigen Socket-Leser sind unberührt: das Sitzungs-WS
prüft mit einem Schema, Fleet-Proxy und Team-Listener parsen kein JSON.

## Fix

Beide Leser prüfen nach dem Parsen `=== null` und melden es über `fail(...)` als
ungültige Nachricht des Diktats beziehungsweise ungültige Antwort der Erkennung:
`error`-Event, Close 1011, Aufräumen wie bei jedem anderen Fehler am Socket.

**Behoben mit PR #1635.** Test oben ist mit dem Fix grün; das Wegwerf-Skript zeigt
nach dem Fix in beiden Richtungen Close 1011 und einen lebenden Hub.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix`
