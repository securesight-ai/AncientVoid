---
id: BUG-0354
slug: mini-player-schmal-ueber-kopf-hinaus
status: done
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
- [x] Entscheidung (a)/(b), dann `bugfix` — Ausgang (a), Stufen siehe Fix

## Fix (16.12.2026)

**Entscheidung:** Ausgang (a) — der Mini bleibt im schmalen Fenster bedienbar, nimmt aber nur den
freien Platz seiner Reihe und lässt dafür Stufe um Stufe nach.

**Ursache:** `apps/pwa/src/features/media/presentation/MiniPlayer.tsx` — der Mini war ein
nicht schrumpfendes Flex-Glied (`flex: 0 0 auto`) am Ende der Werkzeuge-Gruppe der Kopfzeile
(`apps/pwa/src/app/App.tsx`), sein nicht umbrechender Titel hielt die Gruppe auf Inhaltsbreite.
Ab 130 % Ansichtsskala lief „lauter“ über den rechten Rand (660 × 900: Mini bis x=752 bei einer
Kopfzeile bis 644), bei 200 % der ganze Mini. In der Kachelleiste verschwand er unter 150 px freier
Breite ganz, obwohl Play/Pause noch Platz gehabt hätte (`tile-bar-space.ts`, `MINI_MIN`).

**Änderung:**

- `apps/pwa/src/app/mini-space.ts` (heißt vorher `workspace/tile-bar-space.ts`, `watchTileBarSpace`
  → `watchMiniSpace`): misst für beide Sitze (Kachelleiste und Kopfzeile) den freien Platz und wählt
  die breiteste Stufe, die hineinpasst — `data-mini` = `titel` (Öffner mit Titel-Ellipsis und drei
  Tasten), `tasten` (drei Tasten), `paar` (Play/Pause plus Lautstärke-Taste, leiser/lauter in ihrem
  Menü), `start` (nur Play/Pause), `aus` (nichts). In der Kopfzeile (`space-between`) schließt die
  Gruppe rechts ab und weicht durch den Mini nach links aus: frei ist, was zwischen ihr und dem
  Brand bleibt.
- `MiniPlayer.tsx`: Lautstärke-Taste (`aria-expanded`) mit Menü für die Stufe „paar“; schließt per
  Escape und Fokuswechsel nach außen. `VolumeGlyph.tsx` neu.
- `App.tsx`: `watchMiniSpace(topbar)`. `19-media.css`, `02-layout.css`: Stufen per `data-mini`.
- `e2e/specs/media-mini.spec.ts` neu (`elementFromPoint` auf jeder sichtbaren Taste und der Glocke);
  `apps/pwa/test/app/mini-space.test.ts` (Stufen), `media-hub.test.tsx` (Lautstärke-Menü).

**Messung** (Maus, Seite Medien; `elementFromPoint` auf die Tastenmitte, Attrappen-Hub):

| Prüfgröße | vorher | nachher (Stufe) |
|---|---|---|
| 660 × 900, 100 % | Mini 219–579, alle Tasten frei (Kopfzeile brach auf zwei Reihen um, 109 px hoch) | Mini 376–648, Stufe `titel`, alle Tasten und Glocke treffen sich selbst; Kopfzeile 67 px |
| 660 × 900, 130 % | „leiser“ 651–697 und „lauter“ 705–752 außerhalb des Bilds (Viewport 660) | Mini 542–644, Stufe `paar`: Play/Pause und Lautstärke-Taste treffen sich selbst, „leiser“/„lauter“ im geöffneten Menü ebenfalls |
| 660 × 900, 200 % | Play 918–990, leiser/lauter bis 1158 — alles außerhalb | Mini 438–510, Stufe `start`: Play/Pause trifft sich selbst |
| 700 × 521, 100 % (Kachelleiste) | Mini 366–638, frei | unverändert, Stufe `titel` |
| 700 × 521, 130 % (Kachelleiste) | kein Mini | Mini 475–522, Stufe `paar`, Tasten treffen sich selbst |
| 700 × 521, 200 % | kein Mini | kein Mini (`aus`) — nicht einmal Play/Pause passt neben die Layout-Buttons |
| 844 × 390 / 915 × 412, 100 %–200 % (Handy quer) | Mini in der Kopfzeile, Glocke links davon | Mini in der Kopfzeile (rechte Kante = Kopfzeile), Glocke links; Treffer nicht prüfbar, siehe Grenzen |
| 390 × 844 (Handy hoch) | kein Mini (Regel ≤ 639 px) | unverändert kein Mini |

**PR:** [#1362](https://github.com/securesight-ai/AncientVoid/pull/1362) (Fixes #788)

**Test:** `e2e/specs/media-mini.spec.ts` „660×900, Zoom 1.3“ ohne Fix rot („Mini endet in der
Kopfzeile: erwartet ≤ 644, erhalten 752“), mit Fix grün (`--workers=1 --repeat-each=3`).

**Grenzen:** Handy quer (Breite ≥ 700, Höhe ≤ 520) liegt die Icon-Leiste `.dock-stack.sidebar`
mit `inset: 0` und 753 px Inhalt über der ganzen Seite — Glocke und Suche sind dort ohne Mini
genauso verdeckt (`elementFromPoint` trifft `button.dock-item[Sidebar minimieren]`). Das ist ein
eigener, vom Mini unabhängiger Defekt; die Spec prüft dort nur die Geometrie des Mini.
