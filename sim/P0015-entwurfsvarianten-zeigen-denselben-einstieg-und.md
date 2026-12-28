---
id: P0015
title: Entwurfsvarianten zeigen denselben Einstieg und verlieren Kartenflächen
status: open
area: pwa
opened: 2026-12-27
updated: 2026-12-28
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
  - **Decision:** adopted als Richtung, Rückmeldung des Nutzers vom 28.12.2026: „viel besser“. Wahl von A oder B steht aus. Dauerhaft sichtbare Kürzel verworfen
  - **Evidence:** docs/mockups/2026-12-27_arbeitsplatz/verify/report.json

- V4 2026-12-28
  - **Context:** Mockup P128, Rückmeldung des Nutzers zu V3
  - **Change:** Ein Würfel und ein Farbverlauf hinter allen Ansichten statt je Fenster, Kürzel als kurzes Pop-up von unten, neue Einstellungsseite mit Schaltern
  - **Why:** Der Nutzer mag den Würfel und will ihn überall. Kürzel sollen nicht dauerhaft sichtbar sein.
  - **Hypothesis:** Eine gemeinsame, sehr schwache Ebene verbindet die Ansichten, ohne das Lesen zu stören.
  - **Expected (before the test):** unknown, first measurement
  - **Result:** Floor 0, Reflex 0, 18 Finish-Hinweise. Erster Stand verdeckte kurz „Ablehnen“ und „Senden“, nach dem Verschieben in 14 von 14 Klickproben kein Knopf verdeckt. Der Hinweis verschwindet jedes Mal. Beide Schalter entfernen nur ihre Ebene.
  - **Decision:** adopted, vom Nutzer am 28.12.2026 bestätigt. Würfel kleiner und Hintergrund schwächer
  - **Evidence:** docs/mockups/2026-12-27_arbeitsplatz/verify/report.json

- V5 2026-12-28
  - **Context:** Mockup P128, Rückmeldung des Nutzers zu V4
  - **Change:** Würfel von 86 auf 66 % der Fensterhöhe und von 13 auf 9 % Deckkraft, Verlauf um ein Drittel schwächer, neue Ansicht „Weiterer Bildschirm“
  - **Why:** Der Nutzer will den Hintergrund dezenter und die ganze Übersicht auf mehreren Bildschirmen.
  - **Hypothesis:** Der Würfel bleibt auch kleiner und schwächer als Form erkennbar.
  - **Expected (before the test):** unknown, first measurement
  - **Result:** Floor 0, Reflex 0, 20 Finish-Hinweise. Würfel auf den Bildern bei 1440 und 1000 px noch erkennbar, am Handy kaum. Klickwege unverändert in Ordnung.
  - **Decision:** adopted, Rückmeldung des Nutzers vom 28.12.2026. Nachgezeichnetes Logo verworfen
  - **Evidence:** docs/mockups/2026-12-27_arbeitsplatz/verify/report.json

- V6 2026-12-28
  - **Context:** Mockup P128, Rückmeldung des Nutzers zu V5
  - **Change:** Echter Runenwürfel statt Nachzeichnung in Terminal, Notizen, Provider-Status und Automationen, in der Kopfzeile 40 statt 30 px und dreifach gelegt
  - **Why:** Der Nutzer will überall den Würfel der App.
  - **Hypothesis:** Die einfache Maske ist in kleinen Größen zu durchsichtig, darum wirkte auch der echte Würfel blass.
  - **Expected (before the test):** Keine Nachzeichnung mehr in den 16 Ansichten, Floor 0, Kopfzeile bei 360 px ohne Umbruch.
  - **Result:** Erfüllt. Keine Nachzeichnung, Floor 0, Reflex 0, 20 Finish-Hinweise.
  - **Decision:** open, Rückmeldung steht aus
  - **Evidence:** docs/mockups/2026-12-27_arbeitsplatz/verify/report.json

- V7 2026-12-28
  - **Context:** PWA, Umsetzung T128.15 und T128.20, Demo-Bau, Chromium
  - **Change:** Ebene als `#app::before` (Verlauf) und `#app::after` (Würfel), zwei Schalter unter Darstellung, Kacheln und Karten leicht durchlässig, Würfel in der Kopfzeile 40 px
  - **Why:** Die bestätigte Richtung aus V4 bis V6 soll in der echten App gelten.
  - **Hypothesis:** Zwei unbewegte Pseudo-Elemente ohne Unschärfe kosten beim Scrollen nichts und lassen Text lesbar.
  - **Expected (before the test):** Text mindestens 4,5 : 1 in beiden Themen über der stärksten Stelle, jeder Schalter entfernt nur seine Ebene, Scrollen mit vier Fenstern ohne messbaren Unterschied.
  - **Result:** Kontrast gerechnet mit allen drei Farben übereinander: mindestens 4,5 : 1 für `--fg` und `--fg-dim`, hell und dunkel. Scrollen mit vier Fenstern, Median aus fünf Runden: an p50 16,7 ms und p95 18,9 ms, aus p50 16,7 ms und p95 18,0 ms.
  - **Decision:** adopted, die Abnahme am echten Gerät steht in EPIC-000
  - **Evidence:** apps/pwa/test/app/backdrop.test.ts, e2e/specs/backdrop.spec.ts

- V8 2026-12-28
  - **Context:** PWA mit Hintergrund aus V7, vier schreibende Sessions, Chromium mit und ohne Grafikkarte
  - **Change:** Laufzeit bis zur sichtbaren Zeile gegen den Stand ohne Hintergrund, dann deckende Kacheln und eigene Ebenen
  - **Why:** V7 maß nur das Scrollen. Beim Schreiben malt der Browser anders.
  - **Hypothesis:** Der Browser malt Maske und Verlauf bei jeder neuen Zeile mit.
  - **Expected (before the test):** Kein Unterschied im Median über 5 ms. Falls doch, beheben eigene Ebenen ihn.
  - **Result:** Ohne Grafikkarte 63 statt 53 ms im Median, mit Grafikkarte 58 in beiden Fällen. Eigene Ebenen halfen nicht, deckende Kacheln brachten den größten Teil zurück.
  - **Decision:** Hintergrund bleibt, eigene Ebenen rejected. Wer ohne Grafikkarte arbeitet, schaltet ihn ab
  - **Evidence:** docs/messlauf/2026-12-28-p128-bildschirme-hintergrund.md
