---
id: BUG-0329
slug: terminal-touch-auswahl-unmoeglich
status: done
severity: S2
area: pwa
instance: dev
commit: ""
forge: "https://github.com/securesight-ai/AncientVoid/issues/650"
epic: ""
created: 2026-12-01
reporter: Nutzer (mündlich, 01.12.2026)
---

# BUG-0329 — Terminal-Tab: Am Handy lässt sich nichts markieren, „Kopieren" bleibt grau

## Gesehen

Im Terminal-Tab der PWA ist auf dem Handy keine Auswahl möglich: Ziehen
mit dem Finger über die Ausgabe markiert nichts, langes Drücken auch nicht.
Der Knopf „Kopieren" bleibt dauerhaft deaktiviert — Text aus dem Terminal
lässt sich nicht in die Zwischenablage bringen.

## Erwartet

Langes Drücken auf eine Textstelle beginnt eine Markierung (wie in Termux
und in jeder nativen Textauswahl), Ziehen erweitert sie, Loslassen hält sie
fest; „Kopieren" wird aktiv und schreibt den markierten Text über den einen
Kopierweg (ADR-0090). Kurzes Wischen scrollet weiter den Terminal-Verlauf.

## Repro

Voraussetzung: Hub läuft, Terminal-Tab mit verbundenem lokalen Ziel
(bash), Handy-Projekt (Playwright „mobile", Touch per CDP):

1. `echo MARKERABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789` tippen, Enter.
2. Finger auf die Ausgabezeile setzen, über den Text ziehen, loslassen.
3. Dasselbe mit 600 ms Halten vor dem Ziehen.

**Ergebnis:** In beiden Fällen bleibt „Kopieren" deaktiviert
(`isEnabled() === false`), xterm hat keine Auswahl. Am PC mit der Maus
über dieselbe Zeile gezogen: aktiv, Zwischenablage exakt der Text.

**Häufigkeit:** immer (jedes Touch-Gerät)

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (E2E-Hub) |
| Commit | `69baf37c` |
| Node-Version | 26.13.1 |
| Adapter | n/a (Terminal-Tab, ADR-0087) |
| Repro-Weg | PWA (Playwright, `Input.dispatchTouchEvent`) |

## Logs

Keine — reines Eingabegerät-Problem im Browser, kein Hub-Log dazu.

## Tests

| Ring | Befund / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `apps/pwa/test/features/terminal/terminal-touch.test.ts` | nicht vorhanden |
| E2E | `e2e/specs/terminal.spec.ts` „Langes Drücken + Ziehen markiert am Handy" | nicht vorhanden |

## Eingrenzung

`node_modules/@xterm/xterm/src/browser/services/SelectionService.ts:137-139,
500-501`: xterm.js 6 reagiert ausschließlich auf `mousedown`/`mousemove`/
`mouseup`. Chrome (Android) erzeugt für einen Touch-Drag aber keine
synthetischen `mousemove`-Ereignisse — nur für einen Tipp `mousedown` +
`mouseup` an derselben Stelle. `.xterm { user-select: none }` (xterm.css)
schließt außerdem die native Textauswahl aus. `TerminalPage.tsx` hat keinen
Touch-Pfad, der Touch-Punkte in xterms Auswahl übersetzt.

- [x] Datei im Index [`README.md`](README.md)
- [ ] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix` (Fix: `terminal-pointer.ts`, Langdruck-Geste)
