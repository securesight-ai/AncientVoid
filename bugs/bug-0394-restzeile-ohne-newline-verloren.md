---
id: BUG-0394
slug: restzeile-ohne-newline-verloren
status: done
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

## Fix (16.12.2026)

- Ursache: `packages/adapters/claude/src/runtime.ts:139` (`buffer = lines.pop() ?? ""`)
  behält den Rest nach dem letzten `\n` im Puffer; `proc.onExit` (vor dem Fix
  `:232-233`) schloss nur `live` und die offenen Control-Requests und wertete den
  Puffer nie aus — eine vollständige letzte Zeile ohne `\n` verschwand lautlos.
- Änderung: die Zeilen-Auswertung heißt jetzt `onStdout(chunk)`; `onExit` lässt den
  Puffer vor dem Abbau (`live.close`, Pending-Requests, TTY-idle) einmal durch
  dieselbe Auswertung laufen (`if (buffer) onStdout("\n")`, `runtime.ts:237`). Ein
  abgebrochener Rest fällt damit wie jede andere Nicht-JSON-Zeile auf
  (`claude: non-JSON stdout line`); Pipe- und TTY-Prozess teilen denselben Puffer.
- Test: `packages/adapters/claude/test/adapter-streaming.test.ts`, drei Fälle
  „BUG-0394“ (result ohne Newline beendet den Zug; abgebrochene Restzeile meldet
  non-JSON; TTY-Pfad liefert die Events). Rot ohne Fix:
  `expected [ 'working' ] to deeply equal [ 'working', 'idle' ]` (3 failed,
  15 passed); grün mit Fix: 18/18.
- Gates: `npx vitest run packages/adapters/claude/test` 86/86; `npm run lint`,
  `npm run typecheck` grün.
- Grenze: nicht mit der echten CLI geprüft. Am tmux-Runner kommt eine letzte Zeile
  ohne `\n` gar nicht bis zum Adapter: der Wrapper schreibt
  `echo "__ANCIENTVOID_EXIT__$?"` ohne führenden Newline, der Marker klebt dann in
  derselben Logzeile und der Tailer verwirft Zeilen mit Marker
  (`packages/workers/src/tmux.ts:117`, `:250`; Shell-Verhalten gemessen, tmux-Pfad
  nicht gefahren) — eigener Defekt im Runner, nicht Teil dieses Fixes.
- PR: [#1328](https://github.com/securesight-ai/AncientVoid/pull/1328) — Commit `4835688`
  (^ B adapter-claude: Restzeile ohne Newline beim Prozessende auswerten (BUG-0394)).
