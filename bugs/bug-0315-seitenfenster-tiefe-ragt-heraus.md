---
id: BUG-0315
slug: seitenfenster-tiefe-ragt-heraus
status: done
severity: S3
area: pwa
instance: dev
commit: "7cb136e5"
forge: "https://github.com/securesight-ai/AncientVoid/issues/593"
epic: "EPIC-P94"
created: 2026-11-30
reporter: "Agent, Playwright-Repro (EPIC-P94 T94.1)"
---

# BUG-0315 — Tiefeneffekt vergrößert Seitenfenster über den Rand

## Gesehen

In `e2e/specs/zoom-flaechen.spec.ts` lagen Dateibaum und Browser bei
einzelnen Kombinationen aus Schriftgröße und UI-Zoom neben ihrem
vorgesehenen Fensterrand. Im rot gelaufenen Raster ragte die
Datei-Schublade bei 130 % Zoom um bis zu 4 CSS-Pixel rechts heraus.

## Erwartet

Die geöffneten Seitenfenster bleiben im Viewport und enden nach dem
Einflug am unteren Fensterrand. Ihre eigene Fläche darf intern scrollen.

## Fix und Nachweis

Der Einflug in `61-depth3d.css` endet an der natürlichen Position des
Fensters. Der Tiefeneffekt während des Flugs und die Milchglasfläche
bleiben sichtbar. Die Zoom-Tests warten vor der Kantenmessung auf diese
Endposition. Dateibaum und Browser bestanden das Zoom-Raster.
