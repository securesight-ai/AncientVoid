---
id: P0087
title: Chat öffnet das Zugangsformular extern und wechselt bei unbekannter App-Adresse das Netz
status: open
area: pwa
opened: 2026-12-31
updated: 2026-12-31
models: []
adr: [0200]
skills: []
superseded_by:
---

# P0087: Chat öffnet das Zugangsformular extern und wechselt bei unbekannter App-Adresse das Netz

**Suspected cause:** Der Dialog ruft window.open auf und die erste App-Adresse fehlt im Hub-DTO.

## Attempts

- V1 2026-12-31
  - **Context:** Codex, b36ade614, Vitest und Chromium mit zwei simulierten Netzen.
  - **Change:** Primäre App-Adresse, unbekanntes Netz, eingebettete Eingabe und expliziter Fensterweg prüfen.
  - **Why:** Am Handy öffnet sich der Browser und möglicherweise das falsche Netz.
  - **Hypothesis:** Die App wählt bei fehlender Zuordnung die erste Adresse. Der Dialog kennt nur Popups.
  - **Expected (before the test):** Vorher fehlen primäre Adresse und Rahmen, unbekannte Adresse nimmt Tailscale. Danach kein Netzwechsel, eine Seite bis zum expliziten Fensterwunsch, Probe erfolgreich und kein Wert im Chat. Lint, Typen und i18n grün.
  - **Result:** Zwei rote Unit-Tests, danach 6/6 grün. Mobil vorab kein Rahmen, danach Karte und Ablehnen grün. Beim leeren Formular scheiterte die Testattrappe an null.replace.
  - **Decision:** Leeres Fragment auch in der Attrappe zulassen.
  - **Evidence:** broker-link-entry.test.ts, proposal-domain.test.ts und zugaenge-eingabe.spec.ts.

- V2 2026-12-31
  - **Context:** Gleiche Versionen, mobile und Desktop.
  - **Change:** Testformular ohne Vorschlag und Browser-Ausweichweg prüfen. Vor der Eingabe Bildschirm aufnehmen.
  - **Why:** Der Fehler der Attrappe wurde erst im Rahmen sichtbar.
  - **Hypothesis:** Ein leeres Formular braucht keine Dekodierung.
  - **Expected (before the test):** Alle fünf Fälle grün, keine Ausnahme, Rahmen und richtige Zieladresse sichtbar.
  - **Result:** 5/5 Browserfälle grün. Lint und Typen grün. check:i18n meldete eine Abweichung vom Generator. Bildschirm zeigt einen überholten Hinweis zum Öffnen.
  - **Decision:** Texte aus dem Katalog erzeugen und Hinweis auf Zertifikatauswahl korrigieren.
  - **Evidence:** zugaenge-eingabe.spec.ts, data/p124-mobile.png.

- V3 2026-12-31
  - **Context:** Gleicher Prüfstand. Katalog statt erzeugter Datei.
  - **Change:** Hinweise für Rahmen und Fenster, echte Broker-Formtests ergänzend ausführen.
  - **Why:** Ein TLS-Fehler belegt kein fehlendes Zertifikat.
  - **Hypothesis:** Erzeugung aus features.json beseitigt die Abweichung.
  - **Expected (before the test):** Null i18n-Drift, Broker-, Hub-, PWA-, Browserfälle und lokale Strukturprüfungen grün.
  - **Result:** 16/16 Tests in drei Dateien und 5/5 Browserfälle grün. i18n ohne Drift, Lint, Typen, IDs, Kontext, Zeilenbudget, Architektur und DI grün.
  - **Decision:** Zur Kreuzprüfung vorlegen. Der Live-Hub hat fremde Änderungen. Kein Neustart. Das echte Gerätezertifikat bleibt Teil der Geräteabnahme.
  - **Evidence:** BUG-0517, #2113, entry-form.test.ts, broker-link-entry.test.ts, proposal-domain.test.ts und zugaenge-eingabe.spec.ts. Die Browserprobe simuliert den Eingabedienst.

- V4 2026-12-31
  - **Context:** Nach beb21947f meldet check:context das Tutorial nach 31 Commits zur Durchsicht.
  - **Change:** Geräteabnahme, Vermittleranleitung und Einstieg auf NetBird und eingebettete Eingabe abgleichen.
  - **Why:** Der alte Gerätetest verlangte das Popup.
  - **Hypothesis:** Die Befehle für den Start bleiben gültig.
  - **Expected (before the test):** Tutorialtests und Kontextprüfung nach Aktualisierung grün.
  - **Result:** check:epics und check:context grün, Tutorial vor und nach der Anpassung je 2/2 grün.
  - **Decision:** NetBird als eigenen Zugang erklären, T000.72 prüft die Einbettung vor dem Browserweg.
  - **Evidence:** tutorial-schritte.test.ts, EPIC-000, docs/tutorial-erste-schritte.md.
