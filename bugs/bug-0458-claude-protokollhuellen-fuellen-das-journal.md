---
id: BUG-0458
slug: claude-protokollhuellen-fuellen-das-journal
status: done
severity: S3
area: adapter-claude
instance: dev
commit: "62595b931"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1722"
epic: ""
created: 2026-12-23
reporter: "Nutzerrückmeldung und Auswertung des Hub-Logs, 23.12.2026"
---

# BUG-0458 — Bekannte Protokollhüllen von Claude landen als Meldungen im Journal

## Gesehen

Jede Stream-Hülle ohne eigenen Inhalt (`message_start`, `input_json_delta`, `signature_delta` …) erzeugt ein `system`-Ereignis „unbekannt“.

## Erwartet

Bekannte Hüllen ohne Inhalt erzeugen kein Ereignis. Unbekannte bleiben sichtbar und nennen ihre Form (AGENTS.md Regel 6).

## Repro

1. Claude-Session mit Teilnachrichten starten.
2. Einen Zug mit Werkzeugaufruf laufen lassen.
3. `events.jsonl` nach `stream_event` durchsuchen.

**Ergebnis:** viele Meldungen ohne Aussage; sie vergrößern das Journal und verdecken echte Formatänderungen.

**Häufigkeit:** immer

## Logs

```text
gemessene Hüllen: Claude CLI 2.1.353, siehe Test-Tabelle
```

## Tests

`packages/adapters/claude/test/stream-frames.test.ts` — ohne die Änderung rot.

## Eingrenzung

`packages/adapters/claude/src/normalize.ts`

## Behebung

Bekannte Hüllen stehen namentlich in `stream-envelope.ts`; alles andere wird mit `event` und `part` gemeldet.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue oder PR in `forge:`
