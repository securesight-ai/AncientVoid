---
id: BUG-0313
slug: glocke-schliessen-zoom
status: done
severity: S3
area: pwa
instance: dev
commit: "7cb136e5"
forge: "https://github.com/securesight-ai/AncientVoid/issues/585"
epic: "EPIC-P94"
created: 2026-11-30
reporter: "Agent, Playwright-Repro (EPIC-P94 T94.1)"
---

# BUG-0313 — Schließen-Taste im Benachrichtigungs-Panel bei 160 % abgeschnitten

## Gesehen

Bei 390 × 844 CSS-Pixeln und UI-Skalierung 160 % bleibt das Panel selbst im
Bild. Der Titel und der Ton-Schalter drücken die Schließen-Taste über den
rechten Panel-Rand. Der Ausschnitt der Taste hat kein sichtbares Symbol.

## Erwartet

Die Schließen-Taste bleibt vollständig im Panel und lässt sich antippen.

## Repro

1. Im Playwright-Test-Hub die UI-Skalierung auf 160 % stellen.
2. Die Glocke öffnen und den Einflug abwarten.
3. Die rechte Kante der Schließen-Taste messen.

Gemessen am 30.11.2026 auf Chromium im Projekt `mobile`: rechte
Tastenkante 424,38 px bei 390 px Viewport-Breite. Der Fall trat auch nach
abgeschlossener Fensteranimation auf.

## Fix und Nachweis

`apps/pwa/src/app/styles/14-notifications.css` erlaubt dem Titel im
Flex-Kopf zu schrumpfen und umzubrechen. So bleibt Platz für beide Tasten
in ihrer vorgesehenen Größe.

`e2e/specs/notifications.spec.ts` prüft die vollständige Lage des Panels
und der Schließen-Taste bei 100, 120 und 160 % und schließt anschließend per
Klick. Alle drei Fälle waren nach dem Fix je dreimal grün.
