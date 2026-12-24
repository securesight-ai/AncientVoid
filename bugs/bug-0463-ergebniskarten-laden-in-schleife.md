---
id: BUG-0463
slug: ergebniskarten-laden-in-schleife
status: done
severity: S2
area: pwa
instance: dev
commit: "62595b931"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1727"
epic: ""
created: 2026-12-23
reporter: "Nutzerrückmeldung und Auswertung des Hub-Logs, 23.12.2026"
---

# BUG-0463 — Eine sichtbare Ergebniskarte lädt ihre Datei alle drei Sekunden neu

## Gesehen

Solange eine Session mit Ergebniskarte offen ist, fragt die App dieselbe Datei bei jedem Abfragetakt erneut ab. Bei Bildern wird jedes Mal die ganze Datei geladen.

## Erwartet

Eine Karte lädt einmal, wenn sie in den Blick kommt, und erst wieder, wenn sich ihr Verweis ändert.

## Repro

1. Session öffnen, deren Antwort eine Ergebniskarte zeigt.
2. Die Karte im Blick lassen.
3. Im Hub-Log die Abfragen von `/api/code/meta` zählen.

**Ergebnis:** alle drei Sekunden eine Abfrage je offener Ansicht.

**Häufigkeit:** immer, solange die Karte sichtbar ist

## Logs

```text
Hub-Log, 24 h, 23.12.2026: 26.307 von 27.297 Abfragen für dieselbe HTML-Datei, 10,6 h lang, zwei Ansichten
```

## Tests

`apps/pwa/test/features/session/use-loaders.test.ts` — ohne die Änderung rot.

## Eingrenzung

`apps/pwa/src/features/session/presentation/Artifacts.tsx`: `sessionApiFor(hostId)` liefert bei jedem Rendern ein neues Objekt, der Ladeeffekt in `use-artifact-card.ts` hängt daran.

## Behebung

`createSessionAwareApi` liefert je Rechner dasselbe Objekt; Objekt-URLs werden beim Wechsel und beim Aushängen freigegeben. Freigaben und Warteschlange der Session folgen dem Live-Strom, mit seltenem Abfragen als Rückfall.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue oder PR in `forge:`
