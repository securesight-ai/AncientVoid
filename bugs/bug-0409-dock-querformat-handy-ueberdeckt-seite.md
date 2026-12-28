---
id: BUG-0409
slug: dock-querformat-handy-ueberdeckt-seite
status: done
severity: S3
area: pwa
instance: dev
commit: ""
forge: "https://github.com/securesight-ai/AncientVoid/issues/1364"
epic: ""
created: 2026-12-16
reporter: "Agent (Messung im Fix zu BUG-0354)"
---

# BUG-0409 — Handy quer: die Sidebar-Leiste liegt über der ganzen Seite und verdeckt Glocke und Suche

## Gesehen

Im Querformat eines Handys (Breite ab 700 px, Höhe bis 520 px) liegt die
Navigation als schmale Leiste im Icon-Stil mittig über der Seite: ein 680 px
breites, fensterhohes Feld, in dem die Einträge untereinander stehen. Es
überdeckt die ganze Kopfzeile — Glocke und Suche sind nicht treffbar — auf der
Übersicht und auf der Medien-Seite, mit und ohne laufendes Medium.

## Erwartet

Glocke und Suche sind treffbar; die Navigation belegt nur ihre eigene Fläche
(leere Leiste am linken Rand oder Dock am unteren Rand), wie im Hochformat und
am PC.

## Repro

E2E-Hub mit `cliamp`-Attrappe, Desktop-Projekt, Viewport 915 × 412 (und 844 × 390),
Ansichtsskala 100 %, 130 % und 200 % (`ancientvoid.uiScale`), frisch geladen.

1. Übersicht (`#/`) öffnen.
2. `elementFromPoint` auf der Mitte der Glocke (`.notif-bell`) und der Suche
   (`.command-open`) auswerten.

**Ergebnis nach Schritt 2:** beide treffen `button.dock-item[Sidebar minimieren]`.
915 × 412 bei 100 %: Glocke x=736–780, Suche x=589–629, beide in y=6–50 —
`.dock-stack` (einziges Kind `nav.dock.sidebar`) mit `position: fixed`,
Box x=118–798, y=0–412 bei 753 px Inhalt.

| Größe | Glocke → trifft | Suche → trifft |
|---|---|---|
| 844 × 390, 100 % | `button.dock-item[Sidebar minimieren]` | `button.dock-item[Sidebar minimieren]` |
| 844 × 390, 130 % | `button.dock-item[Sidebar minimieren]` | `button.dock-item[Sidebar minimieren]` |
| 844 × 390, 200 % | `button.dock-item[Sidebar minimieren]` | `button.dock-item[Sidebar minimieren]` |
| 915 × 412, 100 % / 130 % / 200 % | `button.dock-item[Sidebar minimieren]` | `button.dock-item[Sidebar minimieren]` |

Maus und Touch (emuliert) gleich. Bei 700 × 521 und 660 × 900 trifft beides sich
selbst.

**Häufigkeit:** immer

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (E2E-Hub, `e2e/support/hub.ts`) |
| Commit | `27c002536` |
| Node-Version | v26.13.1 |
| Adapter | dummy (Medien: Attrappe `e2e/support/bin/cliamp`) |
| Repro-Weg | PWA (Playwright, `elementFromPoint` auf Glocke und Suche) |

## Logs

Keine — reines Layout, die Konsole ist still.

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| E2E | `e2e/specs/navigation.spec.ts`, `dock-visibility.spec.ts`, `tablet-layout.spec.ts` | prüfen Querformat-Handy (Breite ≥ 700, Höhe ≤ 520) nicht |

Ohne Fix rot müsste `e2e/specs/dock-querformat.spec.ts` sein: 844 × 390 und
915 × 412 bei 100 %, 130 %, 200 %, `elementFromPoint` auf Glocke und Suche.

## Eingrenzung

`apps/pwa/src/app/Dock.tsx:25` — `GlobalDock` wählt die Sidebar-Leiste ab
`min-width: 700px` allein nach der Breite. Ihre Regeln (`21-icon-rail.css:24`,
`.split-list .dock-stack`: `top: 0; left: 0; width: 56px`) gelten aber nur im
`.split-list`-Rahmen, den `main.tsx:96` erst ab 700 × 521 (`WIDE`) aufbaut.
Dazwischen steht die senkrechte Leiste in der Handy-Fassung des `.dock-stack`
(`10-voice-and-dock.css:17`: fixiert unten, volle Breite, so hoch wie der
Inhalt) und deckt die Seite zu.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [x] `bugfix` — neu aufgelegt in [#1937](https://github.com/securesight-ai/AncientVoid/pull/1937), seit 28.12.2026 auf `main`

## Behebung (28.12.2026)

[#1937](https://github.com/securesight-ai/AncientVoid/pull/1937): `Dock.tsx` nutzt `WIDE` wie der Rahmen, die Grenze
liegt in `use-wide-stabil.ts`. `e2e/specs/dock-querformat.spec.ts` ohne Fix 12 von 12 rot, mit Fix 12 von 12 grün.
Nachgeprüft mit `dock-querformat`, `media-mini`, `navigation`, `dock-visibility`, `tablet-layout`: 64 grün.

## Fix-Entwurf vom 16.12.2026 — nicht gemergt

**Ursache:** `apps/pwa/src/app/Dock.tsx:25` — `GlobalDock` fragte für die Leiste links nur
`min-width: 700px` ab; ihre Regeln (`21-icon-rail.css:24`, `.split-list .dock-stack`) gelten aber
nur im `.split-list`-Rahmen, den `main.tsx:96` (`WIDE`) erst ab 700 × 521 aufbaut. Im Querformat-
Handy stand die senkrechte Leiste deshalb in der Handy-Fassung des `.dock-stack`
(`10-voice-and-dock.css:17`: fixiert, volle Breite, so hoch wie der Inhalt) über der Seite.

**PR:** [#1365](https://github.com/securesight-ai/AncientVoid/pull/1365) (Fixes #1364), gestapelt auf #1362 (BUG-0354) — am 16.12.2026 geschlossen, nie gemergt.

**Änderung:** `Dock.tsx` nutzt dieselbe Grenze wie `WIDE` (`(min-width: 700px) and (min-height:
521px)`); darunter rendert das Dock am unteren Rand wie im Hochformat. Test:
`e2e/specs/dock-querformat.spec.ts` (neu). Gestapelt auf dem Fix zu BUG-0354 (#1362), dessen Spec
`media-mini.spec.ts` im Handy-Querformat jetzt ebenfalls Treffer zusagt.

**Messung** (`elementFromPoint` auf die Mitte, Übersicht, Maus und Touch gleich):

| Größe | Glocke / Suche vorher | nachher |
|---|---|---|
| 844 × 390, 100 % | `button.dock-item[Sidebar minimieren]` / `button.dock-item[Sidebar minimieren]` | selbst / selbst; Navigation beginnt unter der Kopfzeile |
| 844 × 390, 130 % | `button.dock-item[Sidebar minimieren]` / dto. | selbst / selbst |
| 844 × 390, 200 % | `button.dock-item[Sidebar minimieren]` / dto. | selbst / selbst |
| 915 × 412, 100 % | `button.dock-item[Sidebar minimieren]` (736,6 44×44) / dto. (589,6) | selbst / selbst |
| 915 × 412, 130 % | `button.dock-item[Sidebar minimieren]` / dto. | selbst / selbst |
| 915 × 412, 200 % | `button.dock-item[Sidebar minimieren]` / dto. | selbst / selbst |

**Test:** `dock-querformat.spec.ts` ohne Fix rot (12 von 12: „Benachrichtigungen treffbar“ —
erwartet `selbst`, erhalten `button.dock-item[Sidebar minimieren]`), mit Fix grün
(`--workers=1 --repeat-each=3`: 36 passed). `navigation`, `dock-visibility`, `tablet-layout`
und `media-mini` bleiben grün.

**Warum er nicht auf `main` ist:** #1365 war auf #1362 (BUG-0354) gestapelt. Beim Merge von #1362
löschte der Wächter dessen Zweig, und GitHub schloss #1365 mit — derselbe Mechanismus wie in
BUG-0412. Der Zweig `fix/bug-0409-dock-querformat-handy` blieb stehen, die Akte mit ihm: Auf
`main` fehlte sie, das Issue #1364 trug die Nummer weiter. Am 28.12.2026 aus dem Zweig nachgetragen
und auf `open` gestellt. Die Messung oben stammt vom 16.12.2026 (`27c002536`); ob der Defekt auf
dem heutigen `main` so noch besteht, ist dort noch nicht gemessen.
