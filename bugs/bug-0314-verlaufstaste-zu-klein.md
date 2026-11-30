---
id: BUG-0314
slug: verlaufstaste-zu-klein
status: done
severity: S3
area: pwa
instance: dev
commit: "7cb136e5"
forge: "https://github.com/securesight-ai/AncientVoid/issues/592"
epic: "EPIC-P94"
created: 2026-11-30
reporter: "Agent, Playwright-Repro (EPIC-P94 T94.1)"
---

# BUG-0314 — Verlaufstaste unterschreitet die Mindesthöhe

## Gesehen

Der Knopf „↓ Verlauf“ im Composer unterschritt im Test-Hub an 412 und 800
CSS-Pixel Breite die 44-Pixel-Schwelle und an 1280 und 1600 CSS-Pixel
Breite die 30-Pixel-Schwelle. Messung bei 100 % Skalierung nach Ende des
Einflugs mit `e2e/specs/breiten.spec.ts`.

## Erwartet

Das Verlaufsziel folgt der Standardgröße für Touch bzw. Maus. Bei 390 ×
844 ohne Tastatur bleibt mindestens die halbe Höhe für den Chat.

## Fix und Nachweis

`05-composer.css` verwendet `--target`. Der mobile Dock-Innenabstand
berücksichtigt den Freiraum, den das größere Ziel bereits mitbringt.
Die vier Breiten und die Leseflächen-Schwelle bestanden zusammen alle
zwölf Ausführungen mit drei Wiederholungen.
