---
id: BUG-0330
slug: terminal-maus-auswahl-ui-zoom
status: done
severity: S3
area: pwa
instance: dev
commit: ""
forge: "https://github.com/securesight-ai/AncientVoid/issues/651"
epic: ""
created: 2026-12-01
reporter: Nutzer (mündlich, 01.12.2026)
---

# BUG-0330 — Terminal-Tab: Bei UI-Zoom ≠ 100 % trifft die Maus-Auswahl daneben

## Gesehen

Im Terminal-Tab trifft die Maus-Auswahl nicht die gezogene Stelle, sobald
der UI-Zoom (EPIC-P20) nicht 100 % ist: Bei 130 % fehlt das erste Zeichen
der Markierung, bei 70 % wird eine Zeile zwei Reihen höher markiert und
kopiert. „Kopieren" liefert damit fremden Text.

## Erwartet

Bei jedem UI-Zoom (50–200 %) markiert genau der Zellbereich, über dem die
Maus gezogen wurde; „Kopieren" schreibt genau diesen Text.

## Repro

Voraussetzung: Hub läuft, Terminal-Tab mit verbundenem lokalen Ziel
(bash), Desktop-Projekt (Maus), Zwischenablage-Rechte gewährt:

1. `localStorage["ancientvoid.uiScale"]` auf `1.3` (bzw. `0.7`) setzen,
   Terminal-Tab neu laden, verbinden.
2. `echo MARKERABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789` tippen, Enter.
3. Mit der Maus vom ersten bis zum letzten Zeichen der **Ausgabezeile**
   ziehen (Koordinaten aus dem DOM-Range der Zeile), „Kopieren" klicken.

**Ergebnis:** Zwischenablage bei 100 %: `MARKER…0123456789` (richtig);
bei 130 %: `ARKER…0123456789` (erstes Zeichen fehlt); bei 70 %:
`ee88001e-b7a7-4b10-856e-f5b4ebc7b4e` (Prompt-Fragment, andere Zeile).

**Häufigkeit:** immer bei Zoom ≠ 100 %

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (E2E-Hub) |
| Commit | `69baf37c` |
| Node-Version | 26.13.1 |
| Adapter | n/a (Terminal-Tab, ADR-0087) |
| Repro-Weg | PWA (Playwright, Desktop-Projekt) |

## Logs

Keine — Koordinatenrechnung im Browser.

## Tests

| Ring | Befund / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `apps/pwa/test/features/terminal/terminal-pointer.test.ts` | nicht vorhanden |
| E2E | `e2e/specs/terminal.spec.ts` „Maus-Auswahl trifft bei UI-Zoom 130 %" | nicht vorhanden |

## Eingrenzung

`node_modules/@xterm/xterm/src/browser/input/Mouse.ts:7-12` (`getCoords`):
`event.clientX − screenElement.getBoundingClientRect().left` sind unter
`html { zoom }` **visuelle** Pixel, dividiert durch
`dimensions.css.cell.width` — das sind **Layout**-Pixel (ungezoomt, aus
`OffscreenCanvas.measureText`, `CharSizeService.ts`). Der Quotient ist um
den Zoom-Faktor zu groß; Spalte und Zeile liegen daneben. FitAddon ist
nicht betroffen (rechnet durchgehend in Layout-Pixeln via
`getComputedStyle`). `TerminalPage.tsx` fängt Mausereignisse nicht ab.

- [x] Datei im Index [`README.md`](README.md)
- [ ] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix` (Fix: `terminal-pointer.ts`, Zoom-Umrechnung im Capture)
