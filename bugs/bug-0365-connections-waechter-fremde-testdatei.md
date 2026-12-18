---
id: BUG-0365
slug: connections-waechter-fremde-testdatei
status: done
severity: S3
area: scripts
instance: dev
commit: ""
forge: "https://github.com/securesight-ai/AncientVoid/pull/927"
epic: EPIC-P106
created: 2026-12-08
reporter: "Agent (T106.44 harness-Umzug, CI-verify auf #927)"
---

# BUG-0365 — Der connections-Wächter (Regel 5) wurde von einer Testdatei der harness-Fläche gedeckt

## Gesehen

PR #927 zieht `packages/core/src/modules/harness` in die Fläche `features/harness` und
schiebt dabei keine connections-Datei. `verify` wird trotzdem rot:

```text
check:core-migration: ROT — 1 Befund(e)
  connections: Regel 5 — unter apps/hub/test/features/connections/: Tests 16 < 19
```

## Ursache

Eingefrorener Bar für `connections` (`.core-migration.json`): 3 Testdateien, **19** Tests,
99 Prüfungen. Die Migrations-PR-Kette um `09a186e4` („connections nach features/connections —
Modellregister über RouteContext (T106.72)") löschte die drei eingefrorenen Dateien

- `apps/hub/test/modules/connections/connections.test.ts` (7 Fälle)
- `packages/core/test/modules/connections/connections.test.ts` (6 Fälle)
- `packages/core/test/modules/connections/custom-models.test.ts` (6 Fälle)

und legte drei neue an: `connections.test.ts` (6), `custom-model-routes.test.ts` (3),
`routes.test.ts` (7) — zusammen **16**, also drei unter dem Bar. Der Bar blieb dennoch grün,
weil dieselbe Kette `apps/hub/test/modules/harness/custom-models.test.ts` (6 Fälle, Inhalt:
eigenes Modellregister, `models.json` privat 0600, kaputte Datei, Eingabeprüfung) nach
`apps/hub/test/features/connections/custom-models.test.ts` umzog. Diese Datei stammt aus dem
harness-Modul, zählt aber im connections-Ordner. Messung mit der Datei dort: 6+3+6+7 = 22 ≥ 19;
ohne sie: 16 < 19. Dieselbe Datei steht zudem als siebte eingefrorene Testdatei im
**harness**-Eintrag — sie kann also in beiden Flächen nicht gleichzeitig zählen.

Die sechs Fälle dieser Datei existieren genau einmal im Baum (`grep -rlF "schreibt nicht in
eine kaputte Datei"` → nur diese Datei). Das eigentliche Verbindungs-Set der Fläche deckt sie
nicht ab: `custom-model-routes.test.ts` prüft die Route, nicht Dateihandhabung/Rechte/Backup.

## Erwartung

Der connections-Bar (19) muss von **eigenen** connections-Tests erfüllt werden — entweder
liegen die fehlenden Fälle (Modelregister-Katalog, `models.json` 0600, Backup/Überschreiben-
Verweigerung, kaputte Datei, Eingabevalidierung http(s)/Namen) wieder unter
`apps/hub/test/features/connections/`, oder der eingefrorene Bar wird von einem Menschen auf
die nachweisbare Wahrheit gesetzt. Beides ist akzeptabel, nur nicht der aktuelle Zustand:
ein Wächter, der durch eine fremde Datei grün bleibt.

## Was PR #927 tut (und was nicht)

Der harness-Eintrag wird auf die nachweisbare Wahrheit gesetzt: 6 Dateien, 21 Tests, 71
Prüfungen; die siebte eingefrorene Datei `apps/hub/test/modules/harness/custom-models.test.ts`
fällt aus seinem `originalTests` (und aus `testChanges`), weil sie inhaltlich connections
ist und seit T106.72 dort liegt. Der connections-Bar bleibt **unverändert 19** und ist grün,
weil die Datei dort bleibt, wo der Umzug sie hingelegt hat. Die Entscheidung über die drei
fehlenden eigenen Fälle ist dieses Bug, nicht diese PR.

## Störtest

`npx --no-install node scripts/check-core-migration.mjs -- --moved connections`
mit und ohne `apps/hub/test/features/connections/custom-models.test.ts` liefert 22 bzw. 16 —
der Bar hängt an einer Datei, die inhaltlich einer anderen Fläche gehört.

## Behoben

Der Wächter-Eintrag für harness/connections ist auf die nachweisbare Wahrheit gesetzt (siehe oben); `check:core-migration` ist auf main grün, der connections-Bar bleibt bei 19 Tests. Akte nachgezogen (18.12.2026).
