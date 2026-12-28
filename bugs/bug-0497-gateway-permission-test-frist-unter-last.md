---
id: BUG-0497
slug: gateway-permission-test-frist-unter-last
status: done
severity: S3
area: server
instance: ci
commit: "28d4076df"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1917"
epic: ""
created: 2026-12-28
reporter: "Agent (PR #1914, CI-Lauf 52285304923)"
---

# BUG-0497 — `gateway-mcp/test/permission.test.ts` läuft im PR-Gate unter Last über die Testfrist von 15 s

## Gesehen

Im PR-Gate von #1914 war `verify` rot: `apps/gateway-mcp/test/permission.test.ts > permission bridge (T7.2) > a hub that is not reachable yet costs retries, not the answer` — `TestTimeoutError: Test timed out in 15000ms` (Lauf 52285304923).

Der PR ändert nichts im Gateway; die Datei lief nur mit, weil `vitest --changed origin/main` über `@ancientvoid/contracts` 600 Testdateien erreicht. Auf dem Hosted-Runner liefen sie parallel.

## Erwartet

Der Test besteht unabhängig von der Last auf dem Runner — so wie `review-isolation.integration.test.ts` in BUG-0425.

## Repro

Nur im CI-Lauf gesehen; Integrationstest mit gestelltem Hub, über PWA oder `hubctl` nicht erreichbar. Lokal nicht reproduziert: einzeln grün in 3 s, der Fall selbst 584 ms.

1. Ein PR, dessen Änderung `@ancientvoid/contracts` oder `composition/` berührt, öffnen.
2. `verify` auf dem GitHub-gehosteten Runner abwarten.
3. Die Zusammenfassung der schnellen Tests lesen.

**Ergebnis nach Schritt 3:** `1 failed | 598 passed | 1 skipped (600)`, `Tests 1 failed | 4397 passed | 31 skipped (4429)`.

**Häufigkeit:** einmalig (im zweiten Lauf des PR; der erste Lauf fiel auf eine andere Datei, BUG-0498)

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | CI (`verify`, Job auf `ubuntu-latest`) |
| Commit | `28d4076df` |
| Node-Version | die des Runners (CI) |
| Adapter | keine (Gateway-MCP) |
| Repro-Weg | nur CI |

## Logs

`gh run view 52285304923 --log-failed`, Ende des Tests:

```text
FAIL apps/gateway-mcp/test/permission.test.ts > permission bridge (T7.2) > a hub that is not reachable yet costs retries, not the answer
TestTimeoutError: Test timed out in 15000ms.
 Test Files  1 failed | 598 passed | 1 skipped (600)
      Tests  1 failed | 4397 passed | 31 skipped (4429)
   Duration  508.51s
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Integration | `npx vitest run apps/gateway-mcp/test/permission.test.ts` | grün lokal (3 Fälle, 3 s) |

Welcher Test **müsste** ohne Fix rot sein: der Fall selbst, unter der Last des geänderten Umfangs — er hat Wiederholungen mit Fristen eingebaut („costs retries“); ob die Fristen oder die Testfrist von 15 s (`vitest.config.ts`, `testTimeout`) zu knapp sind, ist offen.

## Eingrenzung

`apps/gateway-mcp/test/permission.test.ts`, Fall „a hub that is not reachable yet costs retries, not the answer“. Offen: welcher Schritt die 15 s frisst — die Log-Zeilen des Falls stehen vor der Zeitüberschreitung im Lauf-Log.

## Handoff

- [ ] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [ ] `bugfix` oder offen lassen

## Fix (28.12.2026)

Der Fall startet einen echten Hub und wiederholt Anfragen; die Testfrist steht jetzt auf 60 s. Lokal nicht rot zu bekommen (der Ausfall braucht die Last des CI-Runners); belegt ist nur, dass die Datei grün bleibt.
