---
name: p106-modul-umziehen
description: Kernmodul aus packages/core/src/modules in ein Hub-Feature (apps/hub/src/features/<name>) umziehen — Schicht-Schnitt, Häfen statt Kern-Importen, Verbraucher und Tests mitziehen, alle Wächter grün bekommen, Epic-Haken erst mit Beleg. Nutzen für EPIC-P106 M3/M4 („Modul X umziehen", „features/<x>", „Regel 3/5/6", „check:core-migration --moved").
---

# Ein Kernmodul in ein Hub-Feature umziehen (EPIC-P106)

> **Abgeschlossen (11.12.2026):** Der Umzug aus `packages/core` ist durch — das Paket und `composition/legacy.ts` sind gelöscht (EPIC-P106, T106.67). Dieser Text bleibt als Rezept und Verlauf; neue Features legt `docs/howto-feature-anlegen.md` an.

## 0. Vorbereitung, ohne etwas kaputt zu machen
- Eigener Worktree pro Modul: `git worktree add -q /home/kaib/worktrees/av-t<nr> origin/main -b feat/p106-t<nr>-<modul>`.
- Abhängigkeiten **kopieren, nicht verlinken**: `cp -al /home/kaib/repos/AncientVoid/node_modules ./node_modules`.
  Ein Symlink `node_modules` in einem Worktree plus `git add -A` legt einen **getrackten Symlink** ins Repo;
  jeder Pull ersetzt dann das echte Verzeichnis (Hub stirbt mit `ERR_MODULE_NOT_FOUND: @ancientvoid/core`).
- Task-Nummer im Epic prüfen (`grep -oE "T106\\.[0-9]+" epics/EPIC-P106-*.md | sort -u -t. -k2 -n | tail -1`)
  und eine freie nehmen; 45–55 sind schon an größere Brocken vergeben.

## 1. Schnitt der Schichten (Zielbild)
```
apps/hub/src/features/<modul>/
  application/api.ts                  öffentliche Typen (D2): Facade + Optionen
  application/ports.ts                Häfen (Db-Griff, Settings, Fremdmodul als Funktion)
  application/<modul>.service.ts      die Klasse
  infrastructure/<x>.store.ts         Netz-, Datei-, SQL-Nähte
  index.ts                            public door: create<Modul>Feature(ports) + Facade-Typ
apps/hub/src/composition/<modul>.ts   wire<Modul>(…) ruft die Fabrik (Regel 4 verlangt die Datei)
```

## 2. Häfen statt Kern-Importen (Regel 3: kein `@ancientvoid/core` in einem Feature)
- Datenbank: `<Modul>Db { prepare(sql): { run(…): { changes: number | bigint }; get(…): unknown; all(…): unknown[] } }`
  — `bigint` bei `changes` nicht vergessen, sonst ist `HubDatabase` strukturell nicht zuweisbar.
- Einstellungen: `SettingsStore { get(k): string | null; set(k, v): void }` — je Feature eigene Kopie
  (`shared/` ist Anti-Pattern, Regel 7).
- Kante zu einem **anderen Kernmodul** (real: `push` importierte `renderServerMessage` aus
  `modules/notifications/`): als Funktions-Hafen (`ServerMessageRenderer`) deklarieren und in
  `composition/<modul>.ts` die Kernfunktion durchreichen. Sonst blockiert das unverzogene Modul den Umzug.
- Kante zu einem **anderen Feature** (D1, real: harness-Routen bauten ihren `CustomModelStore` selbst):
  Die Registrierung des Verbrauchers bekommt die Fassade als Parameter
  (`registerHarnessRoutes(app, ctx, { connections })`), der Einstiegspunkt (`app.ts`) reicht die API
  aus `wire<Modul>()` hinein. **Kein neues Feld in `RouteDeps`, keine neue Zeile in
  `composition/legacy.ts`** — die Sperrklinke von `check:core-migration` vergleicht mit `origin/main`
  und wird rot. Nie ein Import aus `features/<anderes>/`. Fehlt der Anteil → 501 statt stiller
  Dummy-Implementierung (fail loud).
- Das umgezogene Feature selbst registriert seine Routen über die eigene Fabrik
  (`wire<Modul>().registerRoutes(app, ctx)` wie bei vcs), nie über `ctx.deps.<modul>`.

## 3. Fabrik und Deps-Typ (D4, `check:di`)
- `create<Modul>Feature(ports)`: **genau ein** Parameter, Deps-Felder **nicht optional**, und das
  Deps-Interface muss **in derselben Datei wie die Fabrik** stehen (`index.ts`) — der Wächter heißt
  „Deps-Typ muss Interface/Type-Literal im selben File sein". Die Klasse nimmt strukturell dieselbe
  Näht als Inline-Literal, importiert aber nicht ihr eigenes `index.ts` (Zyklus).
- `application/api.ts` darf nicht auf die Klasse zeigen, wenn die Klasse `api.ts` importiert —
  `no-circular` in `check:arch`. Facaden mit contracts-Typen ausschreiben, Optionstypen nach `api.ts`.

## 4. Verbraucher umhängen
`apps/hub/src/app.ts` (Deps-Typ = Fassade), Verdrahtung nach `composition/<modul>.ts` (aus
`composition/legacy.ts` heraus, nie hinein), `apps/hub/src/route-context.ts` (Felder des Moduls aus
`RouteDeps` **entfernen**, nie hinzufügen; ggf. `HubAppDeps` in `app.ts` — Test-App-Bauten sonst
„known properties"-Fehler), Routen (Facade aus `../application/api.ts`),
`packages/core/src/index.ts` (Export-Zeile löschen), `apps/companion` / `apps/gateway-mcp` (Test-Importe).

## 5. Tests folgen der Prüffläche (Regel 5 + 6)
- Kern-Tests nach `apps/hub/test/features/<modul>/`, Importe neu auflösen: Feature
  `../../../src/features/<modul>/index.ts`, Kern-Support `../../../../../packages/core/test/support/…`,
  Kern-Persistenz am besten über `@ancientvoid/core` (Tests dürfen das).
- **Regel 5 zählt nur Prüfungen unter `apps/hub/test/features/<modul>/`**: Routentests, die bisher in
  `apps/hub/test/modules/<anderes>/` lagen, mitnehmen (sonst „Tests 12 < 19").
- Regel 6 vergleicht Abdrücke, nicht Pfade: **Umbenennen und Verschieben brauchen keinen Eintrag.**
  Nur eine Testdatei, die sich über Importe hinaus ändert, kommt in `.core-migration.json` →
  `testChanges` — je Datei mit Grund im PR-Text (was geändert ist und warum).
- Paketabhängigkeit folgt dem Code: solche Dependencies von `packages/core/package.json` nach
  `apps/hub/package.json` verschieben, sonst meldet `check:knip` „Unlisted dependencies" plus ungenutzte
  Exporte; danach einmal `npm install --no-audit --no-fund` im Worktree.
- `index.ts` nur das exportieren, was Verbraucher wirklich holen — knip meldet sonst ungenutzte Typen;
  ein Deps-Typ, den nur die Fabrik braucht, bleibt ungeexportiert.

## 6. Wächter in dieser Reihenfolge (billig → teuer)
```bash
npx tsc -p . --noEmit
npm run -s check:core-migration -- --moved <modul>   # Regeln 1–6 für diesen Umzug
npm run -s check:core-migration                      # Obergrenzen gesamt
npm run -s check:di
npm run -s check:knip
npm run -s check:arch
npm run -s check:context
npm run -s check:epics
```
Dazu je eine Testdatei am neuen Ort (Einzeldatei, nie breit) und `apps/hub/test/server.test.ts` als
einziger Beweis, dass der Hub mit der neuen Verdrahtung hochfährt.

`check:arch` meldet gelegentlich „N stale known violations": tote Einträge **anderer**, früherer Umzüge.
Wenn mitgenommen, dann sichtbar: `npm run -s check:arch -- --baseline --baseline-mode shrink-only` und
der Schnitt im Commit-Text mit den konkreten Kanten.

## 7. Epic-Haken erst nach dem Merge (K3)
Eine `[x]`-Zeile in einem Epic **verlangt** `· Beleg: <PR-URL> @<sha>` — sonst sind `check:epics` und damit
der Required Check `verify` rot (bei #853 und #854 real passiert). Ablauf: Code-PR mit **ungehakter**
Task-Zeile, nach dem Merge abhaken (`scripts/finish-gate.mjs tick` oder von Hand mit dem Merge-sha).
Muster: T106.43 abgehakt in #848 mit dem Merge-sha von #849.

## 7b. Gefährliche Kurzschlüsse (real passiert, 07./08.12.2026)
- **Kein Regex-Umbau von Importen über das ganze Repo.** Ein Muster auf `import { … } from "…"`
  erwischt auch Importzeilen **in Template-Strings**: der fabric-Qualifikations-Fixture fehlte die
  generierte `import { dirname, join } from "node:path";` — CI rot mit `ReferenceError: dirname`
  (#890). Dateien einzeln umhängen; `git diff --stat` muss zur Größe des Auftrags passen
  (123 Dateien Import-Churn bei einem Modul = Alarm: auf `origin/main` zurück, dann gezielt nachziehen).
- **Neuer Worktree erst `npm install`** (`--no-audit --no-fund --ignore-scripts` genügt, ~5 s): ohne
  `node_modules` bricht `npx tsc` ("Missing script" / "npm install typescript"), und ein Zähler wie
  `grep -c error` meldet 0 — ein vorgetäuschtes Grün.
- **Kern-Tests erreichen nur `application/` einer Fläche.** dep-cruiser meldet
  `verdrahtung-nur-in-composition` für `features/<f>/index.ts` **und** `features/<f>/infrastructure/`
  (auch `composition/<f>.ts` ist gesperrt: `composition-nur-aus-main`). Ein Dienst, den Kern-Tests
  brauchen, wohnt deshalb in `application/` (Hauslinie: `identity/application/token-hash.ts`,
  `reviews/application/review-store.ts`); `node:crypto` ist dort erlaubt, Datei-/Prozessablage bleibt
  in `infrastructure/` (forge: Journal und Dienst wegen `node:*` dorthin).
- **Kein Feld in `RouteDeps`, keine Zeile in `legacy.ts`.** Löst der Umzug nichts in `legacy.ts` ab,
  entsteht die Instanz am Einstiegspunkt: `app.ts` ruft `wire<F>()` und reicht die API in die
  Sammelkiste (`knowledge`, T106.19 — wie `graph`, `vcs`, `git-graph`). Klemmt das Budget,
  **main zusammenführen** (andere Umzüge ziehen Verdrahtung aus `legacy.ts` heraus), nie die Grenze.

## 8. Beleg in Commit und PR
Immer mitzahlen: grüne Prüfungen je Testdatei, Hub-Start (`server.test.ts`), Route-Inventar-Guard, und die
Ausgänge der `check:*`-Läufe. Nicht „sollte laufen" — Zahlen.
