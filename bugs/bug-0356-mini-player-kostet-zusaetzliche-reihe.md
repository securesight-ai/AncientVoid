---
id: BUG-0356
slug: mini-player-kostet-zusaetzliche-reihe
status: done
severity: S3
area: pwa
instance: dev
commit: "fe7b21f9"
forge: "https://github.com/securesight-ai/AncientVoid/issues/793"
epic: EPIC-P104
created: 2026-12-04
reporter: Nutzer (Live-Betrieb, omarchy)
---

# BUG-0356 — Mini-Player kostet eine zusätzliche Reihe in der Kachelleiste

## Gesehen

Mit laufendem Medium wandern die Kachel-Aktionen (Fokus, Tauschen, Layout, Schließen
samt Tastatur-Zeile) in eine zweite Reihe, sobald zwischen Layout-Buttons und Aktionen
keine 260 px für den Mini-Player bleiben. Am E2E-Hub gemessen: bei 1920 px ist die
Leiste ohne Medium 60 px hoch, mit 97 px — die zweite Reihe ist links leer.
Nutzervotum 04.12.: „ich will keinen Platz verschwenden".

## Erwartet

Die Leiste ist mit Mini-Player so hoch wie ohne. Der Mini nimmt den Platz rechts der
Layout-Buttons, höchstens seine natürliche Breite; reicht er nicht, gibt die
Tastatur-Zeile nach (Ellipsis bis weg). Für die Tasten allein bleibt kein Platz: kein Mini.

## Repro

1. Medium abspielen (Medium aktiv → Mini rendert).
2. PC-Layout ab rund 1830 px Breite ansehen (Stand nach 74bb0b60).

**Ergebnis nach Schritt 2:** eine Reihe mehr als ohne Medium.

**Häufigkeit:** immer

## Ursache und Fix

**Ursache:** `19-media.css` gab dem Mini beim Zeilenumbruch eine Untergrenze von
260 px. Flex bricht nach den hypothetischen Größen um — passt der Mini neben den
Aktionen nicht, weichen die Aktionen aus. Ohne Untergrenze bekäme er nur den Rest der
Reihe; mehr kann Flex nicht: was den Umbruch nicht beeinflussen darf, nimmt auch an der
Platzverteilung nicht teil.

**Fix:** die Platzteilung wird gemessen (`features/workspace/tile-bar-space.ts`).

- `miniSpace` (rein): freier Platz rechts der Layout-Buttons, bei Bedarf anteilig aus
  der Tastatur-Zeile; darunter 150 px (Glyph und drei Tasten) kein Mini.
- `watchTileBarSpace`: misst die Leiste ohne Mini und setzt `--mini-w`, `--hint-w`,
  `data-mini-off` und `data-hint-off`; beobachtet Größe und Inhalt der Leiste. Der
  Zeilenumbruch bleibt genau wie ohne Mini.
- Die Tastatur-Zeile steht, solange der Mini sichtbar ist, mit Ellipsis statt Umbruch.

## Verifikation

E2E `media-hub.spec.ts` (Desktop-Projekt): Leistenhöhe mit Mini gleich der ohne bei
1280, 1920, 1200 und 1688 px; Mini rechts vom letzten Layout-Button in derselben
Reihe, endet in der Leiste, schneidet keine eigenen Tasten ab; nach dem Ende des
Mediums ist die Tastatur-Zeile wieder da. Rot vor dem Fix (1920 px: 60 → 97 px), rot
mit stehengebliebenem `hidden` nach Medienende. Unit `tile-bar-space.test.ts`: fünf
Fälle.

Messung am E2E-Hub (Höhe ohne · mit · Mini-Breite · Tastatur-Zeile): 800–960 px:
gleich · kein Mini; 1024: 120 · 120 · 180 · ganz; 1280: 97 · 97 · 318 · ganz;
1688: 60 · 60 · 283 · weg; 1800: 60 · 60 · 344 · 51 px; 1920: 60 · 60 · 344 · 171 px;
2560: 60 · 60 · 344 · ganz.
