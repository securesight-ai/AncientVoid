---
id: P0042
title: Sitzungssteuerung beansprucht Platz und Nachtmeldungen fehlen Kontext
status: open
area: pwa
opened: 2026-12-29
updated: 2026-12-29
models: []
adr: []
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
