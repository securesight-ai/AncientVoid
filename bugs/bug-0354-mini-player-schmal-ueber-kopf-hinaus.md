---
id: BUG-0354
slug: mini-player-schmal-ueber-kopf-hinaus
status: open
severity: S3
area: pwa
instance: dev
commit: ""
forge: "https://github.com/securesight-ai/AncientVoid/issues/788"
epic: EPIC-P104
created: 2026-12-04
reporter: "Agent (Messung im Fix zu BUG-0353)"
---

# BUG-0354 — Mini-Player läuft im schmalen Fenster über den Kopf hinaus

## Gesehen

Ohne Kachelleiste (schmaler als 700 px oder flacher als 521 px) hängt der
Mini-Player am Ende der Icon-Reihe der Kopfzeile und läuft über deren rechten
Rand hinaus. „Leiser" liegt unter der Eck-Glocke, „Lauter" außerhalb des Bilds.

## Erwartet

Offen — zwei Ausgänge: (a) der Mini ist auch im schmalen Fenster vollständig
bedienbar, oder (b) er beginnt erst mit der Kachelleiste (ab 700 × 521 px) und
die Handy-Kopfzeile bleibt, wie sie ist. (b) trifft die Aussage des
Mini-Player-Kommentars „er drängelt sich nicht neben Glocke und Nyx" eher.

## Repro

E2E-Hub mit cliamp-Attrappe, Desktop-Projekt, Viewport 660 × 900, frisch geladen
(Medium läuft bereits).

1. Medien → YouTube → URL einfügen → „Einfügen und abspielen".
2. Kopfzeile ansehen.

**Ergebnis nach Schritt 2:** Kopfzeile x=12–648, Mini x=364–707; der Mittelpunkt
von „Leiser" trifft `.notif-bell`, „Lauter" liegt außerhalb des Bilds.

Querformat-Handy 844 × 390 und 915 × 412 (frisch geladen): Titel und Wiedergabe
unter Dock-Punkten (`dock-item`), „Leiser" unter der Glocke.

**Häufigkeit:** immer

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (E2E-Hub, `e2e/support/hub.ts`) |
| Commit | `d87cd576` |
| Node-Version | v26.13.1 |
| Adapter | dummy (Medien: Attrappe `e2e/support/bin/cliamp`) |
| Repro-Weg | PWA (Playwright, `elementFromPoint` auf den Tasten) |

## Logs

Keine — reines Layout, die Konsole ist still.

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| E2E | `e2e/specs/media-hub.spec.ts` „Mini-Player rechts der Layout-Buttons" | überspringt das Handy-Projekt; 660 px nicht abgedeckt |

## Eingrenzung

`apps/pwa/src/app/App.tsx` (Kopfzeile, Mount am Ende der Icon-Reihe): die Gruppe
schwindet nicht (`min-width: auto`), der nicht umbrechende Titel des Mini hält
sie auf Inhaltsbreite. Unverändert seit PR #779 — nicht durch den Fix zu
BUG-0353 eingeschleppt (gleicher Pfad, gleiche Messung mit und ohne 74bb0b60).

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [ ] Entscheidung (a)/(b), dann `bugfix`
