---
id: BUG-0364
slug: finish-gate-tick-push-worktree
status: done
severity: S3
area: scripts
instance: dev
commit: "8cb475bcb"
forge: "https://github.com/securesight-ai/AncientVoid/issues/905"
epic: EPIC-P106
created: 2026-12-08
reporter: "Agent (Beleg setzen für vier gemergte Umzüge)"
---

# BUG-0364 — `finish-gate tick` bringt seinen Beleg-PR nie hoch: der Wegwerf-Worktree leiht `node_modules` und der pre-push-Hook typecheckt zwei Kopien derselben Klassen

## Gesehen

Nach vier gemergten Umzugs-PRs (#882, #883, #888, #890) sollten die Epic-Haken T106.58,
T106.49, T106.56 und T106.46 mit Beleg gesetzt werden. Vorgesehener Weg laut Wächter
(`scripts/epic-status.mjs`, Regel K3): `scripts/finish-gate.mjs tick`.

Alle vier Läufe enden identisch:

```text
$ node scripts/finish-gate.mjs tick --pr 882 --epic P106 --tasks T106.58
finish-gate: git push: error: failed to push some refs to 'https://github.com/…/AncientVoid.git'
```

Kein Docs-PR entsteht, die Auto-Merge-Scharfschaltung unterbleibt — aber der vom Skript
angelegte lokale Branch bleibt zurück (`docs/beleg-p106-pr-882`, `-883`, `-888`, `-890`,
jeweils mit fertiger Beleg-Zeile). Der Fehler ist also ein halbfertiger Zustand, kein
sauberer Abbruch.

## Erwartet

`tick` erzeugt den Docs-PR mit der Beleg-Zeile und stellt Auto-Merge scharf (so dokumentiert
es der Kommentar in `scripts/finish-gate.mjs:119–122` und die Meldung des Wächters). Schlägt
der Push fehl, bricht `tick` mit der Ursache des Hooks ab und hinterlässt keinen Ast.

## Repro

Voraussetzung: Haupt-Checkout mit installierten Abhängigkeiten, `gh` angemeldet, ein gemergter
PR mit Epic-Aufgabe.

1. `node scripts/finish-gate.mjs tick --pr <gemergte PR> --epic P106 --tasks <T106.n>`
   im Haupt-Checkout ausführen.
2. Beobachten: Zeile „git push: error: failed to push some refs", kein PR,
   `git branch --list 'docs/beleg-*'` zeigt den neuen Ast.

Der Push scheitert **systematisch**, nicht am Inhalt: derselbe Commit aus dem
Haupt-Checkout gepusht geht durch (genau so sind #901–#904 entstanden).

## Logs

Ursache ist sichtbar, wenn man den Weg des Skripts nachbaut (Wegwerf-Worktree unter `/tmp`,
`node_modules` des Aufrufers per Symlink geliehen, gleicher Commit, Push mit voller
Hook-Ausgabe). Der pre-push-Hook fährt `typecheck`; der bricht mit Doppeldeutigkeitsfehlern:

```text
apps/hub/test/tutorial-schritte.test.ts(65,45): error TS2322:
  Type 'import("<tmp>/fgdbg-AKDZ/packages/core/src/platform/db", …).HubDatabase'
  is not assignable to type 'import("<repo>/packages/core/src/platform/db", …).HubDatabase'.
  Types have separate declarations of a private property 'db'.
apps/hub/test/tutorial-schritte.test.ts(68,37): error TS2322:
  … SessionsService … Property 'openStopped' is protected but type 'SessionsService'
  is not a class derived from 'SessionsService'.
error: failed to push some refs to 'https://github.com/…/AncientVoid.git'
```

## Ursache (eingegrenzt)

`tick` zieht den Docs-Zweig in einen Wegwerf-Worktree und leihet die Abhängigkeiten des
Aufrufers per Symlink (`scripts/finish-gate.mjs:142–144`, als Kommentar gegen ein früheres
Problem gerechtfertigt: ohne `node_modules` findet der Hook kein eslint). Die Workspace-Links
in diesem geliehenen `node_modules` zeigen aber auf die **Einwahl des Aufrufers**
(`…/node_modules/@ancientvoid/core` → Haupt-Checkout), nicht auf den Wegwerf-Worktree. `tsc`
sieht dieselbe Klasse daher zweimal aus zwei Wurzeln und verwirft jede Zuweisung zwischen den
beiden — der Hook endet nicht mit 0, `git push` lehnt ab, und `tick` meldet nur die letzte
Zeile der Hook-Ausgabe.

Zwei getrennte Defekte in einem Ablauf:

1. Der geliehene `node_modules`-Symlink macht den Typecheck im Wegwerf-Worktree unmöglich —
   der Push kann nie gelingen.
2. Misserfolg im Push-Schritt lässt den lokalen Branch zurück (der `finally`-Zweig räumt nur
   das Worktree-Verzeichnis auf, nicht den Ast) und versteckt die Hook-Ausgabe.

## Testluecke

`scripts/finish-gate.test.mjs` prüft `tickLines` (die Beleg-Zeile im Text), aber keinen der
Git-Schritte. Vorschlag für die Datei, die das fängt: ein Test mit **lokalem Bare-Remote** als
`origin`, der `tick()` komplett durchlaufen lässt und danach verlangt, dass der Zweig im
Remote liegt. Ohne echten GitHub-Endpunkt bleibt `gh pr create` außen vor (Barriere oder
Fake-`gh` im PATH); der Push-Weg ist der defekte Teil und muss echt laufen — inklusive
Hook, sonst bleibt genau die Symlink-Falle ungeprüft.

## Workaround (gebraucht, um die Belege zu setzen)

Beleg-Zeile vom Skript schreiben lassen, dann den Ast aus dem Haupt-Checkout pushen und PR
plus Auto-Merge von Hand anlegen: #901 (T106.58), #902 (T106.49), #903 (T106.56),
#904 (T106.46). Der Weg ist fehleranfällig und wiederholt sich bei jedem Umzug.

## Nachtrag 14.12.2026 (Issue #1225)

Sechs Tage nach der Akte erneut gemeldet, mit Messwerten — unverändert. Der geliehene
`node_modules` (`0e1cf32be`, eingeführt, weil der Hook ohne `node_modules` kein eslint findet)
zeigt mit seinen Workspace-Links in den Arbeitsbaum des Aufrufers; `tsc` und dependency-cruiser
sehen jede Klasse doppelt. Gemessen am `origin/main` @ `6adc1f750` in einem Wegwerf-Worktree mit
Symlink auf ein fremdes `node_modules`: `npm run -s typecheck` Exit 2, `npm run -s check:arch`
Exit 82 (82 × `domain-rein`). Das Skript zeigte davon nur „error: failed to push some refs“.

Die Meldung brachte einen zweiten Defekt mit (Epic-Datei aus dem Checkout des Aufrufers) —
eigene Akte: BUG-0380.

## Fix (15.12.2026, teilweise)

Behoben in dem PR, der #1225 schließt (Akte BUG-0380):

- `tick` installiert die Abhängigkeiten im Wegwerf-Worktree echt — `npm ci --no-audit
  --no-fund`, nur wenn dort noch kein `node_modules` liegt (`8cb475bcb`). Nie `--no-verify`.
  Live belegt in einem Sandkasten (lokales Bare-Repo als `origin`, synthetisches Epic,
  gh-Attrappe) mit dem echten Hook: ungefixt `git push: error: failed to push some refs`,
  Exit 1 nach 44 s; gefixt `{"ok":true,…}`, Exit 0 nach 54 s, der Beleg liegt auf `origin`.
- `git()` und `gh()` melden bei einem Fehler die letzten 20 Zeilen je Kanal, ohne Ausgabe den
  Spawn-Fehler (`8685d0dde`). Die Ursache eines roten Hooks steht damit in der Meldung.

`tick` dauert dadurch länger: `npm ci` plus die vier Hook-Gates — Maße in
[`docs/finish-gate.md`](../docs/finish-gate.md).

## Offen (bis 27.12.2026)

Schlägt der Push trotzdem fehl (Hook rot, `npm ci` rot, kein Netz), bleibt der lokale Ast
`docs/beleg-*` zurück — `finally` räumt nur das Worktree weg. Ein Wiederholungsaufruf für
dieselbe PR scheitert dann an `git switch: fatal: a branch named 'docs/beleg-…' already
exists` (im Sandkasten gesehen). Die Erwartung „hinterlässt keinen Ast“ gilt weiter, darum
bleibt die Akte offen; das war nicht Teil des Auftrags zu #1225.

## Tests (nach dem Fix)

`scripts/finish-gate.test.mjs` fährt `tick` gegen ein Bare-Repo, dessen Seed eine
pre-push-Attrappe trägt — sie besteht nur mit einem echten `node_modules` im eigenen
Arbeitsbaum. `npm` ist eine Attrappe (`FINISH_GATE_NPM`), die Aufruf, Arbeitsverzeichnis und
Stand von `node_modules` festhält. Ohne den Fix rot: „der Push aus dem Wegwerf-Worktree ist
grün …“ (`git push: error: failed to push some refs`) und „ein roter pre-push-Hook zeigt seine
Ursache …“. Die echte Installation mit dem echten Hook ist nur live belegt, nicht automatisch.

## Behebung (27.12.2026)

- Stand am `origin/main`: Der gemeldete Defekt — der Wegwerf-Worktree leiht `node_modules`, der pre-push-Hook
  scheitert — besteht nicht mehr; `tick` installiert seit `8cb475bcb` mit `npm ci` im eigenen Worktree
  (Abschnitt „Fix (15.12.2026)“). Belegt im Sandkasten am aktuellen Stand mit echtem `npm ci` und echtem
  Hook (lokales Bare-Repo als `origin`, gh-Attrappe, Aufrufer-Klon mit `core.hooksPath=.githooks`):
  `{"ok":true,…}`, Exit 0 nach 104 s, der Beleg lag auf `origin`.
- Was weiter bestand, war der zweite Defekt aus „Offen“: Scheitert der Push, räumte `finally` nur das
  Worktree weg und ließ den Ast `docs/beleg-*` im Repo des Aufrufers; ein Wiederholungsaufruf für dieselbe
  PR scheiterte dann an `a branch named … already exists`. Nachgestellt mit dem roten Hook der Testsuite:
  `git branch --list docs/beleg-*` zeigte `docs/beleg-p9-pr-7`.
- Ursache: `scripts/finish-gate.mjs`, `finally` von `tick` — es kannte nur das Verzeichnis, nicht den Ast.
- Änderung: `tick` merkt sich, ab wann der Ast existiert, und löscht ihn am Ende mit `git branch -D`, wenn
  der Durchlauf nicht bis zum Push gekommen ist. Bei erfolgreichem Push bleibt der Ast (er verfolgt `origin`).
- Tests: `scripts/finish-gate.test.mjs`, „ein roter Push hinterlässt keinen Ast …“ — ohne Fix rot
  (`expected 'docs/beleg-p9-pr-7' to be ''`), mit Fix grün;
  `npx vitest run scripts/finish-gate.test.mjs` 24 von 24.
- Grenzen: Scheitert `gh pr create` nach erfolgreichem Push, bleibt der Ast auf `origin` und lokal — der
  Beleg ist dann schon veröffentlicht, nur der PR fehlt; nicht Teil dieser Akte. Auf dem echten `origin`
  liegen außerdem viele alte `docs/beleg-*`-Äste (Stand 27.12.2026, z. B. `docs/beleg-p112-pr-1387`); ob sie
  von fehlgeschlagenen `pr merge --delete-branch` oder von Hand übrig blieben, ist nicht untersucht.
