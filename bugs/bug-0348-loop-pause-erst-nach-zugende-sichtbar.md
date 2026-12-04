---
id: BUG-0348
slug: loop-pause-erst-nach-zugende-sichtbar
status: in-progress
severity: S2
area: pwa
instance: live
commit: ""
forge: "https://github.com/securesight-ai/AncientVoid/issues/735"
epic: EPIC-P19
created: 2026-12-03
reporter: Nutzer
---

# BUG-0348 — „Pausieren“ ist bei ralph-hub erst zu sehen, wenn der laufende Zug endet

## Gesehen

Loop-Session `loop:ralph-hub`, ein Agenten-Zug läuft. „Pausieren“ drücken: Abzeichen bleibt
„Loop · ralph-hub“, die Taste bleibt „Pausieren“ (statt „Weiter“), das Panel ändert sich nicht —
in der gemeldeten Session 2 min 26 s lang, bis der Zug endete. Erst mit dem nächsten
`loop.progress` (der bei ralph-hub erst nach dem Zug kommt) steht `paused: true` am Ereignis.

## Erwartet

Die Pause ist sofort zu sehen: Abzeichen „· pausiert“, Taste „Weiter“, die Tätigkeit sagt
„Pausiert — der laufende Zug endet noch“ und nach dem Zug „Pausiert — keine neuen Züge bis
„Weiter““. Der Hub parkt die Session dabei (`session.parked`); das genügt als Meldung.

## Repro

Test-Hub (`hubOptions.ralphHub`), Stand-in-Agent mit 45 s Zugdauer, Ziel `PRD`.

1. Session starten, öffnen, bis `loop.heartbeat` (Zug 1 läuft) warten.
2. „Pausieren“ drücken, 1,5 s warten.

**Ergebnis nach Schritt 2:** Abzeichen `Loop · ralph-hub`, Tasten `Pausieren`, Panel-Text
unverändert (`0 von 0 Aufgaben`). `session.parked` ist im Ereignisstrom (2,7 s nach Start).

**Häufigkeit:** immer.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | Tailscale (PWA am PC), Repro am Test-Hub |
| Commit | `5083c834` |
| Node-Version | 26.13.1 |
| Adapter | `loop:ralph-hub` |
| Repro-Weg | PWA (Nutzermeldung 03.12.2026: „Nachdem ich pausieren gedrückt habe …“) · Playwright gegen den Test-Hub |

## Logs

```text
16:06:25  loop.heartbeat  ralph-hub: Turn 1 läuft (0 s)
16:06:27  session.parked  session.parked            ← „Pausieren“
16:06:55  loop.heartbeat  ralph-hub: Turn 1 läuft (30 s)   ← Panel unverändert
16:07:10  loop.turn       Turn 1: Agent beendet (Exit 0)
16:07:10  loop.progress   Ralph wartend: 0 von 0 (Turn 1)   ← erst hier paused: true
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `apps/pwa/test/features/loops/loop-view.test.ts` („Pause ist sofort zu sehen“) | 2 Tests rot: `session.parked` und `loop.progress.paused` werden ignoriert |
| Unit (Connector) | `packages/loops/ralph-hub/test/ralph-hub.test.ts` („Pause und Fortsetzen meldet der Connector sofort“) | rot: kein `loop.command` bei pause/resume |
| E2E | `e2e/specs/ralph-hub.spec.ts` | nicht vorhanden |

## Eingrenzung

- `packages/loops/ralph-hub/src/index.ts` (`control()`): setzt `run.paused` und speichert den
  Cursor, meldet nichts — anders als der Fake-Loop (`loop.command`).
- `apps/pwa/src/features/loops/loop-view.ts` (`deriveLoopView`): `paused` nur aus
  `loop.command` und `loop.info.activity`; `loop.progress.paused` und das Parken der Session
  (`session.parked`) zählen nicht.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [ ] `bugfix` läuft (Branch `fix/loop-panel-aktivitaet`)
