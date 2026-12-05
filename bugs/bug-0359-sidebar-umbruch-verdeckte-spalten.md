---
id: BUG-0359
slug: sidebar-umbruch-verdeckte-spalten
status: done
severity: S2
area: pwa
instance: dev
commit: "eed9b9c0"
forge: "https://github.com/securesight-ai/AncientVoid/issues/808"
epic: EPIC-P104
created: 2026-12-05
reporter: Agent (OpenCode), Lauf zu #795
---

# BUG-0359 — Sidebar am PC bricht bei wenig Fensterhöhe in verdeckte Spalten um

## Gesehen

Am PC (ab 700 px Breite) zeigt die Leiste links bei 1280 × 800 auf der Übersicht nur noch
„Sidebar minimieren“: kein Eintrag (Start, Suchen, …, Einstellungen) ist zu sehen. Klickt
man einen Eintrag an — in den E2E-Läufen „Einstellungen“ —, verschiebt sich die Leiste
waagerecht, und „Sidebar minimieren“ steht außerhalb des Bilds. Ab rund 884 px Fensterhöhe ist
alles da. Aufgefallen mit dem 17. Eintrag „Analyse“ (#775); davor waren es 16.

## Erwartet

Die Sidebar bleibt eine Spalte: „Sidebar minimieren“, die Einträge und „Sidebar
konfigurieren“ stehen in der Leiste. Reicht die Höhe nicht, scrollen die Einträge in der
Leiste (`.sidebar-entries`) — so hatte die Regel es schon gemeint.

## Repro

1. Hub starten, PWA am PC öffnen, Fenster auf 1280 × 800 bringen (oder kleiner in der Höhe).
2. Übersicht ansehen.

**Ergebnis nach Schritt 2:** In der Leiste links steht nur „☰“; die Einträge fehlen.

**Häufigkeit:** immer, unter rund 884 px Fensterhöhe bei Standardschriftgröße (17 Einträge à
44 px, zwei feste Knöpfe, Leistenabstand 28 px)

## Ursache und Fix

**Ursache:** `10-voice-and-dock.css` gibt jedem `.dock` `flex-wrap: wrap` — gemeint für die
Reihe des Handydocks. Die PC-Sidebar (`21-icon-rail.css`, `.split-list .sidebar`) dreht die
Richtung auf `column` und lässt den Umbruch stehen. Flex bricht nach den hypothetischen
Größen um: Passt die Summe aus „☰“, Eintragsblock (17 × 44 = 748 px) und „Konfigurieren“
nicht in die Leistenhöhe, entstehen drei Spalten nebeneinander. Gemessen am E2E-Hub bei
1280 × 800: „☰“ bei 0–55 px, die Einträge bei 59–114 px, „Konfigurieren“ bei 118–173 px —
die Leiste ist 56 px breit und verdeckt den Rest (`overflow: hidden`). Ein Klick auf einen
Eintrag scrollt sie um 59 px, und „☰“ landet bei −59 px. Mit 16 Einträgen passten „☰“ und
Einträge noch in die erste Spalte; nur „Konfigurieren“ lag verdeckt in der zweiten —
deshalb fiel es erst mit #775 auf.

**Fix:** `flex-wrap: nowrap` für `.split-list .sidebar`. Der Eintragsblock schrumpft in der
Höhe (`min-height: 0`) und scrollt.

## Verifikation

E2E `navigation.spec.ts` (Desktop): bei 1280 × 800 liegen alle Knöpfe der Sidebar in der
Leiste, der letzte Eintrag und „Sidebar konfigurieren“ sind erreichbar. Rot vor dem Fix
(18 Knöpfe außerhalb der Leiste), grün danach. `breiten.spec.ts` (Schriftskala und vier
Breiten; Mobil-, Tablet- und Desktop-Projekt) war seit #775 rot („abgeschnitten
button.dock-item „Sidebar minimieren““) und ist grün.
