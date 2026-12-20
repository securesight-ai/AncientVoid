---
id: BUG-0423
slug: notifications-test-zweiter-timeout
status: fixed
severity: S4
area: hub
instance: ci
commit: "2f9da8681"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1467"
epic: ""
created: 2026-12-19
reporter: Agent (PR #1460)
---

# BUG-0423 — `notifications.test.ts`: „zwei Provider-Fehler in einem Lauf“ reißt im PR-Gate das 15-s-Testlimit

## Gesehen

Im PR-Gate von #1460 (reine Doku-Änderung) war `verify` rot: `notifications.test.ts > Fehler benennen erst beim Abbruch > zwei Provider-Fehler in einem Lauf werden zu einer Meldung — die letzte mit Worten` — `TestTimeoutError: Test timed out in 15000ms`. Nach einem Neustart des Jobs grün.

## Erwartet

Der Test besteht unabhängig von der Last des Runners. Sein Zeitbudget deckt den Ablauf.

## Repro

Nur im CI-Lauf gesehen; es ist ein Unit-Test, über PWA oder `hubctl` nicht erreichbar.

1. `npx vitest run apps/hub/test/features/notifications/notifications.test.ts -t "zwei Provider"` — fünfmal, sechs Busy-Loops im Hintergrund.

**Ergebnis nach Schritt 1:** fünfmal grün, nicht reproduziert.

**Häufigkeit:** einmalig (zweiter Fall derselben Art nach BUG-0366)

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | CI (`ubuntu-latest`, Lauf 50472133222) |
| Commit | `2f9da8681` |
| Adapter | fake-Provider des Tests, `ProcessRunner` |
| Repro-Weg | nicht bestätigt |

## Logs

```text
FAIL apps/hub/test/features/notifications/notifications.test.ts > Fehler benennen erst beim Abbruch (Nutzerfund 2026-11-15) > zwei Provider-Fehler in einem Lauf …
TestTimeoutError: Test timed out in 15000ms.
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `apps/hub/test/features/notifications/notifications.test.ts` | grün lokal, im CI einmal rot |

## Eingrenzung

`vitest.config` setzt `testTimeout: 15_000`. Der Test wartet zweimal mit `waitFor` (je bis 15 s) plus 500 ms; sein Budget ist damit größer als das Limit. BUG-0366 hat nur den Nachbartest auf 60 s gesetzt, nicht die übrigen Tests derselben Datei mit echtem Worker-Lauf. Fix: `vi.setConfig({ testTimeout: 60_000 })` für die ganze Datei. Der Fehler zeigt dann bei einem echten Hänger das `waitFor`-„timed out“ statt des pauschalen Limits.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] Fix mit dem PR dieser Akte
