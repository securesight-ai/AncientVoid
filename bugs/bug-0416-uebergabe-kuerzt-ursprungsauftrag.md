---
id: BUG-0416
slug: uebergabe-kuerzt-ursprungsauftrag
status: done
severity: S2
area: server
instance: dev
commit: "ef28a42ec"
forge: ""
epic: "EPIC-P113"
created: 2026-12-17
reporter: "Nutzer (Übernahme der Session 2193cd70)"
---

# BUG-0416 — Übergabe und Wiederaufnahme verlieren den vollständigen Ursprungsauftrag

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

## Vorschlag (ursprünglich)

- Beim Anlegen hält der Hub die Blob-Referenz des ersten `session.prompt`-Ereignisses am Session-Record
  (`originPromptRef`, nur Verweis, keine Kopie), geerbt über `handoverFrom` bis zur Wurzel.
- Leseweg `GET /api/sessions/:id/origin-prompt` (Redaktion wie `originFromPrompt`, Token-Rechte wie die Session).
- Der Handover-Text nennt statt des gekürzten Auftrags Quell-Session und diesen Leseweg.
- Tests: Prompt über 1000 Zeichen, zweifache Übergabe, Wiederaufnahme; schlägt ohne Fix fehl.

Berührt Vertrag (`packages/contracts`), DB-Schema (Fixture `db-schema.sql`) und Route-Inventar; eigener PR.

## Umsetzung

Schlanker als vorgeschlagen, ohne Schema-, Vertrags- oder Routenänderung: `SessionHandover.originOf` folgt
`handoverFrom` (mit Kreisschutz) bis zur Wurzel, liest deren ersten Prompt (auch den ausgelagerten, über den
Blob) und `buildHandoverPrompt` nimmt diesen statt des Übergabetexts als „Ursprünglichen Auftrag“. Der Text nennt
`Ursprungs-Session` und `Voller Auftrag: GET /api/sessions/<Wurzel>/blobs/<hash>` (vorhandene Route). Dabei fiel
auf: ausgelagerte Prompt-Ereignisse tragen kein `payload.kind`, der Auftrag fehlte im Übergabetext bisher ganz
(„nicht im Verlauf“) — `isPromptEvent` erkennt sie am `preview`. Die Verweiszeilen kommen nach `redactSecrets`,
weil das 64-stellige Hex des Hashs sonst als Schlüssel geschwärzt würde.

Tests: `apps/hub/test/features/sessions/handover-origin.test.ts` (14 KB Auftrag, Kettenübergabe über zwei Stufen,
Kreis). Nicht umgesetzt: ein eigener `origin-prompt`-Endpunkt und ein Feld am Record; die vorhandene Blob-Route
genügt, solange der Auftrag im Event-Log der Wurzel liegt.
