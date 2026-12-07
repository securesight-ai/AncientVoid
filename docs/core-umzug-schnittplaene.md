# Schnittpläne für die großen core-Module (EPIC-P106, M4)

**Art:** referenz

Jeder Abschnitt ist ein Vorschlag, den ein Mensch freigibt (M4); erst dann zieht das Modul um.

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
| `components/net.ts` | infrastructure | `fetchJson` mit Prüfung der Registry-URL |
| `components/local.ts`, `components/search.ts` | infrastructure | lesen Registries aus dem Dateisystem |
| `store.ts`, `render.ts` | infrastructure | Mockup-Dateien lesen und schreiben, HTML mit CSP rendern |
| `verify.ts` | infrastructure | liest und schreibt Prüfberichte; der Ablauf ruft domain (`runGates`) und `render.ts` |
| `worktrees.ts` | infrastructure | `git worktree list` |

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

## Freigabe (M4)

Je Modul hakt ein Mensch ab und trägt `freigegeben:` in die Umzugsaufgabe ein.

- [ ] mockups — T106.39
- [ ] devices — T106.35
- [ ] discovery — T106.37
- [ ] inference — T106.51 (Reihenfolge beachten)
- [ ] workspace — T106.41 (drei PRs)
