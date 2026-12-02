---
id: BUG-0340
slug: loop-notify-immer-eskalation
status: done
severity: S3
area: core
instance: dev
commit: "243e9726"
forge: "https://github.com/securesight-ai/AncientVoid/issues/676"
epic: EPIC-P19
created: 2026-12-02
reporter: Nutzer + Agent (Review PR #674)
---

# BUG-0340 — `loop.notify` erscheint immer als „Loop eskaliert (Stufe N)", auch bei gemergtem Lauf; bei blockiertem Dark-Lauf doppelt

## Gesehen

- Sauber gemergter Dark-Lauf: `[warning] alpha · Loop eskaliert (Stufe 1) —
  Dark-Lauf gemergt`.
- Blockierter Dark-Lauf: `[warning] alpha · Loop wartet auf dich — Gate ci:
  CI rot: verify …` **und** `[warning] alpha · Loop eskaliert (Stufe 2) —
  Dark-Lauf blockiert am Gate ci: CI rot: verify` für dasselbe Ereignis.

Der Nutzer wünscht sich eine bessere Beschreibung: was ist fertig, was fehlt,
wo ist der PR.

## Erwartet

Das Ergebnis nach Status: gemergt/shadowed = Erfolg „Loop fertig", am
Menschen-Gate oder angehalten = „Loop wartet auf dich" (einmal), sonst
„Loop gestoppt". Der Name ist das Ziel des Laufs (Epic, Aufgabe, Bug), nicht
der Projektordner; Grund und PR-Link stehen dabei. Echte Eskalationen
(`securesight-factory`: Stufe oder „factory") behalten ihr Wort.

## Repro

Am Test-Hub (`e2e/specs/ralph-hub.spec.ts`, `mobile`): „Mensch startet dark …"
und „rotes CI …" fahren, danach `GET /api/notifications`.

**Ergebnis (vor dem Fix):** siehe „Gesehen".

**Häufigkeit:** immer.

## Ursache

`case "loop.notify"` in `notificationFor()` ignoriert `status`; `level` fließt
nur in den Titel. `dark.ts` `report()` setzt bei allem außer gemergt/shadowed
 zusätzlich `loop.hold` — zwei Meldungen für einen Halt.

## Logs

```
PROBE DARK-MERGED: loop.notify=1 loop.hold=0
PROBE   [warning] alpha · Loop eskaliert (Stufe 1) — Dark-Lauf gemergt (kind=loop.notify)
PROBE DARK-REPAIRED: loop.notify=2 loop.hold=1
PROBE   [warning] alpha · Loop wartet auf dich — Gate ci: CI rot: verify — „Weiter“ nimmt den Lauf wieder auf, „Übergeben“ reicht ihn weiter (kind=loop.hold)
PROBE   [warning] alpha · Loop eskaliert (Stufe 2) — Dark-Lauf blockiert am Gate ci: CI rot: verify (kind=loop.notify)
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `notifications.test.ts` — Dark gemergt → `notification.loop_done`; blocked/failed/budget_exhausted (dark) → `null`; `wartend` → `loop_hold`; Stufe 3 → weiter `loop_escalated` | neu; vorher „eskaliert" |
| Integration | `e2e/specs/ralph-hub.spec.ts` — `feedFor()`: genau ein `loop.notify` (Erfolg), genau ein `loop.hold` | neu; vorher 2 + 1 |

## Abschluss

Fix gemergt über PR #677 (Commit `9eaaf181`) — Akte und Issue damit deckungsgleich
(Triage des Drift-Audits #587, EPIC-P94 T94.5; Gates des Fix-PRs grün).
