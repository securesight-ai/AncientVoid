---
id: BUG-0353
slug: mini-player-haengt-ueber-der-uebersicht-statt-neben-den-buttons
status: done
severity: S3
area: pwa
instance: dev
commit: "3161f171, 74bb0b60"
forge: "https://github.com/securesight-ai/AncientVoid/issues/785"
epic: EPIC-P104
created: 2026-12-04
reporter: Nutzer (Live-Betrieb, omarchy)
---

# BUG-0353 — Mini-Player hängt über der Übersicht statt neben den Layout-Buttons

## Gesehen

Live am 04.12. (nach PR #779): der Mini-Player erscheint im Kopf links über der
Übersichtsspalte, weit weg von den Icon-Buttons rechts (Nyx, Kommando, Status).
Der Nutzerauftrag (T104.10) sagte „neben den Layout-Buttons" — implementiert war
er als erstes Kind der Button-Reihe, und die Reihe zerzieht sich im weiten Kopf:
der Mini hängt allein links, die Buttons stehen rechts.

**Zweiter Fund am selben Tag (nach PR #786, Nutzermeldung mit Screenshot):** der
Mini steht jetzt rechts neben der Glocke — weiterhin falsch. Gemessen am E2E-Hub
(1280 px, Attrappe): Mini x=333–676, Glocke x=279–323, Layout-Buttons x=640–942.
Die Listenspalte endet bei x=488 (`overflow-x: hidden`): Titel abgeschnitten,
Pause/Minus/Plus gar nicht im Bild.

## Erwartet

Der Mini-Player sitzt in der Kachelleiste rechts von den Layout-Buttons, in
derselben Reihe; keine seiner Tasten liegt unter der Eck-Glocke.

## Repro

1. Medium abspielen (Medium aktiv → Mini rendert).
2. PC-Layout (ab 700 × 521 px) ansehen.

**Ergebnis:** Stand nach #786: Mini rechts der Glocke im Kopf der Listenspalte,
Tasten abgeschnitten. Stand nach 3161f171: Mini links über der Übersicht.

**Häufigkeit:** immer

## Ursache und Fix

**Erster Fix (3161f171):** Mount an erster Stelle der Flex-Reihe im
`App.tsx`-Kopf; bei breitem Kopf rutscht das erste Kind an den Rand. Mount ans
Ende der Button-Reihe — das wanderte den Mini nur von links nach rechts der
Glocke.

**Zweiter Fix (74bb0b60):** Die Layout-Buttons stehen gar nicht im Kopf, sondern
in der Kachelleiste (`TileWorkspace.tsx`, `.tile-bar`) der Detailspalte; der Kopf
gehört zur 360–420 px schmalen Listenspalte. Jeder Mount dort ist falsch.

- `TileWorkspace.tsx` rendert `<MiniPlayer />` hinter dem Fixier-Button;
  `App.tsx` nur noch ohne Kachelleiste (`!wide`).
- `19-media.css`: in der Leiste füllt der Mini den Platz rechts der Buttons bis
  360 px und gibt ihn bis 260 px zurück, ehe er in die nächste Reihe fällt. Die
  zusätzliche Reihe ist seit BUG-0356 weg: Die Aufteilung misst jetzt
  `tile-bar-space.ts`.
- `14-notifications.css`: die Leiste hält die 48 px der Eck-Glocke jetzt auch
  unter 1280 px frei (bisher nur bei eingeklappter Liste) — sonst reichte die
  Lauter-Taste unter die Glocke.

Der erste E2E-Beweis („rechts vom Status-Button") prüfte nur die Reihenfolge im
Kopf, nicht die Lage zu den Layout-Buttons.

## Verifikation

E2E `media-hub.spec.ts` (Desktop-Projekt, 1280 px): Der Mini liegt in der
Kachelleiste rechts vom letzten Layout-Button in derselben Reihe; bei 1200 px
endet er links der Eck-Glocke. Rot ohne Fix, rot ohne Schrumpf-Regel, rot ohne
Eck-Glocke-Reserve.

Messung am E2E-Hub (Mini-Breite · Reihen der Leiste): 1024 px: eigene Reihe · 3;
1200: 308 px, Reihe 1 · 2; 1280: 320 px, Reihe 1 · 2; 1366–1920: 360 px,
Reihe 1 · 2; 2000: 318 px, Reihe 1 · 1; 2560: 360 px, Reihe 1 · 1; Liste
eingeklappt (1280, 1920): 360 px, Reihe 1. Keine Taste verdeckt
(`elementFromPoint` auf allen vier Tasten).
