# EPIC-P106 — Backend-Umzug aus `packages/core`: je Modul erzwungen, getestet und reviewt

**Status:** abgeschlossen 2026-12-11 (alle Aufgaben mit Beleg, `check:core-migration -- --final` grün, Nightly auf `main` 88303267 grün — Lauf 48823578063; Review Kai 11.12.2026: Note bleibt 3, Rest in EPIC-P112; Vorbehalt Schlussmessung: kein Lauf bei Last < 2, K2-600 s knapp in Toleranz, Vergleichslauf T112.117) · **Phase:** P106 · **Dauer:** 4–6 Agenten-Wochen (grobe Schätzung) · **Abhängigkeit:** setzt [EPIC-P101](EPIC-P101-architektur-feature-schichten.md) fort (Backend-Anteil von T101.18–T101.20, T101.22, T101.27, T101.29–T101.31) auf Grundlage von ADR-0146; Dark-Läufe brauchen [EPIC-P105](EPIC-P105-dark-lauf-slices-gate-je-aufgabe.md) T105.2 und T105.6 (M2); P30/P31 bleiben On hold. Tracker-Issue: noch anzulegen. · **Tracker:** [#819](https://github.com/securesight-ai/AncientVoid/issues/819)

**Abschluss-Wächter:** finish-gate

---

> **Warum dieses Epic.** Bei P101 ist die Fachlogik nicht umgezogen: 46 Module
> mit 46.150 Zeilen liegen unverändert in `packages/core`, nur die Routen sind
> nach `features/*/presentation` gewandert (#752). Die Neubewertung vom
> 04.12.2026 (`docs/2026-12-04_architektur-neubewertung.md` auf main) nennt
> vier Ursachen:
>
> 1. Die Schichtregeln greifen nur unter `features/`. Logik in core ist
>    regelkonform, ein echter Umzug erzeugt Verstöße. Nicht umziehen war der
>    billigste grüne Weg.
> 2. T101.27 war eine einzige Aufgabe für 44 Module, ohne Zielpfad und ohne
>    Prüfbefehl. Der Abbau von core stand erst in T101.30.
> 3. 176 von 186 core-Testdateien importieren tief in die Dateistruktur. Jeder
>    Umzug bricht Tests.
> 4. Haltepunkte standen nur als Text. Kein Review war erzwungen; PRs wurden
>    gegen ein offenes „Changes requested“ gemergt.
>
> **Leitsatz:** Ein Modul ist umgezogen, wenn ein Skript es bestätigt und ein
> Mensch es freigegeben hat. Nie, weil der Agent es meldet.

## 1. Ziel

`packages/core` ist gelöscht. Jedes der 47 Module lebt als
`apps/hub/src/features/<f>/` mit den Schichten, die es braucht; `core/platform`
ist auf `composition/`, `shared/logging` und die Features verteilt. Das
Verhalten ändert sich nicht: dieselben Routen, dasselbe DB-Schema, dieselbe
Konfiguration, dieselben Tests. Jeder Schritt ist ein eigener PR, maschinell
geprüft und von einem Menschen freigegeben.

Messlatten-Bezug wie P101: Das Epic baut keine Funktion. Es muss K1, K2, K7 und
K8 halten (Toleranzen aus T101.2).

## 2. Scope

**In:**
- Umzug der 46 core-Module und von `core/platform` nach
  `apps/hub/src/features/*`, `apps/hub/src/composition/` und `shared/logging`.
- Umstellung der übrigen core-Nutzer: `apps/hubctl` (6 Dateien),
  `apps/gateway-mcp` (2), `apps/broker`, `apps/companion`, eine E2E-Spec,
  `scripts/demo-seed*`, `scripts/eval`, `scripts/fabric-harness-emit.mjs`.
- Werkzeuge, die den Umzug erzwingen: `check:core-migration`, zwei
  Snapshot-Tests, Verdrahtung im Dark-Loop.
- How-to „Modul aus core umziehen“ und Schnittpläne der großen Module.

**Out:**
- Frontend (P101 T101.28), neue Funktionen, geänderte API oder Verträge (das
  bräuchte ein eigenes ADR).
- Zusammenlegen oder Umbenennen von Modulen. Standard: Das Ziel-Feature heißt
  wie das Modul. Ein Mensch kann das Ziel vor dem Start einer Aufgabe in
  `.core-migration.json` ändern.
- P30/P31 (On hold).

## 3. Design-Details

### 3.1 Acht Riegel: wie das Epic Vollständigkeit erzwingt

| # | Riegel | Verhindert | Wo |
|---:|---|---|---|
| 1 | Branch-Regel ohne Bypass (M1) | Merge ohne Freigabe eines zweiten Menschen; Merge gegen „Changes requested“ | bis zum frühen Merge Ruleset `p106-integration` für `integration/p101-sauber`, danach `main-gate` mit Code-Owner-Review |
| 2 | Eingefrorenes Inventar | Tests verschwinden beim Umzug; Zahlen werden nachträglich gesenkt | `.core-migration.json` (CODEOWNERS, Wächter-Datei) |
| 3 | `check:core-migration` | „Umgezogen“ ohne Umzug; core wächst; neue Kanten zwischen core-Modulen; mehr Feature-Dateien importieren core | `verify`, Gate je Aufgabe (es fährt alle `check:*`), lokal |
| 4 | `Umzug=<modul>` auf der Aufgabenzeile | Der Lauf hakt eine Aufgabe ab, deren Modul noch in core liegt | Gate je Aufgabe im Dark-Loop (T106.3) |
| 5 | Snapshots | Der Umzug ändert Routen, DB-Schema, Konfiguration oder hubctl | `route-inventory.txt`, `db-schema.sql`, `docs/referenz-*.md` (alle CODEOWNERS) |
| 6 | Tests nur verschieben | Testlogik wird „angepasst“, bis sie grün ist | Inhaltsvergleich in `check:core-migration`; Behavior-Wächter (T105.5) |
| 7 | Sperren `Deps=Mensch` | Der Lauf zieht an Musterfreigabe und Schnittplänen vorbei | M1–M5 auf den Aufgabenzeilen |
| 8 | Review je Modul | Falscher Schnitt: alles in infrastructure, Regeln in presentation | LLM-Review je Slice (T105.6) und Mensch nach Checkliste 3.6 |

Jeder Riegel ist ein Befehl, eine Datei oder eine GitHub-Einstellung. Ein Text
in diesem Epic allein hält nichts auf.

### 3.2 `check:core-migration`

Ein Skript (`scripts/check-core-migration.mjs`, ohne Abhängigkeiten, mit
Fixture-Tests) und eine Datei `.core-migration.json`. Es ersetzt
`scripts/check-feature-moved.mjs` (A9), das danach entfällt.

**Inventar (`.core-migration.json`).** Je Modul: `module`, `feature` (Ziel,
Standard gleicher Name), `testFiles`, `tests`, `expects`, eingefroren auf
`1088bbeb`; dazu `testChanges` (vom Menschen freigegebene Testdateien, die
mehr als Importe ändern dürfen; anfangs leer). Obergrenzen, ebenfalls auf
`1088bbeb` gemessen: Zeilen in `packages/core/src`, Anzahl Module, Kanten
zwischen core-Modulen (heute 34) und Dateien unter `apps/hub/src/features`,
die `@ancientvoid/core` importieren (heute 60). Das Werkzeug erzeugt die Datei
mit `--freeze 1088bbeb`; die Zahlen müssen der Tabelle 3.3 gleichen.
Der Agent liefert das Werkzeug mit Fixture-Tests in PR A. Kai prüft
den Checker und gibt PR A frei. Bis zum Merge von PR B heißt das
npm-Skript `core-migration`. Die automatischen `check:*`-Aufrufe erfassen
es ab PR B. Nach dem Merge von PR A erzeugt Kai in PR B das
Erstinventar, gleicht seine Werte unabhängig gegen Tabelle 3.3 ab,
committet es persönlich und aktiviert den lokalen `check:*`-Aufruf.
Jan prüft und gibt PR B frei. Eingefroren ist auf dem `main`-Head `1088bbeb`
nach dem frühen Merge (M1, Stufe b): nur einmal und auf der endgültigen Basis.

**Zählregel.** Testdateien: `*.test.{ts,tsx,mts,mjs}`. Tests: Treffer von
`(?<![.\w$])(?:it|test)(?:\.(?:each\([^)]*\)|concurrent))?\s*\(`. Prüfungen:
Treffer von `(?<![.\w$])expect\s*\(`. Zuordnung zum Modul `<m>`:
`packages/core/test/modules/<m>/**`, `packages/core/test/modules/<m>.test.ts`,
`packages/core/test/<m>/**`, `packages/core/test/<m>.test.ts`, `apps/hub/test/modules/<m>/**`;
`packages/core/test/transcript-search.test.ts` zählt bei `search`,
`packages/core/test/platform/**` bei `platform`.

**Ein Modul gilt als umgezogen**, wenn alle Punkte stimmen:

1. `packages/core/src/modules/<m>` und alle Testpfade des Moduls existieren
   nicht mehr.
2. Unter `apps/hub/src/features/<f>/` liegen Dateien nur in `domain/`,
   `application/`, `infrastructure/` und `presentation/`, dazu höchstens
   `index.ts` und `config.ts`.
3. Keine Datei unter `apps/hub/src/features/<f>/` importiert
   `@ancientvoid/core` oder nennt `RouteDeps`.
4. `apps/hub/src/composition/<f>.ts` existiert.
5. Unter `apps/hub/test/features/<f>/` sind Testdateien, Tests und Prüfungen
   mindestens so viele wie im Inventar (Summe aller Module mit diesem Ziel).
6. Zu jeder Testdatei des Moduls auf `1088bbeb` gibt es eine Datei unter
   `apps/hub/test/features/<f>/`, deren Inhalt ohne Importzeilen gleich ist.
   Ausnahmen nur über `testChanges`.

**Modi:**

| Aufruf | Grün, wenn |
|---|---|
| `check:core-migration` (in `verify` und im Gate je Aufgabe) | keine Obergrenze überschritten, jedes Modul ohne Quelle erfüllt 1–6, kein Modul außerhalb des Inventars; **Sperrklinke** gegen `origin/main` (`--ref` wählt einen anderen Stand): Module, Kanten, Feature-Dateien mit core-Import, Felder in `RouteDeps` und Zeilen in `composition/legacy.ts` steigen nicht, core wächst um höchstens 50 Zeilen. Jeder gemergte Umzug senkt so die Latte für alle folgenden PRs |
| `-- --moved <m>` | Modul `<m>` erfüllt 1–6 |
| `-- --edges <m>` | Modul `<m>` importiert kein anderes core-Modul |
| `-- --status` | immer; druckt „k von 47 Modulen umgezogen, n Zeilen noch in core“ und die offenen Module |
| `-- --final` | `packages/core` existiert nicht, keine Datei im Repo importiert `@ancientvoid/core` |

### 3.3 Inventar und Reihenfolge

Ein Modul kann erst umziehen, wenn kein verbleibendes core-Modul es
importiert, denn core darf nicht von `apps/hub` abhängen. Zwischen den 46
Modulen gibt es 34 Kanten und keinen Zyklus. `sessions` importiert 11 andere
Module; T106.4 ersetzt diese Kanten vorab durch Ports, damit sessions als
Letztes umziehen kann. Daraus folgen vier Wellen mit 32, 10, 2 und 1 Modulen.
Innerhalb einer Welle gilt klein vor groß, vorneweg drei Piloten: `git-graph`
(ohne Abhängigkeiten), `fleet` (ein Port, nutzt platform) und `vcs` (zwei
Ports). Module über 1.500 Zeilen bekommen zuerst einen Schnittplan, den ein
Mensch freigibt. Die Spalte „Ports für“ nennt die ausgehenden Kanten. Sie
werden beim Umzug Ports des Features und in `composition/<f>.ts` gebunden.

Gemessen auf `main` bei `1088bbeb` (nach dem frühen Merge), Zählregel aus 3.2.

| Nr. | Modul | Welle | Ziel-Feature | Zeilen | Testdateien | Tests | `expect` | Ports für |
|---:|---|---:|---|---:|---:|---:|---:|---|
| 1 | `git-graph` | 1 | `git-graph` | 139 | 2 | 5 | 12 | – |
| 2 | `fleet` | 1 | `fleet` | 104 | 7 | 28 | 120 | `identity` |
| 3 | `vcs` | 1 | `vcs` | 111 | 1 | 4 | 9 | `entire`, `forge` |
| 4 | `observability` | 1 | `observability` (neu) | 196 | 3 | 13 | 26 | `harness`, `sessions` |
| 5 | `push` | 1 | `push` | 204 | 2 | 11 | 52 | `notifications` |
| 6 | `release-notes` | 1 | `release-notes` | 209 | 3 | 25 | 75 | – |
| 7 | `desktop` | 1 | `desktop` | 213 | 1 | 8 | 32 | – |
| 8 | `connections` | 1 | `connections` | 292 | 3 | 19 | 99 | – |
| 9 | `gatekeeper` | 1 | `gatekeeper` (neu) | 301 | 2 | 16 | 33 | `inference` |
| 10 | `graph` | 1 | `graph` | 314 | 2 | 20 | 64 | `diagnostics` |
| 11 | `reviews` | 1 | `reviews` | 346 | 3 | 29 | 88 | – |
| 12 | `artifacts` | 1 | `artifacts` (neu) | 352 | 3 | 14 | 55 | `attachments`, `code` |
| 13 | `loops` | 1 | `loops` | 418 | 8 | 46 | 157 | `harness` |
| 14 | `knowledge` | 1 | `knowledge` | 421 | 2 | 36 | 107 | `approvals` |
| 15 | `commands` | 1 | `commands` | 525 | 2 | 8 | 32 | `inference` |
| 16 | `issues` | 1 | `issues` (neu) | 556 | 1 | 10 | 40 | `access` |
| 17 | `aimetrics` | 1 | `aimetrics` | 582 | 5 | 30 | 74 | – |
| 18 | `team` | 1 | `team` | 703 | 8 | 49 | 145 | – |
| 19 | `browser` | 1 | `browser` | 704 | 3 | 29 | 84 | – |
| 20 | `skills` | 1 | `skills` (neu) | 748 | 4 | 30 | 59 | – |
| 21 | `dark-factory` | 1 | `dark-factory` (neu) | 751 | 2 | 29 | 89 | `entire`, `fabric` |
| 22 | `statistics` | 1 | `statistics` | 828 | 8 | 42 | 123 | `runs` |
| 23 | `swarm` | 1 | `swarm` | 831 | 3 | 48 | 188 | – |
| 24 | `scan` | 1 | `scan` | 925 | 5 | 57 | 153 | `approvals` |
| 25 | `automations` | 1 | `automations` | 929 | 11 | 78 | 269 | – |
| 26 | `search` | 1 | `search` | 951 | 5 | 55 | 216 | – |
| 27 | `hostmetrics` | 1 | `hostmetrics` | 972 | 4 | 26 | 80 | – |
| 28 | `media` | 1 | `media` | 1.136 | 2 | 10 | 116 | `attachments`, `inference` |
| 29 | `devices` | 1 | `devices` | 1.511 | 5 | 53 | 162 | – |
| 30 | `discovery` | 1 | `discovery` | 1.719 | 8 | 59 | 139 | – |
| 31 | `mockups` | 1 | `mockups` | 1.946 | 6 | 56 | 170 | – |
| 32 | `workspace` | 1 | `workspace` | 2.281 | 21 | 174 | 587 | – |
| 33 | `identity` | 2 | `identity` | 186 | 1 | 5 | 15 | – |
| 34 | `diagnostics` | 2 | `diagnostics` | 339 | 2 | 18 | 26 | `code` |
| 35 | `harness` | 2 | `harness` | 354 | 7 | 24 | 93 | – |
| 36 | `entire` | 2 | `entire` | 441 | 2 | 15 | 52 | – |
| 37 | `approvals` | 2 | `approvals` | 449 | 5 | 34 | 141 | – |
| 38 | `runs` | 2 | `runs` | 474 | 3 | 15 | 55 | – |
| 39 | `access` | 2 | `access` | 704 | 7 | 25 | 100 | `notifications` |
| 40 | `forge` | 2 | `forge` | 770 | 2 | 27 | 97 | – |
| 41 | `inference` | 2 | `inference` | 1.656 | 4 | 42 | 94 | – |
| 42 | `fabric` | 2 | `fabric` | 9.166 | 16 | 113 | 568 | – |
| 43 | `notifications` | 3 | `notifications` | 307 | 2 | 19 | 45 | – |
| 44 | `code` | 3 | `code` | 1.412 | 10 | 54 | 188 | `attachments` |
| 45 | `attachments` | 4 | `attachments` | 449 | 6 | 22 | 136 | – |
| 46 | `sessions` | 5 | `sessions` | 7.191 | 45 | 277 | 1.073 | `access`, `approvals`, `artifacts`, `commands`, `discovery`, `harness`, `inference`, `notifications`, `runs`, `skills`, `workspace` |
| 47 | `platform` | 6 | Composition, `shared/logging`, Features | 1.990 | 7 | 39 | 103 | – |
| 48 | `player` | 1 | `player` | 349 | 1 | 8 | 34 | – |
| | **Summe** | | | **48.455** | **265** | **1.854** | **6.475** | |

### 3.4 Umzugsrezept je Modul

1. `npm run check:core-migration -- --status` ausgeben und das Inventar des
   Moduls im PR-Text festhalten.
2. Dateien mit `scripts/move-feature.mjs` verschieben, Quelle nach Schicht:
   reine Regeln und Typen nach `domain/`, Abläufe und Ports nach
   `application/`, Datei-, DB-, Prozess- und Netzzugriffe nach
   `infrastructure/`. Die Tests ziehen mit nach `apps/hub/test/features/<f>/`.
   Kein Verschieben von Hand; nach einem Rebase den Codemod neu laufen lassen.
3. Jede ausgehende Kante (Spalte „Ports für“) wird ein Port in
   `application/ports.ts`, benannt nach dem Bedarf (`FleetIdentity`, nicht
   `IdentityModule`). Die Bindung steht in `composition/<f>.ts`: an
   `@ancientvoid/core`, solange das Ziel dort liegt, sonst an das `index.ts`
   des Ziel-Features.
4. Tabellen und Migrationen des Moduls ziehen aus `core/platform/db.ts` nach
   `infrastructure/migrate.ts` (Vorlage `vault`). Migrations-IDs bleiben
   global eindeutig und in derselben Reihenfolge.
5. Der Config-Anteil zieht nach `config.ts` (zod).
   `docs/referenz-config.md` bleibt unverändert.
6. Die Felder des Moduls in `RouteDeps` entfallen: Das Feature bekommt
   `create<F>Feature(deps)` mit `registerRoutes` wie `vault`, die Verdrahtung
   wandert aus `composition/legacy.ts` nach `composition/<f>.ts`.
7. Die Exporte des Moduls verschwinden aus `packages/core/src/index.ts`.
   Andere core-Nutzer zeigen auf das `index.ts` des Features oder bekommen den
   Wert über die Composition.
8. Gates: `check:core-migration -- --moved <m>`, `npm test` (voll), `lint`,
   `typecheck`, alle `check:*`, die E2E-Specs des Features (`e2e-scope`).
9. PR mit genau diesem Modul. Titel `^ r hub: <m> aus core nach features/<f>`.
   Der Text enthält die Ausgabe von `--moved`, Inventar vorher und nachher, die
   Schnittentscheidungen und die Checkliste 3.6 zum Abhaken durch den
   Reviewer.

### 3.5 Arbeitsvertrag für den Agenten

Gilt für jeden Lauf und jeden Auftrag aus diesem Epic.

- **Wer= und Reservierung (ab M3, 06.12.2026).** Du arbeitest nur Aufgaben mit
  `Wer=` deiner Seite. Vor dem ersten Commit: `gh pr list --state all --search
  "T106.<n> in:title"` — gibt es schon einen PR, fängst du nicht an. Sonst sofort
  einen Entwurfs-PR mit der Aufgaben-ID im Titel öffnen; er ist die Reservierung.
  Aufgaben ohne `Wer=` vergibt ein Mensch.
- **Eine Aufgabe, ein PR.** Du arbeitest die nächste offene Aufgabe ab, nicht
  mehr. Kein Vorgreifen auf spätere Module. Für P106 hat dieser Vertrag
  Vorrang vor den allgemeinen Merge-Regeln in AGENTS.md und `git-workflow`.
  Ein Mensch merge-t eigene PRs selbst bei grünem `verify` (Beschluss 08.12.2026:
  `main-gate` ohne `require_code_owner_review`); die andere Person gibt weiter frei,
  wo Verträge, Pins oder Workflows berührt sind. Freigaben der anderen Seite dürfen
  nicht entwertet werden; fehlt eine Freigabe, kehrt eine Seite die Autorschaft um
  und trägt denselben Stand.
  **Ein Mensch genügt (Jan, 09.12.2026).** Jede menschliche Freigabe in diesem Epic
  (M-Schritte, `Wer=`, `testChanges`) erteilt Jan oder Kai allein. Keiner wartet auf die
  andere Seite. Wer freigibt, darf das ausdrücklich an eine Agentensitzung übertragen; diese
  hält Prüfung und Begründung im PR fest. Ist der Agent beauftragt und sind die lokalen Gates
  aus „Fertig heißt“ grün, setzt er auf seinem PR Auto-Merge (`gh pr merge --auto --merge`).
  T106.1 ist die Ausnahme zur PR-Zahl. Checker und Erstinventar gehen
  nacheinander in zwei PRs mit unabhängigen Freigaben ein.
- **Fertig heißt:** `check:core-migration -- --moved <m>` grün, volle Suite
  grün, alle `check:*` grün, Snapshots unverändert, PR offen mit den Belegen.
  Alles andere meldest du als „teilweise“ oder „blockiert“, mit Befehl und
  Ausgabe.
- **Nicht vorzeitig aufhören.** Solange ein Kriterium rot ist und eine
  Reparatur möglich ist, arbeitest du weiter. Scheitern drei Reparaturen an
  derselben Ursache, meldest du „blockiert“. Du schwächst nichts ab, um grün
  zu werden.
- **Verboten:**
  - `.core-migration.json` (außer einem `testChanges`-Eintrag mit übertragener Freigabe), Obergrenzen, Snapshots, `docs/referenz-*.md`,
    Regeldateien oder Baselines ändern,
  - in Testdateien etwas anderes als Importzeilen ändern; Tests löschen,
    überspringen oder abschwächen,
  - Dateien in `shared/` anlegen; `eslint-disable` setzen,
  - zwei Module in einem PR,
  - ohne Auftrag oder vor grünen lokalen Gates mergen; gegen „Changes requested“ mergen,
  - ohne übertragene Freigabe eine Sperre `Deps=Mensch` umgehen oder den Text dieses Epics ändern.
- **Im Zweifel fragen.** Ist unklar, in welche Schicht eine Datei gehört,
  begründest du den Schnitt im PR. Bei Modulen über 1.500 Zeilen gilt der
  freigegebene Schnittplan; weicht die Umsetzung davon ab, hältst du an.

### 3.6 Review-Checkliste je Modul

Der Reviewer (LLM-Review im Loop und Mensch) hakt im PR ab:

1. **domain:** nur Regeln und Typen; kein `node:*`, keine Uhr und kein Zufall
   direkt (Ports `Clock`, `Ids`); Importe nur aus der eigenen domain und
   `@ancientvoid/contracts`.
2. **application:** Abläufe über Ports; keine I/O; Ports nach Bedarf benannt
   und nur mit den Methoden, die das Feature nutzt.
3. **infrastructure:** jede Datei-, DB-, Prozess-, Netz- und Env-Operation des
   Moduls; implementiert die Ports; besitzt die Migrationen seiner Tabellen.
   Übergang bis T106.65: Migrationen bestehender Tabellen bleiben in
   `core/platform/db.ts`, weil Runner und `_migrations` dort hängen und
   eingefrorene Tests die Tabellen sofort brauchen. Der Umzugs-PR nennt sie;
   T106.65 zieht sie mit dem Runner um.
4. **presentation:** nur Übersetzung zwischen HTTP, WS oder hubctl und der
   application; keine Fachregel.
5. **index.ts** exportiert nur `create<F>Feature`, die API- und Port-Typen und
   `migrate<F>` (Vorlage `vault`).
6. **composition/<f>.ts** bindet nur, höchstens 150 Zeilen; andere Features
   nur über deren `index.ts`.
7. **Tests** sind verschoben, nicht umgeschrieben; neue Tests kommen nur dazu.
8. **Nichts geschmuggelt:** keine Datei in `shared/`, kein `eslint-disable`,
   keine gewachsene Baseline, keine kopierte Fachregel ohne Eigentümer
   (P101 3.2).
9. **Verhalten:** Routen-, DB-Schema- und Referenz-Snapshots unverändert.

### 3.7 Ohne Dark-Loop

Fehlt der Dark-Loop oder sind T105.2/T105.6 nicht gemergt, gilt derselbe
Ablauf von Hand: ein Agentenauftrag je Aufgabe mit Aufgabenzeile, Rezept 3.4
und Vertrag 3.5. Die nächste Aufgabe beginnt erst nach dem Merge der vorigen.
Die Sperren `Deps=Mensch` beachtet der Mensch, der den Auftrag gibt.

## 4. Aufgaben

### Menschliche Schritte

Keine Loop-Aufgaben. Ein Mensch erledigt sie, hakt sie hier ab und schreibt
`freigegeben:` in die Aufgabenzeile, die darauf wartet. Bis dahin endet ein
Lauf dort mit „wartet auf Mensch“.

- [x] M1 — **Schutz für P106 und früher Merge nach `main`.** Zwei Stufen.
  (a) Integrationsbranch: Ruleset `p106-integration` nur für
  `integration/p101-sauber`. PR-Pflicht, eine Freigabe, „Require review from
  Code Owners“, „Dismiss stale approvals“, „Require approval of the most
  recent reviewable push“ und `verify` als Pflicht-Check. Die Bypass-Liste
  bleibt leer, auch für Admins (aktiv seit 04.12.2026). CODEOWNERS deckt
  `/packages/core/**` und die Wächterdateien ab: `/scripts/check-*.mjs`,
  `/.github/workflows/`, `/docs/adr/`, `/docs/referenz-*.md`,
  `/.core-migration.json`, `/apps/hub/test/fixtures/route-inventory.txt`,
  `/apps/hub/test/fixtures/db-schema.sql`, `/.ralph-gates.json`,
  `/.ralph-guard-allow.json` und `/epics/EPIC-P106-*.md`.
  (b) Früher Merge: Der Integrationsbranch geht nach `main`, sobald #795
  gemergt ist, die Dark-Factory-Specs ×3 grün sind und auf dem Merge-PR
  keine E2E-Spec rot ist, die auf `main` grün ist. Solange dieser PR offen
  ist, gilt Merge-Stopp auf `main` (nur Notfälle). Vorher ergänzt der
  Repo-Owner `main-gate` um PR-Pflicht mit „Require review from Code
  Owners“, ohne Bypass; Nachweis nach AC-P106-1. Danach zielen alle
  P106-PRs auf `main`, und der Repo-Owner löscht `p106-integration` und den
  Integrationsbranch. Routine-PRs ohne CODEOWNERS-Pfad mergen weiter nach
  grünem `verify`. Nach Abschluss von P106 entfallen die P106-Einträge in
  CODEOWNERS. Dark-Läufe auf P106 mit Promotion `ask`. Wartet: T106.1 (B).
  **Erledigt, Stand 10.12.2026.** (a) Ruleset `p106-integration` aktiv seit
  04.12.2026. (b) Früher Merge nach `main` am 05.12.2026 (#809); der Checker
  #787 kam mit ihm, das Erstinventar #815 ging direkt nach `main`. Der Schutz
  auf `main` gilt seit dem 08.12.2026 in der gelockerten Form (Beschluss beider
  Maintainer, `docs/ci-runbook.md` § 4): `verify` bleibt Pflicht-Check, kein
  Bypass, eine zweite Freigabe ist nicht mehr erzwungen. `p106-integration`
  und `integration/p101-sauber` bleiben als strengerer Testzweig bestehen
  (Runbook ebd.); der Testzweig ist vollständig in `main` enthalten.
  AC-P106-1 gilt in der Form dieses Beschlusses. **Abgenommen von Jan am
  10.12.2026** (im Auftrag durch Agent; Prüfung im PR).
- [x] M2 — **Inventar und CI.** Beide PRs aus T106.1 sind gemergt und
  Kais Erstinventar ist gegen Tabelle 3.3 geprüft;
  `check:core-migration` in `verify` (`ci.yml`); #773 gemergt; für Dark-Läufe
  P105 T105.2 und T105.6 gemergt. Wartet: T106.4.
  **Erfüllt für den Handarbeit-Pfad (3.7), Stand 10.12.2026.** #787 und #815
  sind gemergt (05.12.2026). Das Erstinventar in #815 gleicht Tabelle 3.3
  (48 Einträge, 48.455 Zeilen, 265 Testdateien, 1.854 Tests, 6.475 Prüfungen)
  und ist dort von Jan freigegeben. `check:core-migration` fährt in `verify`
  (`ci.yml`). #773 ist gemergt (04.12.2026). **Offen bleibt der
  Dark-Loop-Teil:** In EPIC-P105 sind T105.2 und T105.6 nicht gemergt;
  Dark-Läufe auf P106 bleiben bis dahin gesperrt, so schon Kais Freigabe vom
  06.12.2026 in T106.4. **Abgenommen von Jan am 10.12.2026 für Handarbeit**
  (im Auftrag durch Agent; Prüfung im PR).
- [x] M3 — **Muster.** Die drei Piloten und das How-to sind gemergt; ein Mensch
  hat sie gegen Checkliste 3.6 gelesen. Wartet: erstes Modul nach den Piloten. **Freigegeben von Kai am 06.12.2026** (Piloten #822–#824, How-to #831).
- [x] M4 — **Schnittpläne.** Je ein Schnittplan freigegeben für `devices`,
  `discovery`, `mockups`, `workspace`, `inference`, `fabric` und `sessions`.
  Wartet: die jeweilige Umzugsaufgabe (`M4-<modul>`). **Freigegeben von Jan am 09.12.2026**
  (im Auftrag durch Agent; Prüfung und Auflagen in `docs/core-umzug-schnittplaene.md` § Freigabe).
- [x] M5 — **`shared/logging`.** Ein Mensch legt `apps/hub/src/shared/logging`
  mit dem Logger aus `core/platform/logger.ts` an; Agenten dürfen das nicht
  (AGENTS.md Regel 7). Wartet: T106.65. **Angelegt von Jan am 10.12.2026:**
  `logger.ts` von Hand als bytegleiche Kopie, Commit durch Jan ohne
  Agenten-Trailer (PR #1015). `index.ts` und der Test hat die Agenten-Sitzung
  vorbereitet. T106.65 zieht die Nutzer um und löscht die Kern-Kopie.

### Stufe 1 — Werkzeuge

- [x] **T106.1** Zwei PRs. (A) Agent: `scripts/check-core-migration.mjs` mit `--freeze` und allen Modi nach 3.2, Fixture-Test je Regel und je Modus, npm-Skript vorerst `core-migration` (noch kein `check:*`). `scripts/check-feature-moved.mjs` und `feature-moved` entfallen. Kai gibt frei (gemergt als #787). (B) Nach dem frühen Merge nach `main` (M1, Stufe b) erzeugt und committet Kai das Erstinventar `.core-migration.json` per `--freeze` auf dem `main`-Head, misst Tabelle 3.3 dort neu, zieht den Einfrierpunkt nach (3.2) und benennt das npm-Skript in `check:core-migration` um. Die Zeile für `ci.yml` steht als Vorschlag im PR-Text (einspielen: Repo-Owner, M2). Jan gibt frei. Erledigt, wenn beide gemergt sind. · Deps=Mensch:M1 → AC-P106-2 Beleg: https://github.com/securesight-ai/AncientVoid/pull/815 @9b5f31fa045ec29da4201cb3f4c535fbccf0f6f4
- [x] **T106.2** Snapshot-Tests: `apps/hub/test/route-inventory.test.ts` listet alle Routen als `METHOD /pfad`, sortiert, über die Composition wie `composition.test.ts`, gegen `apps/hub/test/fixtures/route-inventory.txt`; `apps/hub/test/db-schema.test.ts` vergleicht `sqlite_master` einer frischen DB nach allen Migrationen mit `apps/hub/test/fixtures/db-schema.sql`; dazu ein Test, der eine Bestands-DB vom Stand `1088bbeb` hochzieht. → AC-P106-3 Beleg: https://github.com/securesight-ai/AncientVoid/pull/820 @6184f3118cf72d2dd71d1f2a6a5e6527de6d7c8d
- [x] **T106.3** Dark-Loop: `Umzug=<modul>` auf einer Aufgabenzeile lässt das Gate je Aufgabe `check:core-migration -- --moved <modul>` fahren, `Kanten=<modul>` entsprechend `--edges`; Wächter-Liste um `.core-migration.json`, beide Snapshot-Dateien, `docs/referenz-*.md` und `epics/EPIC-P106-*` ergänzen; Fake-Agent-Test: Ein unvollständiger Umzug wird nicht erledigt, der Lauf endet blockiert mit der Ausgabe des Checks. → AC-P106-4 Beleg: https://github.com/securesight-ai/AncientVoid/pull/821 @78bed9fa7c59b6ae01302e1f1cc0f40f41a63b28

### Stufe 2 — sessions gibt seine Kanten ab

- [x] **T106.4** `sessions` importiert kein anderes core-Modul mehr: Die 11 Kanten zu `access`, `approvals`, `artifacts`, `commands`, `discovery`, `harness`, `inference`, `notifications`, `runs`, `skills` und `workspace` werden Ports in `packages/core/src/modules/sessions/application/ports.ts`, gebunden in `composition/sessions.ts`; K7 und K8 danach messen. · Kanten=sessions · Deps=Mensch:M2 freigegeben: Kai 06.12.2026 (M2 für Handarbeit nach 3.7; Dark-Läufe erst mit P105 T105.2/T105.6) · Wer=Kai → AC-P106-6/7/8/9 · Beleg: https://github.com/securesight-ai/AncientVoid/pull/836 @471494b763435a4bed6b3d38185286c7b2ffaa1c (Kanten sessions→core = 0 laut `check:core-migration --edges sessions`; K7-Wiederherstellung 12/0_sessions.txt; K8 603 ev/s ohne Verlust und 0 verworfen; Mensch: Jan #836)

### Stufe 3 — Module in vier Wellen

#### Welle 1 (zuerst drei Piloten)

- [x] **T106.5** Umzug `git-graph` (139 Z., 2 Testdateien, 5 Tests) → `features/git-graph`. · Umzug=git-graph → AC-P106-5/6/7/8 Beleg: https://github.com/securesight-ai/AncientVoid/pull/822 @12d4db726f4ba009ba3f0fb2360bf7655c2a5063
- [x] **T106.6** Umzug `fleet` (104 Z., 7 Testdateien, 28 Tests) → `features/fleet`; Ports für `identity`. · Umzug=fleet → AC-P106-5/6/7/8 Beleg: https://github.com/securesight-ai/AncientVoid/pull/823 @96fb482e049afff82fa718a9172b809840e43d06
- [x] **T106.7** Umzug `vcs` (111 Z., 1 Testdatei, 4 Tests) → `features/vcs`; Ports für `entire`, `forge`. · Umzug=vcs → AC-P106-5/6/7/8 Beleg: https://github.com/securesight-ai/AncientVoid/pull/824 @b53f870d36db5dd29607aa26cc2492dc30f74eb9
- [x] **T106.8** How-to `docs/how-to-modul-aus-core-umziehen.md` aus den drei Piloten: Rezept 3.5 mit echten Befehlen, Dateibeispielen und den Stolpersteinen der Piloten. → AC-P106-12 Beleg: https://github.com/securesight-ai/AncientVoid/pull/831 @e453e83080591c2fdec083695a360d5b06785e56
- [x] **T106.9** Umzug `observability` (196 Z., 3 Testdateien, 13 Tests) → neues `features/observability`; Ports für `harness`, `sessions`. · Umzug=observability · Wer=Jan · Deps=Mensch:M3 freigegeben: Kai · Beleg: https://github.com/securesight-ai/AncientVoid/pull/838 @a889877b7499969826f120736d402fda311b8159 06.12.2026 · Wer=Jan → AC-P106-5/6/7/8
- [x] **T106.10** Umzug `push` (204 Z., 2 Testdateien, 11 Tests) → `features/push`; Ports für `notifications`. · Umzug=push · Wer=Jan · Beleg: https://github.com/securesight-ai/AncientVoid/pull/855 @0544edc3b9ab702d6ec7ab847de00488984dd317 07.12.2026 · Wer=Jan (Kreuzbeleg: PR kam von Kais Loop) → AC-P106-5/6/7/8
- [x] **T106.11** Umzug `release-notes` (209 Z., 3 Testdateien, 25 Tests) → `features/release-notes`. · Umzug=release-notes · Wer=Jan · Beleg: https://github.com/securesight-ai/AncientVoid/pull/876 @4338bca0a4cec58f4822d01866dd1a833e977322 07.12.2026 · Wer=Jan (Kreuzbeleg: PR kam von Kais Loop) → AC-P106-5/6/7/8
- [x] **T106.12** Umzug `desktop` (213 Z., 1 Testdatei, 8 Tests) → `features/desktop`. · Umzug=desktop · Wer=Jan · Beleg: https://github.com/securesight-ai/AncientVoid/pull/853 @c1e6edfa7ec299377c740ed4819103c7bbbaa648 07.12.2026 · Wer=Jan (Kreuzbeleg: PR kam von Kais Loop) → AC-P106-5/6/7/8
- [x] **T106.13** Umzug `connections` (292 Z., 3 Testdateien, 19 Tests) → `features/connections`. · Umzug=connections · Wer=Jan · Beleg: https://github.com/securesight-ai/AncientVoid/pull/854 @d5de2a934a12bbf1b8b3318cd12da6ffc0497530 07.12.2026 · Wer=Jan (Kreuzbeleg: PR kam von Kais Loop) → AC-P106-5/6/7/8
- [x] **T106.14** Umzug `gatekeeper` (301 Z., 2 Testdateien, 16 Tests) → neues `features/gatekeeper`; Ports für `inference`. · Umzug=gatekeeper · Wer=Jan · Beleg: https://github.com/securesight-ai/AncientVoid/pull/868 @a2338e992966d611912e984d6e386e474a9aea16 07.12.2026 · Wer=Jan (Kreuzbeleg: PR kam von Kais Loop) → AC-P106-5/6/7/8
- [x] **T106.15** Umzug `graph` (314 Z., 2 Testdateien, 20 Tests) → `features/graph`; Ports für `diagnostics`. · Umzug=graph · Wer=Jan · Beleg: https://github.com/securesight-ai/AncientVoid/pull/869 @de25d2bb7c0ce0dfefc3045fb7f78401da1aeb34 07.12.2026 · Wer=Jan (Kreuzbeleg: PR kam von Kais Loop) → AC-P106-5/6/7/8
- [x] **T106.16** Umzug `reviews` (346 Z., 3 Testdateien, 29 Tests) → `features/reviews`. · Umzug=reviews · Wer=Jan · Beleg: https://github.com/securesight-ai/AncientVoid/pull/870 @08f2e1ea49debf9b1ea71a5b86f046c7f40759c7 07.12.2026 · Wer=Jan (Kreuzbeleg: PR kam von Kais Loop) → AC-P106-5/6/7/8
- [x] **T106.17** Umzug `artifacts` (352 Z., 3 Testdateien, 14 Tests) → neues `features/artifacts`; Ports für `attachments`, `code`. · Umzug=artifacts · Wer=Kai (erst nach T106.4) → AC-P106-5/6/7/8 · Beleg: https://github.com/securesight-ai/AncientVoid/pull/843 @95b90cd87b8aa45b400221169c9e79042081d606 (Mensch: Jan; der Stack #843 unter #845 landete mit dessen Merge-Commit)
- [x] **T106.18** Umzug `loops` (418 Z., 8 Testdateien, 46 Tests) → `features/loops`; Ports für `harness`. · Umzug=loops · Wer=Jan → AC-P106-5/6/7/8 Beleg: https://github.com/securesight-ai/AncientVoid/pull/896 @c44e47c389a5a588bb671d67cbce86e2ab8247d2 07.12.2026 · Wer=Jan
- [x] **T106.19** Umzug `knowledge` (421 Z., 2 Testdateien, 36 Tests) → `features/knowledge`; Ports für `approvals`. · Umzug=knowledge · Wer=Jan → AC-P106-5/6/7/8 Beleg: https://github.com/securesight-ai/AncientVoid/pull/891 @707ae4f52002abb16995c4004e808693b706f70a
- [x] **T106.20** Umzug `commands` (525 Z., 2 Testdateien, 8 Tests) → `features/commands`; Ports für `inference`. · Umzug=commands · Wer=Kai (erst nach T106.4) → AC-P106-5/6/7/8 · Beleg: https://github.com/securesight-ai/AncientVoid/pull/841 @8c60197041cec71c8ff2ad073434bd283a17917d (Mensch: Jan)
- [x] **T106.21** Umzug `issues` (556 Z., 1 Testdatei, 10 Tests) → neues `features/issues`; Ports für `access`. · Umzug=issues · Wer=Jan → AC-P106-5/6/7/8 Beleg: https://github.com/securesight-ai/AncientVoid/pull/908 @8d8e702182772499000e22ca3f6a07a709a9fd78
- [x] **T106.22** Umzug `aimetrics` (582 Z., 5 Testdateien, 30 Tests) → `features/aimetrics`. · Umzug=aimetrics · Wer=Jan · Beleg: https://github.com/securesight-ai/AncientVoid/pull/877 @4e809c42fb2d5904a098d017aab94ed1533a4fac 07.12.2026 · Wer=Jan (Kreuzbeleg: PR kam von Kais Loop) → AC-P106-5/6/7/8
- [x] **T106.23** Umzug `team` (703 Z., 8 Testdateien, 49 Tests) → `features/team`. · Umzug=team · Wer=Jan → AC-P106-5/6/7/8 Beleg: https://github.com/securesight-ai/AncientVoid/pull/912 @bd5329f659573aeebcecc0abc130243714016268
- [x] **T106.24** Umzug `browser` (704 Z., 3 Testdateien, 29 Tests) → `features/browser`. · Umzug=browser · Wer=Jan · Beleg: https://github.com/securesight-ai/AncientVoid/pull/881 @747ffb9d7b975b4fedd1ac089660c9e7e70c7999 07.12.2026 · Wer=Jan (Kreuzbeleg: PR kam von Kais Loop) → AC-P106-5/6/7/8
- [x] **T106.25** Umzug `skills` (748 Z., 4 Testdateien, 30 Tests) → neues `features/skills`. · Umzug=skills · Wer=Kai (erst nach T106.4) → AC-P106-5/6/7/8 · Beleg: https://github.com/securesight-ai/AncientVoid/pull/845 @95b90cd87b8aa45b400221169c9e79042081d606 (Mensch: Jan)
- [x] **T106.26** Umzug `dark-factory` (751 Z., 2 Testdateien, 29 Tests) → neues `features/dark-factory`; Ports für `entire`, `fabric`. · Umzug=dark-factory · Wer=Jan → AC-P106-5/6/7/8 Beleg: https://github.com/securesight-ai/AncientVoid/pull/975 @1f562c4ba91179ec51d08d9fa266b7b5b2b33151
- [x] **T106.27** Umzug `statistics` (828 Z., 8 Testdateien, 42 Tests) → `features/statistics`; Ports für `runs`. · Umzug=statistics · Wer=Jan · Beleg: https://github.com/securesight-ai/AncientVoid/pull/911 @bdc7322757a4747dccbedcf4d29fa8b675c2dca3 07.12.2026 · Gate: apps/hub/test/features/statistics —
  8 Dateien, 45 Faelle gruen am neuen Ort; core-migration `--moved statistics` Regeln 1–6; eslint
  ueber apps/hub und packages/core lautlos; tsc --noEmit ohne Fehler; check:arch,
  check:arch-ratchet, check:di, check:knip, check:max-lines, check:feature-cycles lautlos ·
  Zahlen: Kern-Module 20 → 19, Zeilen in packages/core/src/modules 36.637 → 35.350, Flaeche
  1.681 Zeilen (application 1.673, presentation 98 plus hub-swarm 8); composition/legacy.ts bleibt
  811 Zeilen, RouteDeps 55 Umzug=statistics · Wer=Jan → AC-P106-5/6/7/8
- [x] **T106.28** Umzug `swarm` (831 Z., 3 Testdateien, 48 Tests) → `features/swarm`. · Umzug=swarm · Wer=Jan · Beleg: https://github.com/securesight-ai/AncientVoid/pull/918 @2b71344e05bde612c16cf5472f374ebd76bd9ed4 07.12.2026 · Gate: apps/hub/test/features/swarm 48 Faelle, modules/automations 36, server 63 (1 Skip), factory.integration 13 gruen; check:di, check:arch, check:knip, check:context, check:core-migration, check:max-lines, feature-cycles lautlos · Zahlen: packages/core/src netto −1043 Zeilen, RouteDeps 55 → AC-P106-5/6/7/8
- [x] **T106.29** Umzug `scan` (925 Z., 5 Testdateien, 57 Tests) → `features/scan`; Ports für `approvals`. · Umzug=scan · Wer=Jan → AC-P106-5/6/7/8 Beleg: https://github.com/securesight-ai/AncientVoid/pull/926 @2a5c58f487395c8c5e4cabb207c3311bd75939ba
- [x] **T106.30** Umzug `automations` (929 Z., 11 Testdateien, 78 Tests) → `features/automations`. · Umzug=automations · Wer=Jan → AC-P106-5/6/7/8 Beleg: https://github.com/securesight-ai/AncientVoid/pull/929 @72df9570395220d6a608dc109614d894433880bf
- [x] **T106.31** Umzug `search` (951 Z., 5 Testdateien, 55 Tests) → `features/search`. · Umzug=search · Wer=Jan → AC-P106-5/6/7/8 Beleg: https://github.com/securesight-ai/AncientVoid/pull/934 @a7d6edda16d8ac8c36138801ba051dd93b65105d
- [x] **T106.32** Umzug `hostmetrics` (972 Z., 4 Testdateien, 26 Tests) → `features/hostmetrics`. · Umzug=hostmetrics · Wer=Jan · Beleg: https://github.com/securesight-ai/AncientVoid/pull/880 @9367615479575956ff1d777bd5eb924eed3c2b8a 07.12.2026 · Wer=Jan (Kreuzbeleg: PR kam von Kais Loop) → AC-P106-5/6/7/8
- [x] **T106.33** Umzug `media` (1.136 Z., 2 Testdateien, 10 Tests) → `features/media`; Ports für `attachments`, `inference`. · Umzug=media · Wer=Jan → AC-P106-5/6/7/8 Beleg: https://github.com/securesight-ai/AncientVoid/pull/943 @e4589f844d5267afc789c6bd9a79fdbfee253d77
- [x] **T106.69** Umzug `player` (349 Z., 1 Testdatei, 8 Tests) → `features/player`; presentation und `composition/player.ts` stehen seit #795, Ports keine. Kam mit dem main-Merge (#795) neu nach core. · Umzug=player · Wer=Jan · Beleg: https://github.com/securesight-ai/AncientVoid/pull/873 @7b24add4693964d7d612c998a932c7d1ec0a1dc2 07.12.2026 · Wer=Jan (Kreuzbeleg: PR kam von Kais Loop) → AC-P106-5/6/7/8
- [x] **T106.34** Schnittplan `devices` (1.511 Z., 5 Testdateien, 53 Tests): Dateien → Schicht, Ports, Tabellen; Abschnitt in `docs/core-umzug-schnittplaene.md`. → AC-P106-11 Beleg: https://github.com/securesight-ai/AncientVoid/pull/885 @39793f909ee1b6fa9d7cf002de6d6b1432a3530c
- [x] **T106.35** Umzug `devices` → `features/devices` laut Schnittplan. · Umzug=devices · Deps=Mensch:M4-devices freigegeben: Jan 09.12.2026 (im Auftrag von Jan durch Agent, Prüfung im PR) → AC-P106-5/6/7/8 Beleg: https://github.com/securesight-ai/AncientVoid/pull/977 @79269777daf50a3e4baff3a4140f223075aa4568
- [x] **T106.36** Schnittplan `discovery` (1.719 Z., 8 Testdateien, 59 Tests): Dateien → Schicht, Ports, Tabellen; Abschnitt in `docs/core-umzug-schnittplaene.md`. → AC-P106-11 Beleg: https://github.com/securesight-ai/AncientVoid/pull/885 @39793f909ee1b6fa9d7cf002de6d6b1432a3530c
- [x] **T106.37** Umzug `discovery` → `features/discovery` laut Schnittplan. · Umzug=discovery · Deps=Mensch:M4-discovery freigegeben: Jan 09.12.2026 (im Auftrag von Jan durch Agent, Prüfung im PR) → AC-P106-5/6/7/8 Beleg: https://github.com/securesight-ai/AncientVoid/pull/976 @95f2777c3b85a8a440726b2986e2867a533f5067
- [x] **T106.38** Schnittplan `mockups` (1.946 Z., 6 Testdateien, 56 Tests): Dateien → Schicht, Ports, Tabellen; Abschnitt in `docs/core-umzug-schnittplaene.md`. → AC-P106-11 Beleg: https://github.com/securesight-ai/AncientVoid/pull/885 @39793f909ee1b6fa9d7cf002de6d6b1432a3530c
- [x] **T106.39** Umzug `mockups` → `features/mockups` laut Schnittplan. · Umzug=mockups · Deps=Mensch:M4-mockups freigegeben: Jan 09.12.2026 (im Auftrag von Jan durch Agent, Prüfung im PR) → AC-P106-5/6/7/8 Beleg: https://github.com/securesight-ai/AncientVoid/pull/978 @296807c32288ca655c557543d7c5531528ba9c6c
- [x] **T106.40** Schnittplan `workspace` (2.281 Z., 21 Testdateien, 174 Tests): Dateien → Schicht, Ports, Tabellen; Abschnitt in `docs/core-umzug-schnittplaene.md`. → AC-P106-11 Beleg: https://github.com/securesight-ai/AncientVoid/pull/885 @39793f909ee1b6fa9d7cf002de6d6b1432a3530c
- [x] **T106.41** Umzug `workspace` → `features/workspace` laut Schnittplan. · Umzug=workspace · Deps=Mensch:M4-workspace freigegeben: Jan 09.12.2026 (im Auftrag von Jan durch Agent, Prüfung im PR) → AC-P106-5/6/7/8 Beleg: https://github.com/securesight-ai/AncientVoid/pull/984 @d54087cfadfbae0997991c7695c9e7bacc1cce03

#### Welle 2

- [x] **T106.42** Umzug `identity` (186 Z., 1 Testdatei, 5 Tests) → `features/identity`. · Umzug=identity · Wer=Kai (erst nach T106.4) → AC-P106-5/6/7/8 · Beleg: https://github.com/securesight-ai/AncientVoid/pull/847 @8a41b05490310ca22394c783cec92d04230d3fc1 (Mensch: Jan)
- [x] **T106.43** Umzug `diagnostics` (339 Z., 2 Testdateien, 18 Tests) → `features/diagnostics`; Ports für `code`. · Umzug=diagnostics · Wer=Kai → AC-P106-5/6/7/8 · Beleg: https://github.com/securesight-ai/AncientVoid/pull/849 @ac6445654f30156d19b80ca0ec5c92652fce8da6 (Mensch: Jan)
- [x] **T106.44** Umzug `harness` (354 Z., 7 Testdateien, 24 Tests) → `features/harness`. · Umzug=harness → AC-P106-5/6/7/8 Beleg: https://github.com/securesight-ai/AncientVoid/pull/927 @31a23eb06128f783256b506e8dd0545061b8407d
- [x] **T106.45** Umzug `entire` (441 Z., 2 Testdateien, 15 Tests) → `features/entire`. · Umzug=entire → AC-P106-5/6/7/8 Beleg: https://github.com/securesight-ai/AncientVoid/pull/874 @45e4e8faf447e3dd23a087dc7d856dd7ec2dddad (im Commit als T106.78 gefuehrt)
- [x] **T106.46** Umzug `approvals` (449 Z., 5 Testdateien, 34 Tests) → `features/approvals`. · Umzug=approvals → AC-P106-5/6/7/8 Beleg: https://github.com/securesight-ai/AncientVoid/pull/890 @f39405386d8f1ca869897ffd683a3f48322a22b6
- [x] **T106.47** Umzug `runs` (474 Z., 3 Testdateien, 15 Tests) → `features/runs`. · Umzug=runs · Wer=Jan · Beleg: https://github.com/securesight-ai/AncientVoid/pull/907 @572c0a26a1bed3e2b5ff5856cea49e5e7de54576 07.12.2026 · Gate: apps/hub/test/features/runs/routes 1 Fall, packages/core/test/modules/runs/derive 8, evaluation 6, turn-metric-store 1, statistics/rollup 9, sessions/session-facts 7, scripts/eval/evaluation 22 Faelle gruen; core-migration `--moved runs` Regeln 1–6; check:arch, check:arch-ratchet, check:di, check:knip, check:context, check:epics, check:p106 lautlos · Zahlen: Kern-Module 21 → 20 (statistics folgt in #911), packages/core/src netto −462 Zeilen, Flaeche 457 Zeilen, composition/legacy.ts 811, RouteDeps 55 → AC-P106-5/6/7/8
- [x] **T106.48** Umzug `access` (704 Z., 7 Testdateien, 25 Tests) → `features/access`; Ports für `notifications`. · Umzug=access · Wer=Jan → AC-P106-5/6/7/8 Beleg: https://github.com/securesight-ai/AncientVoid/pull/969 @0ecbbfa4bc4712baa29dfdf2c687089278d8dd95
- [x] **T106.49** Umzug `forge` (770 Z., 2 Testdateien, 27 Tests) → `features/forge`. · Umzug=forge → AC-P106-5/6/7/8 Beleg: https://github.com/securesight-ai/AncientVoid/pull/883 @a4cb124c46b716a9e9fb992b0803c9236f3fa30d
- [x] **T106.50** Schnittplan `inference` (1.656 Z., 4 Testdateien, 42 Tests): Dateien → Schicht, Ports, Tabellen; Abschnitt in `docs/core-umzug-schnittplaene.md`. → AC-P106-11 Beleg: https://github.com/securesight-ai/AncientVoid/pull/885 @39793f909ee1b6fa9d7cf002de6d6b1432a3530c
- [x] **T106.51** Umzug `inference` → `features/inference` laut Schnittplan. · Umzug=inference · Deps=Mensch:M4-inference freigegeben: Jan 09.12.2026 (im Auftrag von Jan durch Agent, Prüfung im PR) → AC-P106-5/6/7/8 Beleg: https://github.com/securesight-ai/AncientVoid/pull/974 @5633e1e1afd9255b1f876b2c86b7102253661c46
- [x] **T106.52** Schnittplan `fabric` (9.166 Z., 16 Testdateien, 113 Tests): Dateien → Schicht, Ports, Aufteilung in die drei Teile unten; Abschnitt in `docs/core-umzug-schnittplaene.md`. → AC-P106-11 Beleg: https://github.com/securesight-ai/AncientVoid/pull/962 @e7cc674144fa38d610dfe8fd0514fc6d97015f58
- [x] **T106.53** Umzug `fabric` Teil 1 laut Schnittplan (domain und application). · Deps=Mensch:M4-fabric freigegeben: Jan 09.12.2026 (im Auftrag von Jan durch Agent, Prüfung im PR) → AC-P106-6/7/8 Beleg: https://github.com/securesight-ai/AncientVoid/pull/986 @181924cdaf188c6f5b35efb7b50ddcf552b69dbf
- [x] **T106.54** Umzug `fabric` Teil 2 laut Schnittplan (infrastructure). → AC-P106-6/7/8 Beleg: https://github.com/securesight-ai/AncientVoid/pull/993 @108127cc90083d275a081d75da41e2253243eb03
- [x] **T106.55** Umzug `fabric` Teil 3: presentation, Composition, Tests, Quelle löschen → `features/fabric`. · Umzug=fabric → AC-P106-5/6/7/8 Beleg: https://github.com/securesight-ai/AncientVoid/pull/995 @8509d48644f5f489dfa2a5594ce25d3822f0349a
- [x] **T106.73** Umzug `push` (202 Z., 2 Testdateien, 11 Prüfungen) → `features/push`; Häfen `PushDb`/`SettingsStore`/`ServerMessageRenderer`/`PushSender`, Versand-Näht in infrastructure, Composition `wirePush`. · Umzug=push → AC-P106-5/6/7/8 · Beleg: https://github.com/securesight-ai/AncientVoid/pull/855 @0544edc3b9ab702d6ec7ab847de00488984dd317

##### Die Kleinen unter 350 Zeilen (M3-Rest, nach T106.43 nachgezählt)

- [x] **T106.70** Umzug `desktop` (211 Z., 1 Testdatei, 8 Tests) → `features/desktop`; Hafen `DesktopDb` · Beleg: https://github.com/securesight-ai/AncientVoid/pull/853 @c1e6edfa7ec299377c740ed4819103c7bbbaa648
  statt Kern-Datenbank, Composition-Bindung `wireDesktop`. · Umzug=desktop → AC-P106-5/6/7/8
- [x] **T106.71** Umzug der übrigen Kleinen: `connections` (289 Z., 1 Referenzierer), `push` (202), Beleg: https://github.com/securesight-ai/AncientVoid/pull/1007 @c203ee45a1745430642523ab5fdeb8c3ae29cdc3
  `gatekeeper` (297), `graph` (333), `reviews` (343), `player` (346). · Umzug je Modul → AC-P106-5/6/7/8
  - `push` abzogen: steht als **T106.73** mit eigenem Beleg (PR #855, Merge
    `0544edc3b9ab702d6ec7ab847de00488984dd317`).
  - `graph` → `features/graph`: PR #869, Merge `de25d2bb7c0ce0dfefc3045fb7f78401da1aeb34`.
    Fabrik `createGraphFeature(ports: GraphPorts): GraphFeature`; die Dateiablage (`GraphStore`)
    wird ausschließlich von der Composition erreicht (D2). `RouteDeps.graph` ist entfallen —
    `composition/graph.ts` (`wireGraph`) ruft `registerRoutes(app, ctx)`.
    Tests: 14 + 3 + 2 + 21 (apps/hub/test/features/graph) und 52 in `test/server.test.ts`.
    **Nachzug nötig:** `application/scan.ts` und `application/diagnose.ts` benutzen `node:*`
    (child_process, fs) — die Schichttafel in `docs/architecture.md` verbietet das in
    application; die forge-Fläche (#883) zeigt den korrekten Schnitt.
  - `player` → `features/player`: PR #873, Merge `7b24add4693964d7d612c998a932c7d1ec0a1dc2`.
    Fabrik `createPlayerFeature(ports: PlayerPorts): PlayerBridge` mit genau einem Pflicht-Objekt
    (D4); `application/bridge.ts` trägt `PlayerBridgeDeps`, `application/transport.ts` den Hafen
    `CliampTransport`, den die Composition in `composition/player.ts` bindet. Auch hier kein
    `RouteDeps`-Feld.
    Tests: 53 (`player`) + 35 (`player-mux`) + 52 (`test/server.test.ts`).
  - offen: `connections` (PR #854), `gatekeeper` (PR #868), `reviews` (PR #870) — je eine Kante
    zu `access` bzw. `push` ist über Häfen in `contracts` erschlossen, kein Feature importiert
    ein anderes.
- [x] **T106.72** Umzug `connections` (289 Z., 4 Testdateien, 22 Prüfungen) → `features/connections`; Hafen `SettingsStore`, Modellregister über `RouteContext` (D1), Composition `wireConnections`. · Umzug=connections → AC-P106-5/6/7/8 Beleg: https://github.com/securesight-ai/AncientVoid/pull/854 @a4cb124c46b716a9e9fb992b0803c9236f3fa30d

#### Welle 3

- [x] **T106.56** Umzug `notifications` (307 Z., 2 Testdateien, 19 Tests) → `features/notifications`. · Umzug=notifications → AC-P106-5/6/7/8 Beleg: https://github.com/securesight-ai/AncientVoid/pull/888 @bf42371d01a69c30ad4eaf6ab24320a6632c468b
- [x] **T106.57** Umzug `code` (1.412 Z., 10 Testdateien, 54 Tests) → `features/code`; Ports für `attachments` (Regel 3: dokumentierte Kopie statt Port). · Umzug=code → AC-P106-5/6/7/8 Beleg: https://github.com/securesight-ai/AncientVoid/pull/957 @0ade39c7d4897b53f88ab65d6e4eedcdae5d29a6

#### Welle 4

- [x] **T106.58** Umzug `attachments` (449 Z., 6 Testdateien, 22 Tests) → `features/attachments`. · Umzug=attachments → AC-P106-5/6/7/8 Beleg: https://github.com/securesight-ai/AncientVoid/pull/882 @b506bbad384f553765f38eb6d2b0237c03dd69d2

### Stufe 4 — sessions

- [x] **T106.59** Schnittplan `sessions` (7.191 Z., 45 Testdateien, 277 Tests): Zuordnung dessen, was heute schon in `packages/core/src/modules/sessions/{domain,application,infrastructure}` liegt; Use-Case-Gruppen nach P101 3.5; `EventStore` aus `core/platform`; Abbau der Kette `SessionManagerRuntime` → `SessionManagerWorkspace` → `SessionsService`. Abschnitt in `docs/core-umzug-schnittplaene.md`. → AC-P106-11 Beleg: https://github.com/securesight-ai/AncientVoid/pull/962 @e7cc674144fa38d610dfe8fd0514fc6d97015f58
- [x] **T106.60** sessions domain nach `features/sessions/domain` laut Schnittplan. · Deps=Mensch:M4-sessions freigegeben: Jan 09.12.2026 (im Auftrag von Jan durch Agent, Prüfung im PR) → AC-P106-6/7/8/9 Beleg: https://github.com/securesight-ai/AncientVoid/pull/997 @ad3e049e579f537da8f421f903106461a0e469af
- [x] **T106.61** sessions application, erste Gruppen: Abfragen, Lebenszyklus, Steuerung. → AC-P106-6/7/8/9 Beleg: https://github.com/securesight-ai/AncientVoid/pull/999 @6d1d54231c1a544876b8ef60e053307e370faecd
- [x] **T106.62** sessions application, übrige Gruppen: Freigaben, Arbeitsplatz, Ereignisse, Wiederherstellung. → AC-P106-6/7/8/9 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1001 @7b136718048474caed58f46e4dea63b98cf175aa
- [x] **T106.63** sessions infrastructure: Repository, `EventStore`, Bindung von Workern und Adaptern. → AC-P106-6/7/8/9 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1003 @1fa7ab12405e9d9b2d90b950b329c29c78cd3477
- [x] **T106.64** Kette und Fassade auflösen, `session` und `sessionAuth` aus `RouteDeps` entfernen, Bindung nur in `composition/sessions.ts`, Tests verschieben, Quelle löschen. · Umzug=sessions → AC-P106-5/6/7/8/9 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1005 @9b2ec515fd30ab1f07cf19b836e7a197de7baaf6

### Stufe 5 — Abschluss

- [x] **T106.65** Rest von `core/platform` (1.990 Z., 7 Testdateien, 39 Tests): DB-Verbindung und Migrations-Runner nach `composition/`; Config-Wurzel nach `composition/`, Teilschemata je Feature, `gen-reference.mjs` liest sie (`docs/referenz-config.md` unverändert); `paths`, `datadir-lock`, `idle-resume` und `metrics` in die Composition oder das besitzende Feature; alle Logger-Nutzer auf `shared/logging`. · Deps=Mensch:M5 freigegeben: Jan 10.12.2026 (`shared/logging` angelegt in PR #1015, Commit durch Jan) → AC-P106-6/7/8 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1040 @eb255090ed9b3251ebabad7a12c40a8ea262d585
- [x] **T106.66** Die übrigen Nutzer von `@ancientvoid/core` umstellen (Liste in Scope); `hubctl` wird nach P101 T101.30 presentation des Backends. → AC-P106-6/8 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1041 @8b7fdc273d1c394586355f0a1c4bd423ac76daf6
- [x] **T106.67** `packages/core` löschen (Paket, Workspace-Eintrag, tsconfig-Verweise); die ADR-0020-Regeln aus `.dependency-cruiser.cjs` und die core-Einträge der Baseline entfernen (Regeldatei: Code-Owner-Review); `route-context.ts` und `composition/legacy.ts` sind leer und werden gelöscht.; `createHubApp` zieht nach `composition/`, und die D3-Ausnahme für `app.ts` fällt weg (ADR-0146 Nachtrag 05.12.2026). → AC-P106-10 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1070 @3df66d0fb75c9d106aacd0f579f4d1cd30528bcf · D3 für `app.ts` fällt nicht hier, sondern mit P112 T112.12 (Review Kai 11.12.2026).
- [x] **T106.68** Abschlussmessung K1, K2, K7, K8 gegen T101.2; `check:core-migration -- --final` grün; Architekturanalyse mit derselben Methode wiederholen und datiert in `docs/` ablegen. → AC-P106-10 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1073 @27dbb4b6d79fbe5fbe31be4757ec4c964cd6129c
- [x] **T106.74** Voller Lauf auf aktuellem `main` (Review Kai 11.12.2026: letzter Nightly 10.12. 20:09 UTC, davor ~150 Commits ohne volle Suite): `nightly.yml` per `workflow_dispatch` grün inkl. Nightly-E2E (Lauf 48823578063 auf `88303267`, zwei Test-Flakes vorher in BUG-0377 behoben); Rot allein wegen der Umgebung wird benannt, nie als Pass gezählt. Danach Status auf „abgeschlossen“. → AC-P106-10 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1077 @88303267a656d19a444d1eeeb697e92819af972c

## 5. Abnahmekriterien (AC)

- **AC-P106-1** Schutz belegt: Ein P106-Test-PR gegen `integration/p101-sauber` und ein Test-PR gegen `main`, der `packages/core/**` oder eine Wächterdatei ändert, sind ohne Freigabe der anderen Person auf dem aktuellen Head oder bei offener Änderungsanforderung gesperrt, auch für Admins. Ein Routine-Kontroll-PR gegen `main` ohne CODEOWNERS-Pfad braucht bei grünem `verify` keine menschliche Freigabe. GitHub meldet für CODEOWNERS keine Fehler.
- **AC-P106-2** `check:core-migration` nach 3.2: Kais Erstinventar gleicht Tabelle 3.3 Zahl für Zahl; je Regel und Modus gibt es einen Fixture-Verstoß, der rot wird; auf `1088bbeb` ist der Check grün; er läuft nach PR B im Gate je Aufgabe und nach M2 in `verify`.
- **AC-P106-3** Snapshots: Eine absichtlich geänderte Route, Spalte oder Tabelle macht den jeweiligen Test rot; die Bestands-DB vom Stand `1088bbeb` zieht ohne Datenverlust hoch.
- **AC-P106-4** Loop: Eine Aufgabe mit `Umzug=` und rotem Check wird nicht erledigt, der Lauf endet blockiert mit der Ausgabe des Checks (Test mit Fake-Agent); eine Änderung an einer Wächter-Datei blockt.
- **AC-P106-5** Modul umgezogen nach Rezept 3.4 (Abschnitt im Epic lesen, bevor du anfängst): `npm run check:core-migration -- --moved <m>` ist grün.
- **AC-P106-6** Verhalten unverändert, Arbeitsvertrag 3.5 eingehalten: volle Suite, alle `check:*`, Routen- und DB-Schema-Snapshot, unveränderte `docs/referenz-*.md` und die E2E-Specs des Features sind grün; keine Obergrenze ist überschritten.
- **AC-P106-7** Schnitt fachlich richtig: Checkliste 3.6 ist vollständig erfüllt, abgehakt vom LLM-Review im Loop und vom menschlichen Reviewer im PR.
- **AC-P106-8** Ein Modul je PR: freigegeben von einem Menschen, der nicht Autor ist; gemergt als Merge-Commit nach grünem `verify`; die Checkbox setzt `finish-gate` mit Beleg.
- **AC-P106-9** sessions: K1, K2, K7 und K8 liegen nach jeder sessions-Aufgabe in der Toleranz aus T101.2 (Messwerte im PR); nach T106.64 gibt es keine Klasse `SessionManager*`, keine `enable*`-Methode und kein Feld `session` oder `sessionAuth` in `RouteDeps`.
- **AC-P106-10** Abschluss: `npm run check:core-migration -- --final` ist grün; `route-context.ts` und `composition/legacy.ts` sind gelöscht; die ADR-0020-Regeln sind entfernt; K1, K2, K7 und K8 liegen in der Toleranz; die Analyse ist wiederholt.
- **AC-P106-11** Schnittplan: Jede Datei des Moduls hat eine Zielschicht mit Begründung, die Ports sind benannt, Tabellen und Tests sind zugeordnet; ein Mensch hat ihn freigegeben (M4).
- **AC-P106-12** How-to: Das Rezept steht mit echten Befehlen und Beispielen aus den Piloten in `docs/`; `check:context` ist grün.

## 6. Premortem

1. **PM106-1 Der Agent meldet einen Umzug, den es nicht gibt.** Mitigation:
   Riegel 3 und 4; fertig ist nur, was `--moved` bestätigt.
2. **PM106-2 Der Agent senkt Inventar oder Snapshot.** Mitigation: CODEOWNERS,
   Wächter-Dateien, Behavior-Wächter; Änderungen nur über `testChanges` durch
   einen Menschen.
3. **PM106-3 Alles landet in infrastructure.** Die Checks wären grün, der
   Schnitt wertlos. Mitigation: Checkliste 3.6, LLM-Review, menschliches
   Review; Schnittplan bei großen Modulen.
4. **PM106-4 Tests verschwinden beim Verschieben.** Mitigation: eingefrorenes
   Inventar und Inhaltsvergleich der verschobenen Testdateien.
5. **PM106-5 Ports wuchern** (sessions braucht 11). Mitigation: Ports nach
   Bedarf benennen, nur genutzte Methoden; Review-Punkt 2.
6. **PM106-6 Der parallele Strom auf main lässt PRs veralten.** Mitigation:
   Der frühe Merge (M1, Stufe b) beendet den parallelen Strom; bis dahin main
   per Merge (kein Rebase) in den Integrationsbranch holen. Danach ein Modul
   je PR gegen `main`, am selben Tag mergen; Codemod neu laufen lassen statt
   Konflikte von Hand zu lösen.
7. **PM106-7 Ein Lauf steht an einer Sperre, und niemand merkt es.**
   Mitigation: Der Lauf endet „wartet auf Mensch“ mit Aufgabe und Grund
   (T105.4); `check:core-migration -- --status` zeigt den Stand.
8. **PM106-8 Das Modell ist zu schwach für große Schnitte.** Mitigation: Die
   Riegel wirken unabhängig vom Modell. Für Schnittpläne und sessions das
   stärkste verfügbare Modell nehmen.
9. **PM106-9 Migrationen verrutschen und zerstören eine Bestands-DB.**
   Mitigation: Schema-Snapshot und Bestands-DB-Test (T106.2); IDs global
   eindeutig; `acquireBackupLock` vor der ersten Migration (P101 PM5).
10. **PM106-10 Ein Slice sprengt das Diff-Limit (20.000 Zeilen).**
    Mitigation: Umbenennungen zählen als Umbenennung (`git diff -M`); große
    Module in Teilen (`fabric`, `sessions`).

## 7. Definition of Done

- AC-P106-1 bis AC-P106-12 mit Beleg; alle T106-Checkboxen setzt
  `finish-gate` mit Beleg.
- `packages/core` ist gelöscht; `npm run gate` lokal grün; `verify` und
  `nightly.yml` grün. Rot allein wegen der Umgebung wird benannt, nie als Pass
  gezählt.
- Jeder Umzugs-PR: Commit-Notation `^ r`, ein Modul, Belege aus 3.4 im Text.
- In EPIC-P101 verweisen die Backend-Anteile von T101.18–T101.20, T101.22,
  T101.27 und T101.29–T101.31 auf dieses Epic.
- Kein TODO ohne Epic-Referenz.
