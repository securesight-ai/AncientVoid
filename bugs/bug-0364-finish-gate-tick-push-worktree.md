---
id: BUG-0364
slug: finish-gate-tick-push-worktree
status: open
severity: S3
area: scripts
instance: dev
commit: ""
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
