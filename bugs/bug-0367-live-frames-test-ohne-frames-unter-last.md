---
id: BUG-0367
slug: live-frames-test-ohne-frames-unter-last
status: done
severity: S4
area: hub
instance: ci
commit: "036380be"
forge: "https://github.com/securesight-ai/AncientVoid/issues/933"
epic: ""
created: 2026-12-08
reporter: Agent (Dependabot-PR #921)
---

# BUG-0367 — `live-frames.test.ts`: „Frames werden NICHT persistiert“ findet im PR-Gate keine Frames

## Gesehen

CI-Lauf 47945295564 (PR #921, Head `036380be`, 07.12.2026 23:35 UTC): `verify` rot
wegen `test:fast`, eine Datei: `apps/hub/test/modules/sessions/live-frames.test.ts`,
Test „Frames werden NICHT persistiert — der Block bleibt das einzige Ereignis“ —
`AssertionError: expected 0 to be greater than 0` in Zeile 90: `frameTexts` war leer.
Der PR ändert nur `eslint-plugin-n`, die Datei nicht.

## Erwartet

Der Test zählt die Frames erst, nachdem sie angekommen sind: Er wartet auf den
Zustand, statt ein festes Zeitfenster zu reißen.

## Repro

Nur im CI-Lauf gesehen; über PWA oder `hubctl` nicht erreichbar, es ist ein Unit-Test.

```text
npx vitest run apps/hub/test/modules/sessions/live-frames.test.ts
```

1. Befehl lokal ausführen (Node 26.13.1, Stand `31a23eb0`).
2. Sechsmal wiederholen, jeweils zusammen mit `notifications.test.ts`.

**Ergebnis nach Schritt 2:** sechsmal grün, 24 Tests je Lauf — nicht reproduziert.

**Häufigkeit:** einmalig / nicht reproduziert

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | GitHub-Hosted-Runner, Job `verify` in `.github/workflows/ci.yml` (voller `test:fast`) |
| Commit | `036380be` (PR #921) |
| Node-Version | 24 (ci.yml); lokal 26.13.1 |
| Adapter | Dummy des Tests mit `liveFrames: true` |
| Repro-Weg | CI-Lauf; lokal nicht bestätigt |

## Logs

Auszug aus `gh run view 47945295564 --log-failed`:

```text
FAIL apps/hub/test/modules/sessions/live-frames.test.ts > Live-Frames im Hub (BUG-0178, ADR-0083)
  > Frames werden NICHT persistiert — der Block bleibt das einzige Ereignis
AssertionError: expected 0 to be greater than 0
 ❯ apps/hub/test/modules/sessions/live-frames.test.ts:90:33
    88|         .filter((m) => (m as { type?: string }).type === "stream")
    89|         .flatMap(...)
    90|       expect(frameTexts.length).toBeGreaterThan(0);
```

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `apps/hub/test/modules/sessions/live-frames.test.ts`, Fall ab Zeile 77 | zeitkritisch: lokal grün, im PR-Gate einmal rot |

Ohne Fix müsste genau dieser Fall unter Last rot sein. Vorschlag für `bugfix`: die
Assertion über `waitFor` auf „mindestens ein Frame angekommen“ stellen, wie es
`notifications.test.ts` in den Nachbarfällen tut.

## Eingrenzung

`apps/hub`, `apps/hub/test/modules/sessions/live-frames.test.ts:82`. Der Fall wartet
fest 600 ms und prüft dann in Zeile 90, ohne den Zustand abzufragen; dieselbe
feste Warte steht in den Nachbarfällen (Zeilen 62, 107, 125). Gleiche Klasse wie
BUG-0342 und BUG-0302 (Assertion nach fester Warte statt `waitFor`).

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [ ] `bugfix` oder offen lassen: offen

## Behoben

Die drei positiven Fälle warten per `until` auf den Zustand (Frames angekommen, Block gespeichert) statt auf ein festes 600-ms-Fenster; nur der Negativfall („ohne liveFrames keine Frames“) behält eine Frist.
