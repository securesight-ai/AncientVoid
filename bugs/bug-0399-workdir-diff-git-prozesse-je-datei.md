---
id: BUG-0399
slug: workdir-diff-git-prozesse-je-datei
status: open
severity: S3
area: server
instance: dev
commit: "c26b2962d"
forge: "https://github.com/securesight-ai/AncientVoid/issues/1322"
epic: "EPIC-P113"
created: 2026-12-16
reporter: "Repo-Audit EPIC-P113 (Agent)"
---

# BUG-0399 — Workdir-Diff startet 2N+3 Git-Prozesse je Abruf

## Gesehen

Für N untracked Dateien startet `GET /api/sessions/:id/diff` genau 2N+3
Git-Prozesse (je Datei `--numstat` und Volltext, dazu `ls-files`,
`diff --numstat`, `diff`). Wandzeit über die Route (Median von 3, kleine
Textdateien): 20 Dateien 369 ms, 50 Dateien 900 ms, 200 Dateien 3348 ms.

## Erwartet

Die Zahl der Git-Prozesse hängt nicht von der Zahl der untracked Dateien ab (ein
Batch-Aufruf oder Zeilenzahlen aus dem Patch).

## Repro

Wegwerf-Hub, direkte Session in einem Projektordner mit N untracked
Textdateien; ein Git-Shim am PATH zählt jeden Aufruf.

1. Git-Shim am PATH aufsetzen, der jeden Git-Aufruf zählt und an das echte Git weiterreicht.
2. TestHub aus `e2e/support/hub.ts` starten; Projektordner mit Git-Repo anlegen und direkte Session darauf anlegen.
3. N kleine untracked Textdateien anlegen (N = 20, 50, 200).
4. Den Workdir-Diff direkt (Funktion aus `git-diff.ts`) aufrufen; Zahl der Git-Aufrufe und Wandzeit notieren.
5. `GET /api/sessions/:id/diff` abrufen (Median von 3); ebenso zählen.

**Ergebnis nach Schritt 4:** 20 → 43, 50 → 103, 200 → 403 Prozesse.
**Ergebnis nach Schritt 5:** 20 → 44, 50 → 104, 200 → 404 Prozesse; 369 ms,
900 ms, 3348 ms.

**Häufigkeit:** immer

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (TestHub aus `e2e/support/hub.ts`, Git-Shim am PATH, Wegwerf-Spec) |
| Commit | `c26b2962d` |
| Node-Version | 26.13.1 |
| Adapter | — |
| Repro-Weg | direkter Aufruf und HTTP gegen den TestHub |

## Logs

Auszug aus dem Repro-Lauf (Testausgabe):

```text
direkt:      20 →  43 Prozesse,  203 ms | 50 → 103,  476 ms | 200 → 403, 1716 ms
Route HTTP:  20 →  44 Prozesse,  369 ms | 50 → 104,  900 ms | 200 → 404, 3348 ms
```

**Grenze:** Stichprobe unter Last des laufenden Gates, keine Messreihe; große
oder binäre Dateien nicht gemessen.

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit/Integration | `apps/hub/test/features/sessions/diff.test.ts` | grün; kein Fall begrenzt die Zahl der Git-Prozesse |

Ohne Fix rot müsste ein Test neben den Diff-Tests
(`apps/hub/test/features/sessions/diff.test.ts`) — „200 untracked Dateien:
höchstens vier Git-Prozesse“. Verwandt: BUG-0020, BUG-0204 (Inhalt und Größe,
nicht Latenz).

## Eingrenzung

`apps/hub`, `apps/hub/src/features/sessions/infrastructure/git-diff.ts:156-162`
— Schleife über bis zu 200 Dateien (`:122`) mit zwei sequenziellen
`noIndexDiff`-Aufrufen je Datei.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (URL in `forge:`)
- [ ] `bugfix` oder offen lassen
