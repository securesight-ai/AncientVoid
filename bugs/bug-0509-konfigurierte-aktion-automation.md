---
id: BUG-0509
slug: konfigurierte-aktion-automation
status: done
severity: S3
area: server
instance: dev
commit: ""
forge: ""
epic: "EPIC-P41"
created: 2026-12-28
reporter: "Beim Bau der Netz-Beobachtung am 28.12.2026 aus dem Quelltext gefunden"
---

# BUG-0509 — Eine konfigurierte Aktion als Automations-Ziel startet nie

## Gesehen

Eine Aktion aus der Hub-Konfiguration (`actions`) lässt sich als Skript-Ziel wählen und speichern, der Lauf
endet aber mit „Unbekannte Aktion“: Die Route bekam die Liste, der Starter nicht.

## Erwartet

Was gespeichert werden kann, startet auch.

## Repro

1. In `hub.config.json` eine Aktion unter `actions` eintragen.
2. Eine Automation mit diesem Skript-Ziel anlegen und „Jetzt“ drücken.

**Ergebnis nach Schritt 2:** übersprungen, „Unbekannte Aktion …“. **Häufigkeit:** immer.

## Behebung

`wireAutomationStack` reicht dieselbe Liste an Route und Starter.

## Tests

E2E `netz-beobachtung.spec.ts` startet eine vom Hub gestellte Aktion am echten Hub.
