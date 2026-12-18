---
id: BUG-0355
slug: move-feature-codemod-nicht-idempotent
status: done
severity: S3
area: tooling
instance: dev
commit: "5b1f080a"
forge: "https://github.com/securesight-ai/AncientVoid/issues/791"
epic: EPIC-P101
created: 2026-12-04
reporter: "Agent (beim Holen von main in den Integrationsbranch, EPIC-P106)"
---

# BUG-0355 — `scripts/move-feature.mjs` ist nicht idempotent: ein zweiter Lauf zerstört korrekte Importe

## Gesehen

Derselbe Aufruf des Umzugs-Codemods, zweimal mit derselben Tabelle: Der erste
Lauf verschiebt eine Datei und schreibt ihren relativen Import richtig um. Der
zweite Lauf schreibt diesen bereits richtigen Import erneut um, obwohl die
Datei schon am Ziel liegt. Sie zeigt danach auf einen Pfad, den es nicht gibt.
Jeder weitere Lauf hängt ein `../` mehr an.

Das Skript verspricht im Kopf das Gegenteil: „Idempotent: zweiter Lauf mit
derselben Tabelle ändert nichts." Es steht nur im Integrationsbranch
`integration/p101-sauber` (EPIC-P101 T101.8). Auf `main` gibt es die Datei nicht.

## Erwartet

Ein zweiter Lauf mit derselben Tabelle lässt eine schon verschobene Datei und
ihre Importe unverändert.

## Repro

Werkzeug, weder PWA noch `hubctl`: Kommandozeile in einem leeren Git-Repo unter
POSIX. Voraussetzung: AncientVoid-Klon mit installierten Abhängigkeiten
(`typescript`), `scripts/move-feature.mjs` aus dem Integrationsbranch.

1. Leeres Repo anlegen mit zwei Dateien und einem Commit:
   `apps/demo/src/a/x.ts` mit `import { z } from "../c/z.ts"; export const x = z;`
   und `apps/demo/src/c/z.ts` mit `export const z = 1;`.
2. `node scripts/move-feature.mjs --root <repo> "apps/demo/src/a/x.ts::apps/demo/src/b/deep/x.ts"`
3. Denselben Aufruf noch zweimal wiederholen.

**Ergebnis nach Schritt 3:** Die Importzeile in `apps/demo/src/b/deep/x.ts`
lautet `import { z } from "../../../../c/z.ts";`. Richtig wäre
`../../c/z.ts`, wie nach Schritt 2.

**Häufigkeit:** immer

## Umgebung

| Feld | Wert |
|---|---|
| Instanz | lokal (Wegwerf-Repo unter `/tmp`) |
| Commit | `5b1f080a` (Integrationsbranch `integration/p101-sauber`) |
| Node-Version | v26.13.1 |
| Adapter | keiner — Werkzeug |
| Repro-Weg | Kommandozeile: `scripts/move-feature.mjs` |

## Logs

Ausgabe der drei Läufe, jeweils die letzte Zeile des Codemods und die
Importzeile danach:

```text
Lauf 1: fertig: 1 Moves, 0 übersprungen, 1 Import-Änderungen    Import: ../../c/z.ts        (löst auf)
Lauf 2: fertig: 0 Moves, 1 übersprungen, 1 Import-Änderungen    Import: ../../../c/z.ts     (löst nicht auf)
Lauf 3: fertig: 0 Moves, 1 übersprungen, 1 Import-Änderungen    Import: ../../../../c/z.ts  (löst nicht auf)
```

Am echten Objekt gesehen, 04.12.2026, beim Stand nach dem Merge von `main` in
den Integrationsbranch. Trockenlauf (`--dry-run`) mit den vier von `main`
geänderten, schon verschobenen Dateien; alle neun vorgeschlagenen Änderungen
führen auf Ziele, die nicht existieren:

```text
dry-run rewrite apps/pwa/src/app/shell/ToolPane.tsx: ../route.ts → ../../features/route.ts
dry-run rewrite apps/pwa/src/app/shell/ToolPane.tsx: ./hub-status.ts → ../../features/shell/hub-status.ts
dry-run rewrite apps/pwa/src/app/workspace/TileWorkspace.tsx: ../Dock.tsx → ../../features/Dock.tsx
```

Der Trockenlauf wurde nicht eingespielt; die tatsächlichen Fehler der
Merge-Dateien wurden von Hand korrigiert.

## Tests

| Ring | Befehl / Datei | Stand vor dem Fix |
|---|---|---|
| Unit | `scripts/move-feature.test.mjs` („zweiter Lauf ist No-op", „idempotent: schon korrekte Specs bleiben") | grün — deckt den Fall nicht |
| Contract (`adapter-testkit`) | nicht betroffen | |

Diese Tests sind grün, weil ihre Dateien und Ziele zusammen verschoben werden
oder gleich tief liegen. Rot müsste ohne Fix ein Fall werden, in dem die
importierende Datei ihre Tiefe wechselt, das Ziel liegen bleibt und ein
zweiter Lauf mit derselben Tabelle folgt: `import { z }` muss dann noch
`../../c/z.ts` sein.

## Eingrenzung

`scripts/move-feature.mjs`, `desiredSpec()` (ab Zeile 416). Liegt die Datei
schon am Ziel, deutet der Codemod den neuen Spezifizierer zusätzlich vom alten
Ordner aus. Landet diese Deutung auf einem Pfad, der weder existiert noch in
der Tabelle steht, zählt er als „Inhalt noch relativ zur alten Lage"
(Zeile 442) und wird umgeschrieben.

## Bedeutung für EPIC-P106

Das Epic verlangt für jeden Umzug und nach jedem Rebase: „Codemod neu laufen
lassen, statt Konflikte von Hand zu lösen" (§3.4 und PM106-6). Nach einem Merge
von `main` in den Integrationsbranch stehen in verschobenen Dateien alte und
neue Importzeilen nebeneinander. Ein erneuter Lauf zerstört dort die korrekt
liegenden Zeilen. Der Typecheck meldet die zerstörten Importe, weil ihre Ziele
fehlen; still bleiben würde nur ein Ziel, das zufällig an der falschen Stelle
existiert.

## Handoff

- [x] Datei im Index [`README.md`](README.md)
- [x] GitHub-Issue angelegt (`gh issue create`, URL in `forge:`)
- [ ] `bugfix` oder offen lassen — offen. Der Fix gehört in den Integrationsbranch.

## Behoben

Spec, der von der Zielenlage aus auf eine vorhandene Datei zeigt, bleibt bei Dateien am Ziel unverändert (desiredSpec mit exists). Regressionstest über drei Läufe in scripts/move-feature.test.mjs.
