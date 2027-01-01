---
id: P0089
title: Login-Sonderzeichen und englische Statuszählung
status: open
area: pwa
opened: 2027-01-01
updated: 2027-01-01
models: []
adr: []
skills: []
superseded_by:
---

# P0089: Login-Sonderzeichen und englische Statuszählung

**Suspected cause:** Zeichendarstellung unklar, Plural hängt deutsches n an.

## Attempts

- V1 2027-01-01
  - **Context:** Playwright, mobile, auth.spec.ts
  - **Change:** Kopplung mit Sonderzeichen und Hilfetext als Bild prüfen.
  - **Why:** Nutzerbild zeigt nur Freigaben.
  - **Hypothesis:** Zeichen im Profil oder Token-Hinweis werden fehlerhaft gerendert.
  - **Expected (before the test):** Unbekannt, erste Messung auf Deutsch.
  - **Result:** 1/1 grün. Umlaute, & und deutsche Anführungen im Bild korrekt.
  - **Decision:** Login-Ursache offen, Zeichentest ergänzen.
  - **Evidence:** auth.spec.ts, mobile Testansicht.
- V2 2027-01-01
  - **Context:** Playwright, Demo und TokenGate, Mobilgerät und Desktop.
  - **Change:** Englische Freigaben und deutsche Sonderzeichen prüfen.
  - **Why:** Status im Nutzerbild enthält Approvaln und 1 errors.
  - **Hypothesis:** Festes Suffix und unveränderlicher Plural.
  - **Expected (before the test):** Englisch zunächst rot, nach Katalogwahl 2 Approvals open. Login bleibt grün.
  - **Result:** Vitest reproduzierte „1 errors“ und „9 Approvaln“. Demo zweimal rot. Mit Katalog 3/3 Unit und 4/4 Browser grün.
  - **Decision:** Wortformen übernommen. Login nicht reproduziert, Bild des betroffenen Textes ausstehend.
  - **Evidence:** connection-badge.test.ts, demo-build.spec.ts, auth.spec.ts, BUG-0519.
- V3 2027-01-01
  - **Context:** Gemeinsame Prüfung P0088 und P0089 auf 393fa4e3b.
  - **Change:** Lint, Typen, Katalog, Grenzen und Kontext prüfen.
  - **Why:** Änderungen reichen von der Hub-Verdrahtung bis zur Übersetzung.
  - **Hypothesis:** Alle Aufrufer erfüllen den neuen internen Port.
  - **Expected (before the test):** Keine Typfehler und keine Regelverletzung.
  - **Result:** Alle genannten Prüfungen sowie check:ids, check:max-lines und check:di grün.
  - **Decision:** Änderungen einreichen, keine Änderung der Anmeldung ohne Repro.
  - **Evidence:** npm run typecheck, lint, check:i18n, check:arch und check:context.
