---
id: BUG-0336
slug: terminal-r-frame-ohne-groessenwechsel
status: done
severity: S3
area: hub
instance: dev
commit: ""
forge: "https://github.com/securesight-ai/AncientVoid/issues/664"
epic: ""
created: 2026-12-02
reporter: Agent (02.12.2026, aus BUG-0335 abgeleitet)
---

# BUG-0336 — Terminal: r-Frame ohne Größenwechsel → kein SIGWINCH → die TUI zeichnet nach Schrumpfen und Wachsen nicht neu

## Gesehen

Am Handy kann eine TUI (herdr) nach Tastatur auf/zu leer oder teil leer
wirken. Nicht direkt am Gerät beobachtet — aus der Mechanik abgeleitet und
am Hub per Test belegbar: Ein `r`-Frame mit der PTY-Größe, die schon gilt,
löst nichts aus.

## Erwartet

Jedes `r`-Frame (xterm hat seine Größe geändert) führt zu einem SIGWINCH —
auch wenn die coaloszierte Größe der PTY bereits entspricht: xterm hat beim
Schrumpfen Zeilen des Alt-Bildschirms verloren, die Anwendung muss neu zeichnen.

## Repro

1. Terminal verbinden (80×24), `stty size` → `24 80`.
2. `{t:"r", cols:80, rows:24}` senden (xterm wäre 24→14→24 gegangen, der Hub
   sah nur die letzte).

**Ergebnis:** Vor dem Fix kein `stty`-Aufruf mit Wirkung (gleiche Größe,
TIOCSWINSZ ohne Änderung, kein Signal). Nach dem Fix setzt der Hub
`rows 23` und `rows 24` — zwei Wechsel, zwei SIGWINCH.

**Häufigkeit:** immer bei diesem Muster (Tastatur-Animation, koaleszierte Frames)

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal |
| Commit | `91bf0be1` |
| Node-Version | 26.13.1 |
| Adapter | n/a (Terminal-Tab) |
| Repro-Weg | Hub-Route (`apps/hub/test/modules/terminal/terminal.test.ts`) |

## Logs

Keine.

## Tests

| Ring | Befund / Datei | Stand vor dem Fix |
|---|---|---|
| Integration | `apps/hub/test/modules/terminal/terminal.test.ts` „r-Frame ohne Größenwechsel stößt trotzdem an“ | nicht vorhanden |

## Eingrenzung

`apps/hub/src/modules/terminal/terminal.routes.ts` — `resize()` setzt
`session.size` nur bei Änderung in Szene; der Fall „gleiche Größe“ ist
identisch mit dem Repaint-Nachtrag (BUG-0332) und wird damit vereinfacht:
`pendingRepaint` entfällt, jede aangeforderte Größe endet in einem Wechsel.

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [ ] `bugfix` oder offen lassen

## Behoben

Jedes `r`-Frame mit der geltenden Größe löst jetzt das Neuzeichnen aus (Reihe kurz weg, wieder her: zwei SIGWINCH), `session.size` startet mit der Anfangsgröße. Test: `terminal-resize.test.ts` (BUG-0336).
