---
id: BUG-0333
slug: terminal-tui-mausmodus-nichts-markierbar
status: done
severity: S2
area: pwa
instance: dev
commit: ""
forge: "https://github.com/securesight-ai/AncientVoid/issues/657"
epic: ""
created: 2026-12-01
reporter: Nutzer (mündlich, 01.12.2026, „geht am Handy noch nicht")
---

# BUG-0333 — Terminal: In TUIs mit Mausmodus (herdr) ist am Handy nichts markierbar — xterm schaltet die Auswahl ab

## Gesehen

Mit dem Fix zu BUG-0329 markiert langes Drücken + Ziehen in einer Shell —
aber nicht in herdr: dort bleibt „Kopieren" grau, der Langdruck geht als
Maus-Klick an die Anwendung. Der Nutzer arbeitet überwiegend in herdr.

## Erwartet

Langes Drücken + Ziehen (oder der Markier-Modus) markiert auch innerhalb
einer TUI mit Maus-Tracking; die Anwendung bekommt davon nichts mit.

## Repro

Voraussetzung: Hub mit herdr als Terminal-Ziel, Handy-Projekt (CDP-Touch).

1. herdr verbinden (die Banner-Zeile steht im Terminal).
2. Finger auf die Zeile setzen, 600 ms halten, über den Text ziehen,
   loslassen.

**Ergebnis:** „Kopieren" bleibt `disabled`. herdr schaltet
`CSI ?1000h` / `?1002h` (Maus-Tracking, am echten Client 01.12.2026
gemessen, ebenso im Binary) — damit setzt xterm.js
`SelectionService.disable()`: `handleMouseDown` kehrt ohne Auswahl zurück
(`!this._enabled`), der Klick wird als Maus-Ereignis gemeldet. Nur
`shouldForceSelection` = `shiftKey` (Nicht-Mac) erzwingt die Auswahl und
unterdrückt die Meldung. Die Geste aus BUG-0329 schickt kein Shift.

**Häufigkeit:** immer in Anwendungen mit Maus-Tracking

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (E2E-Hub mit herdr-Stand-in) |
| Commit | `0962abdf` |
| Node-Version | 26.13.1 |
| Adapter | n/a (Terminal-Tab, herdr 0.9.5) |
| Repro-Weg | PWA (Playwright, `Input.dispatchTouchEvent`) |

## Logs

Keine — Eingabegerät-Pfad im Browser.

## Tests

| Ring | Befund / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `apps/pwa/test/features/terminal/terminal-pointer.test.ts` | deckt die Geste ab, nicht den Mausmodus |
| E2E | `e2e/specs/terminal.spec.ts` „Handy: langes Drücken + Ziehen markiert trotz Maus-Tracking der TUI“ und „Markieren-Taste“ | nicht vorhanden |

Rot-Beweis: gegen den Stand ohne Fix bleibt „Kopieren“ `disabled` (Langdruck in der Mausmodus-TUI),
die Markieren-Taste fehlt; mit Fix grün, `--repeat-each=3`.

## Eingrenzung

`node_modules/@xterm/xterm/src/browser/services/SelectionService.ts:437-470`
(`shouldForceSelection` → `shiftKey`; `!_enabled` → return) und
`CoreBrowserTerminal.ts:786` (Meldung nur ohne `shouldForceSelection`).
`apps/pwa/src/features/terminal/terminal-pointer.ts` feuert die
synthetischen Ereignisse ohne Modifikator und kennt
`terminal.modes.mouseTrackingMode` nicht.

- [x] Datei im Index [`README.md`](README.md)
- [ ] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix` (Fix: Shift auf den synthetischen Ereignissen bei Maus-Tracking, Markier-Modus)
