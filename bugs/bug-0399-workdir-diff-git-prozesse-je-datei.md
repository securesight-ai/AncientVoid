---
id: BUG-0399
slug: workdir-diff-git-prozesse-je-datei
status: done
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
- [x] `bugfix` — PR [#1356](https://github.com/securesight-ai/AncientVoid/pull/1356)

## Fix (16.12.2026)

**Ursache:** `apps/hub/src/features/sessions/infrastructure/git-diff.ts:156-162` —
`git diff --no-index` nimmt genau zwei Pfade; die Schleife über die untracked
Dateien startete deshalb je Datei zwei Prozesse (`--numstat`, Volltext).

**Änderung:** Git vergleicht auch zwei Ordner in einem Prozess. Die untracked
Dateien werden per Hardlink (gleicher Modus: ausführbar, Symlink; auf anderem
Dateisystem Symlink neu gesetzt bzw. kopiert) in einen Wegwerf-Spiegel unter
dem TMPDIR gespiegelt, einmal gegen einen leeren Ordner per `--numstat -z` und
einmal als Patch gediffet. Der Aufruf läuft weiter `-C <Projekt>`, damit
Repo-Einstellungen (`core.abbrev`, `core.autocrlf`, `diff.*`) wie vorher
greifen. Nur der Spiegelpräfix in den Pfaden wird zurückgerechnet
(`numstat` roh aus `-z`, `diff --git`-, `+++`- und `Binary files`-Zeile neu
gesetzt, C-Quottierung wie `core.quotePath`). Begrenzung auf 200 Dateien,
Binär-Erkennung, Modus, Zeilenenden: unverändert durch Git. Ein Lesen aus der
Arbeitskopie in Node wurde verworfen: Index-Zeile (Blob-Hash, abhängig von
`core.abbrev` und CRLF-Umwandlung), Symlink-Modus und Binär-Erkennung wären
nicht bytegleich nachzubilden gewesen.

**Test:** `apps/hub/test/features/sessions/git-diff.test.ts` (neue Datei, die
bestehende `diff.test.ts` liegt nahe an der 400-Zeilen-Grenze).

- „200 untracked Dateien: höchstens fünf Git-Prozesse“ — rot ohne Fix
  (`expected 403 to be less than or equal to 4`, Grenze im Fix auf 5 gesetzt:
  zwei Aufrufe für getrackte Änderungen, die Liste, zwei für den Batch).
- „liefert denselben numstat und Patch wie das frühere Je-Datei-Verfahren“ —
  Text, Binärdatei, leere Datei, CRLF, Datei ohne Zeilenumbruch am Ende,
  ausführbare Datei, Symlink, Umlaut-Dateiname, Unterordner, ignorierte Datei;
  Referenz ist das alte Verfahren, im Test mit Git nachgebildet.

**Messung** (`realGitDiff` direkt, Git-Shim am PATH, kleine Textdateien,
Wandzeit Median von 3, gleiche Maschine unter Last):

| N untracked | Git-Prozesse vor | nach | Wandzeit vor | nach |
|---|---|---|---|---|
| 20 | 43 | 5 | 218–266 ms | 33–52 ms |
| 50 | 103 | 5 | 555–637 ms | 33–41 ms |
| 200 | 403 | 5 | 2161–2222 ms | 58–62 ms |

**Gates:** `npx vitest run apps/hub/test/features/sessions/diff.test.ts
apps/hub/test/features/sessions/git-diff.test.ts` (17 grün; Kopiepfad mit
TMPDIR auf anderem Dateisystem gesondert grün), `code.routes.test.ts` (5 grün),
`npm run lint`, `npm run typecheck`, `npm run check:max-lines`,
`npm run check:ids` — grün.

**Grenzen:** Routenmessung (`GET /api/sessions/:id/diff`) nach dem Fix nicht
wiederholt — die Route ruft weiter dieselbe Funktion. Sehr große untracked
Dateien werden auf anderem Dateisystem jetzt erst kopiert (früher las Git sie
direkt; beides scheitert für Text über 8 MB an `maxBuffer`). TMPDIR mit
Sonderzeichen lässt nur das `+++`-Label des Spiegelpfads stehen.
