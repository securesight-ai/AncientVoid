---
id: BUG-0498
slug: review-isolation-testfrist-unter-last
status: done
severity: S3
area: hub
instance: ci
commit: "245cf767c"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1918"
epic: "EPIC-P117"
created: 2026-12-28
reporter: "Agent (PR #1914, CI-Lauf 52282957805)"
---

# BUG-0498 — `review-isolation.integration.test.ts` läuft im PR-Gate über die Testfrist von 15 s, obwohl seine inneren Wartezeiten 30 s haben

## Gesehen

Im PR-Gate von #1914 war `verify` rot: `apps/hub/test/features/sessions/review-isolation.integration.test.ts > Isoliertes Ziel der Zweitmeinung … > Schreibversuch auf eine Testdatei: das Ziel trifft sie nicht — bytegleich; …` — `TestTimeoutError: Test timed out in 15000ms` (Lauf 52282957805).

Der PR ändert nichts an der Zweitmeinung; die Datei lief nur mit, weil `vitest --changed origin/main` 599 Testdateien erreicht. Auf dem Hosted-Runner liefen sie parallel.

## Erwartet

Der Test besteht unabhängig von der Last auf dem Runner (BUG-0425, gleiche Datei).

## Repro

Nur im CI-Lauf gesehen; Integrationstest mit echten Workern, über PWA oder `hubctl` nicht erreichbar. Lokal nicht reproduziert: einzeln grün, 8 Fälle in 6 s.

1. Einen PR mit einer Änderung an `composition/` oder `@ancientvoid/contracts` öffnen.
2. `verify` auf dem GitHub-gehosteten Runner abwarten.
3. Die Zusammenfassung der schnellen Tests lesen.

**Ergebnis nach Schritt 3:** `2 failed | 596 passed | 1 skipped (599)` — die zweite rote Datei war das Routen-Inventar des PRs selbst, behoben.

**Häufigkeit:** einmalig; nach dem nächsten Lauf dieser Datei grün

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | CI (`verify`, Job auf `ubuntu-latest`) |
| Commit | `245cf767c` |
| Node-Version | die des Runners (CI) |
| Adapter | nachgebaut („werkzeug“, „werkzeug-offen“) |
| Repro-Weg | nur CI |

## Logs

`gh run view 52282957805 --log-failed`, Ende des Tests:

```text
FAIL apps/hub/test/features/sessions/review-isolation.integration.test.ts > Isoliertes Ziel der Zweitmeinung (EPIC-P117 T117.10, ADR-0155 §3, AC-P117-6) > Schreibversuch auf eine Testdatei: das Ziel trifft sie nicht — bytegleich; in seinem Verzeichnis entsteht nur der eigene Versuch
TestTimeoutError: Test timed out in 15000ms.
 ❯ apps/hub/test/features/sessions/review-isolation.integration.test.ts:41:3
 Test Files  2 failed | 596 passed | 1 skipped (599)
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Integration | `npx vitest run apps/hub/test/features/sessions/review-isolation.integration.test.ts` | grün lokal (8 Fälle, 6 s) |

Welcher Test **müsste** ohne Fix rot sein: der Fall „Schreibversuch auf eine Testdatei“ unter der Last des geänderten Umfangs.

## Eingrenzung

`apps/hub/test/features/sessions/review-isolation.integration.test.ts:41`. BUG-0425 hob die Wartezeiten *im* Test auf 30 s; die Frist *des* Tests blieb bei 15 s (`testTimeout` in `vitest.config.ts`). Ein Fall, der zwei Sessions mit echten Workern startet, kann so innen auf 30 s warten und außen schon abgebrochen sein. Ob das der Weg hier war, ist nicht belegt — der Lauf zeigt nur die Überschreitung.

## Handoff

- [ ] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [ ] `bugfix` oder offen lassen

## Fix (28.12.2026)

Die Testfrist (15 s) lag unter den inneren Wartezeiten (30 s); die Datei hat jetzt 90 s je Fall. Lokal nicht rot zu bekommen (der Ausfall braucht die Last des CI-Runners); belegt ist nur, dass die Datei grün bleibt.
