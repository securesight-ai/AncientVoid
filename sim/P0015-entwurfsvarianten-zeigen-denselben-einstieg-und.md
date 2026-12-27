---
id: P0015
title: Entwurfsvarianten zeigen denselben Einstieg und verlieren Kartenflächen
status: open
area: pwa
opened: 2026-12-27
updated: 2026-12-27
models: []
adr: []
skills: []
superseded_by:
---

# P0015: Entwurfsvarianten zeigen denselben Einstieg und verlieren Kartenflächen

**Suspected cause:** Gleicher Aufbau und Hintergrund-Reset für Beispieldaten verwischen die Hierarchie.

## Attempts

- V1 2026-12-27
  - **Context:** Mockup P128, Chromium bei 390 und 1160 px
  - **Change:** Kern mit priorisierter Frage und Orbit mit sichtbarer Liste
  - **Why:** Ausgangsvergleich zeigt identische Startseiten.
  - **Hypothesis:** Andere Anordnung und andere Informationsmenge machen den Unterschied unabhängig von Farbe erkennbar.
  - **Expected (before the test):** Frage in A und parallele Sessions in B ohne Scrollen. Alle zehn Screens ohne Floor-Befund bei fünf Breiten.
  - **Result:** Floor 0 bei fünf Breiten, A und B unterscheidbar. Beide ersetzten aber die Übersicht durch eine erfundene Startseite, A zudem in Grün. Der Nutzer will die Übersicht behalten.
  - **Decision:** rejected
  - **Evidence:** docs/mockups/2026-12-27_arbeitsplatz/verify/report.json

- V2 2026-12-27
  - **Context:** Mockup P128, Vorlage ist die echte PWA im Demo-Modus (demo.html, 1440 und 390 px)
  - **Change:** Übersicht nach dem Original mit einklappbaren Leisten, neue Sessions-Seite mit den Karten aus der Seitenliste, alle Seiten in den Farben aus 00-tokens.css
  - **Why:** Nutzervorgabe. Die Übersicht bleibt, dazu kommt ein Raster aller Karten im bisherigen Aussehen.
  - **Hypothesis:** Die Entwürfe wirkten fremd, weil sie nicht von der echten Oberfläche ausgingen.
  - **Expected (before the test):** Karte im Entwurf stimmt in Fläche, Rand, Radius, Innenabstand und Titelschrift mit der echten Karte überein (5 von 5 Werten). Bei 1440 × 900 px sind alle neun Beispielkarten ohne Scrollen im Bild (Variante A). Floor 0 bei fünf Breiten.
  - **Result:** Fläche, Rand, Radius, Innenabstand und Titelschrift gleich (5 von 5). Neun von neun Karten bei 1440 × 900 px sichtbar, in A und B. Floor 0, Reflex 0, neun Finish-Hinweise, überwiegend Maße der Originalkarte. Filter, Einklappen, Hover, Anheften und Tab-Taste im Browser geprüft.
  - **Decision:** adopted für Karten, Farben und Übersicht. Sessions als eigene Seite vom Nutzer verworfen
  - **Evidence:** docs/mockups/2026-12-27_arbeitsplatz/verify/report.json

- V3 2026-12-27
  - **Context:** Mockup P128, Rückmeldung des Nutzers zu V2
  - **Change:** Sessions als Modal hinter dem Icon in der Seitenleiste, zwei Fenster mit sichtbarem Ziel, neue Ansicht zum Lernen von Tasten und Sprache
  - **Why:** Der Nutzer will keine eigene Seite. Die Auswahl soll im zuletzt gewählten Fenster erscheinen.
  - **Hypothesis:** Ein klickbarer Ablauf mit sichtbarem Zielfenster klärt das Verhalten besser als ein Standbild.
  - **Expected (before the test):** Auswahl erscheint in Fenster 2, eine schon offene Session tauscht, nichts steht doppelt. Floor 0 bei fünf Breiten.
  - **Result:** Beides in A und B bestätigt. Floor 0, Reflex 0, 15 Finish-Hinweise. Verdeckte Knöpfe hinter dem Modal sind mit Begründung ausgenommen.
  - **Decision:** open, Auswahl durch den Nutzer steht aus
  - **Evidence:** docs/mockups/2026-12-27_arbeitsplatz/verify/report.json
