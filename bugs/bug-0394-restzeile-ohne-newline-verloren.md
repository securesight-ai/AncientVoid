---
id: BUG-0394
slug: restzeile-ohne-newline-verloren
status: open
severity: S3
area: adapter-claude
instance: dev
commit: "c26b2962d"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1312"
epic: "EPIC-P113"
created: 2026-12-16
reporter: "Repo-Audit EPIC-P113 (Agent)"
---

# BUG-0394 — Restzeile ohne Zeilenumbruch geht beim Ende des Claude-Prozesses verloren

## Gesehen

Die CLI schreibt eine Assistent-Zeile mit `\n`, danach eine vollständige
`result`-Zeile ohne abschließendes `\n`, und endet mit Exit 0. Die `result`-Zeile
wird nie geparst: kein `idle`, keine zugehörigen Ereignisse; der Zug bleibt auf
`working`.

## Erwartet

Die Restzeile wird beim Prozessende wie eine vollständige Zeile verarbeitet; der
Zug endet.

## Repro

adapter-testkit mit `fakeStreamingClaude`:

1. Adapter mit dem Fake starten.
2. Fake eine Assistent-Zeile mit `\n` schreiben lassen, danach eine `result`-Zeile ohne `\n`, dann Exit 0.
3. Beobachtete Züge und Events ausgeben.

**Ergebnis nach Schritt 3:** `{"turns":["working"],"events":["system","assistant"]}`
— kein `idle`, `result` fehlt.

**Häufigkeit:** immer im Testkit

**Grenze:** Mit der echten CLI nicht geprüft; ob sie die `result`-Zeile ohne
Newline schreibt, ist offen — deshalb S3.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (adapter-testkit, Wegwerf-Test) |
| Commit | `c26b2962d` |
| Node-Version | 26.13.1 |
| Adapter | claude (`fakeStreamingClaude`) |
| Repro-Weg | adapter-testkit |

## Logs

Auszug aus dem Repro-Lauf (Testausgabe):

```text
{"turns":["working"],"events":["system","assistant"]}
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `packages/adapters/claude/test/adapter-streaming.test.ts` | grün; kein Fall „letzte Zeile ohne Newline“ |

Ohne Fix rot müsste: `packages/adapters/claude/test/adapter-streaming.test.ts`
— „result-Zeile ohne Newline vor Exit beendet den Zug“. Verwandt: BUG-0293
(gleiche Familie im ACP-Mapper).

## Eingrenzung

`packages/adapters/claude`, `packages/adapters/claude/src/runtime.ts:139`
(`buffer = lines.pop() ?? ""`); `proc.onExit` (`:232-250`) leert `buffer` nicht.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (URL in `forge:`)
- [ ] `bugfix` oder offen lassen
