# Modul aus core umziehen (EPIC-P106)

> **Abgeschlossen (11.12.2026):** Der Umzug aus `packages/core` ist durch — das Paket und `composition/legacy.ts` sind gelöscht (EPIC-P106, T106.67). Dieser Text bleibt als Rezept und Verlauf; neue Features legt `docs/howto-feature-anlegen.md` an.

**Art:** how-to

Ein Modul pro PR aus `packages/core` nach `apps/hub/src/features/<f>/`.
Regelwerk: [EPIC-P106](../epics/EPIC-P106-backend-umzug-aus-core.md) (Rezept 3.4,
Vertrag 3.5, Checkliste 3.6), Schichten: [ADR-0146](adr/0146-feature-schichten-architektur.md),
Grundlage: [`howto-feature-anlegen.md`](howto-feature-anlegen.md). Vorbild-Codemod:
`scripts/move-feature.mjs`. Geprobt an git-graph (#822), fleet (#823) und vcs (#824) —
die Beispiele hier stammen aus diesen drei Läufen.

## 1. Inventar festhalten (commitet)

```bash
npm run check:core-migration -- --status   # Inventar = eingefrorener Stand (frozenAt)
```

Die Zahlen des Moduls (Zeilen, Testdateien, Tests, Prüfungen, Ports) in den
PR-Text übernehmen. Das Inventar in `.core-migration.json` ist **nicht änderbar**;
der Checker vergleicht gegen den Einfrier-Commit.

## 2. Commit 1: Tests ziehen

```bash
node scripts/move-feature.mjs --dry-run <from>::apps/hub/test/features/<f>/<datei>.ts ...
node scripts/move-feature.mjs <from>::<to> ...   # oder mapping.json
```

Reine Renames; der Codemod darf in den Tests nur Importzeilen umschreiben
(Checkliste 3.6 Punkt 7 — Tests werden verschoben, nicht umgeschrieben).
Vor dem ersten richtigen Lauf immer `--dry-run` kontrollieren. Commit für sich
(Stufe `.`), dann erst der Umzug.

## 3. Commit 2: Quelle ziehen

Dateien wieder per Codemod, Quelle nach Schicht (Rezept 3.4 Punkt 2):

- `domain/` — reine Regeln und Typen (kein `node:*`, keine Uhr, kein Zufall);
- `application/` — Abläufe und Ports;
- `infrastructure/` — Datei-, DB-, Prozess-, Netz- und Env-Zugriffe.

Beispiel vcs: `surfaces.ts` wurde geteilt — Rules-only nach `domain/surfaces.ts`,
Ablauf und Ports nach `application/{surfaces,ports}.ts`, der `git worktree`-Aufruf
nach `infrastructure/git-worktree.ts`. Ports werden nach dem Bedarf benannt
(`VcsOrigins`, `FleetTokens` — nicht `CoreModule`), mit genau den Methoden, die
das Feature nutzt, und **nur in `composition/<f>.ts`** gebunden — dort und nur
dort ist `@ancientvoid/core` noch erlaubt, solange das Port-Ziel dort liegt:

```ts
// apps/hub/src/composition/vcs.ts — Port-Ziele entire/forge liegen noch in core
import { parseEntireOrigin, parseRemoteUrl, remoteUrl } from "@ancientvoid/core";
export function wireVcs(): VcsFeature {
  return createVcsFeature({ isGitWorkTree, origins });
}
```

`index.ts` exportiert **nur** `create<F>Feature`, API- und Port-Typen und
`migrate<F>` (Checkliste 3.6 Punkt 5 — bei fleet bemängelt: die Infrastruktur-
Klasse `FleetStore` flog raus, Nutzer importieren sie aus
`features/fleet/infrastructure/fleet-store.ts`). Die Modul-Exporte verschwinden
aus `packages/core/src/index.ts`.

Die Verdrahtung zieht aus `routes.ts`/`composition/legacy.ts` nach
`composition/<f>.ts`; `app.ts` und `hubctl/cli.ts` sind Einstiegspunkte und
Composition Root (D3 seit #826) — sie rufen `wire<F>()`:

```ts
wireVcs().registerRoutes(app, createRouteContext(routeDeps));
```

Migrationen bestehender Tabellen bleiben bis T106.65 in `core/platform/db.ts`
(Übergangsregel 3.6 Punkt 3) und werden im PR genannt.

### Fallstriche aus den bisherigen Umzügen

- **Import-Umbauten nie per Regex über das ganze Repo.** Ein Muster auf
  `import { … } from "…"` erwischt auch Importe **in Template-Strings**: die
  Qualifikations-Fixture verlor so ihre generierte Zeile
  `import { dirname, join } from "node:path";` — CI rot mit
  `ReferenceError: dirname is not defined` (#890, 2026-12-07). Umbau von Hand je
  Datei; danach zeigt `git diff --stat`, ob die Dateizahl zum Auftrag passt
  (123 Dateien Import-Churn bei einem Modul-Umzug = Alarm).
- **Kern-Tests erreichen nur `application/` einer Fläche.** dep-cruiser meldet
  `verdrahtung-nur-in-composition` für `features/<f>/index.ts` **und**
  `features/<f>/infrastructure/`. Ein Dienst, den Kern-Tests brauchen, lebt daher
  in `application/` (Vorbilder: `identity/application/token-hash.ts`,
  `reviews/application/review-store.ts`); `node:*` ist dort Hauslinie, Datei- und
  Prozessablage bleibt `infrastructure/`.
- **Kein Feld in `RouteDeps`, keine Zeile in `legacy.ts`.** Wenn der Umzug keine
  Verdrahtung in `legacy.ts` ablöst, entsteht die Instanz am Einstiegspunkt
  (`app.ts` ruft `wire<F>()` und reicht die API ein) — wie bei `graph`, `vcs`
  und `git-graph` (T106.19). Wenn das Budget trotzdem klemmt: **main zusammen
  führen**, nicht die Grenze erhöhen — #883 zum Beispiel zieht das
  Forge-Wiring aus `legacy.ts` heraus.

## 4. Gates (Vertrag 3.5)

```bash
npm run check:core-migration -- --moved <modul>
npm run test:fast          # dann test:slow, beide Tier — nichts fällt weg
npm run lint && npm run typecheck
# alle check:* grün
```

AC-P106-6: die E2E-Specs des Features lokal fahren und das Ergebnis im PR-Text
nennen (`npx playwright test e2e/specs/<feature>*.spec.ts`). Mit #830 laufen
sie zusätzlich in der CI. Gibt es keine Spec, das ausdrücklich so schreiben.

Snapshots unverändert; Baseline unverändert. PR-Titel
`^ r hub: <modul> aus core nach features/<f>`, Text mit `--moved`-Ausgabe,
Inventar vorher/nachher, Schnittentscheidungen und Checkliste 3.6 zum Abhaken.

## Stolpersteine aus den Piloten

- **Keine Baselines mehr** (T112.110): ein Grenzverstoß, eine ESLint-Unterdrückung oder eine
  Datei über der Zeilengrenze wird im Code behoben, nie in eine Liste eingetragen;
  `check:arch-ratchet` meldet jede wieder angelegte Baseline-Datei.
- **Parallele Piloten laufen über dieselben Dateien** (`app.ts`, `routes.ts`).
  nach dem Holen von main: beide Verdrahtungen behalten; danach den
  Codemod neu laufen lassen (Epics-Vorgabe) und die Gates wiederholt fahren.
- **D2 bleibt zu:** `hubctl` darf kein Feature-`index.ts` direkt importieren —
  der Umleitungs-Weg über `composition/` ist Teil des Umzugs (fleet-Pilot).
- **Review auf index.ts-Oberfläche:** zu viel exportiert heißt Änderung, nicht
  Kommentar — vor dem Ready-Melden Checkliste 3.6 Punkt 5 selbst prüfen.
- **Brauchen eingefrorene Tests eine gebundene Funktion (früher aus core),**
  darf `composition/<f>.ts` einen Alias exportieren, **nur** dafür. Kein
  Produktivcode importiert ihn (D3), neue Tests nutzen `wire<F>()`.
  Beispiel: `listVcsSurfaces` in #824.
- **Ein Modul pro PR** — auch wenn der zweite nur eine Importzeile wäre.
- **Kein neues Feld in `RouteDeps`, keine Zeile mehr in `legacy.ts`.** Die
  Sperrklinke im Standardmodus vergleicht mit `origin/main` und wird rot. Nutzt
  ein noch nicht umgezogenes Feature den umgezogenen Dienst, bekommt seine
  Registrierung einen Parameter, und der Einstiegspunkt reicht die API aus
  `wire<F>()` hinein (`registerXRoutes(app, ctx, { skills })`). Neue Kanten
  zwischen core-Modulen sind ebenso gesperrt; der Bedarf wird ein Port.
