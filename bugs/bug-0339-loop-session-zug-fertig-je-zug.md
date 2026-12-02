---
id: BUG-0339
slug: loop-session-zug-fertig-je-zug
status: done
severity: S3
area: core
instance: dev
commit: "243e9726"
forge: "https://github.com/securesight-ai/AncientVoid/issues/675"
epic: EPIC-P19
created: 2026-12-02
reporter: Nutzer + Agent (Review PR #674)
---

# BUG-0339 — Loop-Session meldet nach jedem Zug „Zug fertig — wartet auf den nächsten Prompt"

## Gesehen

`ralph-hub`-Dark-Lauf mit einer Reparatur und „Weiter": 11 Notifications für
einen Lauf, davon 7 × „Zug fertig". Der Nutzer berichtet vom P96-Lauf „ganz
viele Notifications, weil irgendwelche Sachen neu angestoßen wurden".

## Erwartet

Eine Loop führt ihre Session selbst — ein Zugende wartet auf niemanden. Was
die Person wissen muss, meldet die Loop über `loop.hold` (sie ist nötig),
`loop.notify` (Ergebnis) und `loop.task_done` (Aufgabe erledigt). ADR-0015:
nur was die Aufmerksamkeit der Person braucht, ist eine Notification.

## Repro

Am Test-Hub (`e2e/specs/ralph-hub.spec.ts`, Projekt `mobile`): den Test
„rotes CI → der Lauf repariert …" fahren und danach `GET /api/notifications`
für die Session auslesen.

**Ergebnis (vor dem Fix):** `turn_end=7` → 7 × `[success] alpha · Zug fertig —
loop:ralph-hub wartet auf den nächsten Prompt.`; im sauber gemergten Lauf
ebenso einmal.

**Häufigkeit:** immer.

## Ursache

`notificationFor()` (`packages/core/src/modules/notifications/notifications.ts`)
macht aus jedem sauberen `session.turn_end` eine Meldung, ohne Blick auf den
Adapter. `recordNotifications()` speichert sie (Session-Manager). Jedes
Neu-Anstoßen (Reparatur-`reopen`, „Weiter", Neustart) beendet einen Zug.

## Logs

```
PROBE DARK-REPAIRED: turn_end=7 loop.notify=2 loop.hold=1 loop.repair=1
PROBE   [success] alpha · Zug fertig — loop:ralph-hub wartet auf den nächsten Prompt. (kind=session.turn_end)   × 7
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `packages/core/test/modules/notifications/notifications.test.ts` — `turn_end` mit `loop:ralph-hub` → `null` | neu; vorher „Zug fertig" |
| Integration | `e2e/specs/ralph-hub.spec.ts` — `feedFor()`: kein `session.turn_end` für die Loop-Session | neu |

## Abschluss

Fix gemergt über PR #677 (Commit `9eaaf181`) — Akte und Issue damit deckungsgleich
(Triage des Drift-Audits #587, EPIC-P94 T94.5; Gates des Fix-PRs grün).
