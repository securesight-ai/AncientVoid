---
id: BUG-0308
slug: sitzungstitel-zu-frueh-gekuerzt
status: done
severity: S4
area: pwa
instance: dev
commit: "a9780b75"
forge: "https://github.com/securesight-ai/AncientVoid/issues/552"
epic: "EPIC-P90"
created: 2026-11-30
reporter: "Nutzermeldung vom 30.11.2026"
---

# BUG-0308 — Sitzungstitel wird durch Kopfaktionen zu früh gekürzt

## Gesehen

Auf dem Handy bleiben bei langem Sitzungstitel nur die ersten Wörter sichtbar.

## Erwartet

Der einzeilige Titel erhält die Breite des Sitzungskopfs. Antippen öffnet den vollständigen Titel und den Ursprung.

## Repro und Logs

Eine Sitzung mit langem Titel und Ursprungsauftrag im mobilen Playwright-Browser öffnen und die Titelbreite messen.

Ergebnis im mobilen Chromium gegen den Test-Hub am 30.11.2026: Der Titel misst rund 100 px bei 388 px Kopfbreite.

## Tests

`e2e/specs/session-naming.spec.ts` reproduziert den Defekt auf dem Ausgangsstand.

## Eingrenzung

`apps/pwa/src/features/session/SessionTail.tsx`. Der Titel konkurriert in der Flex-Zeile mit Status, Kopfaktionen und Platz für die Glocke.
