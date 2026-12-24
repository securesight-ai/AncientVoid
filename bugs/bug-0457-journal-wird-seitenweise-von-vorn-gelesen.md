---
id: BUG-0457
slug: journal-wird-seitenweise-von-vorn-gelesen
status: done
severity: S2
area: server
instance: dev
commit: "62595b931"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1721"
epic: ""
created: 2026-12-23
reporter: "Nutzerrückmeldung und Auswertung des Hub-Logs, 23.12.2026"
---

# BUG-0457 — Token-Bilanz und ältere Nachrichten lesen das Journal bei jeder Seite von vorn

## Gesehen

Bei langen Sessions brauchen `/tokens` und das Nachladen älterer Nachrichten umso länger, je größer das Journal ist.

## Erwartet

Die Bilanz liest das Journal einmal und danach nur Neues; das Nachladen springt in die Nähe der gesuchten Stelle.

## Repro

1. Eine Session mit großem Journal öffnen.
2. `/tokens` abrufen, dann ein zweites Mal.
3. Im Chat weit nach oben blättern.

**Ergebnis:** jeder Abruf liest wieder ab Zeile 1, mehrere Abrufe zugleich lesen parallel dasselbe.

**Häufigkeit:** immer

## Logs

```text
Hub-Log, 24 h, 23.12.2026: /tokens p50 5,2 s, max 122 s
Isoliert, gleiche Daten:   Bilanz 1532–1559 ms, danach 201–206 ms, Folgeabruf 40 ms
                           ältere Seite 43–64 ms, danach 2–3 ms (erster Abruf 50 ms)
```

## Tests

`apps/hub/test/features/sessions/journal-reader.test.ts`, `token-totals.routes.test.ts` — ohne die Änderung rot.

## Eingrenzung

`apps/hub/src/features/sessions/infrastructure/eventstore.ts`, `application/session-queries.ts`

## Behebung

Neuer `journal-reader.ts` mit Sprungmarken im Speicher (K7: die Datei bleibt die Wahrheit). Die Bilanz merkt sich ihren Zwischenstand; gleichzeitige Abrufe teilen sich einen Lauf.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue oder PR in `forge:`
