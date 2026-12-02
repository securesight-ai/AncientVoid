---
id: BUG-0338
slug: dark-lauf-menschen-gates
status: done
severity: S2
area: loops
instance: live
commit: "c7071c44"
forge: "https://github.com/securesight-ai/AncientVoid/issues/670"
epic: EPIC-P96
created: 2026-12-02
reporter: Nutzer + Agent (Dark-Lauf ebf420c5)
---

# BUG-0338 — Dark-Lauf blockiert an Menschen-Gates und verbrennt Reparatur-Züge

## Gesehen

`ralph-hub` dark auf EPIC-P96: Agent erledigt T96.0, setzt dann `status:
blocked` („wartet auf ausdrückliches menschliches Go“, Epic §8). Der Loop
beauftragt REPAIR-1…3 mit demselben Grund, bis das Reparatur-Budget leer ist,
und hält an — ohne Fortschritt.

## Erwartet

1. Der Start eines Dark-Laufs *ist* das menschliche Go: Startcheckliste und
   Statuszeile werden vom Connector gesetzt; der Agent blockiert nicht wegen Go.
2. Derselbe begründete Block wird höchstens einmal nachgearbeitet; der zweite
   identische Block hält sofort (kein REPAIR-Karussell).

## Repro

1. Dark-Lauf `ralph-hub` auf Epic mit unchecked „Menschliches Go …“ und Status
   „Umsetzung braucht ausdrückliches Go“.
2. Agent setzt nach Intake `blocked` mit Go-Begründung.

**Ergebnis:** Drei Reparatur-Züge, dann Halt am Gate verify.

**Häufigkeit:** immer, solange das Epic ein Menschen-Go verlangt.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (`127.0.0.1:7373`) |
| Commit | `91bf0be1` → Dark-Lauf `ebf420c5` |
| Adapter | `loop:ralph-hub` dark / cursor |
| Repro-Weg | Live-Lauf + Unit |

## Logs

State-Notes: „Dark-Lauf allein ersetzt das Go nicht“; REPAIR-1…3 „kein Fehlalarm“.

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `ralph-hub.targets.test.ts` confirmHumanGo / sameBlockReason | neu |
| Integration | `ralph-hub.dark-autonomy.test.ts` „derselbe Agent-Block…“ | neu; mit maxRepairs=3 nur 1 Repair |

## Eingrenzung

- `packages/loops/ralph-hub/src/plan.ts` — Go im Epic setzen
- `packages/loops/ralph-hub/src/dark.ts` `repair` — gleicher Block → kein Retry
- `packages/loops/ralph-hub/src/index.ts` — Prompt-Regel + `branchReady`

## Abschluss

Fix gemergt über PR #671 (Commit `c7071c44`) — Akte und Issue damit deckungsgleich
(Triage des Drift-Audits #587, EPIC-P94 T94.5; Gates des Fix-PRs grün).

## Handoff

- [x] Datei im Index `README.md`
- [ ] GitHub-Issue angelegt
- [x] `bugfix`
