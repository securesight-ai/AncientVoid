---
id: P0043
title: Netz-Tab: Fehler sind nur Text, Werte ungerundet, ungemessene Hosts grün
status: solved
area: pwa
opened: 2026-12-29
updated: 2026-12-29
models: []
adr: []
skills: []
superseded_by:
---

# P0043: Netz-Tab: Fehler sind nur Text, Werte ungerundet, ungemessene Hosts grün

**Suspected cause:** Die Übersicht rendert Alarme und Host-Meldungen als reine Listeneinträge ohne Aktion; Plattenwerte gehen ungerundet durch (Peer-Messwerte); die Ampel `ok` heißt nur „kein Alarm“, auch wenn nichts gemessen wurde.

## Attempts

- V1 2026-12-29
  - **Context:** PWA, Playwright (netz-cockpit.spec.ts), vitest (netz-cockpit.test.tsx)
  - **Change:** Fehler (Alarm, Host-Meldung, fehlgeschlagener Dienst) als Knopf, der „Neue Session“ mit Analyse-Auftrag vorbefüllt; Werte gerundet; graue Ampel „nicht gemessen“; Karten so hoch wie ihr Inhalt
  - **Why:** Auftrag: Fehler direkt aus dem Netz-Tab analysieren und beheben lassen
  - **Hypothesis:** Es fehlt nur die Verbindung zum vorhandenen Vorbefüllen des Formulars, keine neue Hub-Route
  - **Expected (before the test):** Klick auf einen Alarm landet auf `#/neu`, das Auftragsfeld nennt Host und Gegenstand; zweiter Klick auf einen anderen Alarm lässt nur einen Auftrag im Feld; bestehende Netz-Specs bleiben grün (bis auf die gerundete Zahl)
  - **Result:** Wie erwartet, auf Desktop und Handy: Klick auf einen Alarm öffnet `#/neu` mit Host, Fehler und Gegenstand; der zweite Klick ersetzt den Auftrag. Netz-, Seitenmenü- und Skill-Vorschlag-Specs 30/30, Netz-Unit-Tests 18/18, Screenshots angesehen.
  - **Decision:** adopted
  - **Evidence:** `e2e/specs/netz-cockpit.spec.ts`, `apps/pwa/test/features/netz/netz-cockpit.test.tsx`
