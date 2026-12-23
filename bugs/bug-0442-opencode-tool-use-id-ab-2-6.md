---
id: BUG-0442
slug: opencode-tool-use-id-ab-2-6
status: done
severity: S3
area: adapter-opencode
instance: dev
commit: "62595b931"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1699"
epic: "EPIC-P117"
created: 2026-12-23
reporter: "Vorbereitung des Messvergleichs T117.17 (Agent)"
---

# BUG-0442 — adapter-opencode: Werkzeug-Aufrufe von OpenCode 2.6.6 fehlen im Journal (Werkzeug-ID steht in `part.id`)

## Gesehen

Eine Session über den nativen OpenCode-Adapter (`@ancientvoid/adapter-opencode`) mit OpenCode
2.6.6 arbeitet richtig und beendet den Zug, aber im Sitzungsjournal steht für jeden
Werkzeug-Aufruf nur die Systemzeile „opencode: tool_use line missing expected fields“ statt der
Ereignisse `tool_use` und `tool_result`. Die Zug-Metrik zählt null Werkzeug-Aufrufe, die PWA
zeigt keine Arbeitsschritte.

## Erwartet

Jeder Werkzeug-Aufruf erscheint als `tool_use` mit der Werkzeug-ID des Aufrufs und, sobald er
beendet ist, als `tool_result` mit derselben ID — wie bei den Aufzeichnungen von OpenCode
1.18.29 (`test/fixtures/trivial-read.jsonl`).

## Repro

Voraussetzung: ein Hub mit dem Adapter `opencode` (`@ancientvoid/adapter-opencode`), OpenCode
2.6.6 im Pfad, ein Modell aus dem Katalog. Repro-Weg: Mess-Hub über die Hub-API
(`scripts/eval/mode-series.mjs smoke`), dazu ein direkter Mitschnitt von
`opencode run --format json`. Nicht über die PWA geklickt.

1. Session anlegen: `POST /api/sessions` mit `adapter: "opencode"`, einem Modell und dem Prompt
   „Lege in diesem Ordner die Datei rauchzeichen.txt mit dem Inhalt ok an. Mehr nicht.“
2. Das Modell legt die Datei an und beendet den Zug (die Datei liegt mit `ok`).
3. `GET /api/sessions/:id/events` lesen.

**Ergebnis nach Schritt 3:** ein `system`-Ereignis „opencode: tool_use line missing expected
fields“ je Werkzeug-Aufruf, kein `tool_use`, kein `tool_result`.

**Häufigkeit:** immer (OpenCode 2.6.6, vier Modelle: glm-5.3-flash, glm-5.4, deepseek-v4.1-flash,
Halogen lokal)

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | Mess-Hub, Loopback (`scripts/messlauf-hub.mjs`) |
| Commit | `62595b931` |
| Node-Version | 26.13.1 |
| Adapter | opencode (nativ, `opencode run --format json --auto`) |
| OpenCode | 2.6.6 |
| Repro-Weg | Hub-API des Mess-Hubs, direkter Mitschnitt |

## Logs

Journal der Session, Zeitstempel des ersten Werkzeug-Aufrufs:

```text
2026-12-23T11:35:57.843Z system "opencode: tool_use line missing expected fields"
  payload.raw: {"type":"tool_use","timestamp":1798025757789,"sessionID":"ses_…",
  "part":{"partID":"prt_…","sessionID":"ses_…","messageID":"msg_…","type":"tool",
  "id":"call_b81f581bf1484b9988b8a472","tool":"write","sta…
```

Direkter Mitschnitt (`opencode run … --format json --auto`), Werkzeug-Zeile gekürzt:

```text
{"type":"tool_use","timestamp":1798026012103,"sessionID":"ses_…","part":{"partID":"prt_…","sessionID":"ses_…","messageID":"msg_…","type":"tool","id":"call_d1821d60ff2141198b786d31","tool":"write","state":{"status":"completed","input":{…},"output":"Created file successfully: …","time":{"start":1798026011901,"end":1798026012103}}}}
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `npx vitest run packages/adapters/opencode/test/normalize.test.ts` | neuer Fall „maps a real 2.6.6 write to tool_use and tool_result under the same call id“ rot: 1 `tool_use` erwartet, 0 erhalten |
| Contract (`adapter-testkit`) | `checkFixture` über `test/fixtures/tool-use-2-6-6.jsonl` | Ereignisse schemagültig, Werkzeug fehlt |

## Eingrenzung

`packages/adapters/opencode/src/normalize.ts`, Fall `tool_use`: der Adapter verlangt
`part.callID`. OpenCode bis 2.4 nannte die Werkzeug-ID `callID` und den Abschnitt `id`
(`prt_…`); ab 2.6 fehlt `callID`, die Werkzeug-ID steht in `id` (`call_…`), der Abschnitt in
`partID`. Nebenbeobachtung, nicht Teil dieses Bugs: OpenCode 2.6.6 meldet zusätzlich einen
Ereignistyp `retry`, den der Adapter sichtbar als „unhandled event type“ führt.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] Fix mit dem PR dieser Akte: `callIdOf(part)` nimmt `callID`, sonst `id` mit Präfix `call_`
