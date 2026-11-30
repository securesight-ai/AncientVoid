---
id: BUG-0306
slug: pc-hinweis-im-chat
status: done
severity: S3
area: pwa
instance: dev
commit: "a9780b75"
forge: "https://github.com/securesight-ai/AncientVoid/issues/550"
epic: "EPIC-P15"
created: 2026-11-30
reporter: "Nutzermeldung vom 30.11.2026"
---

# BUG-0306 — PC-Fortsetzungshinweis steht im Chat

## Gesehen

Der Hinweis mit dem Fortsetzungsbefehl erscheint beim Antworten. Bei Sitzungen ohne Workspace fehlt „Umgebung“ trotz offener PC-Sitzung.

## Erwartet

Bei offener PC-Sitzung steht der Fortsetzungsbefehl unter „Mehr“ → „Umgebung“. Der Chat bleibt frei von diesem Hinweis.

## Repro und Logs

Eine offene interaktive Claude-Sitzung im Test-Hub melden, die Sitzung im mobilen Browser öffnen und das Menü „Mehr“ aufklappen.

Ergebnis im mobilen Chromium gegen den Test-Hub am 30.11.2026: Der Hub meldet `open: true`; Playwright findet den Menüpunkt „Umgebung“ nicht.

## Tests

`e2e/specs/pc-offen.spec.ts` reproduziert den Defekt auf dem Ausgangsstand.

## Eingrenzung

`apps/pwa/src/features/session/SessionTail.tsx`. SessionTail rendert den Hinweis im Antwortbereich und bietet „Umgebung“ nur bei einem möglichen Workspace an.
