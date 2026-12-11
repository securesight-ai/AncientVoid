---
id: BUG-0377
slug: turn-end-test-liest-vor-dem-ereignis
status: done
severity: S3
area: server
instance: dev
commit: "03ff4e50"
forge: ""
epic: ""
created: 2026-12-11
reporter: "Agent (Nightly-Lauf 48813019986 auf main 03ff4e50)"
---

# BUG-0377 — `interrupted-session.integration.test.ts` liest `session.turn_end`, bevor es geschrieben ist

## Gesehen

Im manuell angestoßenen Nightly (Lauf 48813019986, `vitest-full`) schlug genau ein Test fehl:
`apps/hub/test/features/sessions/interrupted-session.integration.test.ts > ADR-0074 open work
and automatic continuation > keeps working after the main turn until its last background
activity ends` mit `AssertionError: expected [] to have a length of 1 but got +0` (Zeile 146).
5324 Tests bestanden. Lokal ist derselbe Test fünfmal hintereinander grün.

## Ursache (belegt)

`SessionRuntime.endActivity` (`features/sessions/application/session-runtime.ts`) setzt im
Erfolgsfall zuerst `setStatus(session, "idle")` und schreibt danach `session.turn_end`. Der Test
wartete nur auf `status === "idle"` und las sofort die Ereignisse. Unter Last liegt dazwischen
ein Ereignis-Schreibvorgang, den der Test nicht abwartet. Die Reihenfolge im Code ist gewollt;
der Test nahm einen Zusammenhang an, den es nicht gibt.

## Fix

Der Test wartet auf das Ereignis `session.turn_end`, nicht auf den Status. Keine Frist
verlängert, kein Sleep.

## Zweiter Fund (verify auf PR #1077, Lauf 48819987847)

`apps/hub/test/features/sessions/prompts-in-chat.test.ts` zählte alle Ereignisse vom Typ `user`
als Prompts. Der Dummy-Adapter streamt reihum Ereignisse (`TYPE_CYCLE` beginnt mit `user`, ohne
Text); fällt unter Last ein Tick in das Zeitfenster zwischen Start und `tail`, steht ein
`undefined` in der Liste (`["Baue das Login", "Und die Tests", undefined, "Weiter bitte"]`). Lokal
sechs von sechs Läufen grün. Fix: Der Test zählt nur Ereignisse mit `payload.kind === "session.prompt"`.
