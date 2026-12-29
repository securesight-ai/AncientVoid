---
id: P0067
title: AncientStudio als App im privaten Netz
status: solved
area: pwa
opened: 2026-12-29
updated: 2026-12-29
models: []
adr: [0189]
skills: []
superseded_by:
---

# P0067: AncientStudio als App im privaten Netz

**Suspected cause:** Loopback des Handys erreicht den Studio-Dienst am Hub nicht.

## Attempts

- V1 2026-12-29
  - **Context:** P115, P125, NetBird
  - **Change:** Native Studio-Karte und feste Socket-Routen.
  - **Why:** HTTPS des Hubs und Fensterverwaltung wiederverwenden.
  - **Hypothesis:** Mit Geräteauthentifizierung bleibt Studio im selben Ursprung.
  - **Expected (before the test):** Menü, eigenes Fenster, Status und Medien funktionieren. Agent erhält 403.
  - **Result:** Typprüfung und i18n nach Korrektur der Buttonvariante und Beschriftung grün. 81 Tests, Agent 403 und ohne Token 401. Drei Browserformate mit echtem Panel an TestHub erfolgreich. Live-Kiosk neu gestartet, PWA über NetBird auf Evo bytegleich. Authentifizierter Abruf des laufenden Hubs über den Vermittler noch offen.
  - **Decision:** Lokal aktiviert, Übernahme in die nächste Version offen.
  - **Evidence:** e2e/specs/apps-studio.spec.ts, /tmp/studio-pw2, /tmp/stv, ADR 0189.

- V2 2026-12-29
  - **Context:** Regie aus Studio 010, P115/P125 K10.
  - **Change:** Feste POST-Routen mit Versionsnummer und Projektinhalt, native Formulare.
  - **Why:** Änderungen testbar machen und konkurrierende Fenster erkennen.
  - **Hypothesis:** Mit Versionskonflikt 409 überschreibt kein zweites Fenster den Entwurf.
  - **Expected (before the test):** Typen, Katalog, Gerätetest und drei Browsergrößen grün, Prüflauf ohne Render.
  - **Result:** 81 App-Tests und drei Formate mit laufendem Panel grün. Erster i18n-Lauf wegen Alias und Seed-Label rot, nach Katalogkorrektur grün. Erster NetBird-Abruf 502 kurz nach Neustart, Wiederholung bytegleich.
  - **Decision:** Versionspflicht für Render, feste Ziele, getrennte Timingvorschau und manueller Abgleich nach Besitzerverlust. Reguläre Übernahme offen.
  - **Evidence:** /tmp/regie-live-pw, /tmp/regie-vit, e2e/specs/apps-studio.spec.ts, Studio 010.

- V3 2026-12-29
  - **Context:** Regie 010, AS15
  - **Change:** Shotnavigation, Vergleich und lokale Montage
  - **Why:** Auswahl und Render trennen
  - **Hypothesis:** Mit expliziter Version bleibt der Vergleich reproduzierbar
  - **Expected (before the test):** Typen, Katalog und drei Fenstergrößen grün, Auswahl ohne Submit
  - **Result:** 81 App-Tests, Typen und Sprache nach zwei Literalfixes grün. Erste schmale Ansicht verdrängte Regie. Nach Umordnung 6 Browserprüfungen grün. Echte v1 am TestHub, A/B mit zwei Testfilmen, keine POST bei Vergleich. Kiosk aktualisiert.
  - **Decision:** Versionspfade und lokale Montage übernehmen, keine Veröffentlichung.
  - **Evidence:** /tmp/as11-pw3, Studio sim/011-montage.md, material/nachweise/AS15
