# Schnittpläne für die großen core-Module (EPIC-P106, M4; EPIC-P112 sessions v2)

> **Abgeschlossen (11.12.2026):** Der Umzug aus `packages/core` ist durch — das Paket und `composition/legacy.ts` sind gelöscht (EPIC-P106, T106.67). Dieser Text bleibt als Rezept und Verlauf; neue Features legt `docs/howto-feature-anlegen.md` an.
> **Nachtrag (12.12.2026):** Abschnitt [sessions v2](#sessions-v2-epic-p112-t11244) (EPIC-P112 T112.44 / M4).

**Art:** referenz

Jeder Abschnitt ist ein Vorschlag, den ein Mensch freigibt (P106-M4 bzw. P112-M4); erst dann zieht das Modul um.

Für Module über 1.500 Zeilen legt [EPIC-P106](../epics/EPIC-P106-backend-umzug-aus-core.md)
vor dem Umzug einen Schnittplan fest (AC-P106-11): jede Datei mit Zielschicht und
Begründung, die Ports, die Tabellen und die Tests. Grundlage: Rezept 3.4, Checkliste 3.6,
[ADR-0146](adr/0146-feature-schichten-architektur.md) und das How-to
[`how-to-modul-aus-core-umziehen.md`](how-to-modul-aus-core-umziehen.md).
Gemessen auf `main` bei `ea41a21e` (7. 12. 2026).

Dieser Stand deckt `devices`, `discovery`, `mockups`, `workspace` und `inference` ab.
`fabric` und `sessions` bekommen eigene Abschnitte (T106.52, T106.59).

## Für alle Module

- **Schicht nach Zugriff:** `domain/` ohne `node:*`, Uhr und Zufall; `application/` nur
  Abläufe über Ports, keine Datei-, Prozess-, Netz- oder DB-Zugriffe; alles mit I/O nach
  `infrastructure/`; `presentation/` nur HTTP.
- **Fassade statt Klasse:** Die Routen bekommen eine schmale API aus `application/api.ts`
  mit genau den Methoden, die sie nutzen (Muster: `BrowserApi` in #881). Presentation
  importiert nie aus infrastructure.
- **Kein neues Feld in `RouteDeps`:** Das Feld des Moduls entfällt; der Dienst kommt über
  die eigene Registrierung (`wire<F>().registerRoutes(app, …)`). Nutzer in anderen
  Features bekommen ihn als Parameter ihrer Registrierung. Die Sperrklinke von
  `check:core-migration` prüft das.
- **Bau aus `legacy.ts` heraus:** Der Bau des Dienstes zieht nach `composition/<f>.ts`
  (Muster: `wireAiMetricsSampler` in #877, `wireHostMetricsService` in #880).
- **`core/platform`:** `HubDatabase` und `EventStore` werden Ports (Muster: Datenbankgriff
  als Hafen bei identity). Kleine Pfadhilfen (`pathStyle`, `pathWithin`,
  `nearestExistingAncestor`) bekommt das Feature als Port aus der Composition, bis
  T106.65 `platform` auflöst; kein Import aus `@ancientvoid/core`, kein `shared/`.
- **Tabellen:** Migrationen bestehender Tabellen bleiben bis T106.65 in
  `core/platform/db.ts` (Übergangsregel 3.6 Punkt 3); das Feature greift über seinen
  Db-Port zu. Neue Tabellen nur im Feature.
- **`max-lines`:** Bestehende Ausnahmen ziehen mit dem Pfad um, das Budget bleibt;
  Aufteilen ist ein eigener Schritt nach dem Umzug.
- **Tests:** Umbenennen und Verschieben brauchen keinen Eintrag in `testChanges`. Ändert
  sich eine Testdatei über Importe hinaus (z. B. Fixture-Pfad über `import.meta.url`),
  dann ein Eintrag mit Grund im PR-Text.

## Überblick

| Modul | Größe | Aufwand | `RouteDeps` | Testdateien mit Fixture-Pfad | Reihenfolge |
|---|---|---|---|---|---|
| mockups | 1.946 Z., 6 Testdateien | klein: fast alles rein, keine Fremdnutzer | – | `gates.test.ts` | zuerst |
| devices | 1.511 Z., 5 Testdateien | klein: ein großer Dienst, Fassade für die Routen | −1 (`devices`) | – | frei |
| discovery | 1.719 Z., 8 Testdateien | mittel: viele Scanner, Pfadhilfen aus platform | −1 (`claudeLive`) | `codex-hermes.test.ts` | frei |
| inference | 1.656 Z., 4 Testdateien | mittel: kein I/O, aber zwei core-Module importieren es | −1 (`inference`) | – | nach gatekeeper und media |
| workspace | 2.281 Z., 21 Testdateien | groß: 5 Tabellen, viele Nutzer in Features und hubctl | −1 (`mainSync`) | – | zuletzt, in drei PRs |
| fabric | 9.139 Z., 16 Testdateien | mittel: 21 von 27 Dateien sind rein; Fläche existiert schon | −1 (`fabric`) | – | drei PRs, vor `dark-factory` |
| sessions | 7.483 Z., 45 Testdateien | groß: Kette aus drei Managern, 40 Testdateien ohne `testChanges` | −2 (`session`, `sessionAuth`) | – | fünf PRs, zuletzt |

## mockups (T106.38 → T106.39)

1.946 Zeilen, 6 Testdateien, 56 Tests. Keine Kanten zu anderen core-Modulen. Einziger
Nutzer sind die eigenen Routen (`features/mockups/presentation`), die heute aus
`@ancientvoid/core` importieren. Kein Feld in `RouteDeps`, keine Tabellen.

| Datei | Schicht | Begründung |
|---|---|---|
| `gates/types.ts`, `gates/scan.ts`, `gates/rules-floor.ts`, `gates/rules-reflex.ts`, `gates/rules-finish.ts`, `gates/index.ts` | domain | Regelkatalog und Prüfung auf HTML-Text, rein |
| `polish.ts`, `review.ts` | domain | Polier-Pässe, Inventar, Review-Brief und -Auswertung, rein |
| `components/rank.ts` | domain | Ranking, rein |
| `components/shadcn-registry.ts` | application | Komponentenquelle über den Port `FetchLike` |
| `render-check.ts` | application | Ablauf über den Port `BrowserLauncher` |
| `components/net.ts` | application (Abweichung, s. u.) | `fetchJson` mit Prüfung der Registry-URL; kein `node:*`, nur URL und AbortController |
| `components/local.ts`, `components/search.ts` | infrastructure | lesen Registries aus dem Dateisystem |
| `store.ts`, `render.ts` | infrastructure | Mockup-Dateien lesen und schreiben, HTML mit CSP rendern |
| `verify.ts` | infrastructure | liest und schreibt Prüfberichte; der Ablauf ruft domain (`runGates`) und `render.ts` |
| `worktrees.ts` | infrastructure | `git worktree list` |

Abweichung (Jan, 09.12.2026): `components/net.ts` zieht nach `application/` statt nach `infrastructure/`.
Grund: `shadcn-registry.ts` (application) importiert `fetchJson` als Wert, und `application-ohne-infra`
verbietet den Import aus `infrastructure/`. Ein Port löst das nicht, weil `components.test.ts`
`createShadcnRegistrySource({ registries, fetch })` mit rohem `FetchLike` aufruft und Tests nur
Importzeilen ändern dürfen. `net.ts` braucht kein `node:*`.

Nachtrag zum Befund „Einziger Nutzer sind die eigenen Routen“: `hubctl mockup` (`apps/hubctl/src/mockups.ts`)
nutzt elf Exporte. Er bekommt die Ablage über `MockupsApi` (`wireMockups().api` in `hubctl/cli.ts`);
die reinen Funktionen `inventoryOf` und `inventoryLoss` importiert er aus `domain/polish.ts`.
`isProjectPathAllowed` (workspace) wird als Methode der Fassade in der Composition gebunden.

Ports: `FetchLike`, `BrowserLauncher` (bestehen schon). Tests: alle 6 nach
`apps/hub/test/features/mockups/`; `gates.test.ts` liest Fixtures relativ zu
`import.meta.url` → Pfad anpassen, Eintrag in `testChanges` mit Grund.

## devices (T106.34 → T106.35)

1.511 Zeilen, 5 Testdateien, 53 Tests. Keine Kanten. Nutzer: `composition/legacy.ts`
(Bau des `DeviceService`), `app.ts` (`HubAppDeps`), die eigenen Routen,
`route-context.ts` (`RouteDeps.devices`). Keine eigenen Tabellen (`device_tokens` gehört
zu identity, nur Namensgleichheit).

| Datei | Schicht | Begründung |
|---|---|---|
| `adb.ts` | domain | Parser und Aufbau der adb-Argumente, Prüfung von Geräte-URLs, rein |
| `device-shared.ts` | domain + application | `DeviceError`, `DeviceErrorCode`, `maskDeviceLog` → `domain/errors.ts`; der Prozess-Port `DeviceExec` → `application/ports.ts` |
| `device-service.ts` | infrastructure | Emulator-Lebenszyklus über `fs`, `child_process`, `crypto`; die max-lines-Ausnahme (977) zieht mit. Aufteilen (Lebenszyklus, adb-Steuerung, Logs) folgt später |
| `device-setup.ts` | infrastructure | SDK-Download und Entpacken (`fs`, Streams) |

Neu: `application/api.ts` (`DevicesApi`, genau die Methoden der Routen),
`composition/devices.ts` (`wireDeviceService(config, dataDir)` aus `legacy.ts`,
`wireDevices({ service })`). `RouteDeps.devices` entfällt, `HubAppDeps.devices` bleibt.
Tests: alle 5 nach `apps/hub/test/features/devices/`, nur Importe ändern sich.

## discovery (T106.36 → T106.37)

1.719 Zeilen, 8 Testdateien, 59 Tests. Keine ausgehenden Kanten. `sessions` nutzt
discovery über seinen Collaborator (T106.4); die Bindung bleibt in
`composition/session-collaborators.ts` und zeigt danach auf das Feature. Weitere Nutzer:
`app.ts` (`discoverySources`, `claudeLive`), `legacy.ts`, `route-context.ts`
(`RouteDeps.claudeLive`). Keine Tabellen; die Scanner lesen fremde SQLite-Dateien nur.

| Datei | Schicht | Begründung |
|---|---|---|
| `dedupe.ts` | domain | Dubletten, Filter, Seiten, rein |
| `claude-meta.ts` | domain + infrastructure | `extractClaudeMeta` (Auszug aus Text) → domain; `readClaudeMeta` liest das Transkript über `text.ts` → infrastructure |
| `text.ts` | infrastructure | liest Datei-Fenster (`fs`); `clip` ist rein und darf nach domain. Die Pfadhilfen aus platform kommen als Port |
| `sources.ts`, `codex.ts`, `copilot.ts`, `hermes.ts`, `maki.ts`, `pi-family.ts`, `opencode-mirror.ts` | infrastructure | Scanner je Anbieter über Dateisystem und SQLite; die max-lines-Ausnahme von `sources.ts` (498) zieht mit |
| `project-origin.ts` | infrastructure | klassifiziert Projekte über Dateien und Git |
| `claude-live.ts` | infrastructure | ruft `claude agents` per `child_process` |

Neu: `application/api.ts` (was `app.ts` und die Collaborator-Bindung brauchen),
`composition/discovery.ts` (Quellen-Liste aus `legacy.ts`). `RouteDeps.claudeLive`
entfällt. Tests: alle 8 nach `apps/hub/test/features/discovery/`;
`codex-hermes.test.ts` liest Fixtures relativ zu `import.meta.url` → Pfad anpassen,
Eintrag in `testChanges` mit Grund.

**Ausnahmen zum Plan (Freigabe Jan, 10.12.2026, im Auftrag durch Agent, Prüfung in PR #976):**

- **Pfadhilfen als Kopie statt Port.** `pathStyle`/`pathWithin` (aus `platform/paths.ts`, von
  `outsideRoots` in `text.ts` gebraucht) liegen als dokumentierte Kopie in
  `features/discovery/application/path-rules.ts`, Eigentümer-Vermerk „geht bei T106.65 in
  `platform/paths.ts` auf". Grund: Die eingefrorenen Tests rufen `outsideRoots` und die Scanner
  ohne Port auf (`scanCodexSessions(dir, now, ["/work"])`, `outsideRoots(…, "win32")`); ein Port
  ohne Standardwert bräche diese Aufrufe, ein Standardwert wäre dieselbe Kopie. Vorbilder:
  `features/code/application/project-roots.ts`, `features/automations/application/project-policy.ts`.
  Ort `application/` statt `domain/`, weil die Kopie `node:path` braucht und `domain-rein` das
  verbietet.
- **`opencode-mirror.ts` und `defaultOpencodeDataDir` liegen in `application/`** statt in
  `infrastructure/`: Die Kern-Testhilfe `packages/core/test/support/session-manager.ts` bindet
  beide an die echte Sitzungsverwaltung, und Kern-Tests erreichen nur `application/`
  (`verdrahtung-nur-in-composition`; Muster `identity/application/token-hash.ts`).
- **`clip` nach `domain/clip.ts`**, `extractClaudeMeta` samt Typ nach `domain/claude-meta.ts`,
  `readClaudeMeta` in `infrastructure/claude-meta.ts`, wie im Plan.
- `RouteDeps.claudeLive` entfällt; `HubAppDeps.claudeLive` bleibt (eingefrorene Tests reichen es
  ein). Die Sitzungsrouten bekommen den Zeiger als dritten Parameter ihrer Registrierung
  (`opts.pcLive`, Port `PcLiveLookup` in `features/sessions/application/ports.ts`).
- Fixture-Pfad in `codex-hermes.test.ts` zeigt auf `packages/core/test/fixtures/discovery/`
  (Fixtures bleiben, Muster `features/media`); `testChanges`-Eintrag für die eingefrorene
  Datei. Die max-lines-Ausnahme von `sources.ts` folgt dem Pfad.

## inference (T106.50 → T106.51)

1.656 Zeilen, 4 Testdateien, 42 Tests. Das Modul hat **keine** `node:`-Importe: Netz,
Dateien und Uhr kommen schon als Deps. Nutzer: `commands` (eigener Port „Modell-Tor",
gebunden in `composition/commands.ts`), `composition/sessions.ts` (`inferenzPforte`),
`legacy.ts` (Tracker-Bau), `app.ts`, `RouteDeps.inference`.

| Datei | Schicht | Begründung |
|---|---|---|
| `engine.ts`, `perf.ts`, `prom.ts`, `prom-engines.ts`, `strata.ts` | domain | Parser für Prometheus und Engine-Formate, Statistik, rein |
| `pforte.ts` | application | Tor und Warteschlange für Modellanfragen über Deps; die max-lines-Ausnahme (432) zieht mit |
| `tracker.ts` | application | Abfrage der Engines über injizierte Deps |
| `store.ts` | application | Anfrage-Verlauf über den Port `StoreDeps` (`readFile`, `appendFile`, `now`) |

Die Bindungen von `fetch`, Dateien und Uhr wandern nach `composition/inference.ts`;
`infrastructure/` bleibt zunächst leer. **Reihenfolge:** `gatekeeper/model.ts` und
`media/models.ts` importieren `hintergrundAnfrage` und `Pforte` aus inference. inference
zieht erst um, wenn gatekeeper (T106.74, offen) und media umgezogen sind oder ihre Kante
ein Port ist; sonst importierte core ein Feature. `RouteDeps.inference` entfällt.

## workspace (T106.40 → T106.41)

2.281 Zeilen, 21 Testdateien, 174 Tests, 5 Tabellen. Keine Kanten aus anderen
core-Modulen (`sessions` nutzt workspace seit T106.4 und #879 über seinen Collaborator).
Viele Nutzer außerhalb von core: Hub-Features importieren Workspace-Funktionen direkt aus
`@ancientvoid/core` (u. a. automations, code, factory, loops, mockups, prompts, search,
die Routen von sessions und workspace), dazu `hubctl` (`worktrees.ts`, `backup.ts`,
`automations.ts`). `RouteDeps.mainSync`.

| Datei | Schicht | Begründung |
|---|---|---|
| `main-sync-scheduler.ts` | application | Ablauf ohne I/O über Deps |
| `main-sync-settings.ts` | application | Einstellungen über den KV-Port |
| `manifest-approval.ts` | domain + infrastructure | `gateManifest` (Entscheidung) → domain; `ManifestApprovalStore` (DB) → infrastructure |
| `workspace-runtime.ts` | domain + infrastructure | `foldWorkspaceState` (Faltung über Events) → domain; `WorkspaceRuntime` (Prozesse, DB, EventStore) → infrastructure |
| `projects.ts` | infrastructure | Projekte finden und anlegen (`fs`); `isProjectPathAllowed` braucht Dateisystem |
| `checkout.ts` | infrastructure | `git rev-parse`, Checkout-Leases (DB) |
| `include-copy.ts`, `worktree.ts`, `worktree-hygiene.ts` | infrastructure | git worktree, Kopieren, Aufräumen |
| `main-sync-engine.ts`, `main-sync-git.ts`, `manifest-resolver.ts` | infrastructure | git und Hashes |
| `workspace-services.ts` | infrastructure | Service-Supervisor: Prozesse, Ports, DB |

Ports: Db (wie identity), EventStore (anhängen, lesen), Pfadhilfen. Tabellen
`workspace_manifest_approvals`, `workspace_operations`, `workspace_services`,
`checkout_leases`, `checkout_tenants`: Migrationen bleiben bis T106.65 in
`core/platform/db.ts`.

**Vorschlag: Umzug in drei PRs** (wie bei fabric und sessions, PM106-10), jeder mit
grünem Standardmodus; `--moved workspace` erst nach dem dritten:
1. Projekte und Pfadprüfung (`projects.ts`) — die meisten Feature-Nutzer hängen hier
   (`isProjectPathAllowed`); jeder bekommt die Prüfung als Parameter (Muster:
   release-notes #876).
2. Main-Sync (`main-sync-*`) samt `RouteDeps.mainSync`.
3. Worktree, Checkout, Manifest, Runtime, Services und die Collaborator-Bindung für
   sessions.

Risiko: Arbeitsort und Lease überleben einen Hub-Neustart (K7,
`e2e/specs/session-workspace-mode.spec.ts`); das Verhalten darf sich nicht ändern.
`hubctl` ist ein Einstiegspunkt (D3) und bindet selbst.

## fabric (T106.52 → T106.53, T106.54, T106.55)

9.139 Zeilen in 27 Dateien, 16 Testdateien, 113 Tests (gemessen am Kopf dieser Datei).
**Ziel ist die bestehende Fläche:** `apps/hub/src/features/fabric/` enthält schon
`presentation/fabric.routes.ts` (50 Z.). Der Umzug führt zwei Hälften zusammen, es entsteht
keine neue Fläche.

Ausgangslage (gemessen):

- **21 von 27 Dateien sind rein** (kein `node:`). Nur `store.ts` (fs, path),
  `harness-emission-fs.ts` (fs, crypto, path), `fingerprint-registry.ts` (crypto),
  `isolation-spike.ts` (child_process, util), `qualification-e2e.ts` (fs, path) und
  `qualification-fixture.ts` (child_process, crypto, fs, path, url) greifen nach außen.
- **Eine Kante aus dem Kern:** `modules/dark-factory/factory.ts` importiert
  `buildSingleFactoryPlan`, `migrateLegacyDarkMerge`, `shadowAllowsMerge` und
  `SingleFactoryPlan`. **Reihenfolge:** fabric Teil 1 vor `dark-factory` (T106.26) —
  sonst importiert core ein Feature. dark-factory bekommt die drei Funktionen als Hafen
  aus `composition/dark-factory.ts`.
- **Hub-Nutzer:** `composition/legacy.ts` (Bau von `FabricService`, Produzenten,
  `IntegrationController`), `routes.ts`, `route-context.ts` (`RouteDeps.fabric`), `app.ts`.
- **Tabellen: keine.** Fabric-Zustand liegt als JSON unter `<dataDir>/fabric`
  (`FabricService(root)`). Die Übergangsregel „Migrationen bleiben bis T106.65 in
  `core/platform/db.ts`" greift hier nicht; ein Db-Hafen ist nicht nötig.
- **max-lines:** zehn Ausnamen ziehen mit dem Pfad um und die Liste wächst nicht —
  `entire-adapter.ts` 745, `plan-patch-validator.ts` 609, `harness-hooks.ts` 545,
  `isolation-spike.ts` 499, `harness-emission-fs.ts` 436, `project-runtime.ts` 431,
  `fingerprint-registry.ts` 430, `integration-controller.ts` 413, dazu die Test-Ausnahmen
  `schemas.test.ts` 1130 und `integration.test.ts` 515.

| Datei | Schicht | Begründung |
|---|---|---|
| `dag.ts` 75, `ownership.ts` 47, `shadow.ts` 356, `planner.ts` 224, `budget-ledger.ts` 178, `admission.ts` 282, `release-gate.ts` 255, `merge-queue.ts` 149, `reconciler.ts` 134, `evidence-index.ts` 88, `single-factory.ts` 214, `plan-patch-validator.ts` 609, `observability.ts` 217 | domain | Entscheidungen und Formen, rein: Aufnahmeprüfung, Merge-Bremsen, Planbau, Ansicht aus Daten |
| `service.ts` 119, `project-runtime.ts` 431, `integration-controller.ts` 413, `evidence-producer.ts` 399, `learning-producer.ts` 318, `harness-hooks.ts` 545, `entire-adapter.ts` 745 | application | Abläufe über Häfen: Store, Entire-Verbindung, Uhr, Logger sind bereits Deps |
| `store.ts` 149, `harness-emission-fs.ts` 436, `fingerprint-registry.ts` 430, `isolation-spike.ts` 499 | infrastructure | Datei-, Krypto- und Prozesszugriff |
| `qualification-e2e.ts` 1316, `qualification-fixture.ts` 269 | **kein Produktcode** | Abnahme-Treiber und Fixture-Bau. Gemessen: die Exporte `runQualificationE2E` und `formatQualificationE2EReportMarkdown` finden im Hub **keinen** Nutzer, nur `fabric/index.ts` und `packages/core/test/modules/fabric/qualification-e2e.test.ts`. Vor dem Umzug nach `apps/hub/test/features/fabric/support/` — das nimmt der Fläche 1.585 Zeilen. Gegenprüfen mit knip: der Kern-Barrel ist Einstiegspunkt und versteckt solche Funde |

**Häfen (neu, alle in `application/ports.ts`):** `FabricStore` (JSON lesen/schreiben unter
`<dataDir>/fabric`), `FabricEntire` (Entire-Verknüpfung, Typen aus `@ancientvoid/contracts`),
`FabricHash` (fingerprint), `FabricClock` (`now`), `FabricLog`. Kein Db-Hafen.

**Fassade:** `application/api.ts` mit genau dem, was `fabric.routes.ts` und `legacy.ts` heute
aus dem Kern ziehen (Projektliste, Projektansicht, Soft-Stop/Resume, Sync-Fang).
`RouteDeps.fabric` entfällt; `composition/fabric.ts` übernimmt den Bau aus `legacy.ts`
(Aufgabe T106.55).

**PR-Schnitt (die drei Teile der Aufgabe):**
1. T106.53 — domain (13 Dateien, 2.828 Z.) und application (7 Dateien, 2.970 Z.), noch ohne
   Routen; Kern bleibt Importziel für dark-factory.
2. T106.54 — infrastructure (4 Dateien, 1.514 Z.) mit den vier Häfen.
3. T106.55 — presentation zusammenführen, `composition/fabric.ts`, 16 Testdateien nach
   `apps/hub/test/features/fabric/`, zwei Teststützen in `test/features/fabric/support/`,
   Quelle und Barrel-Ausgabe löschen.

## sessions (T106.59 → T106.60 bis T106.64)

7.483 Zeilen in 37 Dateien (Epik-Zahl 7.191 war der Stand beim Schreiben), 45 Testdateien,
277 Tests. Das Modul ist **teilweise schon geschichtet** — `domain/`, `application/`,
`infrastructure/` existieren innerhalb von `packages/core/src/modules/sessions/`. Der Plan
sagt deshalb zweierlei: was unverändert die Schicht behält, und was die **Kette** ist, die
weg muss.

**Die Kette (4.246 Z., der Grund für T106.64):** `session-manager.ts` (Fassade) baut
`SessionManagerRuntime` (1.561 Z.) → `SessionManagerWorkspace` (1.181 Z.) →
`SessionManagerLifecycle` (1.504 Z.). Drei Klassen, dieselbe Datenbank, ein Objekt als
`RouteDeps.session`. Ziel: keine Kette, sondern **Use-Case-Gruppen** in `application/`
(P101 Abschnitt 3.5), jede Gruppe eine Datei mit ihren eigenen Ports, eine gemeinsame
Fassade `application/api.ts` für die Routen.

| Gruppe | Dateien heute | Wohin |
|---|---|---|
| Abfragen, Ansicht, Suche | `application/session-queries.ts` 150, `session-row.ts` 202 | application (T106.61) |
| Lebenszyklus (start, stop, archive, refresh) | `session-manager-lifecycle.ts` 1504, `application/session-lifecycle.ts` 129 | application, in drei bis vier Dateien geschnitten (T106.61) |
| Steuerung (lenken, Eingaben, Queue) | `application/steer-session.ts`, `domain/session-queue.ts` 123, `session-queue.ts` 105 | application + domain; Queue-Hülle bleibt in application bis T106.64 (verdrahtung: Manager-Kette in core darf keine Feature-infrastructure importieren; T106.63 hat Repository/EventLog-Häfen gezogen) |
| Freigaben und Werkzeuge | `approval-flow.ts` 307, `tool-permissions.ts` 190, `application/session-approvals.ts` | application (T106.62) |
| Arbeitsplatz und Übergabe | `application/session-workplace.ts`, `application/workspace-ports.ts` 179, `domain/handover.ts` 108 | application (T106.62) |
| Ereignisse, Aktivität, Unterbrechung | `application/session-events.ts` 99, `session-activity.ts` 88, `session-interruption.ts` 98 | application (T106.62) |
| Wiederherstellung | `application/recover-sessions.ts`, `session-recovery.ts` 83, `application/index.ts` | application (T106.62) |
| Reine Regeln | `domain/session-state.ts` 316, `domain/budget-guard.ts` 118, `domain/token-totals.ts` 114, `domain/session-title.ts` 22, `domain/clock.ts` | domain, unverändert (T106.60) |
| persistierte Zustände | `infrastructure/sqlite-session-repository.ts` | infrastructure (T106.63) — Composition injiziert; Kern-Barrel exportiert die Klasse nicht mehr |
| Worker-/Adapter-Kontext | `makeContext` in `session-manager-runtime.ts` | bleibt in der Kette bis T106.64 (sonst core→infrastructure); Häfen `WorkerPort`/`AdapterPort`/`EventLog` sind T106.63 in der Feature-`ports.ts` |
| **reine Re-Export-Hülsen** | `budget-guard.ts` 1, `token-totals.ts` 1, `session-state.ts` 34, `session-title.ts` 50 | löschen, Verbraucher direkt an die domain-Datei binden |

**Häfen, die sessions aus `core/platform` braucht:** `HubDatabase` (Typ und Griff), `EventStore`,
`Clock`, `IdFactory`, Logger. Nach Muster identity: die **eine** Hub-Datenbank bleibt in der
Composition und kommt als Hafen (`SessionsDb`); `EventStore` ist Hafen `EventLog` (emit/read/replay)
in `features/sessions/application/ports.ts` — die Klasse bleibt bis T106.65 in `core/platform`.
M5 (`apps/hub/src/shared/logging`, Mensch) blockiert **nicht** diese Umzüge, sondern T106.65.
**Tabellen:** sessions besitzt Tabellen (Session-Zeilen, Queues). Ihre Migrationen bleiben bis
T106.65 in `core/platform/db.ts`; das Feature greift über den Db-Hafen zu (Übergangsregel
3.6 Punkt 3).
**Nachzug T106.64:** `sqlite-session-queue.ts` → infrastructure; `makeContext` (Worker-/Adapter-Bindung)
mit der Kette in die Fläche; Kern-Hülsen löschen.

**`RouteDeps` nach T106.64:** `session`, `sessionAuth` und `sessionsFeature` entfallen; die
Routen bekommen `application/api.ts` über `wireSessions().registerRoutes(app, …)`. Andere
Flächen, die sessions nutzen, bekommen den Dienst als Parameter ihrer Registrierung.

**Was wirklich blockt (gemessen, nicht gefühlt):** 40 der 45 eingefrorenen Testdateien von
sessions stimmen in ihrem Inhalt (ohne Importzeilen) **nicht** mit ihrem Snapshot in
`.core-migration.json` überein — sie sind nach dem Einfrieren (`1088bbeb`) geändert worden,
ohne dass ein Eintrag in `testChanges` folgte. Ohne diese Einträge (nur ein Mensch darf sie
setzen) ist Regel 6 für sessions nicht erfüllbar, egal wie der Schnittplan aussieht.

## Freigabe (M4)

Je Modul hakt ein Mensch ab und trägt `freigegeben:` in die Umzugsaufgabe ein.

Alle sieben freigegeben von Jan am 09.12.2026 (im Auftrag durch Agent), geprüft gegen
AC-P106-11: jede Datei mit Zielschicht und Begründung, Ports und Tabellen benannt, Tests
zugeordnet. Auflagen stehen am Modul.

- [x] mockups — T106.39. Der Fixture-Pfad in `gates.test.ts` braucht einen `testChanges`-Eintrag.
- [x] devices — T106.35. `device-setup.test.ts` weicht vom Snapshot nur um eine Leerzeile ab
  (T106.46); das braucht einen `testChanges`-Eintrag.
- [x] discovery — T106.37. Der Fixture-Pfad in `codex-hermes.test.ts` braucht einen `testChanges`-Eintrag.
- [x] inference — T106.51. Die genannte Sperre ist erledigt: gatekeeper ist umgezogen, media
  mit #943. `pforte.test.ts` hat einen Fall an `features/gatekeeper/model-pforte.test.ts`
  abgegeben; das braucht einen `testChanges`-Eintrag.
- [x] workspace — T106.41, in drei PRs.
- [x] fabric — T106.53, in drei PRs. Reihenfolge: Die Kante `dark-factory` → `fabric` wird
  vor T106.53 zum Hafen; core importiert nie ein Feature. Der Hafen im Konstruktor von
  `DarkFactory` braucht den `testChanges`-Eintrag aus BUG-0369.
- [x] sessions — T106.60, in fünf PRs. Die oben genannte Abweichung von 40 Testdateien gilt
  nicht mehr: Am 09.12.2026 weicht keine eingefrorene sessions-Testdatei vom Snapshot ab.

## sessions v2 (EPIC-P112 T112.44)

Zerlegung der Vererbungskette nach [EPIC-P112 §3.6](../epics/EPIC-P112-architektur-note-1.md#36-sessions-zerlegen)
in Use-Case-Gruppen ohne `extends`. Stand der Kette (12.12.2026):
`SessionRuntime` → `SessionWorkspaceBase` → `SessionLifecycleOpen` →
`SessionLifecycleSteer` → `SessionLifecycleHalt` → `SessionsService`
(Dateien unter `apps/hub/src/features/sessions/application/`).

**Bauordnung** (Composition `composition/sessions.ts`): E → Q → F → A → W → L → S → H →
infrastructure. Gruppen importieren einander nicht; nur `ports.ts`, `domain/` und
`session-laufzeit.ts`. Rückwege: `SessionSignale` (ADR-0146 D5), keine nachträglichen Callbacks.

### Methoden → Gruppe

Skript `scripts/sessions-gruppen-graph.mjs` hält die Map (§3.6 + Fassaden-Aliase) und liest
die sechs Ketten-Dateien. Gemessen: **171** Methoden, **0** unmapped.

| Gr. | n | Methoden (Kette) |
|---|--:|---|
| E | 19 | appendCold, dispatchDigest, emitEvents, emitMainSyncBaseEvent, emitSystem, handleEmitFailure, notifications, onNotification, persist, publishFrame, pushHubNotification, pushNotification, recordHubEvents, recordNotifications, setStatus, snapshotOf, storeNotification, subscribe, subscribeFrames |
| Q | 23 | backfillTurnMetrics, discover, evaluation, get, getAdapterUsage, hasLiveWorker, list, listEvaluations, openActivities, readBlob, recordEvaluation, recordTurnMetrics, require, runEstimate, sessionCounts, sessionOrigin, tail, toDiscovered, tokenTotals, turnMetrics, turnMetricsSummary, workdirOf, writeBlobRef |
| F | 17 | answerToolQuestion, applyApproved, applyApprovedBudgetTopUp, applyApprovedSteer, applyBudgetTopUp, awaitToolPermission, createToolPermissions, dropOrphanedTools, healWaitingApproval, operation, pollToolPermission, recordApprovalDecision, requestAgentAction, requestBudgetTopUp, requestToolPermission, secretHold, withAccessHint |
| A | 6 | collectArtifactsAfterTurn, maybeTitleWithModel, noteArtifactSignal, requestFocusTitle, saveArtifact, suggestFocus |
| W | 29 | applyToProject, claimDirectCheckout, createMirror, ensureWorkdir, failWorkspace, gateWorkspace, holdsCheckout, lastMainSyncAt, mainSyncApplyImpl, mainSyncCandidates, mainSyncCheck, mainSyncSessionWaiting, mainSyncSettingsFor, mainSyncTargets, refreshMirror, refreshMirrorImpl, reprepareWorkspace, resolveWorkplace, resolveWorkspaceSetup, retryWorkspaceSetup, runWorkspaceSetup, teardownWorkspaceOnce, tidyWorktree, workplacePreview, workplaceStatus, workspaceBlocked, workspaceServiceImpl, workspaceServiceLogs, workspaceStatus |
| L | 34 | adapterTurn, archive, archiveImpl, archiveNow, automaticResume, continueStopped, create, createImpl, delete, deleteImpl, deleteNow, emitPrompt, handover, handoverDraft, launchAdapter, openStopped, promptWithSkill, purgeSessionFiles, purgeSessionSidecars, queueLifecycle, repair, repairImpl, repairNow, resume, resumeImpl, resumeNow, setArchived, setArchivedImpl, setAutoResumeOnLimit, setAutoResumeOnLimitImpl, setMetaImpl, trackPersistentWorker, trackTurn, withAttachments |
| S | 31 | activity, canDrain, chainWork, commitSteer, commitSteerMeta, configure, deliverQueued, drainNext, drainSlot, editQueuedImpl, endActivity, gebeInferenzFrei, hasSeenInput, inferenzEndpoint, inferenzVoll, inputInFlight, queued, queuedImpl, registerActivity, releaseInFlight, reserviereInferenz, scheduleDrain, scheduleInterruption, sendQueuedNow, sendQueuedNowImpl, steer, steerImpl, steerNow, submitAndWait, unqueue, unqueueImpl |
| H | 10 | park, parkFor, parkImpl, recoverAll, recoverAllImpl, runHeartbeat, runHeartbeatImpl, shutdownImpl, stop, stopImpl |
| infra | 2 | defaultMakeContext, makeContext |

Aliase in der Map, heute dünne Fassade/`Impl`-Paare (u. a. `setMeta`/`mainSyncApply`/
`workspaceService`/`editQueued`/`shutdown`/`bindWorker`): gleiche Zielgruppe; fehlen sie in
der Kette als eigener Rumpf, zählt das Skript sie nicht doppelt.

### Aufrufgraph

Erzeugt mit `node scripts/sessions-gruppen-graph.mjs` (optional `--json`). Test:
`scripts/sessions-gruppen-graph.test.mjs`. **39** Gruppe→Gruppe-Kanten; Mermaid im Skript-Output.

Schwerpunkte (Aufrufzahl): L→E 46, H→E 29, S→E 28, W→E 25 — E ist die gemeinsame Senke
(injiziert in Bauordnung).

```mermaid
flowchart LR
  E["E"] --> A & F & L & Q & S
  Q --> E & L
  F --> E & W
  A --> E & L & Q & S
  W --> E & L & Q
  L --> E & F & H & Q & S & W & I[infrastructure]
  S --> E & F & H & L & Q & W & I
  H --> E & F & Q & S & W & I
  I --> E & F & L
```

### Zyklen und Lösung

Jeder 2-Zyklus: **spätere→frühere** Gruppe = Funktionsübergabe in Bauordnung;
**frühere→spätere** = `SessionSignale`. Längere Zyklen (≤4) sind Kombinationen derselben
Kanten — gleiche Regel, keine Extra-Lösung.

| Zyklus | Lösung |
|---|---|
| A↔E | Bauordnung: emit*/persist an A; Signale: Artefakt/Titel nach Events |
| E↔F | Bauordnung: emit/status an F; Signale: Tool-/Freigabe-Hooks aus Events |
| E↔L | Bauordnung: E an L; Signale: selten E→L (Lifecycle-Nachlauf) |
| E↔Q | Bauordnung: E an Q; Signale: Q-Nachzug aus Events |
| E↔S | Bauordnung: E an S; Signale: Steuer-Nachlauf aus Events |
| H↔S | Bauordnung: S-Fns an H wo nötig; Signale: Halt/Heartbeat → Queue |
| L↔Q | Bauordnung: Q an L; Signale: Q→L nur Ausnahme |
| L↔S | Bauordnung: wechselseitig injizieren nach Bedarf; Signale für Drain/Steer-Rückweg |
| L↔W | Bauordnung: W an L; Signale: Workspace-Events zurück |
| L↔infrastructure | Bauordnung: makeContext an L; Signale: Context→Lifecycle |

### Coverage-Ausgangswert (12.12.2026)

Vollständiger `vitest --coverage`-Lauf über die sessions-Suite ist für den Schnittplan zu
teuer (viele Integrationstests). Proxy-Ausgangswert:

| Maß | Wert |
|---|---|
| Dateien `features/sessions/application/*.ts` | 29 |
| LOC (Summe) | 6 591 |
| Ketten-Methoden (Skript) | 171 |

Coverage-Befehl (wenn gemessen):

```bash
npx vitest run --coverage \
  apps/hub/test/features/sessions \
  --coverage.include='apps/hub/src/features/sessions/application/**'
```

### Freigabe (P112 M4)

- [x] sessions v2 Schnittplan — freigegeben: 12.12.2026 (Vertretung SiLenTTz wie M0/M1).
  Wartet: T112.52 (Gruppe H); T112.51 = steer/queue-flow; T112.50 Resume/Handover Nachzug offen.

## PWA session (EPIC-P112 T112.101)

Stand 14.12.2026, gemessen auf `main` nach T112.100.

### Ausgangswerte

| Größe | Wert |
|---|---|
| Lose Dateien (außerhalb der Schichtordner) | 46 Dateien, 5.188 Zeilen |
| Schon geschichtet | 52 Dateien |
| Baseline-Einträge `from: features/session` (N15) | 66: 59 `shared-nur-ausnahmeliste`, 7 `features-nicht-in-app` |
| Häufigste Ziele | `shared/api.ts` 25, `shared/ws.ts` 11, `app/route.ts` 6, `shared/clipboard-copy.ts` 4 |
| K2 (`scripts/k2-frame-lag.mjs 120`) | p95 24 ms, max 32 ms, 0 von 3.628 über 200 ms — siehe `docs/messlauf/2026-12-14-p112-t101-k2-ausgang.md` |

### Zuordnung und Reihenfolge

Ein PR je Abschnitt, in dieser Reihenfolge. Jeder PR läuft mit allen Gates, `vitest`
und den genannten E2E-Specs; Tests ändern nur Import-Zeilen.

| Abschnitt | Dateien → Ziel |
|---|---|
| a Reine Logik | `access-instruction` → domain. `run-progress`, `run-stats`, `pending-own` → domain. `code-search-request` → application. `tail-scroll` → infrastructure. `diff-lines` (`oversizeNote`), `format-usage` (`formatWindow`) → presentation. `event-filter` (`loadFilter`) → infrastructure. Weiterleitungen `tail-cache`, `event-blobs`, `copy-selection` entfallen. Typen aus `shared/api.ts`/`ws.ts` kommen aus `contracts` oder `domain/`. |
| b Zustand und Zugriff | `draft`, `last-prompt` → application (Ablage in infrastructure, Hooks in presentation). `session-api`, `use-session-api` → infrastructure/application. `frame.ts` → application (Hooks in presentation). `composer-facade` → application. |
| c Kleine Ansichten → presentation | `ContextBar`, `LiveStream`, `PinnedPrompt`, `QuickConfirm`, `StatusLine`, `StatusNote`, `WorkplaceBadge`, `BudgetTopUp`, `ReportPane`, `InterruptedBanner`, `RecoveryHandover`, `Handover`, `PcOpenNotice` |
| d Warteschlange und Einstellungen → presentation | `QueueList`, `PendingOwnChat`, `SessionApprovals`, `SessionConfigure`, `MainSyncModal` |
| e Diff und Befehle → presentation | `DiffPane` (zerlegen, > 300), `DiffReview` (zerlegen, > 300), `ChangesHead`, `HostCommands` |
| f Chat → presentation | `EventRow` (zerlegen, 510), `ChatTurns`, `Artifacts`, `SessionTail`, `runtime/WorkspaceRuntimePane` |
| g Restkanten | `session-deps.ts` auflösen; die Grenzverstöße der schon geschichteten Dateien (`shared/api.ts`, `ws.ts`, `app/route.ts`) über Ports und Dependencies; Texte nach R6 (`i18n.ts`). |

### Abhängigkeit zu T112.103 und T112.104

`app/wire-*.ts` holt heute an 21 Stellen nicht freigegebene `shared/`-Module über
`features/session/session-deps.ts`. Das ist eine Umgehung der Regel
`shared-nur-ausnahmeliste`, kein Zielbild. Abschnitt g kann die Datei erst
löschen, wenn diese Module einen Eigentümer haben (`app/` oder ein Feature).
Der Teil von T112.103/T112.104, der das entscheidet, läuft deshalb vor g.

### E2E-Specs

`session*.spec`, `steer`, `pause-queue`, `warteschlange-pc`, `recovery`, `handoff`,
`uebergabe-modal`, `quick-confirm`, `drafts`, `chat-zuege`, `chat-lesbarkeit`,
`chat-aeltere-laden`, `live-streaming`, `ergebnisse-im-chat`, `dateipfade-im-chat`,
`attachments`, `selection-copy`, `layout`, `dock-visibility`, `progress`,
`modell-wechsel-acp`, `workspace`, `herausloesen`, `notifications`, `commands`.

### Freigabe (P112 M6)

- [x] Schnittplan PWA-`session` — freigegeben: 14.12.2026 (SiLenTTz, pauschale
  Freigabe im Auftrag »alle offenen Punkte nacheinander abarbeiten«; der Plan
  wurde nicht einzeln gegengelesen).
