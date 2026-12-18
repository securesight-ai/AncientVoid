---
id: BUG-0335
slug: terminal-geste-fokussiert-textarea
status: done
severity: S2
area: pwa
instance: dev
commit: ""
forge: "https://github.com/securesight-ai/AncientVoid/issues/663"
epic: ""
created: 2026-12-02
reporter: Nutzer (mündlich, 02.12.2026, „Tastatur zuckt nur, ausgewählt wird nichts")
---

# BUG-0335 — Terminal: Die Auswahl-Geste fokussiert die Textarea — Tastatur öffnet, xterm resized, die frische Auswahl wird gelöscht

## Gesehen

Am Handy (herdr und Shell): langes Drücken lässt nur die Bildschirmtastatur
„zucken", markiert wird nichts. Die Taste „Markieren" nimmt der Eingabe den
Fokus (Tastatur schließt). Im E2E-Chromium ist alles grün — dort gibt es keine
Bildschirmtastatur.

## Erwartet

Die Auswahl-Geste ändert den Fokus nicht: keine Tastatur, kein Resize, die
Auswahl bleibt. Auch die Leisten-Tasten (Einfügen, Kopieren, Markieren) lassen
den Fokus im Terminal — wie die Tastenleiste es schon tut.

## Repro

Voraussetzung: Handy mit Bildschirmtastatur, Terminal-Tab verbunden.

1. Ein Wort halten (≈½ s): die Tastatur öffnet, das Terminal schrumpft.
2. Ziehen, loslassen.

**Ergebnis:** Keine Auswahl. Ursache-Kette: xterm.js fokussiert bei *jedem*
`mousedown` seine Textarea (`CoreBrowserTerminal.ts:780 this.focus()`), auch
bei dem synthetischen der Geste. Am Handy öffnet das die Tastatur →
`fit()` → `term.resize` → und xterm löscht die Auswahl bei jeder
Zeilenänderung (`SelectionService.ts:157`). E2E-Nachweis: nach der Geste ist
`document.activeElement` die Textarea, obwohl sie vorher nicht fokussiert war.

**Häufigkeit:** immer am Gerät

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (E2E-Hub) |
| Commit | `91bf0be1` |
| Node-Version | 26.13.1 |
| Adapter | n/a (Terminal-Tab) |
| Repro-Weg | PWA (Playwright, Fokus-Zustand nach der Geste) |

## Logs

Keine — Browser-Ereignispfad.

## Tests

| Ring | Befund / Datei | Stand vor dem Fix |
|---|---|---|
| E2E | `e2e/specs/terminal.spec.ts` „Geste und Leiste lassen den Fokus im Terminal“ | nicht vorhanden |

## Eingrenzung

`apps/pwa/src/features/terminal/terminal-pointer.ts` (`fire("mousedown")`
erreicht xterms Always-on-Listener), `TerminalPage.tsx` (Leisten-Tasten ohne
`pointerdown`-Schutz, anders als `TerminalKeys.tsx`).

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [ ] `bugfix` oder offen lassen

## Behoben

Die Auswahl-Geste läuft über `runKeepingFocus` (stellt den Fokus nach dem synthetischen mousedown wieder her, bzw. nimmt ihn der Textarea); Einfügen/Kopieren/Markieren halten per `onPointerDown`-preventDefault den Fokus im Terminal. Test: `terminal-pointer.test.ts`. Am Gerät nicht prüfbar — bitte beim nächsten Handy-Test bestätigen.
