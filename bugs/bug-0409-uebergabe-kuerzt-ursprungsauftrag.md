---
id: BUG-0409
slug: uebergabe-kuerzt-ursprungsauftrag
status: open
severity: S2
area: server
instance: dev
commit: "ef28a42ec"
forge: ""
epic: "EPIC-P113"
created: 2026-12-17
reporter: "Nutzer (Übernahme der Session 2193cd70)"
---

# BUG-0409 — Übergabe und Wiederaufnahme verlieren den vollständigen Ursprungsauftrag

## Gesehen

Beim Übernehmen der geparkten Session `2193cd70` ließ sich der Ausgangsprompt (14,6 KB) nur im Event-Log
finden (`data/sessions/<id>/events.jsonl`, Ereignis 2, Blob). Die Metadaten tragen nur `originIntent`, auf
240 Zeichen gekürzt (`originFromPrompt`, `apps/hub/src/features/sessions/domain/session-state.ts`).

## Ursache

1. `buildHandoverPrompt` (`domain/handover.ts`) kürzt „Ursprünglicher Auftrag“ auf 1000 Zeichen.
2. Bei der Übergabe ist dieser Text der erste Prompt der Zielsession (`prompts[0]`). Eine zweite Übergabe
   kürzt also den schon gekürzten Text; `handoverFrom` wird nicht zum Ursprung zurückverfolgt.
3. `sessionOrigin` liefert nur die Kurzform.

## Erwartet

Der volle Ursprungsauftrag ist je Session aus den Metadaten erreichbar und überlebt Übergabe, Wiederaufnahme
und Kettenübergaben, ohne im Handover-Text (K5: 3500 Zeichen) zu stehen.

## Vorschlag

- Beim Anlegen hält der Hub die Blob-Referenz des ersten `session.prompt`-Ereignisses am Session-Record
  (`originPromptRef`, nur Verweis, keine Kopie), geerbt über `handoverFrom` bis zur Wurzel.
- Leseweg `GET /api/sessions/:id/origin-prompt` (Redaktion wie `originFromPrompt`, Token-Rechte wie die Session).
- Der Handover-Text nennt statt des gekürzten Auftrags Quell-Session und diesen Leseweg.
- Tests: Prompt über 1000 Zeichen, zweifache Übergabe, Wiederaufnahme; schlägt ohne Fix fehl.

Berührt Vertrag (`packages/contracts`), DB-Schema (Fixture `db-schema.sql`) und Route-Inventar; eigener PR.
