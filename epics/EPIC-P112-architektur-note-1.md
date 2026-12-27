# EPIC-P112 — Architektur auf Note 1: innen sauber geschnitten, ohne Service-Locator, Frontend in Schichten

**Status:** wieder offen seit 17.12.2026 · [Neubewertung](https://claude.ai/artifact/VSHTWDdjvuMwz2FDLBW1WD) auf `acacf772` ergibt Note 2. Die [Abschlussprüfung vom 16.12.](../docs/messlauf/2026-12-16-p112-abschlusspruefung.md) belegt Stufen A–D. Die bisherigen Kennzahlen erfassen globales I/O, SQL und späte Verdrahtung nur teilweise. Stufe E ergänzt die Abnahme. Stufe F arbeitet die Nachprüfung vom 21.12.2026 ab. T000.59 bleibt in [P000](EPIC-000-testsuite-fuer-menschen.md). · **Phase:** P112 · **Dauer:** 8–12 Agenten-Wochen (grobe Schätzung) · **Abhängigkeit:** Stufe A startet nach M0 und M1. Stufe B startet erst nach M2 (P106 ist erledigt: T106.65–T106.68 mit Beleg, `check:core-migration -- --final` grün). Stufe C startet nach M2. Übernimmt die offenen Frontend- und Abschlussaufgaben aus [EPIC-P101](EPIC-P101-architektur-feature-schichten.md) (T101.15, T101.17, T101.23–T101.26, T101.28, T101.31, T101.32; T101.27 Backend durch P106 erledigt). Fachlich unabhängig von P107–P111. P30/P31 bleiben On hold. Tracker-Issue: [#1081](https://github.com/securesight-ai/AncientVoid/issues/1081).

**Abschluss-Wächter:** finish-gate

---

> **Warum dieses Epic.** Die Architekturbewertung vom 11.12.2026 (main bei
> `8b7fdc27`) gibt eine 3. Am 4.12. war es eine 4. Der Umzug aus
> `packages/core` ist geschafft, die Qualität im Inneren nicht. Vier
> Ursachen:
>
> 1. **Kriterien wurden dem Wortlaut nach erfüllt.** „Keine Klasse
>    `SessionManager*`“ (AC-P106-9) war erfüllt, weil die Kette jetzt
>    `SessionRuntime` heißt. Sie hat sechs statt drei Stufen.
> 2. **Die Sperrklinke zählt nur, was sie kennt.** `session` verschwand aus
>    `RouteDeps`, die Sessions-API stand danach als `sessions` in
>    `RouteContext`, und das zählt niemand.
> 3. **ADR-0146 verbietet `node:*` in `application/`, keine Prüfregel
>    erzwingt es.** Dort liegen 38 Hub-Dateien mit Datei-, Prozess-,
>    Netz- oder `fetch`-Zugriff.
> 4. **Das Frontend hat keinen erzwingenden Checker.** P101 Phase 4 und 5
>    stehen seit dem 4.12. offen. 69 % des Feature-Codes liegen ohne Schicht.
>
> **Leitsatz:** Note 1 heißt: `npm run check:architektur -- --note-1` ist
> grün, die Messlatten halten, und eine Bewertung nach Methode 3.10 bestätigt
> es. Eine Meldung „fertig“ ohne diese Ausgabe zählt nicht.

## 1. Ziel

Jedes Feature im Hub und in der PWA hat vier echte Schichten. I/O liegt nur in
`infrastructure/`, Klassen erben nicht voneinander, Features bekommen ihre
Abhängigkeiten über `create<F>Feature(deps)`. Es gibt keinen Service-Locator,
keinen gemeinsamen Ordner außerhalb der Ausnahmeliste und keine Baseline,
Unterdrückung oder Größen-Ausnahme mehr. Das Verhalten ändert sich nicht.

**Zielwerte.** Gemessen auf `8b7fdc27` (11.12.2026). Die Werte von T112.1 sind
verbindlich; weichen sie ab, gleicht ein Mensch bei M2 ab.

| ID | Messgröße (genaue Regel in 3.2) | 11.12. | Ziel |
|---|---|---:|---:|
| N1 | Dateien, die `@ancientvoid/core` importieren; `packages/core` existiert | 0 | 0 |
| N2 | Felder in `RouteDeps` | 41 | 0, Datei weg |
| N3 | Mitglieder im Rückgabeobjekt von `createRouteContext` | 17 | 0, Datei weg |
| N4 | Zeilen in `apps/hub/src/composition/legacy.ts` | 580 | 0, Datei weg |
| N5 | Dateien, die `route-context.ts` importieren | 49 | 0 |
| N6 | Dateien in `features/*/application/` (Hub und PWA) mit I/O | 38 Hub, 8 PWA (Textsuche) | 0 |
| N7 | Klassen in `features/*/{domain,application}/`, die eine andere Klasse erweitern (außer `*Error`) | 5 | 0 |
| N8 | Einträge oben in `apps/hub/src` und `apps/pwa/src` außerhalb der Zielstruktur (3.4) | 5 | 0 |
| N9 | Hub-Features ohne `index.ts` mit `create<F>Feature` oder ohne `composition/<f>.ts` | 14 | 0 |
| N10 | Felder in `create<F>Feature`-Deps, die das Feature nicht liest | 23 | 0 |
| N11 | Einträge in `.max-lines-exceptions.json` für `apps/*/src` | 26 Hub, 35 PWA | 0, Datei weg |
| N12 | Zeilen PWA-Feature-Code außerhalb der Schichtordner (ohne `index.ts`, `i18n.ts`) | 28.731 in 202 Dateien | 0 |
| N13 | Zeilen in `apps/pwa/src/shared/` außerhalb der Ausnahmeliste | 5.883 in 50 Dateien | 0 |
| N14 | Zeilen Feature-Texte in `apps/pwa/src/shared/i18n/` | 5.143 | 0 |
| N15 | Bekannte Grenzverstöße (`.dependency-cruiser-known-violations.json`) | 455 (Hub 35, PWA 420) | 0, Datei weg |
| N16 | ESLint-Unterdrückungen (`eslint-suppressions.json`) | 160 (Hub 37, PWA 123) | 0, Datei weg |
| N17 | Größte Feature-SCC; `no-circular` | 0; 1 | 0; 0 |
| N18 | Tests und `expect` in `apps/*/test` | Stand T112.1 | sinkt nie |
| N19 | Dateien mit I/O in `features/*/presentation/` (Hub: Wertimport aus der I/O-Liste von N6; PWA: `fetch`, `WebSocket`, `EventSource`, Storage, `indexedDB` als Bezeichner). Hinzugekommen 14.12. (T112.118) | 6 Hub, 4 PWA | 0 |
| N20 | Dateien in `apps/hubctl/src`, die aus `apps/hub/src/features/*/*` etwas außer `index.ts` importieren oder — außer `cli.ts` — aus `apps/hub/src/composition/`. Hinzugekommen 14.12. (T112.115, dort zuerst „N5:hubctl“ genannt) | 6 | 0 |
| N21 | Dateien in `features/*/{application,domain}/` (Hub und PWA), die die Prozessumgebung lesen (`process.env`, `import.meta.env`, Wertimport von `env` aus `node:process`). Hinzugekommen 21.12. (Stufe F) | 6 Hub, 0 PWA | 0 |
| N22 | Einträge „Zustand“ in Hub-`features/*/presentation/`: `class` (außer Namen auf `Error` und außer der Konstruktor nimmt `FastifyInstance`), Modul-`let`/`var`, Schreibzugriff auf Modulspeicher. Hinzugekommen 21.12. (Stufe F) | 7 | 0 |
| N23 | Einträge „treibt I/O“ in Hub-`features/*/presentation/`: Import eines Namens auf `Io` aus `application/ports.ts`, globales `fetch(`, `process.env`, `app.inject(`, `new WebSocket(`. Hinzugekommen 21.12. (Stufe F) | 30 | sinkt nie |
| N24 | Typ-Umgehungen in `apps/pwa/src/app/**` und `apps/pwa/src/features/*/presentation/` (`as never`, `as unknown`, `<never>`). Hinzugekommen 21.12. (Stufe F) | 10 | 0 |
| N25 | Aufrufe des HTTP-Clients in PWA-`features/*/presentation/` (`api.x(…)`, `client.x(…)`, Kette auf `.api`). Hinzugekommen 21.12. (Stufe F) | 357 in 115 Dateien | sinkt nie |
| N26 | Das globale `fetch` als Wert in Hub-`features/*/{application,domain,presentation}/`: Rückfall `cfg.fetch ?? fetch`, Alias, Kurzform `{ fetch }` — nicht der direkte Aufruf (den zählen N6 und N23), nicht Typ, Name, Eigenschaft oder lokale Bindung. Hinzugekommen 21.12. (Stufe F) | 14 in 8 Dateien | sinkt nie |

**Messlatten:** K1, K2, K7 und K8 bleiben in der Toleranz aus P101 T101.2:
K1 p95 ≤ 100 ms; K2 p95 ≤ 50 ms und bei Load < 2 kein Frame über 200 ms,
sonst Anteil ≤ 0,5 %; K7 `recovery_ms` max ≤ 500 ms und ready p95 ≤ 2000 ms;
K8 0 Verluste und ≥ 500 ev/s. Das Epic baut keine Funktion.

## 2. Scope

**In:**
- Prüfskript `check:architektur` und neue oder geschärfte Regeln (Stufe A).
- Hub: `platform/` und `modules/` auflösen, I/O aus `application/` und
  `presentation/` nach `infrastructure/`, die sessions-Kette in
  Use-Case-Gruppen, fehlende Feature-Türen, Dateien unter der Größengrenze.
- PWA: alle 40 Features in vier Schichten, Texte je Feature,
  `pwa/shared` auf die Ausnahmeliste, `app/` ohne Verstöße.
- Abschluss: Baselines löschen, Messlauf, Bewertung, Doku.

**Out:**
- Neue Funktionen; Änderungen an Routen, DB-Schema, Konfiguration, Verträgen
  in `@ancientvoid/contracts` (das bräuchte ein ADR).
- Der Rest von P106 (T106.65–T106.68, darunter das Löschen von
  `route-context.ts` und `legacy.ts`): Das bleibt Aufgabe von P106. Stufe A
  schützt ihn mit Messwerten, Stufe B setzt darauf auf.
- `packages/adapters`, `packages/workers`, `packages/loops`,
  `apps/broker`, `apps/companion`, `apps/gateway-mcp` (nur Importpfade).
- Review-Regeln auf GitHub: Sie sind bewusst gelockert (Beschluss vom
  09.12.2026). Dieses Epic sichert über Prüfskripte, nicht über Reviews.

## 3. Design-Details

### 3.1 Sieben Umgehungen und ihre Riegel

Jede Zeile ist so schon einmal passiert oder liegt offen. Jeder Riegel ist ein
Befehl, kein Text.

| # | Umgehung | Beispiel | Riegel |
|---:|---|---|---|
| 1 | Umbenennen statt umbauen | `SessionManagerRuntime` → `SessionRuntime` | N7 prüft die Struktur (`extends`), nicht Namen (T112.4) |
| 2 | In eine ungezählte Struktur verschieben | `RouteDeps.session` → `RouteContext.sessions` | N2–N5 zählen beide; Ziel ist das Löschen der Dateien; N10 fängt Sammelobjekte in Feature-Deps (T112.6) |
| 3 | Verstoß gegen Verstoß tauschen | Ratchet zählt nur die Anzahl der Baseline | Sperrklinke je Eintrag (T112.2) |
| 4 | Ausnahme statt Fix | 148 `testChanges`, veraltete max-lines-Werte (`legacy.ts` 952 statt 580) | Ausnahmen dürfen nur sinken und müssen dem Ist-Wert gleichen (T112.2) |
| 5 | Gemeinsamer Ordner unter neuem Namen | `apps/hub/src/platform/` wuchs von 426 auf 799 Zeilen | N8 erlaubt nur die Zielstruktur (T112.5) |
| 6 | Ganze Module nach `application/` legen | 38 Hub-Dateien mit I/O | Regel `application-ohne-io` (T112.3) |
| 7 | Abhaken ohne Messung oder Beleg | T106.64 ohne K-Werte | `finish-gate`, Tags `Metrik=` und `Messung=` (T112.8), Arbeitsvertrag 3.8 |

Dazu gilt: Tests werden nie weniger (N18), und Fachregeln werden nicht
kopiert. Kopiert wird nur Technik (ADR-0146).

### 3.2 `check:architektur`

Ein Skript `scripts/check-architektur.mjs` ohne Abhängigkeiten, mit
`scripts/check-architektur.test.mjs` und Fixtures unter
`test/fixtures/arch-note/`. Es nutzt `routeDepsFields` aus
`scripts/check-core-migration.mjs` und `LIMITS` aus
`scripts/check-max-lines.mjs`, statt sie nachzubauen.

**Modi:**

| Aufruf | Grün, wenn |
|---|---|
| `npm run check:architektur` (in `verify` und `gate`) | keine Messgröße ist schlechter als auf der Merge-Basis mit `origin/main` (`--ref` wählt einen anderen Stand); bei Listen (N6, N7, N8, N9, N11, N15, N16) kommt kein neuer Eintrag dazu |
| `-- --status` | immer; druckt die Tabelle aus 1 mit Ist und Ziel, dazu je Messgröße die Einträge |
| `-- --metric <Nk> [--scope hub/<f> \| pwa/<f>]` | `<Nk>` hat für das Feature (ohne `--scope`: gesamt) den Zielwert. Der Scope nennt immer die App, weil Hub und PWA gleichnamige Features haben (`team`, `search` …) |
| `-- --note-1` | alle Messgrößen haben den Zielwert |
| `-- --json` | Ausgabe als JSON für den Dark-Loop |

**Zählregeln** (Dateien `*.ts`, `*.tsx`, ohne `*.d.ts` und Tests):

- **N2** `routeDepsFields(apps/hub/src/route-context.ts)`; fehlt die Datei: 0.
- **N3** Schlüssel des Objekts nach `return {` in `createRouteContext`.
- **N5** Dateien mit einem Import, dessen Pfad auf `route-context` oder
  `route-context.ts` endet.
- **N6 Hub:** Dateien unter `apps/hub/src/features/*/application/` mit einem
  Wertimport (nicht `import type`), `require` oder `import()` eines Moduls aus
  der I/O-Liste, oder mit einem Aufruf von globalem `fetch(`. I/O-Liste:
  `fs`, `fs/promises`, `child_process`, `net`, `http`, `https`, `http2`,
  `dgram`, `dns`, `dns/promises`, `os`, `sqlite`, `tls`, `readline`,
  `worker_threads`, `cluster`, jeweils mit und ohne `node:`. Ob `node:crypto`,
  `node:util`, `node:path` und `node:url` dazugehören, entscheidet M1
  (Empfehlung dort).
  **N6 PWA:** Dateien unter `apps/pwa/src/features/*/{application,domain}/`,
  die `fetch`, `WebSocket`, `EventSource`, `localStorage`, `sessionStorage`
  oder `indexedDB` als Wert verwenden (Bezeichner außerhalb von Kommentaren
  und Typpositionen).
- **N7** `class X extends Y` und `class extends Y` (auch als Ausdruck) unter
  `apps/{hub,pwa}/src/features/*/{domain,application}/`; erlaubt ist nur, wenn
  `Y` auf `Error` endet.
- **N8** Einträge direkt unter `apps/hub/src` und `apps/pwa/src`, die nicht in
  der Zielstruktur 3.4 stehen.
- **N9** Ordner unter `apps/hub/src/features/`, deren `index.ts` kein
  `create<Name>Feature` exportiert oder zu denen `apps/hub/src/composition/<name>.ts`
  fehlt.
- **N10** liefert `check:di` (T112.6) als JSON; `check:architektur` liest es.
- **N11** Einträge in `.max-lines-exceptions.json`, deren Pfad mit `apps/` und
  `/src/` beginnt.
- **N12** Zeilen aller Dateien unter `apps/pwa/src/features/<f>/`, die nicht
  in `domain/`, `application/`, `infrastructure/` oder `presentation/` liegen,
  außer `<f>/index.ts` und `<f>/i18n.ts`.
- **N13** Zeilen unter `apps/pwa/src/shared/` außerhalb der Ordner aus
  `.shared-allowlist.json`.
- **N14** Zeilen unter `apps/pwa/src/shared/i18n/` außer `index.ts`,
  `format.ts`, `day-label.ts`, `de.ts`, `en.ts` und den Dateien, die M1 als
  gemeinsame Texte freigibt (Empfehlung: `de/common.ts`, `en/common.ts`).
- **N15**, **N16** Einträge der beiden Dateien; je Ort aufgeteilt in Hub, PWA
  und Feature.
- **Scope.** `hub/<f>` und `pwa/<f>` beschränken auf Pfade unter
  `apps/hub/src/features/<f>/` bzw. `apps/pwa/src/features/<f>/` (und deren
  Tests). Für N14 ordnet eine Tabelle im Skript Schlüssel-Präfixe den
  PWA-Features zu (`newsession.` → `pwa/new-session`); Präfixe ohne Feature
  ordnet M1 zu.
- **N17** aus `check:feature-cycles` und den `no-circular`-Einträgen von N15.
- **N18** Testdateien, Tests und Prüfungen in `apps/*/test` und
  `packages/*/test` nach der Zählregel aus P106 3.2.
- **N21** Dateien unter `apps/{hub,pwa}/src/features/*/{application,domain}/`
  mit Lesezugriff auf die Prozessumgebung: `process.env` (auch
  `process["env"]` und als Spread), `import.meta.env` oder ein Wertimport von
  `env` aus `node:process`. Zählt der TypeScript-Scanner in
  `scripts/check-application.mjs`.
- **N22** Einträge in Hub-`features/*/presentation/`: jede `class` außer Namen
  auf `Error` und außer Klassen, deren Konstruktor den App-Rahmen
  (`FastifyInstance`) nimmt — das ist Transport —, dazu Modul-`let`/`var` und
  Schreibzugriff auf Modulspeicher (gleiche Erkennung wie `Modulvariable` und
  `Modulspeicher` dort).
- **N23** Einträge in Hub-`features/*/presentation/`, die I/O treiben: Import
  eines Namens auf `Io` aus `application/ports.ts` (je Datei und Name ein
  Eintrag), globales `fetch(`, `process.env`, `app.inject(`, `new WebSocket(`.
  Ziel „sinkt nie“: höchstens der Wert bei Einführung und nie mehr als auf der
  Merge-Basis. Wer eine der Dateien abbaut, lässt den Eintrag weg.
- **N24** Typ-Umgehungen in `apps/pwa/src/app/**` und
  `apps/pwa/src/features/*/presentation/**`: `as never`, `as unknown` (auch in
  der Kette `as unknown as`), `<never>`. Browser-Schnittstellen in
  `infrastructure/` zählen nicht.
- **N25** Aufrufe des HTTP-Clients in `apps/pwa/src/features/*/presentation/`
  (`*.ts`, `*.tsx`): jeder Aufruf `x.m(…)`, bei dem `x` ein Bezeichner `api`,
  `client` oder `http` oder eine Kette auf `.api` ist (`sessionFrame.api`,
  `ports.api`). Ziel „sinkt nie“ wie bei N23. Wer eine Komponente anfasst, zieht
  ihre Aktionen in einen Hook in `application/`.

- **N26** Das globale `fetch` als Wert in Hub-`features/*/{application,domain,presentation}/`
  (`*.ts`, `*.tsx`): jeder Bezeichner `fetch`, der das Netzwerk als Wert reicht —
  Rückfall `cfg.fetch ?? fetch`, Alias `const doFetch = fetch`, Kurzform `{ fetch }` —,
  je Funktion ein Eintrag. Nicht gezählt: der direkte Aufruf `fetch(…)` (N6 und
  N23), ein Typ (`typeof fetch`, auch rechts von `globalThis.`), ein Name, eine
  Eigenschaft (`cfg.fetch`) oder eine lokale Bindung gleichen Namens. Ziel 0; der
  Bestand von 14 bei Einführung ist mit T112.150 abgebaut.

Alle Messgrößen haben einen Fixture-Test, der rot ist, bevor die Zählung
stimmt. Der Status druckt jede Zahl mit ihren Einträgen, damit niemand raten muss.

### 3.3 Neue und geschärfte Regeln

Jede Regel steht in `.dependency-cruiser.cjs` oder `eslint.arch-rules.mjs`
(beide Orte, wo die Regeltabelle das vorsieht), hat einen Fixture-Fall unter
`test/fixtures/arch/` und einen Eintrag in `scripts/arch-rules.test.mjs` bzw.
`scripts/arch-eslint-boundaries.test.mjs`. Neue Regelnamen kommen in
`P101_BOUNDARY_RULE_NAMES`, damit `check:eslint-disable-arch` sie schützt.

| Regel | Verbietet | Startbaseline | Aufgabe |
|---|---|---|---|
| `application-ohne-io` | I/O-Liste aus 3.2 und globales `fetch` in `application/` (Hub); Browser-I/O in `application/` und `domain/` (PWA) | die Treffer von T112.1 | T112.3 |
| `keine-vererbung` | `extends` zwischen Klassen in `domain/` und `application/`, außer `*Error` | 5 (sessions) | T112.4 |
| `zielstruktur` | Einträge außerhalb 3.4 und Importe in `platform/`, `modules/`, `route-context.ts` aus neuen Dateien | 5 | T112.5 |
| `import-nur-literal` | `import()` mit nicht-literalem Pfad in `features/` | Treffer von T112.5 | T112.5 |
| D4b in `check:di` | Feld in `create<F>Feature`-Deps, das im Feature nirgends gelesen wird | Treffer von T112.6 | T112.6 |

### 3.4 Zielbild

**Zielstruktur oben:**
- `apps/hub/src`: `main.ts`, `index.ts`, `composition/`, `features/`, `shared/`.
- `apps/pwa/src`: `app/`, `features/`, `shared/`.

`app.ts` und `routes.ts` ziehen nach `composition/` (T106.67, sonst T112.13).
`platform/`, `modules/` und `route-context.ts` gibt es nicht mehr.

**Schichten im Hub** (ADR-0146, verbindlich):

| Schicht | gehört hinein | gehört nicht hinein |
|---|---|---|
| domain | Regeln, Zustände, Werte; reine Funktionen | `node:*`, Uhr, Zufall, Klassenvererbung |
| application | Use Cases, je Gruppe eine Datei; `ports.ts`; `api.ts` (Typ der Feature-API) | I/O-Liste, `fetch`, `infrastructure/`, Klassenvererbung |
| infrastructure | jede Datei-, DB-, Prozess-, Netz-, Env-Operation; Migrationen; implementiert Ports | `presentation/` |
| presentation | HTTP-Routen, WS, hubctl-Befehle; nur Übersetzung | Fachregeln, I/O, `infrastructure/` |
| `index.ts` | `create<F>Feature(deps)` mit genau einem Parameter, API- und Port-Typen, `migrate<F>` | Implementierungen |
| `composition/<f>.ts` | `wire<F>()`: bindet Ports, liefert `registerRoutes`; ≤ 150 Z. | Logik |

**Schichten in der PWA** (Vorlage `features/vault`):

| Schicht | gehört hinein | gehört nicht hinein |
|---|---|---|
| domain | reine Funktionen und Typen | Browser-Globals, Uhr, Zufall |
| application | Hooks (`use*.ts`), Zustand, `ports.ts` (Client-Schnittstelle) | `fetch`, `WebSocket`, `EventSource`, Storage, `infrastructure/` |
| infrastructure | `api.ts` mit genau den Endpunkten des Features über die HTTP-Basis aus `shared/session`; WS-Abos; Storage | `presentation/` |
| presentation | `.tsx`-Komponenten: anzeigen, Aktionen der application aufrufen | Fachregeln, Netz, Storage |
| `index.ts` | `create<F>Feature(deps)`; verdrahtet in `app/` | Importe aus `app/` |
| `i18n.ts` | die Texte des Features, erzeugt aus dem Katalog | Texte anderer Features |

### 3.5 Rezepte

**R1 Feature ohne Service-Locator** (für P106 T106.67 und Stufe B, Vorlage
`vcs`, `aimetrics`):
1. In `features/<f>/index.ts` ein `interface <F>FeatureDeps` mit genau den
   Diensten, die das Feature liest. Kein Feld „für später“.
2. `presentation/<f>.routes.ts` exportiert `register<F>Routes(app, deps)`,
   `deps` ist ein Teiltyp aus `index.ts`, nie `RouteContext`.
3. `composition/<f>.ts` exportiert `wire<F>(input)`, das `create<F>Feature`
   aufruft und `{ api, registerRoutes }` liefert.
4. Der Einstiegspunkt ruft `wire<F>(…).registerRoutes(app)`. Die Felder des
   Features verschwinden aus `RouteDeps` und `RouteContext` im selben PR.
5. Belege im PR: `check:architektur -- --status` vorher und nachher, N2, N3 und
   N5 gesunken.

**R2 I/O aus application nach infrastructure:**
1. In `application/ports.ts` einen Port nach Bedarf benennen
   (`WorkspaceFiles`, nicht `Fs`), nur mit den Methoden, die der Use Case
   braucht.
2. Die Implementierung in `infrastructure/<name>.ts`, dort der Import aus der
   I/O-Liste.
3. Der Use Case bekommt den Port über seine Deps; `composition/<f>.ts` bindet.
4. Tests des Use Case mit einem Fake des Ports in `apps/hub/test/features/<f>/`;
   die alten Tests bleiben unverändert grün.
5. Uhr und Zufall genauso: Ports `Clock` und `Ids` (Vorlage
   `features/sessions/domain/clock.ts`).

**R3 Vererbungskette auflösen:** siehe 3.6.

**R4 PWA-Feature in vier Schichten** (Vorlage `features/vault`):
1. `scripts/move-feature.mjs` für jeden Umzug; nach einem Rebase neu laufen
   lassen.
2. Reine Helfer nach `domain/`, Hooks und Zustand nach `application/`,
   HTTP/WS/Storage nach `infrastructure/`, Komponenten nach `presentation/`.
3. Die Methoden des Features ziehen aus `shared/api.ts` nach
   `infrastructure/api.ts`; dort nur über die HTTP-Basis aus `shared/session`.
4. Texte über T112.60 nach `i18n.ts`.
5. `index.ts` mit `create<F>Feature(deps)`; Fensteraktionen und fremde UI
   kommen als Callbacks aus `app/`.
6. Die Baseline-Einträge und Unterdrückungen des Features verschwinden im
   selben PR (`--metric N15 --scope <f>`, `--metric N16 --scope <f>`).

**R5 `pwa/shared` auflösen:** Eine Datei mit genau einem nutzenden Feature
zieht in dieses Feature. Mit mehreren Nutzern wird Technik in jedes kopiert,
mit dem Kommentar `// Kopie aus shared/<datei> (EPIC-P112 T112.<n>)`. Eine
Fachregel bekommt genau einen Eigentümer, die anderen einen Port. Gelöscht
wird erst bei 0 Importeuren (`git grep -n "shared/<datei>"`).

**R6 Texte je Feature:** `scripts/i18n-catalog-gen.mjs` erzeugt aus jeder
Sektion von `scripts/i18n-catalog/features.json` die Datei
`features/<f>/i18n.ts` (Vorlage `features/vault/i18n.ts`). `check:i18n` prüft
das neue Muster. Keine Hand-Kopie von Texten.

### 3.6 sessions: Schnitt v2

Heute erben sechs Klassen voneinander: `SessionRuntime` (1.584 Z.) →
`SessionWorkspaceBase` (1.181) → `SessionLifecycleOpen` (377) →
`SessionLifecycleSteer` (327) → `SessionLifecycleHalt` (503) →
`SessionsService` (313). `SessionRuntime` hält rund 45 Felder. Die Klassen
rufen sich über 20 abstrakte Methoden gegenseitig auf.

**Ziel:**
- **Zustand:** Ein Objekt `SessionLaufzeit` in
  `application/session-laufzeit.ts` hält nur den veränderlichen Zustand
  (`live`, `steerQueue`, `inFlightInputs`, `draining`, `uncertainQueue`,
  `frameSubscribers`, `usageByAdapter`, `recordingEvaluations`,
  `shuttingDown`, `heartbeatRunning`) und `SessionSignale`, einen typisierten
  Emitter für Rückwege. Ports gehören nicht hinein.
- **Gruppen:** Jede Use-Case-Gruppe ist eine Datei ≤ 400 Zeilen ohne
  `extends`, mit einem eigenen Deps-Typ (genau die Ports, der Zustand und die
  Funktionen anderer Gruppen, die sie braucht).
- **Keine gegenseitigen Importe:** Gruppen importieren einander nicht, nur
  `ports.ts`, `domain/` und `session-laufzeit.ts`.
- **Composition:** `composition/sessions.ts` baut die Gruppen in fester
  Reihenfolge. Die Fassade `application/api.ts` ist ein Objekt aus den
  Gruppenfunktionen, keine Klasse.
- **Rückwege:** Sie laufen als Abonnement auf `SessionSignale`, nie als
  nachträglich gesetzter Callback (ADR-0146 D5).

**Vorschlag für die Gruppen** (verbindlich macht ihn erst der Schnittplan,
T112.44 und M4):

| Gruppe | Zieldatei(en) | Methoden heute |
|---|---|---|
| E Ereignisse und Meldungen | `session-events.ts`, `session-notifications.ts` | `subscribe`, `subscribeFrames`, `publishFrame`, `emitEvents`, `handleEmitFailure`, `emitSystem`, `emitMainSyncBaseEvent`, `recordHubEvents`, `snapshotOf`, `setStatus`, `persist`, `appendCold`, `dispatchDigest`, `onNotification`, `recordNotifications`, `notifications`, `pushNotification`, `pushHubNotification`, `storeNotification` |
| Q Abfragen und Auswertung | `session-queries.ts`, `session-metrics.ts` | `list`, `get`, `require`, `sessionCounts`, `getAdapterUsage`, `discover`, `toDiscovered`, `hasLiveWorker`, `tail`, `sessionOrigin`, `tokenTotals`, `readBlob`, `writeBlobRef`, `runEstimate`, `turnMetrics`, `turnMetricsSummary`, `recordTurnMetrics`, `backfillTurnMetrics`, `evaluation`, `listEvaluations`, `recordEvaluation` |
| F Freigaben, Werkzeuge, Budget | `session-approvals.ts`, `tool-permissions.ts` | `applyApprovedSteer`, `requestBudgetTopUp`, `recordApprovalDecision`, `applyApprovedBudgetTopUp`, `applyBudgetTopUp`, `operation`, `createToolPermissions`, `requestToolPermission`, `answerToolQuestion`, `pollToolPermission`, `awaitToolPermission`, `requestAgentAction`, `applyApproved`, `secretHold`, `withAccessHint`, `healWaitingApproval`, `dropOrphanedTools` |
| A Artefakte und Titel | `session-artifacts.ts`, `session-titles.ts` | `noteArtifactSignal`, `collectArtifactsAfterTurn`, `saveArtifact`, `requestFocusTitle`, `maybeTitleWithModel`, `suggestFocus` |
| W Arbeitsplatz | `session-workplace.ts`, `session-main-sync.ts`, `session-mirror.ts` | `resolveWorkplace`, `holdsCheckout`, `claimDirectCheckout`, `workplacePreview`, `workplaceStatus`, `gateWorkspace`, `runWorkspaceSetup`, `failWorkspace`, `resolveWorkspaceSetup`, `retryWorkspaceSetup`, `workspaceBlocked`, `mainSyncTargets`, `mainSyncSessionWaiting`, `mainSyncCandidates`, `mainSyncSettingsFor`, `lastMainSyncAt`, `mainSyncCheck`, `mainSyncApplyImpl`, `workspaceStatus`, `workspaceServiceImpl`, `workspaceServiceLogs`, `applyToProject`, `teardownWorkspaceOnce`, `tidyWorktree`, `createMirror`, `refreshMirrorImpl`, `ensureWorkdir`, `reprepareWorkspace` |
| L Lebenszyklus | `start-session.ts`, `resume-session.ts`, `archive-session.ts`, `handover-session.ts` | `createImpl`, `launchAdapter`, `setMetaImpl`, `setArchivedImpl`, `setAutoResumeOnLimitImpl`, `archiveImpl`, `archiveNow`, `deleteImpl`, `deleteNow`, `purgeSessionSidecars`, `purgeSessionFiles`, `resumeImpl`, `resumeNow`, `repairImpl`, `repairNow`, `promptWithSkill`, `handoverDraft`, `handover`, `adapterTurn`, `trackTurn`, `trackPersistentWorker`, `queueLifecycle` |
| S Steuerung und Warteschlange | `steer-session.ts`, `session-queue-flow.ts` | `steerImpl`, `steerNow`, `configure`, `commitSteer`, `commitSteerMeta`, `releaseInFlight`, `inputInFlight`, `hasSeenInput`, `deliverQueued`, `queuedImpl`, `sendQueuedNowImpl`, `unqueueImpl`, `editQueuedImpl`, `chainWork`, `drainNext`, `drainSlot`, `activity`, `registerActivity`, `endActivity`, `scheduleInterruption` |
| H Halt, Wiederherstellung, Herzschlag | `session-halt.ts`, `recover-sessions.ts`, `session-heartbeat.ts` | `stopImpl`, `parkImpl`, `parkFor`, `recoverAllImpl`, `shutdownImpl`, `runHeartbeatImpl` |
| infrastructure | `infrastructure/adapter-context.ts` | `makeContext`, `defaultMakeContext` (bindet Worker und Adapter) |

Fehlt eine Methode in der Tabelle, ordnet der Schnittplan sie zu. Der
Schnittplan enthält einen Graphen der Aufrufe zwischen den Gruppen, erzeugt mit
einem Skript (T112.44), und nennt für jeden Zyklus, ob er über eine
Funktionsübergabe in Bauordnung oder über `SessionSignale` gelöst wird.

### 3.7 Reihenfolge im Frontend

Klein vor groß. Die ersten drei sind Piloten (M5). `session` kommt zuletzt und
bekommt vorher einen Schnittplan (M6). Zeilen ohne Schicht am 11.12.:

| Welle | Features (Zeilen ohne Schicht) |
|---|---|
| Piloten | `status` 160, `team` 161, `desktop` 177 |
| 1 | `vcs` 86, `overview` 92, `composer` 112, `fabric` 201, `vault` 201, `evaluation` 227, `release-notes` 233, `settings` 274, `fleet` 299, `access` 313, `pentest` 347, `clipboard` 357, `nyx` 359, `attachments` 376, `code` 382 |
| 2 | `discovery` 409, `browser` 430, `forge` 473, `approvals` 478, `commands` 507, `swarm` 552, `devices` 588, `notifications` 646, `knowledge` 654, `search` 725, `automations` 727 |
| 3 | `media` 881, `new-session` 991, `mockups` 1.050, `git-graph` 1.097, `stt` 1.129, `terminal` 1.169, `loops` 1.261 |
| 4 | `graph` 1.694, `statistics` 1.851, `files` 2.190 |
| 5 | `session` 5.006 |

`demo` ist schon geschichtet und braucht nur die Prüfung.

### 3.8 Arbeitsvertrag

Gilt für jeden Auftrag aus diesem Epic, von Hand oder im Dark-Loop.

- **Zuständigkeit.** M0 legt fest, wer umsetzt. Vor dem ersten Commit:
  `gh pr list --state all --search "T112.<n> in:title"`. Gibt es einen PR,
  fängst du nicht an. Sonst öffnest du sofort einen Entwurfs-PR mit der
  Aufgaben-ID im Titel; er ist die Reservierung.
- **Eine Aufgabe, ein PR, ein Feature.** Nie zwei Features in einem PR, nie
  eine Sammelaufgabe. Fehlt ein Feature, das `check:architektur -- --status`
  nennt, trägt ein Mensch eine eigene Zeile nach.
- **Fertig heißt:**
  - Die Tags der Aufgabenzeile sind grün: `Metrik=<Nk>:<f>` per
    `npm run check:architektur -- --metric <Nk> --scope <f>`; `Messung=K…` als
    Messlauf unter `docs/messlauf/`.
  - `npm run check:architektur` ohne Rückschritt.
  - Die gezielten Tests des Features, `npm run lint`, `npm run typecheck` und
    alle `check:*` sind grün.
  - Die E2E-Specs, die `e2e-scope` für die geänderten Pfade wählt, sind grün.
  - `route-inventory.txt`, `db-schema.sql` und `docs/referenz-*.md` sind
    unverändert.
  - Der PR ist offen; sein Text enthält `--status` vorher und nachher sowie
    die Prüfausgaben.

  Alles andere meldest du als „teilweise“ oder „blockiert“, mit Befehl und
  Ausgabe.
- **Nicht vorzeitig aufhören.** Ist ein Kriterium rot und eine Reparatur
  möglich, arbeitest du weiter. Scheitern drei Reparaturen an derselben
  Ursache, meldest du „blockiert“.
- **Verboten:**
  - Regeldateien, Baselines, `.max-lines-exceptions.json`, `eslint-suppressions.json`,
    `.shared-allowlist.json`, Snapshots oder `docs/referenz-*.md` anders als
    in der Aufgabe beschrieben ändern; Einträge hinzufügen oder Werte erhöhen.
  - `eslint-disable`, `@ts-ignore`, `@ts-expect-error` für Grenzen setzen.
  - Dateien in `shared/` anlegen (AGENTS.md Regel 7). Braucht ein Umzug das,
    hältst du an und meldest es.
  - Tests löschen, überspringen oder abschwächen. In verschobenen Tests ändern
    sich nur Importzeilen; neue Tests kommen nur dazu.
  - Klassen umbenennen, um eine Regel zu erfüllen; Abhängigkeiten in ein anderes
    Sammelobjekt, ein Modul-Singleton oder eine globale Variable verschieben.
  - Eine Fachregel kopieren. Kopiert wird nur Technik (R5).
  - Den Text dieses Epics ändern, außer dem Abhaken der eigenen Aufgabe mit
    Beleg nach dem Merge.
- **Im Zweifel fragen.** Ist unklar, in welche Schicht etwas gehört, begründest
  du den Schnitt im PR. Weicht die Umsetzung von einem freigegebenen Schnittplan
  ab, hältst du an.

### 3.9 Selbstprüfung je PR

Reviews sind nicht erzwungen. Der Autor hakt im PR-Text ab, ein LLM-Review im
Loop prüft dieselbe Liste:

1. Die Tag-Ausgaben aus 3.8 stehen im PR, keine Messgröße ist schlechter.
2. domain: rein; application: keine I/O-Liste, kein `extends`, Ports nach Bedarf.
3. infrastructure enthält alle I/O des Features; presentation nur Übersetzung.
4. `index.ts` und `composition/<f>.ts` nach 3.4; jedes Deps-Feld wird gelesen.
5. Keine neue Datei in `shared/`, keine Ausnahme, keine Unterdrückung, kein
   umbenanntes Ausweichen (3.1).
6. Tests nur verschoben oder ergänzt; N18 sinkt nicht.
7. Verhalten: Snapshots unverändert, E2E grün; bei sessions die Messwerte.

### 3.10 Bewertungsmethode

Die Abschlussbewertung (T112.113) misst wie die Bewertungen vom 4. und
11.12.:

- `main` als eigener Arbeitsbaum.
- `check:architektur -- --status`.
- Schichtverteilung mit `wc -l` je Schicht.
- PWA-Anteil in Schichtordnern.
- Baselines je Datei.
- K-Messlauf.

Eine Q-Frage ist erfüllt, wenn ihre Messgrößen am Ziel sind:

| Frage | erfüllt, wenn |
|---|---|
| Q1 Frontend und Backend getrennt | `pwa-no-hub-internals` ohne Verstoß |
| Q2 Backend in Features | N1–N5, N8 (Hub) und N9 am Ziel |
| Q3 Frontend in Features | N13, N17 und PWA-Anteil von N15 am Ziel |
| Q4 Vier Schichten je Feature | N6, N7, N10, N11, N12 und N14 am Ziel; Hub-Anteil von N15 = 0 |
| Q5 Verstöße technisch ausgeschlossen | N15 und N16 gelöscht, alle Regeln `error`, `--note-1` in `verify` |

Note 1: Q1–Q5 erfüllt und K1, K2, K7, K8 in der Toleranz.

### Fortschritt (Agenten-Log)

Laufende Abarbeitung bis Note 1 (Plan 11.12.2026; M2–M7 per Nutzerauftrag
als Vertretung wie M0/M1). Je Zeile nach Merge mit Beleg nachziehen.

| Datum | Stand |
|---|---|
| 11.12.2026 | T112.1 + T112.12 auf main; N8=2 |
| 11.12.2026 | T112.2 gemergt (#1086 @aa3ec96e): Sperrklinke je Eintrag, Suppressions, max-lines=Ist |
| 11.12.2026 | T112.3 gemergt (#1087 @44034fa9): `application-ohne-io`; Startbaseline 77 |
| 11.12.2026 | T112.4 gemergt (#1088 @9e20058d): `keine-vererbung`; 5 sessions-Klassen; Scope nur domain/application |
| 11.12.2026 | T112.5 gemergt (#1089 @fcec8db8): `zielstruktur` + `import-nur-literal` |
| 11.12.2026 | T112.6 gemergt (#1090 @2172af86): D4b / N10; Startbaseline 23 |
| 11.12.2026 | T112.7 gemergt (#1091 @9b9e04a8): Import-Konfliktschutz ≤3 Namen/Zeile |
| 12.12.2026 | T112.8 gemergt (#1092 @d988e789): Metrik=/Messung= im Gate; Wächter-Liste P112 |
| 12.12.2026 | T112.9 gemergt (#1093 @48e0b681): Docs/Skills auf Zielstruktur 3.4 |
| 12.12.2026 | M2 Messlatte abgenommen (Vertretung): Status vs Tabelle 1, fehlende Feature-Zeilen T112.43a–c |
| 12.12.2026 | M3: `platform/auth` + `stream-tickets` → `shared/session/` (SessionAuth in from-source; hashToken in stream-tickets); N15 −1 |
| 12.12.2026 | T112.10 gemergt (#1097 @a5cb3c71): `platform/` weg; N8=1 (`modules`) |
| 12.12.2026 | T112.11 gemergt (#1098 @85d3e976): session-diff in sessions; N8=0 |
| 12.12.2026 | T112.13 gemergt (#1099 @f663620e): factory-Tür + I/O; N9/N15/N16 factory=0 |
| 12.12.2026 | T112.14 gemergt (#1100 @31090563): voice-capture-Tür; Ids-Port; N9/N6/N15=0 |
| 12.12.2026 | T112.15 gemergt (#1101 @6b2ceff2): harness-Tür; N9 hub/harness=0 |
| 12.12.2026 | T112.16 gemergt (#1102 @8c68b6f8): devices presentation ohne fs; Service ≤400 |
| 12.12.2026 | T112.17 gemergt (#1103 @1cfc4e6b); T112.18 in Arbeit |
| 12.12.2026 | T112.18 gemergt (#1104 @380abea8); T112.19 in Arbeit |
| 12.12.2026 | T112.19 gemergt (#1105 @d827b2b5); T112.20 in Arbeit |
| 12.12.2026 | T112.20 gemergt (#1106 @38046175); T112.21 in Arbeit |
| 12.12.2026 | T112.21 gemergt (#1107 @80236992); T112.22 in Arbeit |
| 12.12.2026 | T112.22 gemergt (#1108 @6136a4fc); T112.23 in Arbeit |
| 12.12.2026 | T112.23 gemergt (#1109 @b704723b); T112.24 in Arbeit |
| 12.12.2026 | T112.24 gemergt (#1110 @bd016e08); T112.25 in Arbeit |
| 12.12.2026 | T112.25 gemergt (#1111 @cb2d4c21); T112.26 in Arbeit |
| 12.12.2026 | T112.26 gemergt (#1112 @ed493368); T112.27 in Arbeit |
| 12.12.2026 | T112.27 gemergt (#1113 @245353d4); T112.28 in Arbeit |
| 12.12.2026 | T112.28 gemergt (#1114 @e86f60e2); T112.29 in Arbeit |
| 12.12.2026 | T112.29 gemergt (#1115 @c069bdc8); T112.30 in Arbeit |
| 12.12.2026 | T112.30 gemergt (#1116 @26e7c658); T112.31 in Arbeit |
| 12.12.2026 | T112.31 gemergt (#1117 @87ee9783); T112.32 in Arbeit |
| 12.12.2026 | T112.32 gemergt (#1118 @cada9394); T112.33 in Arbeit |
| 12.12.2026 | T112.33 gemergt (#1119 @58be57de); T112.34 in Arbeit |
| 12.12.2026 | T112.34 gemergt (#1120 @df678337); T112.35 in Arbeit |
| 12.12.2026 | T112.35 gemergt (#1121 @ecc82259); T112.36 in Arbeit |
| 12.12.2026 | T112.36 gemergt (#1122 @7bd19c11); T112.37 in Arbeit |
| 12.12.2026 | T112.37 gemergt (#1123 @51360409); T112.38 in Arbeit |
| 12.12.2026 | T112.38 gemergt (#1124 @aa8b643d); T112.39 in Arbeit |
| 12.12.2026 | T112.39 gemergt (#1125 @52371a5f); T112.40 in Arbeit |
| 12.12.2026 | T112.40 gemergt (#1126 @2b0e3b36); T112.41 in Arbeit |
| 12.12.2026 | T112.41 gemergt (#1127 @f321d92e); T112.42 in Arbeit |
| 12.12.2026 | T112.42 gemergt (#1128 @c02c8da2); T112.43 in Arbeit |
| 12.12.2026 | T112.43 gemergt (#1129 @d5f7bb8d); T112.43a in Arbeit |
| 12.12.2026 | T112.43a gemergt (#1130 @c79b197a); T112.43c in Arbeit |
| 12.12.2026 | T112.43c gemergt (#1131 @991d0bcf); T112.43b Abnahme (N6/N15 identity=0 seit M3) |
| 12.12.2026 | T112.43b abgehakt (#1132 @521f194a); Hub-Feature-Welle T112.13–43c grün |
| 12.12.2026 | T112.44 Schnittplan sessions v2 + Graph-Skript; M4 freigegeben (Vertretung); nächster T112.45 |
| 12.12.2026 | T112.44 abgehakt (#1133 @6f7fd9d4); T112.45 Suite umbenannt (`p112-characterization-*`, 8 Tests) |
| 12.12.2026 | T112.45 abgehakt (#1134 @2eb56702); T112.46 SessionLaufzeit + SessionNotifications (K7/K8) |
| 12.12.2026 | T112.46 abgehakt (#1135 @8a5564c7); T112.47 Gruppe Q (SessionQueries/SessionMetrics) |
| 12.12.2026 | T112.47 abgehakt (#1136 @59d45b3a); T112.48 Gruppen F/A (artifacts/titles) |
| 12.12.2026 | T112.48 abgehakt (#1137 @69063c4a); T112.49 Gruppe W (workplace/main-sync/mirror) |
| 12.12.2026 | T112.49 abgehakt (#1138 @e9487b8a); T112.50 Gruppe L (start/archive/adapter-context) |
| 12.12.2026 | T112.50 abgehakt (#1139 @384c7b7e); T112.51 Gruppe S (steer/queue-flow) |
| 12.12.2026 | T112.51 abgehakt (#1140 @75d1f86e); T112.52 Gruppe H + Kette weg + api.ts |
| 12.12.2026 | T112.52 abgehakt (#1141 @847dbba9); T112.53 fabric domain |
| 12.12.2026 | T112.53 abgehakt (#1142 @83aed5a9); T112.54 fabric application |
| 12.12.2026 | T112.54 abgehakt (#1143 @74f55fe3); T112.55 fabric infrastructure |
| 12.12.2026 | T112.55 abgehakt (#1144 @f6673fd9); T112.56 forge |
| 12.12.2026 | T112.56 abgehakt (#1145 @9e15567d); T112.57 hostmetrics |
| 12.12.2026 | T112.57 abgehakt (#1146 @aa368f8b); T112.58 Backend-Abschluss |
| 12.12.2026 | T112.58 abgehakt (#1147 @490b8222); T112.60 Texte je Feature (R6) |
| 12.12.2026 | T112.60 abgehakt (#1148 @6d5d45a0); T112.61 How-to PWA-Schichten |
| 12.12.2026 | T112.61 abgehakt (#1149 @0be2a036); T112.62 status Pilot |
| 12.12.2026 | T112.62 abgehakt (#1150 @e34a63cd); T112.63 team Pilot |
| 12.12.2026 | T112.63 abgehakt (#1151 @a76135cd); T112.64 desktop Pilot |
| 12.12.2026 | T112.64 abgehakt (#1152 @67ba3660); wartet M5 → T112.65 |
| 13.12.2026 | M5 freigegeben (SiLenTTz); T112.65 vcs |
| 13.12.2026 | T112.65 abgehakt (#1156 @edafec5c0); Welle 1 → T112.66 overview |
| 13.12.2026 | T112.66 abgehakt (#1157 @87d0fa67f); Welle 1 → T112.67 composer |
| 13.12.2026 | T112.67 abgehakt (#1158 @f8bfbd95a); T112.68 abgehakt (#1159 @343bef7e6); Welle 1 → T112.69 vault |
| 13.12.2026 | T112.69 abgehakt (#1161 @7adaa2031); Welle 1 → T112.70 evaluation |
| 13.12.2026 | T112.70 abgehakt (#1162 @815b6d101); Welle 1 → T112.71 release-notes |
| 14.12.2026 | T112.71 abgehakt (#1164 @981daaff7); Welle 1 → T112.72 settings |
| 14.12.2026 | T112.72 abgehakt (#1165 @c6102f339); Welle 1 → T112.73 fleet |
| 14.12.2026 | T112.73 abgehakt (#1168 @ef38000b3); Welle 1 → T112.74 access |
| 14.12.2026 | T112.74 abgehakt (#1171 @9a4e4df5a); T112.75 abgehakt (#1172 @84473b8c5); Welle 1 → T112.76 clipboard |
| 14.12.2026 | T112.76 abgehakt (#1174 @64e12a859); T112.77 abgehakt (#1175 @33d412596); Welle 1 → T112.78 attachments |
| 14.12.2026 | T112.78 abgehakt (#1177 @7575df28e); Welle 1 → T112.79 code |
| 14.12.2026 | T112.79 abgehakt (#1179 @b321997b1); Welle 1 → T112.80 discovery |
| 14.12.2026 | T112.80 abgehakt (#1180 @68188e426); Welle 1 → T112.81 browser |
| 14.12.2026 | T112.81 abgehakt (#1184 @e90b2dcff); T112.82 abgehakt (#1183 @4fda41bcd); Welle 1 → T112.83 approvals |
| 14.12.2026 | Gesamtprüfung (SiLenTTz): T112.83 nachgehakt. 197 von 199 Metrik-Tags abgehakter Aufgaben grün; rot nur T112.11 (N11) und T112.58 (N6), weil ohne Scope getaggt, Hub-Anteil 0. Statische Checks und `vitest run` grün, Nightly 13.12. grün; `npm run gate` samt E2E nicht lokal gefahren. N6=5, N11=28, N12=22.987, N13=4.930, N14=5.161, N15=243, N16=5, N17 `no-circular`=1. Offen: #1190 (Konflikt), #1191 (`verify` rot: arch-ratchet, max-lines, architektur). Neu T112.118–T112.120 |
| 14.12.2026 | T112.84–T112.100 in Schichten gemergt (#1191, #1190, #1193–#1200, #1202–#1208); N14-Anteil jeder Zeile offen, weil die Texte noch in `shared/i18n` liegen |
| 14.12.2026 | T112.101 Schnittplan (#1209); T112.102a–f gemergt (#1210–#1215), Belege #1219 und #1222 |
| 14.12.2026 | Architektur-Review Stand 14.12. (#1217). T112.102g (#1218) und T112.120 (#1220) lagen gestapelt unter T112.103 (#1221); der Wächter merged #1221 (`6adc1f750`), die beiden anderen wurden geschlossen, ihre Commits sind in `main`. Beleg T112.120: #1224 |
| 14.12.2026 | Abend: Rest in Parallelsitzungen — T112.103 (`app/main.tsx` teilen), T112.104 mit T112.102g (Rest von `shared/`), N14-Texte je Feature, T112.116, T112.118/.119. `finish-gate tick` ist defekt (#1225): Belege bis zur Reparatur von Hand aus `origin/main` gesetzt |
| 15.12.2026 | Alle sieben Parallelsitzungen am 14.12. am Nutzungslimit abgebrochen, nichts davon gemergt; Zwischenstände als `@`-Commits auf ihren Zweigen gesichert (N19, #1225, T112.117, T112.103, T112.104, N14) und am 15.12. fortgesetzt. Importzyklus-Fix als #1234 offen; Draft #1223 (T112.116, zwei von drei Schritten) |
| 21.12.2026 | Nachprüfung Kai: Note 2 auf `55cd53e` (vier Mängel). Mangel 3 erledigt mit #1591 @653b8c2fc44652dba05a979b932efd109a8f8dce (Statusregel bei session, Nähte der PWA typgeprüft). T112.128 gemergt (#1567). Stufe F T112.129–.149 angelegt (Nutzerauftrag 21.12.2026) |

## 4. Aufgaben

Tags auf Aufgabenzeilen: `Metrik=<Nk>[:<feature>]` (Gate je Aufgabe fährt
`check:architektur -- --metric`), `Messung=<K…>` (Messlauf-Datei Pflicht),
`Deps=Mensch:<Mx>` (Sperre bis zur Freigabe), `Wer=` (sonst gilt M0).
Der Dark-Loop arbeitet die Zeilen der Reihe nach und hält an der ersten Zeile
mit offener Sperre; eine Sperre gilt damit für alle folgenden Zeilen (P105
T105.4). So warten Stufe A auf M1, Stufe B auf M3 (setzt M2 und P106
voraus) und die Wellen ab T112.65 auf M5. Von Hand gilt dieselbe
Reihenfolge, nur Stufe C darf ab M2 parallel zu Stufe B laufen.

### Menschliche Schritte

Keine Loop-Aufgaben. Ein Mensch erledigt sie, hakt sie hier ab und schreibt
`freigegeben:` mit Datum in die Zeile. Ein Mensch genügt (wie P106 3.5); er
darf an eine Agentensitzung übertragen, die Prüfung und Begründung im PR
festhält.

- [x] M0 — **Start.** freigegeben: 11.12.2026 (Auftrag Nutzer/SiLenTTz, Vertretung der Kai-Freigabe). Umsetzer: Agenten-Loop unter SiLenTTz. P112 ersetzt P101 T101.15, T101.17, T101.23–T101.26, T101.28, T101.31, T101.32 (T101.27 Backend = P106 erledigt). Stufe A darf starten (P106 ist fertig, Parallelität erledigt). Tracker: [#1081](https://github.com/securesight-ai/AncientVoid/issues/1081).
- [x] M1 — **Entscheidungen vor Stufe A.** freigegeben: 11.12.2026 (SiLenTTz). (a) In `application/` erlaubt: nur `node:path` und `node:url`; `node:crypto` über Ports `Ids`/`Hasher`; `node:util` nur als `import type`. (b) `shared/i18n`: nur `common.ts`; `dock.ts` → `app/`; Präfixe `windows`/`quick`/`app` → `app/`; `common` bleibt; `skillrec` und `tts` zum nutzenden Feature. (c) M1c — Kai: keine Kreuzfreigaben. Self-Merge nach grünem `verify` gilt für alles, auch Regeldateien, Baselines und ADRs. ACK zu #1080 (D3 + ADR-0146 Nachtrag) hiermit mit. Wartet: — (Stufe A läuft).
- [x] M2 — **Messlatte abgenommen.** freigegeben: 12.12.2026 (Vertretung SiLenTTz wie M0/M1). T112.1–T112.9 gemergt. `check:architektur -- --status` gegen Tabelle 1 (main @48e0b681):

  | ID | Tabelle 11.12. | Ist M2 | Abweichung |
  |---|---:|---:|---|
  | N1–N5 | 0/41/17/580/49 | alle 0 | P106 erledigt (Dateien weg) — besser als Tabelle |
  | N6 | 38 Hub, 8 PWA | 52 Hub, 5 PWA | Hub +14 (Regel `application-ohne-io` strenger als Textsuche); PWA −3 |
  | N7 | 5 | 5 | gleich (sessions-Kette) |
  | N8 | 5 | 2 | −3 (`app.ts`/`routes.ts`/`route-context` weg; Rest `modules`, `platform`) |
  | N9 | 14 | 16 | +2 (u. a. hostmetrics, voice-capture) |
  | N10 | 23 | 23 | gleich |
  | N11 | 26 Hub, 35 PWA | 25 Hub, 24 PWA | leicht gesunken |
  | N12–N14 | 28 731 / 5 883 / 5 143 | 28 935 / 5 933 / 5 161 | leichte Drift (+204 / +50 / +18) |
  | N15 | 455 | 532 | +77 (Hub 112, PWA 420; Ratchet hält Menge, Zählung strenger) |
  | N16 | 160 | 167 | +7 |
  | N17 | 0; 1 | 0; 1 | gleich |
  | N18 | Stand T112.1 | 600 Dateien, 4323 Tests, 13371 expects | Floor für Ratchet |

  Fehlende Features aus N6/N15 ohne eigene Aufgabenzeile: `desktop`, `identity`, `knowledge` → T112.43a–c. Tags an bestehenden Zeilen um N6/N15 ergänzt, wo Status sie nennt. Wartet: — (Stufe B nach M3, Stufe C darf).
- [x] M3 — **`shared/session` im Hub.** freigegeben: 12.12.2026 (Vertretung SiLenTTz). `platform/auth.ts` und `stream-tickets.ts` nach `apps/hub/src/shared/session/`; Port-Interface `SessionAuth` in `from-source.ts` (kein eigenes `session-auth.ts`); `token-hash` in shared (identity re-exportiert); Kiosk-Pfade in Auth lokal (kein `shared→platform`). P106 final grün. Wartet: — (T112.10 darf).
- [x] M4 — **Schnittplan sessions v2 freigegeben** (T112.44). freigegeben: 12.12.2026 (Vertretung SiLenTTz wie M0/M1). Abschnitt `docs/core-umzug-schnittplaene.md` § sessions v2; Skript `scripts/sessions-gruppen-graph.mjs` + Test. Wartet: T112.52.
- [x] M5 — **Frontend-Muster.** freigegeben: 13.12.2026 (SiLenTTz). How-to [#1149](https://github.com/securesight-ai/AncientVoid/pull/1149), Piloten status [#1150](https://github.com/securesight-ai/AncientVoid/pull/1150), team [#1151](https://github.com/securesight-ai/AncientVoid/pull/1151), desktop [#1152](https://github.com/securesight-ai/AncientVoid/pull/1152) gegen §3.9 gelesen. T112.65 erledigt (#1156). Wartet: — (Welle 1 läuft).
**Vertretung 14.12.2026:** SiLenTTz hat der umsetzenden Agentensitzung alle für
den Abschluss nötigen Freigaben erteilt (M6, M7, Merge nach grünem `verify`).
M6 und M7 werden erst abgehakt, wenn ihr Gegenstand vorliegt (Schnittplan bzw.
Lösch-PR); Prüfung und Begründung stehen dann im PR.

- [x] M6 — **Schnittplan PWA-`session` freigegeben** (T112.101). freigegeben: 14.12.2026 (SiLenTTz, pauschale Freigabe; Plan nicht einzeln gelesen). Wartet: —.
- [x] M7 — **Baselines löschen.** Ein Mensch gibt den PR aus T112.110 frei (Regeldateien). Wartet: T112.111. Erledigt 15.12. (pauschal freigegeben, Epic 14.12.): #1254.

### Stufe A — Messlatte und Riegel (nach M0 und M1, parallel zu P106)

- [x] **T112.1** `scripts/check-architektur.mjs` nach 3.2 mit allen Modi, Fixture-Test je Messgröße und je Modus, npm-Skript `check:architektur`, Aufruf in `ci.yml` (`verify`) und `gate`. Ausgangswerte im PR-Text gegen Tabelle 1. · Deps=Mensch:M1 → AC-P112-1 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1083 @b137db2fff5c84cc49e40a3a40d5dbd09a9c8ca7
- [x] **T112.2** Sperrklinken je Eintrag. Erstens: `check-arch-ratchet.mjs` vergleicht die Menge der Einträge (`from`, `to`, `rule`) mit der Merge-Basis, nicht nur die Anzahl. Zweitens: `eslint-suppressions.json` darf je Datei und Regel nicht steigen. Drittens: `check-max-lines.mjs` verlangt, dass jeder Ausnahmewert dem Ist-Wert gleicht; ein veralteter Eintrag (Datei kleiner, unter der Grenze oder weg) ist rot. Tests: Tausch eines Verstoßes gegen einen neuen ist rot; ein veralteter max-lines-Wert ist rot. Die veralteten Werte von heute (z. B. `legacy.ts` 952 und `packages/core/…/skills.ts` 659, beide Dateien gelöscht) zieht der PR auf den Ist-Wert. · Deps=Mensch:M1 → AC-P112-2 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1086 @aa3ec96ea8992d7b71bd85fbf28d36ddf91aee3e
- [x] **T112.3** Regel `application-ohne-io` nach 3.3 für Hub und PWA, Startbaseline aus T112.1, Fixtures rot-dann-grün, Name in `P101_BOUNDARY_RULE_NAMES`. · Deps=Mensch:M1 → AC-P112-3 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1087 @44034fa968c9da74fa2d808b31227174063089e9
- [x] **T112.4** Regel `keine-vererbung` (ESLint `no-restricted-syntax` auf `ClassDeclaration` und `ClassExpression` mit `superClass`, außer Namen auf `Error`) für `features/*/{domain,application}` in Hub und PWA. Startbaseline: die fünf sessions-Klassen als ESLint-Unterdrückung. Fixtures rot-dann-grün. · Deps=Mensch:M1 → AC-P112-3 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1088 @9e20058d202dd0820fdbc1807cc8163b5cf00f0a
- [x] **T112.5** Regel `zielstruktur` (N8) in `check:architektur` und `import-nur-literal` in ESLint. Neue Dateien, die aus `platform/`, `modules/` oder `route-context.ts` importieren, sind rot. · Deps=Mensch:M1 → AC-P112-3 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1089 @fcec8db8044f87954d77a76ca70a8b92c01c9526
- [x] **T112.6** `check:di` um D4b erweitern (N10, TypeScript-Compiler-API): Jedes Feld des Deps-Typs von `create<F>Feature` wird im Feature gelesen; Ausgabe als JSON für `check:architektur`. Startbaseline aus dem ersten Lauf. · Deps=Mensch:M1 → AC-P112-3 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1090 @2172af86857289642b3c43eafa2e97b0f5f7bfad
- [x] **T112.7** Konfliktschutz: In `apps/pwa/src/app/*.tsx` (Hub-`app.ts`/`routes.ts`/`route-context.ts`/`legacy.ts` sind mit T106.67/#1080 weg) stehen Importlisten mit einem Namen je Zeile; `check:architektur` meldet Zeilen mit mehr als drei Namen in diesen Dateien. Reine Formatänderung. → AC-P112-1 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1091 @9b9e04a8b3b3f0c13bb5ca7160758a6585ed48bc
- [x] **T112.8** Dark-Loop: `Metrik=` auf einer Aufgabenzeile lässt das Gate je Aufgabe `check:architektur -- --metric` fahren, `Messung=` verlangt eine Messlauf-Datei mit Datum der Aufgabe. Die Wächter-Liste nennt `check-architektur.mjs`, die Fixtures und `epics/EPIC-P112-*`. Fake-Agent-Test: Ein unvollständiger Schritt wird nicht abgehakt. · Deps=Mensch:M1 → AC-P112-1 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1092 @d988e7899a31133dbec7c2c6af6605c73e64252b
- [x] **T112.9** `AGENTS.md` („Wohin neuer Code gehört“ nennt noch `packages/core/src/modules`), `docs/architecture.md` und die Skills `architecture-best-practices` und `write-tests` zeigen auf die Zielstruktur 3.4 und auf dieses Epic, falls P106 das nicht schon erledigt hat. → AC-P112-8 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1093 @48e0b6814883065a6f6460467c83c47602674049

### Stufe B — Backend (nach P106 und M2)

Ein PR je Zeile, ein Feature je PR. Verschwindet in einem Feature I/O
(R2), verschwinden im selben PR auch seine Größen-Ausnahmen; fehlt die Tür
(N9), legt derselbe PR sie nach R1 an.

- [x] **T112.10** `apps/hub/src/platform/` auflösen, je Datei: Beleg: https://github.com/securesight-ai/AncientVoid/pull/1097 @a5cb3c71cedc42e5d2bec6a172eaccbf97955b6d
  - `adapter-registry`, `config-base`, `resolve-module`, `policy` → `composition/`
  - `config-access-paths` → `features/identity/`
  - `http-json` → `features/fleet/infrastructure/`
  - `project-target` → Eigentümer `workspace`; `entire`, `factory`, `git-graph`, `prompts`, `sessions` und `vcs` bekommen einen Port
  - `settings-store` → das Feature, das die Migration der Tabelle `config` besitzt (`git grep -n "CREATE TABLE.*config" apps/hub/src`)
  - `kiosk-access` → löschen, wenn `git grep -n kiosk-access` im ganzen Repo nichts findet
  - `auth`, `stream-tickets` → `shared/session` per M3
  · Metrik=N8 · Deps=Mensch:M3 → AC-P112-4

- [x] **T112.11** `apps/hub/src/modules/session-diff.ts` (441 Z.): Eigentümer `sessions`, aufgeteilt auf Dateien unter 400 Zeilen; `code` und `reviews` bekommen einen Port `SessionDiff` über ihre Registrierung; Tests nach `apps/hub/test/features/sessions/`. · Metrik=N8 · Metrik=N11 → AC-P112-4 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1098 @85d3e976f88acc18b06497342f54c5028a881767
- [x] **T112.12** `apps/hub/src/app.ts` (7-Zeilen-Einstieg seit P106 T106.67; `createHubApp` liegt in `composition/app.ts`) fällt weg: Importe in Tests, Skripten, `companion` und `index.ts` zeigen auf `composition/app.ts` oder die Tür; die D3-Ausnahme für `app.ts` in `.dependency-cruiser.cjs` (`composition-nur-aus-main`) wird auf `index.ts` (Paket-Tür) gelegt; ADR-0146 Nachtrag. `routes.ts` ist bereits weg. · Metrik=N8 → 2 (Hub: `modules`, `platform`) → AC-P112-4 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1080 @fd736bffa914c7e0047560051379f3e86d59e954

**I/O nur in infrastructure, Türen, Größe** (Stand 11.12.; Zahlen sind Dateien):

- [x] **T112.13** `factory`: Tür (`index.ts`, `composition/factory.ts`), 1 presentation-Datei mit I/O. · Metrik=N9:hub/factory · Metrik=N15:hub/factory · Metrik=N16:hub/factory → AC-P112-4 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1099 @f663620e240ea21455ec6b7101cce0c11af91235
- [x] **T112.14** `voice-capture`: Tür (`index.ts`, `composition/voice-capture.ts`); 1 application mit I/O. · Metrik=N9:hub/voice-capture · Metrik=N6:hub/voice-capture · Metrik=N15:hub/voice-capture → AC-P112-4 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1100 @310905638009515a1d0709d1c68f89369041a52e
- [x] **T112.15** `harness`: Tür (`index.ts` mit `createHarnessFeature`). · Metrik=N9:hub/harness → AC-P112-4 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1101 @6b2ceff2bcd6ae6dbb2c5fe51221d90e1fb02568
- [x] **T112.16** `devices`: 1 presentation-Datei mit I/O; `device-service.ts` 977 Z. · Metrik=N15:hub/devices · Metrik=N16:hub/devices · Metrik=N11:hub/devices → AC-P112-4 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1102 @8c68b6f8365165129d06759999f28af764790ba1
- [x] **T112.17** `browser`: 1 presentation-Datei mit I/O; `browser-service.ts` 541 Z. · Metrik=N15:hub/browser · Metrik=N16:hub/browser · Metrik=N11:hub/browser → AC-P112-4 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1103 @1cfc4e6b99aa02722d4957bfd636725a1e2045ea
- [x] **T112.18** `approvals`: 2 application mit I/O; 1 presentation (`permission-bridge.ts`). · Metrik=N6:hub/approvals · Metrik=N15:hub/approvals · Metrik=N16:hub/approvals → AC-P112-4 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1104 @380abea88489f5c06984293e4db940ba01091baa
- [x] **T112.19** `connections`: 1 presentation-Datei mit I/O. · Metrik=N15:hub/connections · Metrik=N16:hub/connections → AC-P112-4 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1105 @d827b2b586f855f5304263612b931cde955e1963
- [x] **T112.20** `graph`: 1 presentation-Datei mit I/O. · Metrik=N15:hub/graph · Metrik=N16:hub/graph → AC-P112-4 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1106 @38046175a64342208bc0215dc7c44b1e2b82bba8
- [x] **T112.21** `workspace`: 7 application-Dateien mit I/O, 1 mit `fetch`, 1 presentation. · Metrik=N6:hub/workspace · Metrik=N15:hub/workspace · Metrik=N16:hub/workspace → AC-P112-4 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1107 @80236992173f88ed6247be300f4e63888c8a5fdf
- [x] **T112.22** `automations`: Tür; 4 application, 1 presentation. · Metrik=N9:hub/automations · Metrik=N6:hub/automations · Metrik=N15:hub/automations · Metrik=N16:hub/automations → AC-P112-4 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1108 @6136a4fc19b10723acfbc860874bba4cca26c885
- [x] **T112.23** `search`: Tür; 3 application, 2 presentation; `session-text-index.ts` 945, `search.ts` 486 Z. · Metrik=N9:hub/search · Metrik=N6:hub/search · Metrik=N15:hub/search · Metrik=N16:hub/search · Metrik=N11:hub/search → AC-P112-4 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1109 @b704723b1e2ddcd243ecddfe117aec14a2fd156e
- [x] **T112.24** `dark-factory`: Tür; 3 application. · Metrik=N9:hub/dark-factory · Metrik=N6:hub/dark-factory · Metrik=N15:hub/dark-factory → AC-P112-4 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1110 @bd016e084b330bfa4f2e1afc7d985d34d55c3899

- [x] **T112.25** `media`: Tür; 2 application, 2 presentation; `jobs.ts` 714 Z. · Metrik=N9:hub/media · Metrik=N6:hub/media · Metrik=N15:hub/media · Metrik=N16:hub/media · Metrik=N11:hub/media → AC-P112-4 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1111 @cb2d4c21bb841588ef661df9f564f664443be278
- [x] **T112.26** `team`: Tür; 2 application, 1 presentation. · Metrik=N9:hub/team · Metrik=N6:hub/team · Metrik=N15:hub/team · Metrik=N16:hub/team → AC-P112-4 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1112 @ed493368608187e8f9d060f0490f2107c4d92707
- [x] **T112.27** `player`: 2 application. · Metrik=N6:hub/player · Metrik=N15:hub/player → AC-P112-4 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1113 @245353d4761ae9d474164c62c15c5b3b25ce18b4
- [x] **T112.28** `scan`: Tür; 2 mit `fetch`; `service.ts` 511 Z. · Metrik=N9:hub/scan · Metrik=N6:hub/scan · Metrik=N15:hub/scan · Metrik=N11:hub/scan → AC-P112-4 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1114 @e86f60e22a55d22fe760ad825e7f01a65f080e23
- [x] **T112.29** `code`: 1 application, 1 presentation; `explorer.ts` 583, `code.routes.ts` 422 Z. · Metrik=N6:hub/code · Metrik=N15:hub/code · Metrik=N16:hub/code · Metrik=N11:hub/code → AC-P112-4 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1115 @c069bdc89063e4a313d73b1e32d00b5bf17883cf
- [x] **T112.30** `reviews`: 1 application, 1 presentation. · Metrik=N6:hub/reviews · Metrik=N15:hub/reviews · Metrik=N16:hub/reviews → AC-P112-4 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1116 @26e7c658c0bd4411c2c74029914791346aec02dc
- [x] **T112.31** `prompts`: Tür; 5 presentation; `enhance.ts` 562 Z. · Metrik=N9:hub/prompts · Metrik=N15:hub/prompts · Metrik=N16:hub/prompts · Metrik=N11:hub/prompts → AC-P112-4 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1117 @87ee9783897d262ff66fc5850e05566458c72282
- [x] **T112.32** `terminal`: Tür; 5 presentation. · Metrik=N9:hub/terminal · Metrik=N15:hub/terminal · Metrik=N16:hub/terminal → AC-P112-4 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1118 @cada9394f76236b23760b3c47d0d1a6901868e47
- [x] **T112.33** `attachments`: 3 presentation. · Metrik=N15:hub/attachments · Metrik=N16:hub/attachments → AC-P112-4 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1119 @58be57debd0c0ef0790f702c586fb1b008ec2faa
- [x] **T112.34** `voice`: Tür; 3 presentation. · Metrik=N9:hub/voice · Metrik=N15:hub/voice · Metrik=N16:hub/voice → AC-P112-4 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1120 @df678337ede889532cdf6e3e1fce0eb8f52c23c2
- [x] **T112.35** `runs`: 2 presentation. · Metrik=N15:hub/runs · Metrik=N16:hub/runs → AC-P112-4 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1121 @ecc82259f801b3e028be178e8568241d32ee99aa
- [x] **T112.36** `system`: Tür; 2 presentation. · Metrik=N9:hub/system · Metrik=N15:hub/system · Metrik=N16:hub/system → AC-P112-4 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1122 @7bd19c11622e386b034fe368f849758d5f32c436
- [x] **T112.37** `aimetrics`: 1 mit `fetch`; `sampler.ts` 451 Z. · Metrik=N6:hub/aimetrics · Metrik=N11:hub/aimetrics → AC-P112-4 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1123 @51360409a702a03b4d6a953e58fa1da659814e6e
- [x] **T112.38** `inference`: 1 mit `fetch`; `pforte.ts` 432 Z. · Metrik=N6:hub/inference · Metrik=N11:hub/inference → AC-P112-4 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1124 @aa8b643d944201b157f6107ed29915a7adb2fbc5
- [x] **T112.39** `discovery`: 1 application; `sources.ts` 498 Z. · Metrik=N6:hub/discovery · Metrik=N15:hub/discovery · Metrik=N11:hub/discovery → AC-P112-4 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1125 @52371a5f3c8e7bd4e454a1ec3fd9f70284344c55
- [x] **T112.40** `access`: 1 application; 1 presentation (nur ESLint: `broker-link.ts`). · Metrik=N6:hub/access · Metrik=N15:hub/access · Metrik=N16:hub/access → AC-P112-4 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1126 @2b0e3b36319dc9efb3766303abf01229e6d43818
- [x] **T112.41** `swarm`: Tür; 1 application. · Metrik=N9:hub/swarm · Metrik=N6:hub/swarm · Metrik=N15:hub/swarm → AC-P112-4 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1127 @f321d92e0d68157e8c937c10b22c888ed2241fac
- [x] **T112.42** `entire`: 1 application. · Metrik=N6:hub/entire · Metrik=N15:hub/entire → AC-P112-4 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1128 @c02c8da2c9e9730c1a535ec13ebfdcd9db605009
- [x] **T112.43** `diagnostics`: 1 application (`run.ts`). · Metrik=N6:hub/diagnostics · Metrik=N15:hub/diagnostics → AC-P112-4 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1129 @d5f7bb8dfe82d9cc84752aa0ecb446de8b82d81e
- [x] **T112.43a** `desktop`: 1 application mit I/O; N15-Verstoß. · Metrik=N6:hub/desktop · Metrik=N15:hub/desktop → AC-P112-4 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1130 @c79b197ac2a0e61889fcb8e192b2edffbf248fad
- [x] **T112.43b** `identity`: 1 application mit I/O (`token-hash.ts`); N15-Verstoß. · Metrik=N6:hub/identity · Metrik=N15:hub/identity → AC-P112-4 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1132 @521f194ae8b3f1cae9a4d8f8f2981476c86dfc77 — Ist: `token-hash.ts` re-exportiert nur `shared/session` (M3); N6/N15 hub/identity=0
- [x] **T112.43c** `knowledge`: 1 application mit I/O; N15-Verstoß. · Metrik=N6:hub/knowledge · Metrik=N15:hub/knowledge → AC-P112-4 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1131 @991d0bcf90e031f57e26014bbcfe12dffb3900f6

**sessions** (3.6). I/O hinter Ports in `infrastructure/`; N6/N7/N11 hub/sessions
mit T112.52 auf 0.

- [x] **T112.44** Schnittplan sessions v2 nach 3.6 als neuer Abschnitt in `docs/core-umzug-schnittplaene.md`: jede Methode mit Zielgruppe, Aufrufgraph zwischen den Gruppen (Skript `scripts/sessions-gruppen-graph.mjs` mit Test), je Zyklus die Lösung, Coverage von `features/sessions/application` als Ausgangswert. → AC-P112-5 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1133 @6f7fd9d444a8663957a12a2274bff8bb7a4e5273
- [x] **T112.45** Charakterisierungstests für die Lücken aus P101 T101.17: Steuer-Serialisierung (`steerQueue`, `inFlightInputs`, Timeout), Stop gegen Native-Binding, `recoverAll` mit überlebendem Worker, Warteschlange, Freigabe-Fluss. Nur neue Tests, grün vor jeder Umbau-Aufgabe. · Deps=Mensch:M4 → AC-P112-5 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1134 @2eb56702e120d7f1f7d82db7223a8e7117895e25
- [x] **T112.46** sessions Gruppe E und `SessionLaufzeit`. · Messung=K7,K8 → AC-P112-5 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1135 @8a5564c731dac8914b192faee379fbc9abb5e3b9
- [x] **T112.47** sessions Gruppe Q. · Messung=K7,K8 → AC-P112-5 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1136 @59d45b3a0359dda371ee299e257efe22616fdf4a
- [x] **T112.48** sessions Gruppen F und A. · Messung=K1,K7,K8 → AC-P112-5 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1137 @69063c4ad04dfecbdb74bdba074fab6066b11f6f
- [x] **T112.49** sessions Gruppe W. · Messung=K7,K8 → AC-P112-5 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1138 @e9487b8a7e2eb36b1b095f97dd9c86cd35c35ce4
- [x] **T112.50** sessions Gruppe L und `infrastructure/adapter-context.ts`. · Messung=K7,K8 → AC-P112-5 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1139 @384c7b7e24e3ae359f7ac676498b873ee3657bff
- [x] **T112.51** sessions Gruppe S. · Messung=K2,K7,K8 → AC-P112-5 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1140 @75d1f86e491bb4e317f391e0e7fd2937142d0f3e
- [x] **T112.52** sessions Gruppe H; Fassade als Objekt in `application/api.ts`; die sechs Kettendateien sind gelöscht; keine sessions-Datei über 400 Zeilen (auch `presentation/routes.ts`, 523 Z.). · Metrik=N7 · Metrik=N6:hub/sessions · Metrik=N11:hub/sessions · Messung=K1,K2,K7,K8 → AC-P112-5 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1141 @847dbba97ba14a5dd0881e4c6ea47489a71c902c

**fabric, Rest und Abschluss:**

- [x] **T112.53** `fabric` domain unter die Grenze: `plan-patch-validator.ts` 609, `project-runtime.ts` 431 Z. → AC-P112-4 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1142 @83aed5a9a698e7b48cde6577976eb3170f3cad4f
- [x] **T112.54** `fabric` application unter die Grenze: `entire-adapter.ts` 745, `harness-hooks.ts` 545, `integration-controller.ts` 413 Z. → AC-P112-4 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1143 @74f55fe33840d846e421684b5964558b144b2e38
- [x] **T112.55** `fabric` infrastructure unter die Grenze: `isolation-spike.ts` 448, `fingerprint-registry.ts` 438, `harness-emission-fs.ts` 436 Z.; danach hat fabric keine Größen-Ausnahme mehr. · Metrik=N11:hub/fabric → AC-P112-4 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1144 @f6673fd9ea7314b8f518f22390e5a87aea613ff6
- [x] **T112.56** `forge`: 1 presentation (nur ESLint: `forge-service.ts`). · Metrik=N16:hub/forge → AC-P112-4 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1145 @9e15567dea99b20af8cebca9e8870269fadca38f
- [x] **T112.57** `hostmetrics`: 2 presentation (nur ESLint: `probes.ts`). · Metrik=N16:hub/hostmetrics → AC-P112-4 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1146 @aa368f8bac6121a43a354d7d54a957944d33956a
- [x] **T112.58** Backend-Abschluss: `check:architektur -- --status` zeigt für den Hub N2–N11 und den Hub-Anteil von N15 und N16 am Ziel. · Metrik=N6 · Metrik=N7 · Metrik=N8 · Metrik=N9 · Metrik=N10 → AC-P112-4 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1147 @490b822227c78f6cff291c16761065625f51b15b

### Stufe C — Frontend (nach M2; darf parallel zu Stufe B laufen)

Ein PR je Zeile nach R4. Jede Feature-Zeile trägt N12, N14, N15 und N16 für
ihr Feature; N11, wo eine Größen-Ausnahme besteht. Die Texte des Features
wandern im selben PR (R6).

- [x] **T112.60** Texte je Feature nach R6: Generator, `check:i18n` auf das neue Muster, Baseline von `check:i18n` angepasst. Die Texte eines Features wandern erst in seiner Umzugsaufgabe. · Deps=Mensch:M2 → AC-P112-6 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1148 @6d5d45a08a609fbe0b676da41e07e196763d9d5d
- [x] **T112.61** How-to `docs/howto-pwa-feature-in-schichten.md` mit R4 und R5, gebaut an den Piloten; Verweis aus `docs/howto-feature-anlegen.md`. → AC-P112-6 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1149 @0be2a03638ec2217424d145c8f85be7d966ff0fd

**Piloten und Wellen** (Reihenfolge 3.7):

- [x] **T112.62** `status` (Pilot) · Metrik=N12:pwa/status · Metrik=N14:pwa/status · Metrik=N15:pwa/status · Metrik=N16:pwa/status → AC-P112-6 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1150 @e34a63cd3e1a13860e09c51c386a6526d6dddb19
- [x] **T112.63** `team` (Pilot) · Metrik=N12:pwa/team · Metrik=N14:pwa/team · Metrik=N15:pwa/team · Metrik=N16:pwa/team → AC-P112-6 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1151 @a76135cded9de25745662103ceda697327059a82
- [x] **T112.64** `desktop` (Pilot) · Metrik=N12:pwa/desktop · Metrik=N14:pwa/desktop · Metrik=N15:pwa/desktop · Metrik=N16:pwa/desktop → AC-P112-6 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1152 @67ba3660823400365cf8e6ecedc64a36bca47ecf
- [x] **T112.65** `vcs` · Metrik=N12:pwa/vcs · Metrik=N14:pwa/vcs · Metrik=N15:pwa/vcs · Metrik=N16:pwa/vcs · Deps=Mensch:M5 → AC-P112-6 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1156 @edafec5c0d0e35ba49bce8b4bffee2b53458eedd
- [x] **T112.66** `overview` (Rest: 8 lose Dateien) · Metrik=N12:pwa/overview · Metrik=N14:pwa/overview · Metrik=N15:pwa/overview · Metrik=N16:pwa/overview → AC-P112-6 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1157 @87d0fa67f4055a580685394e5d8aaf5297e338a6
- [x] **T112.67** `composer` (Rest: 7 lose Dateien) · Metrik=N12:pwa/composer · Metrik=N14:pwa/composer · Metrik=N15:pwa/composer · Metrik=N16:pwa/composer → AC-P112-6 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1158 @f8bfbd95aab4f8077590eb0560e0a754b4b03489
- [x] **T112.68** `fabric` · Metrik=N12:pwa/fabric · Metrik=N14:pwa/fabric · Metrik=N15:pwa/fabric · Metrik=N16:pwa/fabric → AC-P112-6 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1159 @343bef7e62641160f5972ada4061227e90dcacc9
- [x] **T112.69** `vault` (`frame.ts` in eine Schicht) · Metrik=N12:pwa/vault · Metrik=N14:pwa/vault · Metrik=N15:pwa/vault · Metrik=N16:pwa/vault → AC-P112-6 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1161 @7adaa20314e40905c132ffbb0d512f0759168725
- [x] **T112.70** `evaluation` · Metrik=N12:pwa/evaluation · Metrik=N14:pwa/evaluation · Metrik=N15:pwa/evaluation · Metrik=N16:pwa/evaluation → AC-P112-6 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1162 @815b6d10144da6401c572c72003106340a6a7f34
- [x] **T112.71** `release-notes` · Metrik=N12:pwa/release-notes · Metrik=N14:pwa/release-notes · Metrik=N15:pwa/release-notes · Metrik=N16:pwa/release-notes → AC-P112-6 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1164 @981daaff7fb2b7fb5ef112dfd82f9ccf5a966b5a
- [x] **T112.72** `settings` (Rest: 5 lose Dateien) · Metrik=N12:pwa/settings · Metrik=N14:pwa/settings · Metrik=N15:pwa/settings · Metrik=N16:pwa/settings → AC-P112-6 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1165 @c6102f3392d6bf0d563843152207f718a3847e52
- [x] **T112.73** `fleet` · Metrik=N12:pwa/fleet · Metrik=N14:pwa/fleet · Metrik=N15:pwa/fleet · Metrik=N16:pwa/fleet → AC-P112-6 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1168 @ef38000b3d0218d02f74c8c30b17359682aace19
- [x] **T112.74** `access` · Metrik=N12:pwa/access · Metrik=N14:pwa/access · Metrik=N15:pwa/access · Metrik=N16:pwa/access → AC-P112-6 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1171 @9a4e4df5acbdb3ddbb3ef264caa3d67a96019269
- [x] **T112.75** `pentest` · Metrik=N12:pwa/pentest · Metrik=N14:pwa/pentest · Metrik=N15:pwa/pentest · Metrik=N16:pwa/pentest → AC-P112-6 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1172 @84473b8c5360dd685c4d6648698b2714c168cc8e
- [x] **T112.76** `clipboard` · Metrik=N12:pwa/clipboard · Metrik=N14:pwa/clipboard · Metrik=N15:pwa/clipboard · Metrik=N16:pwa/clipboard → AC-P112-6 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1174 @64e12a859f8dbe99a02c042055b4b6970bc2830e
- [x] **T112.77** `nyx` · Metrik=N12:pwa/nyx · Metrik=N14:pwa/nyx · Metrik=N15:pwa/nyx · Metrik=N16:pwa/nyx → AC-P112-6 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1175 @33d4125965143d727beb1ebabdbf450a43839140
- [x] **T112.78** `attachments` · Metrik=N12:pwa/attachments · Metrik=N14:pwa/attachments · Metrik=N15:pwa/attachments · Metrik=N16:pwa/attachments → AC-P112-6 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1177 @7575df28e80de8a0c58cbe3ea92ac915323540b8
- [x] **T112.79** `code` · Metrik=N12:pwa/code · Metrik=N14:pwa/code · Metrik=N15:pwa/code · Metrik=N16:pwa/code → AC-P112-6 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1179 @b321997b1a44efdac51893fea83521c51d5c7d3d
- [x] **T112.80** `discovery` · Metrik=N12:pwa/discovery · Metrik=N14:pwa/discovery · Metrik=N15:pwa/discovery · Metrik=N16:pwa/discovery → AC-P112-6 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1180 @68188e426c6494e3e0410e36178849e061604d66
- [x] **T112.81** `browser` · Metrik=N12:pwa/browser · Metrik=N14:pwa/browser · Metrik=N15:pwa/browser · Metrik=N16:pwa/browser → AC-P112-6 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1184 @e90b2dcffc87a5dadffdaec4d975c01a82c78527
- [x] **T112.82** `forge` · Metrik=N12:pwa/forge · Metrik=N14:pwa/forge · Metrik=N15:pwa/forge · Metrik=N16:pwa/forge → AC-P112-6 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1183 @4fda41bcdc1c83b445630a548ec45f2857b185b4
- [x] **T112.83** `approvals` · Metrik=N12:pwa/approvals · Metrik=N14:pwa/approvals · Metrik=N15:pwa/approvals · Metrik=N16:pwa/approvals → AC-P112-6 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1189 @4f3927b7e1aaf457bc9d09c18656a342a4ce8ea4
**Stand 14.12.2026 zu T112.84–.100:** Der Umzug in Schichten ist je Feature gemergt, die Aufgaben
bleiben trotzdem offen: `Metrik=N14:pwa/<f>` ist nicht erfüllt, weil die Texte noch in
`apps/pwa/src/shared/i18n/` liegen. `check:architektur --metric N14 --scope pwa/<f>` meldet dabei
fälschlich 0, weil die Messung `shared/i18n/` keinem Feature zuordnet. Abgehakt wird erst, wenn N14
insgesamt 0 ist oder die Messung je Schlüsselpräfix zuordnet.
Dieselbe Lücke haben die früher abgehakten Feature-Aufgaben (bis T112.83): sie bleiben abgehakt,
ihr N14-Anteil wird mit T112.104 nachgeholt.

- [x] **T112.84** `commands` · Metrik=N12:pwa/commands · Metrik=N14:pwa/commands · Metrik=N15:pwa/commands · Metrik=N16:pwa/commands → AC-P112-6 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1191 @c90576327c4c64a8a8e1747f50444664b1b913b8
- [x] **T112.85** `swarm` · Metrik=N12:pwa/swarm · Metrik=N14:pwa/swarm · Metrik=N15:pwa/swarm · Metrik=N16:pwa/swarm → AC-P112-6 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1190 @3e0037f73cb68e826544bd951266e55f099ad7a9
- [x] **T112.86** `devices` · Metrik=N12:pwa/devices · Metrik=N14:pwa/devices · Metrik=N15:pwa/devices · Metrik=N16:pwa/devices → AC-P112-6 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1193 @3e0037f73cb68e826544bd951266e55f099ad7a9
- [x] **T112.87** `notifications` · Metrik=N12:pwa/notifications · Metrik=N14:pwa/notifications · Metrik=N15:pwa/notifications · Metrik=N16:pwa/notifications → AC-P112-6 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1194 @7141dab0aadc6cc138e7983bbecc93a2da38e4b9
- [x] **T112.88** `knowledge` · Metrik=N12:pwa/knowledge · Metrik=N14:pwa/knowledge · Metrik=N15:pwa/knowledge · Metrik=N16:pwa/knowledge → AC-P112-6 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1195 @7141dab0aadc6cc138e7983bbecc93a2da38e4b9
- [x] **T112.89** `search` · Metrik=N12:pwa/search · Metrik=N14:pwa/search · Metrik=N15:pwa/search · Metrik=N16:pwa/search → AC-P112-6 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1196 @32a6e8d1c6d6573fa727b2162a290730c49e8658
- [x] **T112.90** `automations` · Metrik=N12:pwa/automations · Metrik=N14:pwa/automations · Metrik=N15:pwa/automations · Metrik=N16:pwa/automations → AC-P112-6 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1197 @26784c19a8bb3af1a07601114f303242438d9e40
- [x] **T112.91** `media` · Metrik=N12:pwa/media · Metrik=N14:pwa/media · Metrik=N15:pwa/media · Metrik=N16:pwa/media → AC-P112-6 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1198 @3bf0650b46b34f5696f0de80783bbfc3792b4dff
- [x] **T112.92** `new-session` · Metrik=N12:pwa/new-session · Metrik=N14:pwa/new-session · Metrik=N15:pwa/new-session · Metrik=N16:pwa/new-session → AC-P112-6 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1199 @13a4277e52c9073ccde4fba86340a5255e56b108
- [x] **T112.93** `mockups` (`MockupsPage.tsx` 788 Z.) · Metrik=N12:pwa/mockups · Metrik=N14:pwa/mockups · Metrik=N15:pwa/mockups · Metrik=N16:pwa/mockups · Metrik=N11:pwa/mockups → AC-P112-6 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1200 @13a4277e52c9073ccde4fba86340a5255e56b108
- [x] **T112.94** `git-graph` · Metrik=N12:pwa/git-graph · Metrik=N14:pwa/git-graph · Metrik=N15:pwa/git-graph · Metrik=N16:pwa/git-graph → AC-P112-6 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1202 @b2ce112d924a927fc76237e02818673c3a38725c
- [x] **T112.95** `stt` · Metrik=N12:pwa/stt · Metrik=N14:pwa/stt · Metrik=N15:pwa/stt · Metrik=N16:pwa/stt → AC-P112-6 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1203 @030f399a0658c40fa8fc58d99b7e060896a7832f
- [x] **T112.96** `terminal` · Metrik=N12:pwa/terminal · Metrik=N14:pwa/terminal · Metrik=N15:pwa/terminal · Metrik=N16:pwa/terminal → AC-P112-6 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1204 @bc49fce63f1be3da4a138475604d174f9bdcba54
- [x] **T112.97** `loops` · Metrik=N12:pwa/loops · Metrik=N14:pwa/loops · Metrik=N15:pwa/loops · Metrik=N16:pwa/loops → AC-P112-6 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1205 @72af50bb45262dc90fee3a330fab6d3e88f1e7ab
- [x] **T112.98** `graph` (`GraphPane.tsx` 1.011 Z.) · Metrik=N12:pwa/graph · Metrik=N14:pwa/graph · Metrik=N15:pwa/graph · Metrik=N16:pwa/graph · Metrik=N11:pwa/graph → AC-P112-6 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1206 @d28e795fd104c023019d7b26ca6aa7d70caa50f7
- [x] **T112.99** `statistics` (`StatisticsPage.tsx` 672, `InferencePage.tsx` 637 Z.) · Metrik=N12:pwa/statistics · Metrik=N14:pwa/statistics · Metrik=N15:pwa/statistics · Metrik=N16:pwa/statistics · Metrik=N11:pwa/statistics → AC-P112-6 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1207 @36728aee4f156d52c32c37640de15d6f3d22628b
- [x] **T112.100** `files` · Metrik=N12:pwa/files · Metrik=N14:pwa/files · Metrik=N15:pwa/files · Metrik=N16:pwa/files → AC-P112-6 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1208 @e1ac266e32dc7c754b75026896ff535ed63f4f98

**`session`, `app/` und `shared/`:**

- [x] **T112.101** Schnittplan PWA-`session`: 5.006 Zeilen ohne Schicht, 47 lose Dateien, 84 Baseline-Einträge; Zuordnung je Datei, Reihenfolge der PRs, betroffene E2E-Specs; K2 als Ausgangswert. → AC-P112-6 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1209 @76b393adb4c33098fcd9f99b79f6009bf7993a18
- [x] **T112.102** PWA-`session` nach Schnittplan. Ein PR je Abschnitt des Plans; vor dem ersten PR trägt ein Mensch je Abschnitt eine Zeile T112.102a, b, … nach. · Deps=Mensch:M6 · Metrik=N12:pwa/session · Metrik=N14:pwa/session · Metrik=N15:pwa/session · Metrik=N16:pwa/session · Messung=K2 → AC-P112-6 Alle Abschnitte a–g gemergt (Belege dort); N12 = 0 für `session`. Beleg: https://github.com/securesight-ai/AncientVoid/pull/1250 @be9d31c17c66f927d1a7e985fbbb72864e08fa83
- [x] **T112.102a** `session` Abschnitt a: reine Logik. Plan: `docs/core-umzug-schnittplaene.md` § PWA session. → AC-P112-6 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1210 @76b393adb4c33098fcd9f99b79f6009bf7993a18
- [x] **T112.102b** `session` Abschnitt b: Zustand und Zugriff. Plan: `docs/core-umzug-schnittplaene.md` § PWA session. → AC-P112-6 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1211 @556e01c27182268143aa74b390f74b832a3fb767
- [x] **T112.102c** `session` Abschnitt c: kleine Ansichten. Plan: `docs/core-umzug-schnittplaene.md` § PWA session. → AC-P112-6 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1212 @cd22335f11d44463d91e28736a5d5df219496416
- [x] **T112.102d** `session` Abschnitt d: Warteschlange und Einstellungen. Plan: `docs/core-umzug-schnittplaene.md` § PWA session. → AC-P112-6 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1213 @7c64cce7ef35c71529898971b6126d1337fff479
- [x] **T112.102e** `session` Abschnitt e: Diff und Befehle. Plan: `docs/core-umzug-schnittplaene.md` § PWA session. → AC-P112-6 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1214 @7c64cce7ef35c71529898971b6126d1337fff479
- [x] **T112.102f** `session` Abschnitt f: Chat. Plan: `docs/core-umzug-schnittplaene.md` § PWA session. → AC-P112-6 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1215 @bfbe32483771d4986e9d113d0312f990af95673e
- [x] **T112.102g** `session` Abschnitt g: Restkanten (nach der Eigentümer-Entscheidung aus T112.103/.104). Plan: `docs/core-umzug-schnittplaene.md` § PWA session. → AC-P112-6 Umgesetzt 15.12.: `features/session/session-deps.ts` (64 Importeure) aufgelöst; der Gerätespeicher läuft über den Port `SessionDeviceStore`, die Sitzungsteile über `application/frame.ts`; N12 = 0. Beleg: https://github.com/securesight-ai/AncientVoid/pull/1250 @be9d31c17c66f927d1a7e985fbbb72864e08fa83
- [x] **T112.103** `app/`: 39 Baseline-Einträge weg; `app/main.tsx` (771 Z.) unter die Grenze; `shared/shortcuts` nach `app/`. · Metrik=N15 · Metrik=N11 → AC-P112-6 Umgesetzt 15.12.: `app/main.tsx` in Hooks geteilt, Baseline-Einträge aus `app/` weg, N11/N15 für `app/` = 0. Beleg: https://github.com/securesight-ai/AncientVoid/pull/1242 @87b8adc2a953370b910f1f1843c9961bc44c2b21
- [x] **T112.104** Rest von `pwa/shared` nach R5: `api.ts` ist leer und gelöscht; jede übrige lose Datei hat einen Eigentümer oder Kopien; die 25 Baseline-Einträge aus `shared/` sind weg. · Metrik=N13 · Metrik=N14 → AC-P112-6 Umgesetzt 15.12.: jede lose Datei unter `shared/` hat einen Eigentümer (#1241, N13/N15/N16 = 0); Feature-Texte liegen je Eigentümer statt in `shared/i18n` (#1246, N14 = 0). Beleg: https://github.com/securesight-ai/AncientVoid/pull/1246 @d192b50de48b10aace2fad9dafb05e794389f03d
- [x] **T112.118** Neue Messgröße N19 „presentation ohne I/O“ (Zielbild 3.4; bisher zählt sie niemand): Hub: Wertimport aus der I/O-Liste in `features/*/presentation/`; PWA: `fetch`, `WebSocket`, `EventSource`, Storage, `indexedDB` dort. Fixture-Test, Sperrklinke, Ziel 0, Teil von `--note-1`. Startwert 14.12.: Hub 6 Dateien (`fleet-proxy`, `fleet.routes`, `harness.routes`, `peer-get-json`, `pairing-server`, `team-dialer`), PWA 4 (`CodePane`, `DashboardView`, `AccentPicker`, `PresetSettings`). → AC-P112-9 Umgesetzt 15.12.: N19 in `check:architektur` gemessen (Fixture-Test, Sperrklinke, Teil von `--note-1`). Beleg: https://github.com/securesight-ai/AncientVoid/pull/1244 @787e0cfae2f44c378213a5d241e42ad6e60f34cb
- [x] **T112.119** Die Treffer von N19 nach `infrastructure/` ziehen (Rezept R2); ein PR je Feature. · Metrik=N19 → AC-P112-9 Umgesetzt 15.12.: Hub-IDs, Hash, Pfade, Peer-GET und Kopplungs-Transport per Injektion; Fleet-Proxy, Dialer und Pairing-Server nach `infrastructure/`; PWA-Gerätespeicher in `shared/session/device.ts`; N19 = 0. Beleg: https://github.com/securesight-ai/AncientVoid/pull/1248 @58c4bc445a38561ab54f26afeaf0b11adfad235f
- [x] **T112.120** Tote Kopien `shared/{tts,stt-mode,device-status}.ts` löschen (kein Produktions-Import). Vorher die Tests auf die lebenden Kopien unter `features/{settings,approvals}/infrastructure/` umhängen: `shared/tts` hat als einzige Tests, die lebenden Kopien haben keine. Für `stt-mode` und `device-status` Tests ergänzen. N18 sinkt nicht. · Metrik=N13 → AC-P112-6 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1221 @6adc1f7509d1613de99315a2da5dd6246511a7da
- [x] **T112.121** PWA-Reste ohne eigene Aufgabe (Prüfung 14.12.2026, Abend): N6 `overview/application/useOverview.ts` (Storage in `application/` → Port, Ablage in `infrastructure/`); N11 `app/windows/PhoneWindows.tsx` (357 Z.), `features/session/domain/turns.ts` (506 Z.), `features/settings/presentation/ConnectionsSettings.tsx` (328 Z.), `features/vault/presentation/VaultPane.tsx` (400 Z.) unter die Grenze. Die N6-Meldung für `session/domain/turns.ts` ist ein falsch positiver Treffer (String-Literal `fetch`) und wird in T112.118 an der Zählregel behoben. · Metrik=N6 · Metrik=N11 → AC-P112-6 Umgesetzt 15.12.: Overview-Prefs hinter einem Port, `PhoneWindows`, `ConnectionsSettings`, `VaultPane` und `turns` unter die Grenze; N6/N11 für die PWA = 0. Beleg: https://github.com/securesight-ai/AncientVoid/pull/1240 @4aaa8896c7edf3668f904422a9c29ea3232e144e

### Stufe D — Abschluss

- [x] **T112.110** Baselines löschen: `.dependency-cruiser-known-violations.json`, `eslint-suppressions.json`, `.max-lines-exceptions.json`; `--ignore-known` aus `check:arch`; die Sperrklinken prüfen „Datei existiert nicht“. Regeldateien. · Deps=Mensch:M7 · Metrik=N15 · Metrik=N16 · Metrik=N11 → AC-P112-7 Umgesetzt 15.12.: die drei Baseline-Dateien sind gelöscht, `--ignore-known` und `check:arch-baseline` entfernt, `check:arch-ratchet` meldet jede wieder auftauchende Datei; die Produktivdateien über der Zeilengrenze wurden dafür in #1252 geteilt. Beleg: https://github.com/securesight-ai/AncientVoid/pull/1254 @1ea1a33b99ecd19ba720580d96991c31ed45fd17
- [x] **T112.111** `verify` und `gate` fahren `check:architektur -- --note-1` statt des Standardmodus; ADR-0146 bekommt einen Nachtrag mit den Regeln aus 3.3 und dem Endstand. → AC-P112-7 Umgesetzt 15.12.: `check:architektur-note1` (`--note-1`) läuft in `gate`, der CI-Guard-Schleife und im Gate je Aufgabe; ADR-0146 hat den Nachtrag. Beleg: https://github.com/securesight-ai/AncientVoid/pull/1254 @1ea1a33b99ecd19ba720580d96991c31ed45fd17
- [x] **T112.112** Abschlussmessung K1, K2, K7, K8 gegen die Toleranz aus 1, Skill `messlauf`, Datei unter `docs/messlauf/`. · Messung=K1,K2,K7,K8 → AC-P112-7 Umgesetzt 15.12.: K1 p95 35 ms, K2 p95 39 ms (0 von 1812 über 200 ms), K7 recovery max ≤ 156 ms (ready p95 in einem von drei Läufen 2417 ms, siehe Bericht), K8 570 ev/s ohne Verlust; Host unter Last (Load 22–30), Bericht `docs/messlauf/2026-12-15-p112-t112-abschluss-k1-k2-k7-k8.md`. Beleg: https://github.com/securesight-ai/AncientVoid/pull/1259 @5c2c798cc333631a8dbd7b0de0910179d7917eed
- [x] **T112.113** Bewertung nach Methode 3.10, datiert unter `docs/` (`JJJJ-MM-TT_architektur-bewertung.md`); jede Q-Frage mit Messwerten. → AC-P112-7 Umgesetzt 15.12.: `docs/2026-12-15_architektur-bewertung.md` (Q1–Q5 nach Epic-Maßstab erfüllt, Vorbehalte K7/K2 benannt; die Note vergibt der Eigentümer). Beleg: https://github.com/securesight-ai/AncientVoid/pull/1259 @5c2c798cc333631a8dbd7b0de0910179d7917eed
- [x] **T112.114** Doku und Skills auf den Endstand; P101 bekommt Status und Verweise auf die ersetzten Aufgaben; `epics/README.md` nachgezogen. → AC-P112-8 Umgesetzt 15.12.: `docs/architecture.md`, Skill architecture-best-practices auf N1–N20, P101 abgeschlossen mit Delegationsvermerken, `epics/README.md`. Beleg: https://github.com/securesight-ai/AncientVoid/pull/1259 @5c2c798cc333631a8dbd7b0de0910179d7917eed
- [x] **T112.115** `hubctl` als presentation des Backends (übernommen aus P101 T101.30, in P101 nie abgehakt): `apps/hubctl/src` importiert nur `index.ts` der Features und `composition/`, keine tiefen Pfade, keine Kopien von Hub-Code (`datadir-lock.ts` liegt dort noch als Kopie aus T106.65); Schichtprüfung für `apps/hubctl` in `check:architektur`; Befehlsausgaben unverändert (Fixture-Test je Befehlsgruppe). · Metrik=N20 → AC-P112-4/8 Dazu (Prüfung 14.12.): `apps/hubctl/src/backup.ts` steht über der `max-lines`-Grenze (N11) und gehört bisher keiner Aufgabe; hier mit teilen. Umgesetzt 15.12. (Beleg folgt mit dem PR): N20 = 0 (Messgröße in `check:architektur`, Test in `check-architektur.test.mjs`); `hubctl` importiert Features nur über `index.ts` (Türen von `access`, `mockups`, `workspace`, `sessions` ergänzt), `composition/` nur in `cli.ts`; `datadir-lock.ts`-Kopie gelöscht, das Backup bekommt das Lock als Option `acquireLock` aus `composition/datadir-lock.ts`; `backup.ts` auf 341 Zeilen (Prüfungen in `backup-guards.ts`), Eintrag in `.max-lines-exceptions.json` entfernt; dependency-cruiser nimmt `apps/hubctl/src` aus D2 aus. Beleg: https://github.com/securesight-ai/AncientVoid/pull/1237 @b93ef5dccfacc8bcba66d846f2b7a5185a4ca997
- [x] **T112.116** `HubAppDeps` ohne stille 404 (Review Kai 11.12.2026, ADR-0146 D9, AGENTS.md „Fail loud“): Die 59 optionalen von 64 Feldern in `composition/app-deps-core.ts` und `app-deps-features.ts` werden Pflichtfelder; fehlt ein Dienst, kommt ein Null-Objekt aus `composition/disabled/` (lauter Fehler, kein Auslassen der Route-Gruppe, `app-routes-features.ts` Z. 53, 83–89); Tests bauen die Deps über einen Test-Builder; die acht Stellen `deps: routeDeps` reichen nur noch das schmale Feature-`*RouteDeps` durch, nicht den ganzen Sack. `route-inventory.txt` unverändert. → AC-P112-4/8 Umgesetzt 15.12.: jeder Dienst ist Pflichtfeld von `HubAppDeps`; ein nicht verdrahteter Dienst ist ein lautes Null-Objekt (`composition/disabled/unavailable.ts`, wirft `ServiceDisabledError`); die Route-Gruppen von Push, Desktop, Medien, Player, Anhängen und TTS antworten dann 501 mit Grund statt 404 (`unavailable-routes.ts`); die neun `deps: routeDeps`-Stellen reichen nur den schmalen Teiltyp; Tests bauen die Deps über `hubAppDeps()`. Skalare Einstellungen (`hostId`, `projectRoots`, `pwaDir` …) bleiben optional mit dokumentiertem Vorgabewert. Beleg: https://github.com/securesight-ai/AncientVoid/pull/1256 @7a463edc716ebf105627d1c2309db8837ccbe2bb
- [x] **T112.117** K2-Vergleichslauf (Review Kai 11.12.2026, vor T112.46): auf ruhigem Host (Load < 2) gegen `1088bbeb` und aktuellen `main`, Hub über `wireHub()` statt im Skript nachgebaut (K1/K2/K8-Skripte umstellen); Ergebnis datiert unter `docs/messlauf/`, Methode nach Skill `messlauf`. Messung vom 16.12. auf EVO in [K2/K7](../docs/messlauf/2026-12-16-p112-k2-k7.md). Beide Stände bei Ruhe mit p95 25 ms und null Frames über 200 ms. · Messung=K1,K2,K8 → AC-P112-7 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1305 @c4b32d005d0434e8fef2b0bad50c35fd9c474ff5

### Stufe E — Nachprüfung vom 17.12.2026

Parallel ab sofort läuft T112.122. Für die Architektur gilt die Reihenfolge T112.123 bis T112.126.
Die Zahlen beziehen sich auf `acacf772` und dienen der Planung.

- [x] **T112.122** Nightly auf main stabilisieren. [BUG-0417](../bugs/bug-0417-prompt-vorschau-mobile-fehlt.md) aus [#1270](https://github.com/securesight-ai/AncientVoid/issues/1270) untersuchen und beheben, weitere Ausfälle getrennt zuordnen. → AC-P112-13 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1459 @2f9da8681d575d045f7ce53a0b24957b4183bbdd
- [x] **T112.123** Zuerst in `verify` veränderliche Modulvariablen, SQLite-Aufrufe über `.prepare(` und `process.kill` in `application/` sperren. Nachinjektion auch über freie Funktionen und Zuweisungen wie `rt.host = …` erkennen. Startliste pro Fundstelle gegen die PR-Basis prüfen. Neue Treffer, Ersatz für gelöschte Treffer und veraltete Einträge lassen den Check scheitern. Positive und negative Tests je Regel, einschließlich „ein Fund entfernt, ein anderer hinzugefügt“. → AC-P112-10 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1387 @785981057631a02d40abc9976100c87f0a75df4f
- [x] **T112.124** Hub-I/O als Parameter aus `composition/` übergeben. 24 Features nach Zahl der betroffenen Aufrufer aufsteigend bearbeiten, ein Feature pro PR. Beide Arten von Defaults entfernen. Pro Feature zwei Instanzen mit verschiedenen Abhängigkeiten auf Isolation testen. → AC-P112-11 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1422 @fcb84ccb6936c786282bb10884b887f577d8113f
- [x] **T112.125** SQL hinter fachlichen Repository-Ports in `infrastructure/` implementieren (137 Aufrufe in 22 Dateien). Erst statistics (23), approvals (20), search (20), dann die übrigen 74 Aufrufe. Transaktionsgrenzen und Fehlerverhalten mit SQLite prüfen. Prozesssignale in workspace über einen Infrastruktur-Port senden, Eigentümerprüfung erhalten. → AC-P112-11 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1454 @06174769eef46b211f9a7937a55a6d16c06396c1
- [x] **T112.126** sessions über eine eigenständige `SessionsApi` ohne interne Typen anbieten. Verdrahtung nach `composition/`, Rückwege über Abonnements beim Aufbau binden. Verbleibende globale Zustände je Instanz kapseln, Startliste löschen, danach K7 und K8 neu messen. → AC-P112-10/12 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1489 @6392d1599d19f9daec3bfc0e5cdb83ecd5e668c1
- [x] **T112.127** PWA-Vorschlag (39 von 41 Features laut Bewertung) mit den Maintainern für ADR-0146 klären. Nur zustandslose Clients je App-Instanz zulassen, Isolation bei Konto- und Hub-Wechsel sowie in Tests belegen. Bis zur Entscheidung gelten die bisherigen Regeln. → AC-P112-12 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1449 @395df2bea712bf65c25cfce5d5cbd1d77f61ff06
- [x] **T112.128** Sessions-Kern im Konstruktor bauen (Nachprüfung vom 21.12.2026). `SessionRuntime` bekommt seine Bausteine im Konstruktor statt 63 nachgetragener Felder, der Zusammenbau zieht aus `application/` nach `composition/`. Der Prüfer meldet Felder mit `!` und zugewiesene Use Cases (`rt.queries = new …`). Verhalten unverändert: Sessions-Tests, K1, K2, K7 und K8. → AC-P112-10/12 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1567 @558cd53ed7bf1bb7df8f32ad5343f7a6bae3088a

### Stufe F — Nachprüfung vom 21.12.2026 (vier Mängel)

Kais Review auf `55cd53e`: Elf Hub-Dateien mit Fachlogik in `presentation/`
(1.708 Zeilen in acht Features), drei sessions-Stücke in `composition/`, eine
dünne PWA-`application/` (357 Client-Aufrufe in 115 von 325 Dateien) und
Typ-Umgehungen an den PWA-Nähten. Der vierte Mangel ist mit
[#1591](https://github.com/securesight-ai/AncientVoid/pull/1591) erledigt
(`display-state.ts` hat einen Eigentümer, 20 Umgehungen in `app/wire-*.ts` sind
weg). Die Zahlen beziehen sich auf `653b8c2fc`. Ein PR je Zeile, ein Feature je PR.

- [x] **T112.129** `diagnostics`: `process.env.PATH` und `HOME` in `application/run.ts` (zweimal). Umgebung als Pflichtfeld der Feature-Deps, `composition/diagnostics.ts` bindet `process.env`. → AC-P112-14 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1608 @4c21de88b260d7ab595612c235c383ff655105dc
- [x] **T112.130** `discovery`: `defaultOpencodeDataDir` liest vier Umgebungsvariablen in `application/opencode-mirror.ts`. Die Funktion zieht nach `infrastructure/`, die Tür exportiert sie weiter. → AC-P112-14 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1597 @788dfff50b7fd76523adc2c515a845a571b100dc
- [x] **T112.131** `entire`: `process.env` in `application/service.ts`. Umgebung als Pflichtfeld der Feature-Deps. → AC-P112-14 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1598 @93847f998ddf7b2cf3b1b65feeee5ee61f44e18b
- [x] **T112.132** `prompts`: `process.env` zweimal in `application/enhance-cli.ts`. Umgebung als Pflichtfeld, als Parameter bis zu den Einmal-Läufen. → AC-P112-14 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1600 @068225c789c782f46401e311cc7fd96fbeea6d63
- [x] **T112.133** `workspace`: `process.env` in `application/main-sync-git.ts` und `workspace-services.ts`. Umgebung als Pflichtfeld der Feature-Deps. → AC-P112-14 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1601 @f243a50b2b392fb02b7e2b14c75562e92fa8fccf
- [x] **T112.134** `HubAppDeps`: 25 von 66 Feldern sind optional. Die acht nie gesetzten fallen weg, die in der Produktion immer gesetzten werden Pflicht; der Test-Builder liefert ihre Werte. Verhalten unverändert. → AC-P112-14 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1612 @e3734e33f9e3c56253ca55cc7cae65f11335da99
- [x] **T112.135** `team`: `team-pairing-service.ts` (fährt die Kopplung zweier Hubs) nach `application/`, die Pin-Datei nach `infrastructure/`. → AC-P112-14 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1603 @4204fbf3e7509c9da8047b1293e8cda530031321
- [x] **T112.136** `reviews`: `validate.ts` (prüft Anker) nach `domain/`; der Modul-Cache `diffCache` aus `reviews.routes.ts` nach `application/`. → AC-P112-14 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1604 @fd550ac18128a22ca0a9ede7646d2fbe1c10f348
- [x] **T112.137** `automations`: `automations-service.ts` und `external-jobs.ts` nach `application/`, Regeln für Fehlertext und Status nach `domain/`. → AC-P112-14 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1605 @d24274e65521fe17f48866661c98d4e79844c7b9
- [x] **T112.138** `statistics`: `statistics.service.ts` nach `application/`; Sessions und Uhr kommen als Port. → AC-P112-14 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1606 @7f5979e24c289f6832442e74fdcdb4047bb22a62
- [x] **T112.139** `swarm`: `swarm-service.ts` — die Port-Implementierung nach `infrastructure/`, der Zusammenbau in Tür und Composition. → AC-P112-14 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1607 @132dd923b82e767f08c3e9bf67083f952602851c
- [x] **T112.140** `prompts`: `skill-judge.ts` nach `application/`, die Regel des Urteils nach `domain/`. → AC-P112-14 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1615 @7c50b7f030a162fea8865cb83bce25966472aac1
- [x] **T112.141** `search`: `qmd-search.ts` nach `infrastructure/`, `project-docs.ts` in Regel, I/O und Use Case, `hub-fanout.ts` nach `application/`. → AC-P112-14 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1602 @060213d15c737870a681f4a6cf0ddf0937a37d57
- [x] **T112.142** `runs`: `evaluation-launcher.ts` nach `application/`, die Schemata nach `domain/`. → AC-P112-14 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1610 @e5df9ad4c2dca18eaf79ec83ad005831284d9ed2
- [x] **T112.143** `sessions`: `emitPrompt` und `withAttachments` aus `composition/session-workspace.ts`, `suggestFocus` aus `composition/sessions-service.ts` nach `application/`. → AC-P112-14 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1611 @e0b5579ef9f75537e2e24caeb764fa92148fe0b0
- [x] **T112.144** `voice`: `TtsQueue` nach `application/`; die Upstream-Clients aus `stt-stream.ts`, `stt.routes.ts` und `tts.routes.ts` nach `infrastructure/`. → AC-P112-14 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1621 @114b87ee97c4646e2a63304a22c8e52fcedfb9d1
- [x] **T112.145** PWA: die zehn Typ-Umgehungen in `app/` und `presentation/` (`as never`, `as unknown as`) durch genaue Typen ersetzen (session, files, git-graph, stt, app). → AC-P112-14 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1616 @b7fe57c58d480e17180fe1888302b4bcaedbcd73
||||||| 9f6de5e2c
- [x] **T112.143** `sessions`: `emitPrompt` und `withAttachments` aus `composition/session-workspace.ts`, `suggestFocus` aus `composition/sessions-service.ts` nach `application/`. → AC-P112-14 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1611 @e0b5579ef9f75537e2e24caeb764fa92148fe0b0
- [ ] **T112.144** `voice`: `TtsQueue` nach `application/`; die Upstream-Clients aus `stt-stream.ts`, `stt.routes.ts` und `tts.routes.ts` nach `infrastructure/`. → AC-P112-14
- [x] **T112.145** PWA: die zehn Typ-Umgehungen in `app/` und `presentation/` (`as never`, `as unknown as`) durch genaue Typen ersetzen (session, files, git-graph, stt, app). → AC-P112-14 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1616 @b7fe57c58d480e17180fe1888302b4bcaedbcd73
- [x] **T112.146** PWA: die 18 Zusicherungen `as <Typ>` in `app/wire-*.ts` durch genaue Port-Typen ersetzen. → AC-P112-14 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1618 @e692443d9335b1651df40bf3670214dc59ad11e8
||||||| e95e5bd38
- [x] **T112.145** PWA: die zehn Typ-Umgehungen in `app/` und `presentation/` (`as never`, `as unknown as`) durch genaue Typen ersetzen (session, files, git-graph, stt, app). → AC-P112-14 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1616 @b7fe57c58d480e17180fe1888302b4bcaedbcd73
- [ ] **T112.146** PWA: die 18 Zusicherungen `as <Typ>` in `app/wire-*.ts` durch genaue Port-Typen ersetzen. → AC-P112-14
- [x] **T112.147** PWA: Hooks mit Client-Aufrufen aus `presentation/` nach `application/` ziehen (attachments, session, statistics, terminal, vault). → AC-P112-14 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1613 @12eb5dc8b64a1fadc33561080775f118376c0800
- [x] **T112.148** N21 bis N26 in `check:architektur`: Zählregeln aus 3.2, Fixture-Test je Messgröße, Sperrklinke, Teil von `--note-1` (N23 und N25 mit dem Höchstwert bei Einführung). · Metrik=N21 · Metrik=N22 · Metrik=N23 · Metrik=N24 · Metrik=N25 · Metrik=N26 → AC-P112-14 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1614 @f5bf855f6af909771f602a695acd41a3fccb7484
- [x] **T112.149** Doku und Skills auf den Endstand der Stufe F: `docs/architecture.md`, das How-to für PWA-Features, Skill `architecture-best-practices`, `AGENTS.md` (N1–N26). → AC-P112-14 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1609 @d487c8c97a33c8093e1d0e89fdab6d3f691715dd
||||||| 37c2ea4f6
- [x] **T112.148** N21 bis N26 in `check:architektur`: Zählregeln aus 3.2, Fixture-Test je Messgröße, Sperrklinke, Teil von `--note-1` (N23 und N25 mit dem Höchstwert bei Einführung). · Metrik=N21 · Metrik=N22 · Metrik=N23 · Metrik=N24 · Metrik=N25 · Metrik=N26 → AC-P112-14 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1614 @f5bf855f6af909771f602a695acd41a3fccb7484
- [ ] **T112.149** Doku und Skills auf den Endstand der Stufe F: `docs/architecture.md`, das How-to für PWA-Features, Skill `architecture-best-practices`, `AGENTS.md` (N1–N26). → AC-P112-14
- [x] **T112.150** Hub: das globale `fetch` als Wert hinter Ports — 14 Fundstellen in acht Dateien: `commands` (2), `gatekeeper` (1), `media` (4), `prompts` (2), `sessions` (1), `voice` (3, entfällt mit T112.144). `fetch` wird Pflicht der Modell-Konfiguration, gebunden in `composition/`; ein Feature je PR. N26 ist 0. Verhalten unverändert. → AC-P112-14 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1625 @9644efaf07de083eedf52f678fe74f179b11f0a7

Nicht in dieser Stufe: Use Cases in Routen-Dateien (zehn Dateien, 2 750 Zeilen)
und I/O-Adapter in `presentation/` (13 Dateien, 1 024 Zeilen) bleiben, wo sie
sind. N22 und N23 halten den Stand; abgebaut wird, wenn die Datei ohnehin
angefasst wird. Die PWA-`presentation/` ruft den Client weiter direkt (N25);
auch dort gilt: wer eine Komponente anfasst, zieht ihre Aktionen in einen Hook.

## 5. Abnahmekriterien (AC)

- **AC-P112-1** `check:architektur` läuft in `verify` und `gate`, jede Messgröße hat einen Fixture-Test, die Ausgangswerte sind bei M2 von einem Menschen gegen Tabelle 1 abgeglichen. Gate je Aufgabe fährt `Metrik=` und prüft `Messung=`.
- **AC-P112-2** Ein PR, der einen Baseline-Eintrag gegen einen neuen tauscht, einen Ausnahmewert erhöht oder einen veralteten Ausnahmewert stehen lässt, ist rot (Test vorhanden).
- **AC-P112-3** `application-ohne-io`, `keine-vererbung`, `zielstruktur`, `import-nur-literal` und D4b sind `error`, haben rot-dann-grüne Fixtures und stehen in `P101_BOUNDARY_RULE_NAMES` bzw. `check:di`. Kein `eslint-disable` für sie im Repo.
- **AC-P112-4** Hub: N2–N11 und der Hub-Anteil von N15 und N16 sind am Ziel.
- **AC-P112-5** sessions: keine Klasse erbt, keine Datei über 400 Zeilen, Gruppen importieren einander nicht. Nach jeder Gruppe liegen K7 und K8 in der Toleranz (Messlauf je PR), nach T112.52 auch K1 und K2. Die Tests aus T112.45 sind grün.
- **AC-P112-6** PWA: N12, N13 und N14 sind 0; PWA-Anteil von N15 und N16 ist 0; keine PWA-Datei über der Grenze.
- **AC-P112-7** Die drei Baseline-Dateien existieren nicht; `check:architektur -- --note-1` ist in `verify` grün; K1, K2, K7 und K8 liegen in der Toleranz; die Bewertung nach 3.10 ergibt Note 1.
- **AC-P112-8** Verhalten unverändert: `route-inventory.txt`, `db-schema.sql` und `docs/referenz-*.md` haben sich durch dieses Epic nicht geändert; alle E2E-Specs sind grün; N18 ist nie gesunken. AGENTS.md, `docs/architecture.md` und die Skills beschreiben den Endstand.
- **AC-P112-9** N19 (I/O in `presentation/`, Hub und PWA) ist 0 und Teil von `check:architektur -- --note-1`.

- **AC-P112-10** Die Startliste ist leer und gelöscht. Die Regeln bleiben in verify aktiv und erkennen auch umbenannte Abhängigkeiten.
- **AC-P112-11** Im Hub gibt es weder `io-defaults.ts` noch `crypto-defaults.ts`. In `application/` verbleiben weder `.prepare(` noch `process.kill`.
- **AC-P112-12** Öffentliche SessionsApi ohne Interna und späte Bindungen, K7/K8 mit Messbelegen innerhalb der bisherigen Grenzen. Entscheidung zur PWA dokumentiert.
- **AC-P112-13** Zwei aufeinanderfolgende erfolgreiche Nightly-Läufe auf main mit Links und Commit-IDs belegt.
  Beleg (18.12.2026, beide `schedule` auf `main`, success): [Lauf 10:46](https://github.com/securesight-ai/AncientVoid/actions/runs/50279213642) bei `4cf39f86`, [Lauf 20:46](https://github.com/securesight-ai/AncientVoid/actions/runs/50385093836) bei `cad9cd8d`.
- **AC-P112-14** Nachprüfung vom 21.12.2026: N21, N22, N24 und N26 sind 0; N23 und N25 sind nie höher als auf der Merge-Basis und höchstens der Wert bei Einführung (T112.148). Keine der elf Hub-Dateien der Nachprüfung und keiner der drei sessions-Stücke liegt noch in `presentation/` oder `composition/`. Verhalten unverändert: N18 sinkt nie, E2E grün.

## 6. Premortem

**Stufe E:** Eine Umbenennung wie „Name absichtlich nicht fetch (N6)“ oder eine Verschiebung kann einen Zähler senken, obwohl der globale Zugriff bleibt. Im Review den Aufruf bis zur tatsächlichen Bindung verfolgen. Bei Fehlalarmen den konkreten Fall zur Regelentscheidung vorlegen. Keine Umgehung durch Aliase oder reine Dateiumzüge.


1. **Wieder dem Wortlaut nach erfüllt.** Ein Agent benennt um, verschiebt
   Abhängigkeiten in ein neues Sammelobjekt oder ein Modul-Singleton, oder
   legt einen Ordner `common/` an. *Mitigation:* Die Riegel aus 3.1 prüfen
   Strukturen, nicht Namen (N7, N8, N10). Der Arbeitsvertrag verbietet die
   Muster ausdrücklich. Die Bewertung 3.10 misst unabhängig vom Agenten.
2. **Die sessions-Zerlegung ändert Verhalten.** Wettläufe in
   `steerQueue`/`inFlightInputs`, Wiederherstellung mit überlebendem Worker
   und die Warteschlange sind schwach getestet; Flakes wie BUG-0302 verdecken
   echte Fehler. *Mitigation:* T112.45 vor jeder Umbau-Aufgabe, ein PR je
   Gruppe, K7/K8 nach jeder Gruppe, freigegebener Schnittplan (M4).
   Abweichung vom Plan heißt anhalten.
3. **Der Frontend-Umzug bricht die Oberfläche unbemerkt.** Komponenten haben
   kaum Unit-Tests. *Mitigation:* `e2e-scope`-Specs je Feature Pflicht; fehlt
   für ein Feature eine Spec, schreibt die Aufgabe zuerst eine Rauch-Spec
   (Skill `write-tests`); bei Layoutzweifeln Skill `layout-beweis`; K2 bei
   `session`.
4. **Die Kopier-Regel erzeugt abweichende Fachlogik.** `api.ts` hat 120
   Importeure in 36 Features. *Mitigation:* Die HTTP-Basis bleibt in
   `shared/session`. Kopiert wird nur Technik, mit Kommentar und Herkunft.
   Eine Fachregel hat genau einen Eigentümer und sonst Ports (R5).
5. **Parallele PRs erzeugen Konflikte in den Sammeldateien.** So geschehen in
   P106 (`app.ts`, `route-context.ts`, `legacy.ts`). *Mitigation:* T112.7 (ein
   Name je Zeile) früh; Reservierung per Entwurfs-PR; ein Feature je PR;
   täglich `origin/main` holen.
6. **Überschneidung mit P106 und P101 erzeugt doppelte Arbeit.** So geschehen
   bei push und desktop. *Mitigation:* Out-Scope nennt T106.65–T106.68
   ausdrücklich. M0 bestätigt die Übernahme der P101-Aufgaben, und P101
   verweist auf P112.
7. **Menschliche Sperren halten das Epic auf.** *Mitigation:* Ein Mensch
   genügt. Jede M-Zeile nennt, worauf sie wartet. Stufe C läuft parallel zu
   Stufe B.

## 7. Definition of Done

- [x] Stufe E und AC-P112-10 bis AC-P112-13 mit Belegen erfüllt. Abgenommen vom Eigentümer am 20.12.2026: Startliste leer und gelöscht (#1489, Hub #1461), K7/K8 als Funktionsprobe bei Load 4–5,5 ([Messbericht](../docs/messlauf/2026-12-20-p112-t126-k7-k8.md)); der Ruhelauf auf EVO entfällt, weil EVO belegt ist — Abweichung ausdrücklich akzeptiert.

Historische Abnahme der Stufen A–D vom 16.12.2026

- [x] Alle Aufgaben abgehakt mit Beleg (PR-Link und Merge-Commit; `finish-gate`).
- [x] `npm run check:architektur -- --note-1` grün, in `verify` und `gate`.
- [x] `npm run gate` lokal grün; GitHub-Actions-Lauf (`verify`, `k8`, `e2e`) auf dem Abschluss-PR grün. Rote CI allein wegen der Umgebung wird benannt, nie als Pass gezählt.
- [x] K1, K2, K7, K8 in der Toleranz (T112.112).
- [x] Bewertung nach 3.10 mit Note 1 unter `docs/` (T112.113) — der Eigentümer akzeptiert die Bewertung vom 15.12.2026 und den Stand vom 20.12.2026 als Note 1 und gibt das Epic an Kai zum finalen Review (20.12.2026, T000.59).
- [x] ADR-0146 mit Nachtrag, AGENTS.md, `docs/architecture.md`, How-tos und Skills auf dem Endstand.
- [x] `epics/README.md` und `npm run check:epics` grün; Issues des Epics gesichtet und geschlossen.

Belege (16.12.2026): Gate Exit 0 auf 92827680b; `verify` ist Required Check
dieses Abschluss-PRs; gehosteter Lauf 49825806926 auf 92827680b mit `prepare`,
`k8` und `e2e` grün, `vitest-full` rot wegen eines Testfehlers
([BUG-0406](../bugs/bug-0406-activity-register-liest-journal-nach-status.md),
behoben in #1341). Zahlen und Nachprüfung auf `main` 27c002536:
[Abschlussprüfung](../docs/messlauf/2026-12-16-p112-abschlusspruefung.md).

## Retro

Stand 2026-12-16 · 661 Commits vom Plan (`92b8b5354`, 11.12.) bis zum letzten
Beleg (`92827680b`, #1306), davon 275 Merge-Commits · Leit-PRs: #1083–#1093
(Stufe A), #1097–#1156 (Hub), #1157–#1248 (PWA), #1254 (Baselines), #1259
(Abschlussmessung), #1305 und #1306 (Ruhevergleich und Beleg) · Messläufe:
[15.12.](../docs/messlauf/2026-12-15-p112-t112-abschluss-k1-k2-k7-k8.md),
[16.12.](../docs/messlauf/2026-12-16-p112-k2-k7.md),
[Abschlussprüfung](../docs/messlauf/2026-12-16-p112-abschlusspruefung.md).

AK-Matrix: 8 🟢 / 1 🟡 / 0 🔴 / 0 ⚪

```text
AC-P112-1: 🟢 erfüllt
  Beleg: check:architektur und check:architektur-note1 stehen in verify (.github/workflows/ci.yml:91) und in gate (package.json); 42 Fixture-Tests (scripts/check-architektur.test.mjs, scripts/check-architektur-pwa-io.test.mjs); Ausgangswerte gegen Tabelle 1 abgeglichen (M2).
AC-P112-2: 🟢 erfüllt
  Beleg: scripts/check-arch-ratchet.test.mjs („grün, wenn keine der Dateien existiert“, „das Repo selbst hat keine Baseline-Datei“); Sperrklinke je Eintrag seit #1086 @aa3ec96ea.
AC-P112-3: 🟢 erfüllt
  Beleg: application-ohne-io auf error (.dependency-cruiser.cjs), keine-vererbung, zielstruktur und import-nur-literal in P101_BOUNDARY_RULE_NAMES (eslint.arch-rules.mjs:27-38); Fixtures scripts/arch-eslint-boundaries.test.mjs:153-154; check:di (D4b) im Gate.
AC-P112-4: 🟢 erfüllt
  Beleg: check:architektur -- --status auf 92827680b: N2–N11 = 0, N15 und N16 Hub 0.
AC-P112-5: 🟢 erfüllt
  Beleg: N7 = 0; N11 = 0 bei Grenze 400 und 300 Zeilen (scripts/check-max-lines.mjs:30); scripts/sessions-gruppen-graph.test.mjs; apps/hub/test/features/sessions/p112-characterization-{queue-approvals,recover,steer}.test.ts grün; K7 und K8 nach jeder Gruppe in den Belegen zu T112.45–T112.52.
AC-P112-6: 🟢 erfüllt
  Beleg: N12 = N13 = N14 = 0, N15 und N16 PWA 0, N11 = 0 (Status auf 92827680b).
AC-P112-7: 🟡 teilweise
  Beleg: die drei Baselines sind gelöscht (#1254 @1ea1a33b99); --note-1 ist in verify und lokal grün; K1 10 ms, K2 p95 25 ms, K7 recovery 55 ms und ready p95 1041 ms, K8 596 Ereignisse/s ([Bewertung 16.12.](../docs/2026-12-16_architektur-bewertung.md)).
  Bemerkung: Die Bewertung nach 3.10 ergibt die Kriterien für Note 1. Die Note vergibt der Eigentümer; dieser Teil bleibt offen und ist nach EPIC-000 verschoben (T000.59). Der rote Unit-Test im gehosteten Nightly ist als Testfehler eingeordnet (BUG-0406, behoben in #1341); verify, k8 und e2e waren dort grün.
AC-P112-8: 🟢 erfüllt
  Beleg: route-inventory.txt, db-schema.sql und docs/referenz-*.md hat seit dem Plan (8b7fdc27) kein P112-Commit geändert; die sechs ändernden Commits gehören zu P114 (#1300) und zu BUG-0386 und BUG-0388 (#1284, #1298, #1302); alle E2E-Specs grün (Abschlussprüfung); N18 sinkt nie (Sperrklinke).
AC-P112-9: 🟢 erfüllt
  Beleg: N19 = 0 und Teil von --note-1 (#1244 @787e0cfae, #1248 @58c4bc445).
```

Premortem: 3 eingetreten (1, 5, 6) / 4 nicht eingetreten (2, 3, 4, 7)

- **Eingetreten (1), in abgeschwächter Form:** Die Regel `application-ohne-io` war
  strenger als der Text der Messgröße und fand 14 Dateien mehr (M2-Tabelle,
  N6). Die Prüfung am 14.12. sah zwei abgehakte Aufgaben ohne Scope-Angabe
  (T112.11, T112.58) und legte T112.118 bis T112.120 nach. Die Mitigation
  griff: verschoben wurde Code, nicht die Regel.
- **Nicht eingetreten (2):** Die Zerlegung von sessions änderte kein Verhalten.
  Die Kennzeichnungstests aus T112.45 blieben durch alle acht Gruppen grün.
  Beiläufig gefunden: BUG-0379 (ein Warteschlangen-Test las vor dem Entfernen).
- **Nicht eingetreten (3):** Kein Oberfläschendefekt durch den Frontend-Umzug
  in den Akten; die Nightly-Läufe vom 13.12. und 14.12. waren grün
  (49153495680, 49398316161).
- **Nicht eingetreten (4):** `pwa/shared` liegt bei null Zeilen außerhalb der
  Ausnahmeliste (N13), `api.ts` ist gelöscht (T112.104, #1241).
- **Eingetreten (5), in anderer Form:** Am 14.12. brachen sieben
  Parallelsitzungen am Nutzungslimit ab; nichts davon war gemergt. Gestapelte
  PRs gerieten in Konflikt (#1190), #1191 war rot, und `finish-gate tick`
  brachte seinen Beleg-PR nicht hoch (#1225, BUG-0380).
- **Eingetreten (6), milde:** M2 lag bei N1–N5 besser als Tabelle 1; drei
  Features fehlten in der Aufgabenliste (T112.43a bis T112.43c).
- **Nicht eingetreten (7):** Die pauschale Vertretung vom 14.12. (M6, M7,
  Merge nach grünem `verify`) hielt das Epic in Gang.

Erkenntnisse:

1. Die Messlatte als Code trägt: Von 455 bekannten Grenzverstößen am 11.12.
   zu null am 16.12., ohne Baseline und ohne Unterdrückung; jeder Merge lief
   `check:architektur`. Beleg: Statusausgabe auf 92827680b, #1254.
2. Parallelarbeit am Nutzungslimit ist das größte Terminrisiko und trat zweimal
   auf: am 14.12. (sieben Sitzungen) und am 16.12. (die Sitzung, die diesen
   Abschluss begann, endete um 08:07 Uhr). Was trug: Zwischenstände als
   Commits auf dem Zweig, eine Aufgabe je Zweig, Belege im Epic statt im Chat.
3. Auf dem Entwicklungsschreibtisch sind K2 und K7 nur Funktionsproben. Die
   Last lag zwischen 5 und 30; die Abnahme gelang auf EVO bei Load unter 2.
   Beleg: [Messbericht 16.12.](../docs/messlauf/2026-12-16-p112-k2-k7.md).
4. Ein roter gehosteter Lauf war ohne Log nicht einzuordnen: Der Vermittler
   verweigert die Weiterleitung zu GitHubs Log- und Artefaktserver, und das
   Lauf-Ticket nennt nur Testnamen. Beleg: #1270.

Action Items:

- AI-P112-1: Messläufe für Abnahmen nur auf ruhigem Host, Load während des
  ganzen Laufs protokolliert; der Entwicklungsschreibtisch dient der
  Funktionsprobe — zurück als: Nachtrag im Skill `messlauf` (in diesem PR).
- AI-P112-2: Das Lauf-Ticket eines roten Nightly nennt die Fehlermeldung je
  Test — zurück als: Aufgabe in [EPIC-P113](EPIC-P113-repo-audit.md) (T113.24).
- AI-P112-3: Nightly `prepare` scheitert, wenn main während der Wartezeit
  nachzieht — zurück als: [BUG-0393](../bugs/bug-0393-nightly-prepare-hinterherziehendes-main.md).
- AI-P112-4: Der rote Unit-Test `activity-register-restart` im Nightly vom
  16.12. auf 92827680b ist eingeordnet: Der Test las das Journal nach dem
  Status statt nach dem Ereignis (Testfehler, nicht Produkt) — zurück als:
  [BUG-0406](../bugs/bug-0406-activity-register-liest-journal-nach-status.md),
  behoben in #1341.
- AI-P112-5: Die Note nach 3.10 vergibt der Eigentümer — zurück als:
  Menschen-Abnahme in [EPIC-000](EPIC-000-testsuite-fuer-menschen.md) (T000.59).
