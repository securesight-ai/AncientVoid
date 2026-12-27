---
id: P0010
title: Kopplung erklärt den Zugang pro Adresse nicht
status: solved
area: pwa
opened: 2026-12-27
updated: 2026-12-27
models: []
adr: []
skills: []
superseded_by:
---

# P0010: Kopplung erklärt den Zugang pro Adresse nicht

**Suspected cause:** Die Kopplungsseite erklärt die getrennte Anmeldung je Browseradresse nicht.

## Attempts

- V1 2026-12-27
  - **Context:** TokenGate, Playwright, lokaler Testhub
  - **Change:** Adresshinweis, aufklappbare Hilfe, animierter Würfel mit Bewegungsreduktion
  - **Why:** Ein neuer Einstieg muss die erneute Anmeldung erklären.
  - **Hypothesis:** Ein sichtbarer Host und kontextbezogene Hilfe beseitigen die fehlende Information.
  - **Expected (before the test):** Vorher fehlt der Adresshinweis. Nachher zeigen beide Breiten den richtigen Host und eine Hilfe. Keine Rotation bei reduzierter Bewegung, kein horizontaler Überlauf bei 360 px.
  - **Result:** Zuerst fehlte der Host. Danach 10 E2E-Fälle und 5 Unit-Tests grün. Die mobile Sichtprüfung zeigte zu wenig Platz am Profilpfeil.
  - **Decision:** adopted
  - **Evidence:** e2e/specs/auth.spec.ts

- V2 2026-12-27
  - **Context:** 390 px, Chromium, deutsche Profilauswahl
  - **Change:** Volle Feldbreite mit Abstand zum Pfeil
  - **Why:** Auswahl und Pfeil lagen zu dicht zusammen.
  - **Hypothesis:** Die verfügbare Breite reicht ohne Kürzung.
  - **Expected (before the test):** Profil vollständig lesbar und 10 Anmeldefälle weiter grün.
  - **Result:** Profil und Pfeil getrennt sichtbar, 10 von 10 Fällen grün.
  - **Decision:** adopted
  - **Evidence:** e2e/specs/auth.spec.ts
