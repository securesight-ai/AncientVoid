---
id: P0088
title: Traumlauf fragt täglich nach Neustart alter Jobs
status: solved
area: hub
opened: 2027-01-01
updated: 2027-01-01
models: []
adr: []
skills: []
superseded_by:
---

# P0088: Traumlauf fragt täglich nach Neustart alter Jobs

**Suspected cause:** Alle Benutzer-Units werden vorgeschlagen, nur Nein pausiert.

## Attempts

- V1 2027-01-01
  - **Context:** Vitest, SQLite, acht fehlgeschlagene Benutzer-Units (zwei temporär, sechs Timer).
  - **Change:** Nicht im Soll stehenden Job und Ablauf mit Folgetagen simulieren.
  - **Why:** Ein Neustart könnte ein altes Deployment wiederholen.
  - **Hypothesis:** Fehlender Soll-Abgleich und fehlende Pause bei timed_out erzeugen tägliche Karten.
  - **Expected (before the test):** Vorher zwei rote Fälle, danach nur der passende ausgefallene Dienst, keine Wiederholung vor Tag sieben.
  - **Result:** Zwei Regressionen rot, nach Soll- und Statusprüfung sowie siebentägigem Abstand 10/10 grün.
  - **Decision:** Übernommen. Kritische Meldungen separat beibehalten, keine Freigabe erteilen.
  - **Evidence:** traum-lauf.test.ts, push.test.ts, BUG-0518.
- V2 2027-01-01
  - **Context:** systemd --user, zwei temporäre Rollouts vom Vortag.
  - **Change:** Nur deren veralteten Fehlerstatus nach Prüfung von Transient, Zustand und Zeitpunkt quittieren.
  - **Why:** Einmalaufträge sind beendet, keine Wiederholung beabsichtigt.
  - **Hypothesis:** Die Einträge sind nur wegen des Fehlerstatus geladen.
  - **Expected (before the test):** Beide verschwinden aus --failed ohne Neustart. Timer bleiben unberührt.
  - **Result:** Beide Einträge entfernt. Sechs Timer-Jobs bleiben fehlgeschlagen, darunter eine Wache ohne Arbeitsordner (CHDIR).
  - **Decision:** Nur temporäre Fehler quittiert. Keine laufenden Timer verändert.
  - **Evidence:** systemctl --user --failed, acht vorher und sechs danach.
