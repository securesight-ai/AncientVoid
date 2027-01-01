---
id: BUG-0518
slug: traum-jobs
status: done
severity: S3
area: hub
instance: live
commit: "393fa4e3b"
forge: "https://github.com/securesight-ai/AncientVoid/issues/2116"
epic: ""
created: 2027-01-01
reporter: "Nutzer"
---

# BUG-0518 — Tägliche Freigaben für alte Jobs

## Gesehen

Einmalige Rollouts stehen täglich zum Neustart an.

## Erwartet

Nur ausgefallene Soll-Dienste anbieten. Bei Ablauf sieben Tage Abstand ab Anfrage.

## Repro

Einen fehlgeschlagenen Benutzerjob erfassen, den Lauf starten und die Freigabe über Nacht auslaufen lassen.
