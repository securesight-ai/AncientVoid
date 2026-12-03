---
id: BUG-0347
slug: loop-panel-zeigt-nicht-was-laeuft
status: in-progress
severity: S2
area: pwa
instance: live
commit: ""
forge: "https://github.com/securesight-ai/AncientVoid/issues/734"
epic: EPIC-P19
created: 2026-12-03
reporter: Nutzer
---

# BUG-0347 — Loop-Panel zeigt nicht, was der Loop gerade tut: „0 von 0 Aufgaben“, solange der Agent arbeitet

## Gesehen

`ralph-hub`, Betriebsart `dark`, Ziel `PRD` (die PRD trägt keine Aufgabenzeilen). Während des
ersten Agenten-Zugs — 2 min 26 s, Codex — zeigt das Loop-Panel nur den leeren Fortschrittsbalken
mit „0 von 0 Aufgaben“, die Zeile „Gate verify: läuft“ und die Taste „Pausieren“. Nichts sagt,
dass ein Zug läuft, welcher, wie lange, und warum noch keine Aufgaben da sind. Der Nutzer: „Ich
sehe keine Aufgaben. Es muss immer zu sehen sein, was gerade passiert, sodass der User nicht
denkt, es läuft nichts.“ Die Aufgaben standen im Panel erst, als der Zug endete — drei Sekunden
nach „Pausieren“, sahen also aus, als kämen sie von der Pause.

## Erwartet

Das Panel sagt jederzeit, was der Loop tut: dass ein Zug läuft (Nummer, Laufzeit, die aktuelle
Aufgabe bzw. dass der Plan erst entsteht), dass die Review oder die CI läuft, dass der Loop auf
die Person wartet oder angehalten ist — und sagt es auch, wenn ein Lebenszeichen ausbleibt.
Die Schritte eines Dark-Laufs (Arbeiten, Review, CI, Merge) sind als Leiste zu sehen, die
Aufgabenabteilung steht von Anfang an da.

## Repro

Test-Hub (`e2e/specs/ralph-hub.spec.ts`, `hubOptions.ralphHub`), Stand-in-Agent mit 45 s Zugdauer,
Ziel ohne Aufgabenzeilen (`epics/PRD-x.md`), Betriebsart `goal-gate`.

1. Session starten (Loop `ralph-hub`, Ziel `PRD`, langsamer Stand-in als Agenten-Befehl).
2. Session öffnen, 3 s warten — Zug 1 läuft.

**Ergebnis nach Schritt 2:** Panel-Text `Loop · ralph-hub | 0 von 0 Aufgaben | Pausieren`. Nach
45 s unverändert, obwohl `loop.heartbeat` („Turn 1 läuft (30 s)“) und `loop.review` eintreffen.

**Häufigkeit:** immer; bei jedem Loop, der seinen Zust über `loop.heartbeat`/`loop.turn`/
`loop.repair`/Gates meldet statt über `loop.info.activity`.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | Tailscale (PWA am PC), Repro am Test-Hub |
| Commit | `5083c834` |
| Node-Version | 26.13.1 |
| Adapter | `loop:ralph-hub` (codex `gpt-6.2-sol`) |
| Repro-Weg | PWA (Nutzermeldung 03.12.2026) · Playwright gegen den Test-Hub |

## Logs

Ereignisse der gemeldeten Session (`data/sessions/<id>/events.jsonl`, UTC), bis zum Ende des
ersten Zugs:

```text
15:37:58  loop.progress  ralph-hub dark: Gate verify läuft — Branch ralph/PRD von origin/main im eigenen Worktree
15:37:58  loop.progress  Ralph running: 0 von 0 (Turn 0)
15:38:29  loop.heartbeat ralph-hub: Turn 1 läuft (30 s)
15:39:59  loop.heartbeat ralph-hub: Turn 1 läuft (120 s)
15:40:24  loop.turn      Turn 1: Agent beendet (Exit 0)
15:40:24  loop.progress  Ralph blocked: 0 von 42 (Turn 1)
```

Kein Fehler im Journal. Zwischen 15:37:58 und 15:40:24 änderte das Panel sich nicht: der erste
Herzschlag kommt erst nach 30 s, und `deriveLoopView` falten ihn nicht ein.

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `apps/pwa/test/features/loops/loop-view.test.ts` („was der Loop gerade tut“) | 7 Tests rot: `live` fehlt, `loopLiveText` gibt es nicht |
| Unit (Connector) | `packages/loops/ralph-hub/test/ralph-hub.test.ts` („Herzschlag sofort“) | rot: kein `loop.heartbeat` vor dem Zug-Ende |
| E2E | `e2e/specs/ralph-hub.spec.ts` | nicht vorhanden |

## Eingrenzung

- `apps/pwa/src/features/loops/loop-view.ts` (`deriveLoopView`): falten nur `loop.info/state/
  progress/stats/report/hold/broken/recovered/notify/command` — Herzschlag, Zug-Ende, Reparatur
  und Review der Loop-Seite gingen verloren. Dazu kam keine einzige Meldung, die den Zug benennt.
- `packages/loops/ralph-hub/src/index.ts` (grind): `loop.heartbeat` nur je Intervall (30 s), keiner
  beim Start des Zugs — die ersten 30 s eines jeden Zugs sind stumm.
- `apps/pwa/src/features/loops/LoopPanel.tsx`: „0 von 0 Aufgaben“, Aufgabenliste nur bei
  `tasks.length > 0`, Gates als eine Zeile mit dem letzten Stand.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [ ] `bugfix` läuft (Branch `fix/loop-panel-aktivitaet`)
