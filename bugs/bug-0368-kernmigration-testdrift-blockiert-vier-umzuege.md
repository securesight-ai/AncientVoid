---
id: BUG-0368
slug: kernmigration-testdrift-blockiert-vier-umzuege
status: done
severity: S2
area: core
instance: ci
commit: "bd5329f6"
forge: ""
epic: "P106"
created: 2026-12-09
reporter: Agent (Versuch T106.48 `access`)
---

# BUG-0368 — Kernmodule sind umziehbar, aber der Wächter meldet sie für immer rot (gemessen: neun)

## Gesehen

Der Umzug `access` (T106.48) soll beginnen. Vorher zeigt die Bestandsprüfung des
Wächters für genau ein Modul:

    npm run -s check:core-migration -- --moved access
      access: Regel 6 — keine Datei unter apps/hub/test/features/access/
              entspricht packages/core/test/modules/access/access-watch.test.ts

Reproduziert am selben Stand für drei weitere Module (`--moved devices|inference|media`
sinngemäß, hier direkt gegen das Inventar gerechnet):

    node --input-type=module -e ' … digest(origin/main:Fassung) gegen
    .core-migration.json:originalTests[p] …'

| Modul | eingefrorene Testdatei | Abdruck eingefroren | Abdruck main | letzter Eingriff in die Datei |
|---|---|---|---|---|
| `access` | `packages/core/test/modules/access/access-watch.test.ts` | `0cbee6355d` | `9122152095` | `55613479` (07.12., notifications → Hub-Fläche, T106.56) |
| `devices` | `packages/core/test/modules/devices/device-setup.test.ts` | `99f7de6176` | `561bb10ef1` | `3b22ea1b` (07.12., approvals-Fläche, T106.46) |
| `inference` | `packages/core/test/modules/inference/pforte.test.ts` | `bbc54e4ad5` | `6f719c342c` | `c13be5f2` (07.12., gatekeeper → `features/gatekeeper`) |
| `media` | `packages/core/test/modules/media/media.test.ts` | `2c241ee6ef` | `cca5e792e0` | `b1edd058` (07.12., Attachments-Ablage → Hub-Feature) |

Keine dieser vier Dateien steht in `testChanges` von `.core-migration.json`; die
anderen zugänglichen Fälle sind dort eingetragen (bei `access` zum Beispiel
`access.routes.test.ts`, `secret-hold.test.ts`, `access-hint.test.ts`,
`access-notices.test.ts`). Vollständiger Prüfskript-Auszug:
`scripts/check-core-migration.mjs:553` (Regel 6) und `:509`
(`testChanges`-Einträge müssen eingefrorene Testdateien sein).

## Erwartet

Ein Modul, das inhaltlich umziehbar ist, lässt sich umziehen. Ein Umzug, der eine
Testdatei **eines anderen, noch nicht umgezogenen Moduls** anfasst (Importpfade,
Ports, Signaturen), erzeugt einen dokumentierten Ausnahmefall — sonst gilt Regel 6
für dieses Modul für alle Zeiten als unerfüllbar: der eingefrorene Abdruck passt
nie wieder, und die Datei darf nicht zurückgedreht werden, weil sie den Stand von
main ist.

Genau das ist passiert: die vier P106-Umzüge vom 07.12.2026 (notifications,
approvals, gatekeeper, attachments) haben jeweils in Testdateien benachbarter
Module geändert, ohne den Fall in `testChanges` anzumelden.

## Folge

Vier Module — `access` (704 Z., 7 Testdateien, 25 Tests), `devices` (1.511 Z.),
`inference` (1.656 Z.), `media` (1.136 Z., `Wer=Jan`) — können nicht als
`--moved` grün gemeldet werden, unabhängig davon, wie sauber der Umzug ist. Damit
steht die halbe verbleibende kleine Hälfte der M3-Liste unter falschem Alarm. Ohne
diese vier bleiben nur die großen Brocken (`code`, `discovery`, `mockups`,
`workspace`, `sessions`, `fabric`) und `dark-factory`.

## Repro

    git checkout bd5329f6
    npm run -s check:core-migration -- --moved access          # Regel 6, access-watch.test.ts
    npm run -s check:core-migration -- --status                # Inventar und Grenzen

Der Abdruckvergleich oben ist mit den exportierten Funktionen des Wächters
(`withoutImports`, `digest`) gerechnet, nicht mit `git diff` — `git diff` zeigt den
Unterschied nicht zuverlässig, weil Regel 6 Importzeilen ausblendet.

## Ausdehnung gemessen (Nachtrag, Stand `b624e147`)

Der Akt nannte vier Module; es sind **neun von zehn** Modulen, die noch im Kern liegen —
insgesamt **66 eingefrorene Testdateien**. Gezählt wie im Repro: Inhalt der Datei gegen
den Snapshot in `.core-migration.json`, Import- und Re-Exportzeilen ausgelassenen.

| Modul | Testdateien | Inhalt wie im Snapshot | Abweichung |
|---|---:|---:|---:|
| dark-factory | 2 | 2 | 0 |
| discovery | 8 | 7 | 1 |
| fabric | 16 | 15 | 1 |
| mockups | 6 | 5 | 1 |
| devices | 5 | 3 | 2 |
| media | 2 | 0 | 2 |
| inference | 4 | 1 | 3 |
| access | 7 | 2 | 5 |
| workspace | 21 | 10 | 11 |
| sessions | 45 | 5 | 40 |
| **zusammen** | **116** | **50** | **66** |

**Der billigste Schnitt ist der wirkungsvollste:** je ein `testChanges`-Eintrag für
`packages/core/test/modules/discovery/dedupe.test.ts`,
`apps/hub/test/modules/fabric/fabric.routes.test.ts` und
`apps/hub/test/modules/mockups/mockups.integration.test.ts` macht 12.831 Zeilen
regel-6-technisch machbar (`discovery` 1.719, `fabric` 9.166, `mockups` 1.946).

Die Zahlen sind ohne Repo-Änderung nachrechenbar: Wächter-Funktionen `withoutImports`
und `digest` (`scripts/check-core-migration.mjs:553`) je eingefrorener Datei auf
Arbeitstand und auf `git show <kopf>:<pfad>` anwenden und zählen.

Ein Teil der Abweichungen ist **kein Fehler**, sondern Folge späterer Umzüge (Symbole,
die inzwischen aus dem Kern hinaus und in Features hinein importiert werden). Genau
deshalb entscheidet ein Mensch je Datei, nicht der Checker.

## Heilung (Vorschlag, Entscheidung liegt bei den CODEOWNERS von `.core-migration.json`)

1. Ein kleiner PR, der die vier Pfade in `testChanges` von `.core-migration.json`
   einträgt, je Pfad mit dem Commit, der die Datei geändert hat (Tabelle oben).
   Das ist der vorgesehene Mechanismus — `testChanges` ist genau dafür da, und
   `:509` prüft, dass nur eingefrorene Dateien eingetragen werden.
2. Danach fährt jeder der vier Umzüge normal mit den Regeln 1–6; der Wächter bleibt
   streng, es ändert sich keine Obergrenze.
3. Vorbeugend: Der Umzugsschnitt (`docs/how-to-modul-aus-core-umziehen.md`) nennt
   als Schritt vor `--moved <modul>`: `git diff --name-only origin/main -- \
   packages/core/test` prüfen und jede berührte Testdatei eines **anderen** Moduls
   im PR melden und in `testChanges` eintragen lassen.

Kein Agent darf `.core-migration.json` selbst ändern (EPIC-P106, Vertrag 3.5:
„Verboten: `.core-migration.json`, Obergrenzen, Snapshots … ändern"), deshalb
meldet dieser Akt den Fall statt ihn zu heilen.

## Behoben

Die vier Testdateien stehen seit PR #968 in `testChanges` (`.core-migration.json`); `check:core-migration` ist auf main grün, alle vier Umzüge sind durch (`access` u. a.). Akte nachgezogen (18.12.2026).
