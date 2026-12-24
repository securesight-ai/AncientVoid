---
id: BUG-0464
slug: verbindungshinweis-falsch-und-ohne-wirkung
status: done
severity: S2
area: pwa
instance: dev
commit: "62595b931"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1728"
epic: ""
created: 2026-12-23
reporter: "Nutzerrückmeldung und Auswertung des Hub-Logs, 23.12.2026"
---

# BUG-0464 — „Keine Verbindung“ erscheint trotz Verbindung, ein Klick bewirkt nichts

## Gesehen

Eine einzige Antwort aus dem Zwischenspeicher oder ein kurzer Aussetzer zeigt „keine Verbindung“. Ein Klick auf den Hinweis tut nichts Sichtbares.

## Erwartet

Der Hinweis erscheint erst bei wiederholtem Ausfall. Ein Klick verbindet sofort neu und zeigt das an.

## Repro

1. App am Handy öffnen, kurz in eine andere App wechseln und zurückkehren.
2. Den Hinweis antippen.

**Ergebnis:** Hinweis trotz erreichbarem Hub, keine Reaktion auf den Klick.

**Häufigkeit:** oft, nach Nutzerangabe

## Logs

```text
kein Auszug; Nutzerrückmeldung vom 23.12.2026
```

## Tests

`apps/pwa/test/app/hub-poll.test.ts`, `e2e/specs/verbindung.spec.ts` — ohne die Änderung rot.

## Eingrenzung

`apps/pwa/src/app`, `apps/pwa/public/sw.js`

## Behebung

Ein gemeinsamer Verbindungszustand: „getrennt“ erst nach zwei Fehlschlägen in Folge und mindestens 2,5 s;
eine frische Antwort irgendeines Abrufs belegt „verbunden“, eine Antwort aus dem Zwischenspeicher nicht.
Ein Klick auf den Hinweis verbindet sofort neu und zeigt mindestens 700 ms „verbinde neu“; ein `refresh()`
in dieser Zeit wartet, bis der Versuch entschieden ist. Abfragen überlappen nicht und enden nach 6 s. Bei
verdecktem Fenster werden sie gedrosselt (30 s, Adapter 5 min), nicht angehalten.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue oder PR in `forge:`
