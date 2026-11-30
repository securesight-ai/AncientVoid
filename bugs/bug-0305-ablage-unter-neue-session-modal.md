---
id: BUG-0305
slug: ablage-unter-neue-session-modal
status: done
severity: S2
area: pwa
instance: dev
commit: "a9780b75"
forge: "https://github.com/securesight-ai/AncientVoid/issues/548"
epic: "EPIC-P94"
created: 2026-11-30
reporter: "Nutzer (Meldung 30.11.2026); Repro Agent"
---

# BUG-0305 — Zwischenablage-Blatt öffnet hinter dem Neue-Session-Modal (Tablet, PC)

## Gesehen

Ab 700 px Breite (Tablet, PC) ist die Neue Session ein Modal. Öffnet man dort aus dem
Eingabefeld die Zwischenablage, liegt das Ablage-Blatt hinter dem Modal: Kopf und obere
Einträge sind zugedeckt, am PC fast das ganze Blatt. Aus der Ablage lässt sich dort
nichts auswählen.

## Erwartet

Das zuletzt geöffnete Blatt liegt oben: Die Ablage öffnet über dem Neue-Session-Modal
und schließt mit Esc zuerst.

## Repro

Test-Hub (Playwright, Projekt `tablet` 800×1280; am PC Projekt `desktop` 1280×720),
Commit `a9780b75`, Adapter `dummy` (nicht nötig).

1. `/#/neu` öffnen — ab `WIDE` (`min-width: 700px`) rendert die PWA die Neue Session
   als Modal (`data-testid="new-session-modal"`).
2. Im Eingabefeld die Ablage-Taste antippen (`data-testid="clipboard-open"`). Im Repro
   stattdessen `window.dispatchEvent(new CustomEvent("ancientvoid:clipboard-shelf-open"))`
   — dieselbe Funktion, die die Taste aufruft (`openClipboardShelf`).

**Ergebnis nach Schritt 2:** `document.elementFromPoint` im Blatt liefert am Tablet bei
(400/977) das Neue-Session-Modal, erst unterhalb seiner Unterkante (y > 1088) die
Ablage; am PC an allen drei Messpunkten das Modal.

**Häufigkeit:** immer

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal, Test-Hub von Playwright (`e2e/support/hub.ts`) |
| Commit | `a9780b75` |
| Node-Version | v26.13.1 |
| Adapter | dummy |
| Repro-Weg | PWA |

## Logs

Kein Serverbezug. Messung im Browser (Wegwerf-Spec, nicht committet):

```text
tablet   Ablage x=103 y=953  w=594 h=317 z=60 | Modal x=65  y=192 w=670 h=895 z=60 | oben bei (400/977): new-session-modal, (400/1111): clipboard-shelf
desktop  Ablage x=343 y=393  w=594 h=317 z=60 | Modal x=305 y=39  w=670 h=641 z=60 | oben an allen drei Punkten: new-session-modal
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| E2E | `e2e/specs/clipboard-shelf.spec.ts` | grün — öffnet die Ablage aus der Session-Ansicht, nicht aus dem Neue-Session-Modal; die Projekte `tablet` und `desktop` laufen die Spec nicht (kein `@tablet`/`@desktop`) |
| E2E | `e2e/specs/tool-pane.spec.ts:56` (BUG-0291, Esc im verschachtelten Dialog) | prüft die Esc-Reihenfolge, nicht die Lage der Blätter |

Rot sein müsste ohne Fix: `tablet` und `desktop`, `/#/neu`, Ablage öffnen —
`document.elementFromPoint` in der Blattmitte liegt in der Ablage.

## Eingrenzung

`apps/pwa/src/app/main.tsx:626` rendert `<ClipboardShelf />`, `:734` das
`NewSessionModal`. Beide sind Blätter mit `z-index: var(--z-sheet)` (60), ihre Backdrops
mit 50 (`apps/pwa/src/app/styles/ui/sheet.css`, `00-tokens.css`); bei gleichem z-index
entscheidet die DOM-Reihenfolge, das später stehende Modal gewinnt. Der Sheet-Baustein
(`apps/pwa/src/shared/ui/Sheet.tsx`) führt eine Stapelreihenfolge nur für Esc, nicht für
die Ebene. Gleicher Fundort wie BUG-0292 (Blatt unter dem Dock, dort als Body-Portal
gelöst) und BUG-0303 (Esc nach gestapeltem Blatt).

## Fix

Das Zwischenablage-Blatt rendert per Portal am Ende von `document.body` und liegt dadurch über dem Neue-Session-Modal. `e2e/specs/clipboard-shelf.spec.ts` prüft die Treffer entlang der Blattmitte und die Escape-Reihenfolge.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix`
