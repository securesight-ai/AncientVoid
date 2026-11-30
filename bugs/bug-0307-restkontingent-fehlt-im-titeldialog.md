---
id: BUG-0307
slug: restkontingent-fehlt-im-titeldialog
status: done
severity: S3
area: pwa
instance: dev
commit: "a9780b75"
forge: "https://github.com/securesight-ai/AncientVoid/issues/551"
epic: "EPIC-P43"
created: 2026-11-30
reporter: "Nutzermeldung vom 30.11.2026"
---

# BUG-0307 — Restkontingent fehlt in den Sitzungsdetails

## Gesehen

Beim Antippen des Titels erscheinen die Sitzungsdetails ohne Provider-Kontingent.

## Erwartet

Die Sitzungsdetails zeigen die gemeldeten Restquoten samt Rücksetzzeiten, einschließlich 5 Stunden und 7 Tage.

## Repro und Logs

Im Test-Hub eine Claude-Sitzung öffnen, die beiden Kontingentfenster mit 20 % und 60 % Auslastung vorgeben und den Titel antippen.

Ergebnis im mobilen Chromium gegen den Test-Hub am 30.11.2026: Die Zeile „Kontingent (Adapter-weit)“ fehlt im geöffneten Dialog.

## Tests

`e2e/specs/session-naming.spec.ts` reproduziert den Defekt auf dem Ausgangsstand.

## Eingrenzung

`apps/pwa/src/features/session/SessionTail.tsx`. SessionTail berechnet die Kontingentübersicht für die Laufleiste, verwendet sie aber nicht in den Sitzungsdetails.
