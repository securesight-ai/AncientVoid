---
id: BUG-0424
slug: zweitmeinung-timeout-test-stopp-race
status: done
severity: S4
area: hub
instance: ci
commit: "2f9da8681"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1471"
epic: "EPIC-P117"
created: 2026-12-19
reporter: Agent (PR #1468)
---

# BUG-0424 — `review-session.integration.test.ts` „Timeout: das Ziel endet nicht“ prüft das Stoppen des Ziels ohne zu warten

## Gesehen

Im PR-Gate von #1468 war `verify` rot: `review-session.integration.test.ts > Review-Lebenszyklus der Zweitmeinung … > Timeout: das Ziel endet nicht, die Uhr steht auf 11 Minuten …` — `AssertionError: expected [] to include 'ziel'` (`hub.aufrufe.stops`). Nach einem Neustart des Jobs grün.

## Erwartet

Der Test besteht unabhängig vom Zeitablauf auf dem Runner.

## Repro

Nur im CI-Lauf gesehen; es ist ein Integrationstest, über PWA oder `hubctl` nicht erreichbar.

1. `npx vitest run apps/hub/test/features/sessions/review-session.integration.test.ts -t "Timeout"` mehrfach lokal.

**Ergebnis nach Schritt 1:** grün, nicht reproduziert.

**Häufigkeit:** einmalig

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | CI (`ubuntu-latest`, Lauf 50485855620) |
| Commit | Merge-Ref auf `2f9da8681` |
| Repro-Weg | nicht bestätigt |

## Logs

```text
FAIL apps/hub/test/features/sessions/review-session.integration.test.ts > … Timeout: das Ziel endet nicht …
AssertionError: expected [] to include 'ziel'
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Integration | `apps/hub/test/features/sessions/review-session.integration.test.ts` | grün lokal, im CI einmal rot |

## Eingrenzung

`second-opinion-life.ts` `scheitern()`: erst `tragen(… state: "fehlgeschlagen" …)`, danach `zielStilllegen(ziel)`. Der Test wartet auf den Zustand `fehlgeschlagen` und liest danach sofort `hub.aufrufe.stops` und den Status des Ziels — das Stoppen kommt erst nach dem getragenen Zustand und ist nicht synchron. Fix im Test: mit `vi.waitFor` auf beides warten. Der Produktionscode bleibt unverändert (die Reihenfolge ist gewollt: erst der Zustand, dann das Stilllegen).

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] Fix mit dem PR dieser Akte
