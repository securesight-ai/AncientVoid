---
id: BUG-0414
slug: claude-recover-verliert-modell
status: done
severity: S2
area: adapter-claude
instance: dev
commit: "31172f3ab"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1374"
epic: "EPIC-P117"
created: 2026-12-17
reporter: "Gegenprüfung ADR-0155 (Agent)"
---

# BUG-0414 — Claude-Adapter: nach Hub-Neustart läuft der nächste Zug ohne das gewählte Modell

## Gesehen

Nach einem Hub-Neustart, bei dem kein laufender Claude-Prozess übernommen werden kann, startet der
nächste Prompt die native Session mit `--resume <id>` — **ohne `--model`**. Das gewählte Modell geht
verloren, der Zug läuft auf dem Standardmodell der CLI. `record.model` steht weiterhin auf dem
gewählten Modell; die Oberfläche zeigt es.

## Erwartet

`recover()` übernimmt das Modell der Session aus `ctx.model` (Vertrag: „Lets an adapter that restarts
its agent … keep the session's model instead of its default"), und jeder folgende Neustart des
Zugprozesses trägt `--model <gewählt>` — wie vor dem Neustart.

## Repro

Adapter-Test mit Prozess-Stub (`fakeStreamingClaude`), Kontext mit `nativeSessionId` und `model: "opus"`,
`adoptWorker: async () => null`:

1. `adapter.recover("s1", 0, ctx)` → Handle.
2. `adapter.steer(handle, { kind: "prompt", text: "weiter" }, ctx)`.
3. Argv des gespawnten Prozesses ansehen.

**Ergebnis nach Schritt 3:** `[… "--resume", "<id>", …]` ohne `--model`. **Häufigkeit:** immer.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (Adapter-Test, Prozess-Stub) |
| Commit | `31172f3ab` |
| Node-Version | 26 |
| Adapter | claude |
| Repro-Weg | Test |

## Logs

```text
REPRO argv: ["--resume","d154ee1b-0000-4000-8000-000000000001"]
AssertionError: expected [ 'claude', '-p', …(8) ] to include '--model'
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Adapter | `packages/adapters/claude/test/adapter-lifecycle.test.ts` — neuer Fall „recover trägt das gewählte Modell in den nächsten Neustart" | rot (ohne `--model`) |

## Eingrenzung

`packages/adapters/claude/src/index.ts:229-237` — `recover()` baut `meta` nur mit `resumeSessionId`.
Der Adapter liest `ctx.model` nirgends (Modellquelle ist allein `meta.model`: `index.ts:171`, `:200`, `:206`); der
Neustartpfad `index.ts:168-176` ruft `buildArgs(meta?.resumeSessionId, undefined, meta?.model, …)` mit
`meta.model === undefined`. Der Vertrag dokumentiert `AdapterContext.model` in
`packages/contracts/src/harness/adapter.ts:301-303`. Der Kommentar in
`packages/adapters/claude/test/adapter-lifecycle.test.ts:36-37` beschreibt die Folge bereits für den
Fall ohne Neustart: „Dropping it let a resumed turn fall back to the CLI default".

Bezug: Voraussetzung für die Einmalwahl über den Neustart-Pfad in
[ADR-0155](../docs/adr/0155-modellwahl-pro-nachricht-zweitmeinung-und-fuehrungswechsel.md) (EPIC-P117).

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (URL in `forge:`)
- [x] `bugfix`

## Lösungsskizze

`recover()` setzt `model: ctx.model ?? undefined` im `meta`; ein Fall in `adapter-lifecycle.test.ts`
hält es fest. Der ACP-Adapter liest `ctx.model` bereits beim Aufwecken (`packages/adapters/acp/src/sessions.ts:194-195`).

## Fix (17.12.2026)

Ursache: `packages/adapters/claude/src/index.ts:233` (Stand vor dem Fix) — `recover()` baute `meta` nur mit
`resumeSessionId`; `ctx.model` (Vertrag `AdapterContext.model`, ADR-0061) las der Adapter nirgends. Modellquelle
ist allein `meta.model`; der Neustartpfad (`index.ts:171`) rief `buildArgs(…, meta?.model, …)` mit `undefined`.

Änderung: `recover()` setzt `model: ctx.model ?? undefined` im `meta` — sonst nichts. Beide Zweige tragen es:
der übernommene Prozess (sein späterer Neustart nach Exit) und der Neustart mit dem nächsten Prompt. Ohne
gewähltes Modell (`ctx.model` `null` oder fehlt) bleibt der Neustart ohne `--model` wie bisher. Die Hub-Seite
brauchte keine Änderung: `createDefaultAdapterContext` liefert `model` auch im recover-Kontext
(`apps/hub/src/features/sessions/application/adapter-context.ts:175-177`, aufgerufen aus
`session-recover-one.ts:221-225`).

Test: Block „BUG-0414: recover() und das Modell der Session (ADR-0061)" in
`packages/adapters/claude/test/adapter-lifecycle.test.ts`, vier Fälle.

```text
npx vitest run packages/adapters/claude/test/adapter-lifecycle.test.ts   (ohne Fix)
  × recover trägt das gewählte Modell in den nächsten Neustart
    AssertionError: expected [ 'claude', '-p', …(8) ] to include '--model'
  × ein übernommener Prozess, der später endet, startet ebenfalls mit dem Modell neu
    AssertionError: expected 'claude' to be 'opus'
  Tests  2 failed | 20 passed (22)

Argv ohne Fix (ctx.model = "opus"):
  ["claude","-p","--input-format","stream-json","--output-format","stream-json","--verbose",
   "--include-partial-messages","--resume","d154ee1b-0000-4000-8000-000000000001"]
Argv mit Fix:
  …,"--resume","d154ee1b-0000-4000-8000-000000000001","--model","opus"]
ctx.model null oder fehlt: unverändert, ohne --model.

npx vitest run packages/adapters/claude/test/adapter-lifecycle.test.ts   (mit Fix)   22 passed
npx vitest run packages/adapters/claude/test                             (mit Fix)   6 Dateien, 90 passed
```

Gates: `npm run lint`, `npm run typecheck`, `npm run check:knip`, `npm run check:arch`, `npm run check:di`,
`npm run check:max-lines` grün.

Zusatz am echten Hub (Wegwerf-Spec, nicht Teil des Repos — kein geprüfter E2E-Fall in `e2e/specs/`):
Claude-Session mit `model: "opus"`, erster Zug bis `idle`, `hub.restart("SIGKILL")`, Prompt „Nach dem Neustart".
Die Attrappe `e2e/support/bin/claude` meldet das wirksame `--model` in `system/init` und in der Antwort.

```text
npx playwright test e2e/specs/<wegwerf>.spec.ts --project=mobile   (Adapter-Stand main ba852b808)
  init-Modelle=["opus","claude-sonnet-5"]
  Antworten=["Antwort auf: Vor dem Neustart · Claude opus",
             "Antwort auf: Nach dem Neustart · Claude claude-sonnet-5"]
  ✘ expect(inits[1]).toBe("opus") — Expected: "opus", Received: "claude-sonnet-5"      1 failed
npx playwright test e2e/specs/<wegwerf>.spec.ts --project=mobile   (mit Fix)
  init-Modelle=["opus","opus"]
  Antworten=["Antwort auf: Vor dem Neustart · Claude opus", "Antwort auf: Nach dem Neustart · Claude opus"]
  ✓ 1 passed (3.9s)
```

PR: [#1393](https://github.com/securesight-ai/AncientVoid/pull/1393)
