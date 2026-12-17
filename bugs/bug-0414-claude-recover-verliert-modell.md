---
id: BUG-0414
slug: claude-recover-verliert-modell
status: open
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
Der Adapter liest `ctx.model` nirgends (Modellquelle ist allein `meta.model`: `index.ts:128`, `:171`, `:200`); der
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
- [ ] `bugfix` oder offen lassen

## Lösungsskizze

`recover()` setzt `model: ctx.model ?? undefined` im `meta`; ein Fall in `adapter-lifecycle.test.ts`
hält es fest. Der ACP-Adapter liest `ctx.model` bereits beim Aufwecken (`packages/adapters/acp/src/sessions.ts:194-195`).
