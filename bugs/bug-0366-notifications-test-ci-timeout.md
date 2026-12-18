---
id: BUG-0366
slug: notifications-test-ci-timeout
status: done
severity: S4
area: hub
instance: ci
commit: "036380be"
forge: "https://github.com/securesight-ai/AncientVoid/issues/932"
epic: ""
created: 2026-12-08
reporter: Agent (Dependabot-PR #921)
---

# BUG-0366 — `notifications.test.ts`: „ein Serverfehler, der abbricht, benennt die Ursache“ reißt im PR-Gate das Test-Timeout

## Gesehen

CI-Lauf 47945295564 (PR #921, Head `036380be`, 07.12.2026 23:35 UTC): `verify` rot
wegen `test:fast`, eine Datei: `apps/hub/test/features/notifications/notifications.test.ts`,
Test „ein Serverfehler, der abbricht, benennt die Ursache — ohne zweite Meldung“ —
`TestTimeoutError: Test timed out in 15000ms`. Von 5051 Tests des Laufs waren 5013
grün und 2 rot (der andere: BUG-0367). Der PR ändert nur `eslint-plugin-n`, die
Datei nicht.

## Erwartet

Der Test besteht unabhängig von der Last auf dem Runner: Sein Zeitbudget deckt den
Ablauf (echter Worker-Lauf, zwei `waitFor`), oder er wartet auf den Zustand, bis er
tritt.

## Repro

Nur im CI-Lauf gesehen; über PWA oder `hubctl` nicht erreichbar, es ist ein Unit-Test.

```text
npx vitest run apps/hub/test/features/notifications/notifications.test.ts
```

1. Befehl lokal ausführen (Node 26.13.1, Stand `31a23eb0`).
2. Sechsmal wiederholen, jeweils zusammen mit `live-frames.test.ts`.

**Ergebnis nach Schritt 2:** sechsmal grün, 24 Tests je Lauf — nicht reproduziert.

**Häufigkeit:** einmalig / nicht reproduziert

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | GitHub-Hosted-Runner, Job `verify` in `.github/workflows/ci.yml` (voller `test:fast`) |
| Commit | `036380be` (PR #921) |
| Node-Version | 24 (ci.yml); lokal 26.13.1 |
| Adapter | fake-Provider des Tests, `ProcessRunner` |
| Repro-Weg | CI-Lauf; lokal nicht bestätigt |

## Logs

Auszug aus `gh run view 47945295564 --log-failed`:

```text
FAIL apps/hub/test/features/notifications/notifications.test.ts > Fehler benennen erst beim Abbruch (Nutzerfund 2026-11-15)
  > ein Serverfehler, der abbricht, benennt die Ursache — ohne zweite Meldung
TestTimeoutError: Test timed out in 15000ms.
 ❯ apps/hub/test/features/notifications/notifications.test.ts:144:3

 Test Files  2 failed | 621 passed | 1 skipped (624)
      Tests  2 failed | 5013 passed | 36 skipped (5051)
   Duration  292.87s (tests 69%, import 28%, transform 3%)
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `apps/hub/test/features/notifications/notifications.test.ts`, Fall ab Zeile 144 | zeitkritisch: lokal grün, im PR-Gate einmal rot |

Ohne Fix müsste genau dieser Fall unter Last rot sein. Vorschlag für `bugfix`: ihn im
vollen `test:fast` unter CPU-Last wiederholen (`scripts/ci-repro.sh`), dann das Budget
oder die Wartestellen anpassen.

## Eingrenzung

`apps/hub`, `apps/hub/test/features/notifications/notifications.test.ts:144`. Der Fall
startet einen echten Worker-Lauf, wartet zweimal per `waitFor` (Zeilen 158 und 160)
und danach fest 500 ms (Zeile 161), alles im Standard-Budget von 15 s. Ob das Budget
unter Last reißt oder der Worker nicht fertig wird, ist offen. Gleiche Klasse wie
BUG-0342 und BUG-0302 (zeitkritische Tests im Tier-A-Parallellauf).

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [ ] `bugfix` oder offen lassen: offen

## Behoben

Der Test bekommt ein eigenes Budget von 60 s (zwei `waitFor` mit je bis zu 15 s passten nicht in das globale `testTimeout` von 15 s).
