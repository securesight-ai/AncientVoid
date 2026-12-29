---
id: P0042
title: Sitzungssteuerung beansprucht Platz und Nachtmeldungen fehlen Kontext
status: open
area: pwa
opened: 2026-12-29
updated: 2026-12-29
models: []
adr: [0179]
skills: []
superseded_by:
---

# P0042: Sitzungssteuerung beansprucht Platz und Nachtmeldungen fehlen Kontext

**Suspected cause:** Feste Zeilen im Startdialog und ständig sichtbare Steuerung, fehlende Einordnung der Warnungen.

## Attempts

- V1 2026-12-29
  - **Context:** Codex, lokaler Arbeitsbaum, Chromium, npm offline
  - **Change:** Desktoplayout, Fokussteuerung, Diagnose und Nachtprüfung
  - **Why:** Platz für Gespräch und nachvollziehbare Meldungen
  - **Hypothesis:** Kontextabhängige Sichtbarkeit und getrennte Befunde helfen.
  - **Expected (before the test):** Standarddialog bei 1366×768 ohne Scrollen, Optionen erst bei Fokus, wiederholte Befunde ohne Duplikate.
  - **Result:** 188 px Überlauf vor dem Umbau, danach maximal 1 px mit Claude. Exit-Code 0 reproduzierte den Fehlalarm. CSS allein verlor beim Wechsel zum Modell den Fokus, der erste Schalter sprang während PUT zurück. Fokus innerhalb der Eingabe und optimistisches Speichern mit Rücknahme behoben beides. Mobil war der exakte Label-Selektor instabil, die Combobox ist über ihre Rolle erreichbar.
  - **Decision:** Lokal übernommen. Live-Prüfung offen, Vermittler sperrt /api/notifications, Zugangsvorschlag mit Reporter-Token 403. Keine Veröffentlichung von Paketbefunden. OSV-Antworten im Test simuliert.
  - **Evidence:** 30 Fälle in notifications.test.ts, paket-check.test.ts, traum-lauf.test.ts, policy-netz.test.ts. Chromium 7 Fälle in session-bedienung und notifications, 3 in chat-stufen inkl. 360 px, 3 in composer-kopfzeile und modus-modell. Lint, Typecheck, check:arch, check:di und check:i18n grün.

- V2 2026-12-29
  - **Context:** Codex, lokaler Hub und PWA, Vermittler
  - **Change:** Opt-in, Uhrzeit, Modell und Entscheidung je Paketbefund, Zugangskarte prüfen
  - **Why:** Nutzer möchte Freigaben selbst im Chat treffen.
  - **Hypothesis:** Reporter-Rechte verhindern bereits den Vorschlag. Bisher fehlt die Entscheidung je Befund.
  - **Expected (before the test):** Ohne Aktivierung null Abfragen, bei Nein null Veröffentlichungen, Ja höchstens ein Issue je Befund. Vorschlag erreicht die Karte oder liefert einen konkreten Sperrgrund.
  - **Result:** 403 reproduziert, Standard war true. Nach der Änderung antwortet lokal die eigene Route und Chromium durchläuft die Karte mit Testvermittler. Der laufende Hub antwortet weiter mit 403. Die alte Erwartung an den Traumtakt scheiterte nach Entkopplung der Stunde. Die Typprüfung fand optionale Felder nach Spread, jetzt wird das Ergebnis validiert.
  - **Decision:** Sitzungsgebundene Meldung und Opt-in übernehmen. Die Systemregel hub-lesen bleibt nach ADR-0170 außerhalb der Gerät-Regeln.
  - **Evidence:** access.routes.test.ts, zugang.test.ts, paket-check.test.ts, session-bedienung.spec.ts und zugaenge-eingabe.spec.ts (3 Chromium-Fälle).

- V3 2026-12-29
  - **Context:** Codex, lokaler Hub, Chromium mit Testdaten
  - **Change:** Modellliste auf Abruf, getrennte Entscheidungen, Prüfung von Wiederanlauf und Fleet-Grenze
  - **Why:** Auswahl und Überprüfung ohne echten Versand ermöglichen.
  - **Hypothesis:** Ein freies ID-Feld reicht für die gewünschte Auswahl nicht. Die Sitzungsroute soll lokal bleiben.
  - **Expected (before the test):** Ein Modell nach aktiver Abfrage auswählbar, kein zweiter POST nach unklarem Versand, Fleet erhält 403.
  - **Result:** 48 Tests grün. Die Modellwahl blieb nach Neuladen erhalten. Ein POST trotz Doppelklick, kein zweiter Versand nach Timeout und Neustart. Fremde Sitzung und Fleet erhielten 403. Der i18n-Check beanstandete ein Alias und den OSV-Text, nach Katalogkorrektur grün. Die Referenzprüfung bekam in der Sandbox keine Ausgabe, außerhalb grün.
  - **Decision:** Lokal übernehmen. Echte Vermittlerzugänge für github-issues und paket-modell fehlen. Live-Hub weist auch den sitzungsgebundenen Vorschlag ab. Kein echter Versand.
  - **Evidence:** paket-dienste.test.ts, paket-check.test.ts, traum-lauf.test.ts, access.routes.test.ts, zugang.test.ts, policy.test.ts, policy-netz.test.ts. Chromium Desktop und Mobil je zwei Fälle in session-bedienung.spec.ts sowie die Zugangskarte in zugaenge-eingabe.spec.ts auf Desktop.

- V4 2026-12-29
  - **Context:** Architekturprüfung gegen origin/main, N25 war 18 statt 9
  - **Change:** Datenzugriffe der Paketentscheidung nach application verlegen
  - **Why:** Die Ansicht soll nur darstellen.
  - **Hypothesis:** Die neun zusätzlichen Treffer stammen aus der neuen Ansicht.
  - **Expected (before the test):** N25 wieder höchstens 9 und beide Entscheidungen in Chromium weiterhin möglich.
  - **Result:** check:architektur grün gegenüber origin/main. Vier Browserfälle grün. Lint, Typecheck, check:di, check:arch und check:i18n grün.
  - **Decision:** Hook übernehmen, Live-Abnahme bleibt offen.
  - **Evidence:** use-paket-entscheidung.ts und session-bedienung.spec.ts, Desktop und Mobil.
