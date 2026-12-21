---
id: BUG-0430
slug: nightly-k8-loadtest-verliert-events
status: open
severity: S3
area: hub
instance: ci
commit: "09ae75b20"
forge: ""
epic: "EPIC-P96"
created: 2026-12-21
reporter: "Abschluss-Prüfung P96/P100/P105 (Agent)"
---

# BUG-0430 — Nightly-Job `k8` rot: „K8 FAILED: 3 of 21 checks lost events“

## Gesehen

Der Workflow `nightly` ist auf `main` seit mindestens dem 19.12.2026 rot (Läufe vom 19., 20.12.). Fehlschlag im Job `k8`, Schritt `npm run loadtest`: „K8 FAILED: 3 of 21 checks lost events (20 sessions + total)“. Der Fehler liegt vor den Arbeiten an EPIC-P96/P100/P105 dieses Tages; ob er an der Last des CI-Runners oder an echtem Ereignisverlust liegt, ist nicht untersucht.

## Erwartet

Messlatte K8: unter 20 parallelen Sessions geht kein Ereignis verloren; der Nightly ist grün.

## Repro

1. `gh run list --workflow nightly.yml --limit 3` — Läufe auf `main` mit `conclusion: failure`.
2. Job `k8` öffnen, Schritt „Run npm run loadtest“: letzte Zeile „K8 FAILED …“.
3. Lokal: `npm run loadtest` (nicht ausgeführt).

## Testlücke

Der Nightly meldet den Verlust, nennt aber nicht, welche der 21 Prüfungen (Sessions oder Summe) betroffen waren und wie viele Ereignisse fehlten. Eine Ausgabe je betroffener Session würde die Ursache eingrenzen.
