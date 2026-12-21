---
id: BUG-0435
slug: e2e-cliamp-attrappe-ueberlebt-hub
status: done
severity: S3
area: e2e
instance: dev
commit: "879462840"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1585"
epic: ""
created: 2026-12-21
reporter: "Agent, 21.12.2026 (Rollout von PR #1581)"
---

# BUG-0435 — Die cliamp-Attrappe des E2E überlebt ihren Test-Hub: `remote events` bleibt als Waise stehen

## Gesehen

Jeder Medien-E2E-Test mit Player hinterlässt einen Prozess
`node …/e2e/support/bin/cliamp remote events runtime.state runtime.job`.
Sein Test-Hub ist beendet, der Prozess läuft weiter (Eltern = tmux-Server
bzw. Init, verwaist). Gemessen am 21.12.2026 in einem Worktree: **550**
solcher Prozesse nach einem Tag mit Wiederholungsmessungen der
Medien-Specs. Sie belegen keinen Port, aber Speicher und Prozesse — und
verdecken echte Funde in Prozesslisten.

## Erwartet

Der Ereignis-Strom der Attrappe endet, wenn sein Leser weg ist — der Hub,
der seine Ausgabe liest. Das echte cliamp verhält sich so: nach einem
Live-Neustart des Hubs blieb kein echter `cliamp remote events` zurück.
Ein E2E-Lauf hinterlässt keinen Prozess.

## Repro

Voraussetzung: E2E mit cliamp-Attrappe (`hubOptions.playerCommand`).

1. `ps -eo args | grep -F "e2e/support/bin/cliamp " | grep -vc grep` — Stand merken.
2. `npx playwright test e2e/specs/media-hub.spec.ts --project=mobile`
3. Schritt 1 wiederholen.

**Ergebnis nach Schritt 3:** 4 Tests grün, Stand um 2 höher — ein Prozess
je Test mit Player (Repro-Weg: Playwright-E2E, 21.12.2026).

**Häufigkeit:** immer — jeder Player-Test.

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (E2E-Hub, Wegwerf-Prozesse) |
| Commit | `879462840` (dasselbe Bild seit EPIC-P104) |
| Node-Version | v26.13.1 |
| Adapter | keiner beteiligt |
| Repro-Weg | Playwright-E2E |

## Logs

Nach dem Repro-Lauf (Pfad abgekürzt):

```text
  pid   ppid  elapsed  command
 895531  1272  00:13  node <worktree>/e2e/support/bin/cliamp remote events runtime.state runtime.job
 896875  1272  00:08  node <worktree>/e2e/support/bin/cliamp remote events runtime.state runtime.job
```

`ppid 1272` ist der tmux-Server, in dem der Test lief — die Eltern (die
Test-Hubs) sind beendet.

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit (`e2e/support`) | `e2e/support/cliamp-stand-in.test.ts` — Fall „Strom endet mit dem Leser“ | nicht vorhanden |
| E2E | `e2e/support/hub.ts` (`TestHub.kill`/`stop`) | räumt nur den Hub-Prozess auf |

**Ohne Fix rot sein muss:** `e2e/support/cliamp-stand-in.test.ts` — ein
Helferprozess startet den Strom und wird hart beendet; die Attrappe muss
innerhalb weniger Sekunden von selbst enden.

## Eingrenzung

Nur Testseite.

- `e2e/support/bin/cliamp:96–116` — der Zweig `remote events` schreibt nur
  bei einer Zustandsänderung (`if (now !== last) emit(false)`) und prüft
  sonst nichts. Fällt der Leser weg, gibt es keinen Schreibversuch, also
  keine gebrochene Pipe, die ihn beendet; das Intervall läuft weiter.
- `e2e/support/hub.ts:470–489` — `TestHub.kill()` beendet den Hub
  (SIGTERM mit 5 s Frist, sonst SIGKILL) und wartet auf dessen Exit; Kinder
  des Hubs nimmt es nicht mit. Bei SIGKILL kann der Hub auch nichts mehr
  aufräumen.

**Fix-Richtung (für `bugfix`):** Die Attrappe beendet den Strom, wenn ihr
Elternprozess wechselt — der Leser ist dann weg. Ein Test, der den Helfer
hart beendet, hält das fest.

**Workaround (bis zum Fix):** Prozesse nach exaktem Skriptpfad beenden —
nie nach Prozessnamen (`node`), der eigene Agent läuft auf Node.

**Behoben mit [PR #1586](https://github.com/securesight-ai/AncientVoid/pull/1586):** Die
Attrappe merkt sich beim Start ihren Elternprozess und beendet den Strom,
sobald er wechselt — der Leser ist dann weg. Test: Ein Helfer spielt den
Hub, startet den Strom und wird hart beendet; ohne Fix lief die Attrappe
nach 5 s weiter, mit Fix endet sie innerhalb des 200-ms-Takts. Gemessen am
E2E: `media-hub` (4 Tests) hinterließ vorher 2 Waisen, `media-mini` +
`ui-compact` (28 Tests) hinterließen vorher je Test eine — mit Fix 0.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`) — [#1585](https://github.com/securesight-ai/AncientVoid/issues/1585)
- [x] `bugfix` — [PR #1586](https://github.com/securesight-ai/AncientVoid/pull/1586)
