---
id: BUG-0332
slug: terminal-tui-nach-wiederanhangen-zerstoert
status: done
severity: S2
area: hub
instance: dev
commit: ""
forge: "https://github.com/securesight-ai/AncientVoid/issues/656"
epic: ""
created: 2026-12-01
reporter: Nutzer (mündlich, 01.12.2026, „Darstellung am Handy noch nicht korrekt")
---

# BUG-0332 — Terminal: Nach dem Wiederanhängen ist eine TUI (herdr) zerstört — Backlog-Schwanz ohne Anfang, kein Neuzeichnen

## Gesehen

Im Terminal-Tab mit herdr (TUI) sind nach jedem Zurückkommen zur App
Panels und Nachrichten falsch dargestellt und überlappen: Text steht
nebeneinander, der Rahmen stimmt nicht, Reste alter Zeichnungen bleiben.

## Erwartet

Nach dem Wiederanhängen (Tab wechseln, App in den Hintergrund und zurück)
zeigt eine TUI wieder ihr vollständiges, aktuelles Bild — wie nach einem
Fensterwechsel in jedem Terminal.

## Repro

Voraussetzung: Hub mit herdr als Terminal-Ziel (ADR-0087 Nachtrag
2026-11-28), Handy oder Desktop.

1. Terminal-Tab öffnen, herdr verbinden — das Bild ist korrekt.
2. Tab verlassen (oder App in den Hintergrund) und zurückkommen.
3. Bild ansehen.

**Ergebnis:** Die PWA setzt das Terminal zurück (`term.reset()`) und der Hub
spielt `session.backlog` ab — die **letzten 64 000 Zeichen**
(`TERMINAL_BACKLOG_CHARS`). herdr zeichnet diff-basiert: eine Vollzeichnung
misst am echten Client ~8–9 KB (Sonde 01.12.2026: Start 9 333 Bytes, jede
SIGWINCH-Zeichnung ~7 800–7 900 Bytes), der Backlog hält also kaum acht
Frames. Ohne ihren Anfang ergeben die nachgespielten Diffs auf leerem
Grund ein zerstückeltes Bild. Ein Neuzeichnen wird nie ausgelöst: `resize()`
setzt dieselbe Größe, TIOCSWINSZ ohne Änderung schickt kein SIGWINCH.

**Häufigkeit:** immer bei TUIs (herdr, vim, less) nach jedem Wiederanhängen

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal |
| Commit | `0962abdf` |
| Node-Version | 26.13.1 |
| Adapter | n/a (Terminal-Tab, herdr 0.9.5) |
| Repro-Weg | Hub-Route (`apps/hub/test/modules/terminal/terminal.test.ts`) |

## Logs

Keine — die Frames sind der Befund: `{"t":"o","d":…}`-Schwanz ohne
ursprüngliche Vollzeichnung.

## Tests

| Ring | Befund / Datei | Stand vor dem Fix |
|---|---|---|
| Integration | `apps/hub/test/modules/terminal/terminal.test.ts` „Wiederanhängen stößt die TUI zum Neuzeichnen an“ | nicht vorhanden |

Rot-Beweis: gegen `HEAD` ohne Fix bleibt der Test bei „zwei Stör-SIGWINCH“ hängen (kein
`resizePty`-Aufruf nach dem Wiederanhängen); mit Fix `[[80,24],[80,23],[80,24]]`.

## Eingrenzung

`apps/hub/src/modules/terminal/terminal.routes.ts` — `attach()` replayt den
Backlog (`splitBacklog(session.backlog, REPLAY_CHUNK)`) und ruft danach
`resize(resume, cols, rows)`. Jedes SIGWINCH lässt herdr komplett neu
zeichnen (Sonde: `stty rows 23` → 7 745 Bytes mit 105 Cursor-Positionen,
`rows 24` → 7 905 Bytes) — zwei Größenwechsel (Reihe kurz weg, wieder her)
sind der Repaint-Auftrag. Shells zeichnen dabei nur die Prompt-Zeile neu.

- [x] Datei im Index [`README.md`](README.md)
- [ ] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix` (Fix: `pendingRepaint` in resize(), zwei SIGWINCH nach dem Replay)
