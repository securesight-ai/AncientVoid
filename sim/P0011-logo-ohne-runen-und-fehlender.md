---
id: P0011
title: Logo ohne Runen und fehlender Einstieg in den Entwurfsvergleich
status: solved
area: pwa
opened: 2026-12-27
updated: 2026-12-27
models: []
adr: []
skills: []
superseded_by:
---

# P0011: Logo ohne Runen und fehlender Einstieg in den Entwurfsvergleich

**Suspected cause:** Der Router verwirft den Query-Teil der Entwurfslinks. Der Demo fehlen die Beispieldaten. Die Anmeldung zeichnet nur einen geometrischen Platzhalter.

## Attempts

- V1 2026-12-27
  - **Context:** Chromium und Vitest, Demo und lokaler Hub
  - **Change:** Direktlink, Demo-Satz und Originalmotiv mit Runen
  - **Why:** Ein Klick soll zum Entwurf führen und die Kopplung die Marke zeigen.
  - **Hypothesis:** Route und Datenquelle fehlen unabhängig voneinander.
  - **Expected (before the test):** Vorher kein Direktaufruf und keine Logoebenen. Danach ein sichtbarer Entwurf, zwei Vergleichsrahmen, Logo und Runen mit Bewegungsreduktion.
  - **Result:** Erst alle drei E2E-Fälle rot, dann alle drei grün. Webfont-unabhängige Darstellung noch offen.
  - **Decision:** adopted
  - **Evidence:** mockups-seite.spec.ts, demo-build.spec.ts, auth.spec.ts

- V2 2026-12-27
  - **Context:** Mobile Browser ohne Runenfont
  - **Change:** Wechselnde SVG-Paare und Energiepulse am Original
  - **Why:** Schriftunterstützung hängt vom Gerät ab.
  - **Hypothesis:** Pfade beseitigen die Abhängigkeit von Systemschriften.
  - **Expected (before the test):** Zwei Bänder wechseln ihre Zeichen, bei reduzierter Bewegung steht das Logo still. Die drei Browsertests bleiben grün.
  - **Result:** Alle neun gezielten Browserfälle grün. Nach dem Demo-Bau bestand die Architekturprüfung, während des Baus fehlte vorübergehend dist-demo/sw.js.
  - **Decision:** adopted
  - **Evidence:** e2e/specs/auth.spec.ts
