---
id: BUG-0353
slug: mini-player-haengt-ueber-der-uebersicht-statt-neben-den-buttons
status: fixed
severity: S3
area: pwa
instance: dev
commit: "3161f171"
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

## Erwartet

Der Mini-Player sitzt sichtbar neben der Button-Gruppe im Kopf — er gehört zu
den Buttons, nicht an den Rand der Übersicht.

## Repro

1. Medium abspielen (Medium aktiv → Mini rendert).
2. Übersicht ansehen: der Mini hängt links, die Button-Gruppe rechts.

**Ergebnis:** Implementation widerspricht dem Auftragstext; der Nutzer sah den
Widerspruch zuerst.

## Ursache und Fix

Ursache: Mount an erster Stelle der Flex-Reihe im `App.tsx`-Kopf; bei breitem Kopf
rutscht das erste Kind an den Rand. Fix: `<MiniPlayer />` hinter die Button-Gruppe
(hinter die Glocke) ans Ende der Reihe. Der E2E-Test in `media-hub.spec.ts`
prüft jetzt die Lage: der Mini muss rechts vom Status-Button sitzen (rot ohne Fix).

## Verifikation

E2E `media-hub.spec.ts` (Mini-Player-Test mit Lagen-Behauptung) grün; Screenshot
gegen den laufenden Hub: Mini direkt neben der Button-Gruppe.
