---
id: BUG-0369
slug: eingefrorene-testkonstruktion-blockiert-port-umzug
status: done
severity: S3
area: core
instance: ci
commit: "1becbf0b"
forge: ""
epic: "P106"
created: 2026-12-09
reporter: Agent (Versuch T106.26 `dark-factory`)
---

# BUG-0369 — Module, deren eigener eingefrorener Test den Konstruktor baut, sind ohne Menschen nicht umziehbar

## Gesehen

Der Umzug `dark-factory` (T106.26) ist vorbereitet: Quellen nach
`apps/hub/src/features/dark-factory/application/`, `apps/hub/src/composition/dark-factory.ts`
dazugestellt, `factory.ts` hängt an einem eigenen Hafen
(`application/ports.ts`, `DarkFabric` mit `buildPlan` / `promotionOf` / `allowsMerge`),
weil Regel 3 Kern-Importe in der Fläche verbietet und die Fabric im Kern bleibt.

Der Hafen muss **im Konstruktor** ankommen — und genau dort steht der eingefrorene Test:

- `packages/core/test/modules/dark-factory/factory.test.ts:25` und `:286` bauen
  `new DarkFactory({ root, configPath, sessionState, now })`.
- `:186` verlangt einen echten Plan: `expect(plan).toMatchObject({ planRevision: 1,
  project: { id: "project-epic-1", promotion: "auto", … }, factory: { … }, task: { … } })`
  und `expect(plan!.project.requirements).toContain("REQ-T1-1")`.

Der Plan kommt ausschließlich aus `buildSingleFactoryPlan` (Fabric, Kern). Ohne Hafen im
Konstruktor gibt es den Plan nicht; mit Hafen ist die Testdatei an einer **Nicht-Import-
Zeile** geändert — und Regel 6 vergleicht den Abdruck ohne Importzeilen
(`scripts/check-core-migration.mjs:553`, `withoutImports`/`digest`). Der Umzug ist damit
formal nicht abschließbar, obwohl er technisch fertig ist:

    npm run -s check:core-migration -- --moved dark-factory
      dark-factory: Regel 6 — keine Datei unter apps/hub/test/features/dark-factory/
                    entspricht packages/core/test/modules/dark-factory/factory.test.ts

Gemessen mit den eigenen Funktionen des Wächters (`withoutImports`, `digest`):

    factory.test.ts   eingefroren f6d05cb669 · main f6d05cb669  (abdruckgleich)
    triggers.test.ts  abdruckgleich mit main
    factory.test.ts  + Hafen im Konstruktor -> 0f4c5bd273  (Abweichung, Regel 6 rot)

Anders als bei BUG-0368 ist hier also **nichts veraltet**: beide Testdateien liegen
abdruckgenau auf main, und schon der eine Zusatz `fabric: darkFabric` in der
Konstruktorzeile (Zeile 25 oder 286, keine Importzeile) wirft den Abdruck raus. Die
Blockade ist strukturell, nicht historisch. Regel 5 wäre erfüllbar (Schwellen:
2 Testdateien, 29 Tests, 89 Prüfungen).

## Erwartet

Das Umzugsrezept (`docs/how-to-modul-aus-core-umziehen.md`) entscheidet vor dem ersten
`git mv`, ob der Hafen im Konstruktor landet, und meldet den Fall, bevor der PR entsteht:
„Braucht das Modul einen Hafen im Konstruktor? Ja → die eigene Testdatei des Moduls muss
`testChanges`-Eintrag werden; das ist eine Menschen-Entscheidung (Vertrag 3.5: Agenten
ändern `.core-migration.json` nicht).“

## Folge

Agenten können `dark-factory` (751 Z., 2 Testdateien, 29 Tests) nicht allein umziehen.
Dasselbe Muster greift bei allen Modulen, deren eingefrorene Tests das Objekt selbst
konstruieren und dessen Häfen im Kern liegen — nach jetzigem Stand die großen
Kanditaten `fabric` (9.016 Z.) und `sessions` (7.048 Z.), deren Tests Services mit
Kern-Abhängigkeiten aufbauen. Die verbleibenden sauberen Kandidaten ohne diesen Fall sind
`discovery` (1.719 Z.) und `mockups` (1.946 Z.).

## Repro

    git checkout e81dee34
    mkdir -p apps/hub/src/features/dark-factory/application apps/hub/test/features/dark-factory
    git mv packages/core/src/modules/dark-factory/{factory,ledger,settings,trails,triggers}.ts \
      apps/hub/src/features/dark-factory/application/
    git mv packages/core/test/modules/dark-factory/*.test.ts apps/hub/test/features/dark-factory/
    # factory.ts: Fabric-Aufrufe durch this.deps.fabric.* ersetzen, application/ports.ts anlegen
    npm run -s check:core-migration -- --moved dark-factory

Regel 1 bis 5 werden erfüllt; Regel 6 bleibt rot, solange `factory.test.ts` den Hafen
nicht bekommt — und der darf nicht dorthin importieren.

## Heilung (Entscheidung der CODEOWNERS von `.core-migration.json`)

1. Der Pfad `packages/core/test/modules/dark-factory/factory.test.ts` (und, falls
   benötigt, `triggers.test.ts`) wird in `testChanges` eingetragen — der Mechanismus ist
   vorhanden und geprüft (`:509` lässt nur eingefrorene Dateien zu).
2. Der Umzugs-PR liefert den Hafen und hält die übrigen Zeilen des Tests unverändert;
   die eingefrorene Zählregel (Regel 5: mindestens 2 Testdateien, 29 Tests, 89 Prüfungen
   unter `apps/hub/test/features/dark-factory/`) bleibt erfüllt.
3. Vorbeugend: die Rezeptzeile oben im Umzugsdokument, damit der Fall vor der Arbeit
   sichtbar ist und nicht mitten im Umzug.

## Behoben

`packages/core/test/modules/dark-factory/factory.test.ts` steht in `testChanges`; der Umzug `dark-factory` ist durch (Hafen im Konstruktor, `features/dark-factory`). `check:core-migration` ist auf main grün. Akte nachgezogen (18.12.2026).
