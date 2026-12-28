---
id: BUG-0496
slug: acp-antwort-in-stuecken
status: done
severity: S3
area: adapters
instance: dev
commit: "b56abec71"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1912"
epic: ""
created: 2026-12-28
reporter: "Nutzer, 28.12.2026 (Verlauf einer ACP-Session)"
---

# BUG-0496 — Eine Antwort steht im „Verlauf“ einer ACP-Session in Stücken, mitten im Satz getrennt

## Gesehen

Nach BUG-0492 steht ein Gedanke als ein Eintrag im „Verlauf“, die Antwort daneben weiter als zwei bis drei
`assistant`-Einträge, mitten im Satz getrennt. Jedes Stück hat eigene Knöpfe zum Kopieren und Vorlesen.

## Erwartet

Wie bei pi: Die Antwort läuft live mit und steht danach als **ein** Eintrag da.

## Repro

Hub mit einem Agenten über `@ancientvoid/adapter-acp`.

1. Einen Prompt senden, dessen Antwort länger als 1,5 s streamt.
2. Im Chat auf „Verlauf“ stellen.

**Ergebnis nach Schritt 2:** eine Antwort, mehrere `assistant`-Ereignisse.

**Häufigkeit:** immer, wenn die Antwort länger als etwa 1,5 s streamt oder der Strom so lange stockt.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (`127.0.0.1:7373`) |
| Commit | Stand mit BUG-0492 (`3f4236b32`), Quelle auf `main` (`b56abec71`) unverändert |
| Adapter | FreeHand 0.1.4 über `@ancientvoid/adapter-acp`, lokales Modell |
| Repro-Weg | PWA, gezählt in der `events.jsonl` der Session |

## Logs

```text
Dieselbe Session, seit BUG-0492 läuft:
  thinking   7 Gedanken  → 7 Ereignisse
  assistant  6 Antworten → 16 Ereignisse, bis zu 3 je Antwort
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Adapter | `packages/adapters/acp/test/adapter-cancel.test.ts`, „BUG-0033 …“ (verschärft) | rot: keine Live-Frames der Antwort |
| Adapter | ebenda, „BUG-0496: ohne Live-Kanal …“ | grün, hält den bisherigen Weg fest |
| E2E | `e2e/specs/nachricht-aus-abschnitten.spec.ts`, „BUG-0496“ | rot: keine Live-Blase |

## Eingrenzung

`packages/adapters/acp/src/normalize.ts`, `flushInterim`: BUG-0492 ließ nur den Gedanken liegen. Der Takt von 1,5 s
gab Antworttext weiter als Abschnitte hinaus, weil BUG-0471 sie beim Lesen zusammensetzt. Das gilt für „Chat“ und
„Schritte“; der „Verlauf“ zeigt jedes Ereignis einzeln.

## Behebung

Der Mapper speist auch die Antwort in die `LivePump`. Im laufenden Zug bleibt sie liegen und wird ein Ereignis,
sobald ein Gedanke, ein Werkzeug, ein Plan oder das Zugende folgt. Ohne `ctx.stream` bleibt es bei Abschnitten.

**Grenzen.** Meldet ein Agent nach dem Zugende von sich aus etwas (BUG-0293), endet ein Stück weiter nach 1,5 s
Stille: Dort sagt nichts, wann die Nachricht fertig ist. Dafür und für ältere Sessions bleibt das Zusammensetzen aus
BUG-0471. Endet der Hub oder die Session mitten in der Antwort, fehlt der bis dahin geschriebene Teil im Verlauf,
wie bei pi.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix`
