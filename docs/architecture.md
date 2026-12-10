# Architektur

**Art:** erklaerung

Stand: 2026-12-10. Zielbild und Durchsetzung:
[ADR-0146](adr/0146-feature-schichten-architektur.md) (Feature-Schichten,
akzeptiert; ersetzt [ADR-0020](adr/0020-modular-monolith-structure.md)).
Umbau: [EPIC-P101](../epics/EPIC-P101-architektur-feature-schichten.md), Backend aus
`packages/core`: [EPIC-P106](../epics/EPIC-P106-backend-umzug-aus-core.md).
Feature anlegen: [`howto-feature-anlegen.md`](howto-feature-anlegen.md); Modul aus core
umziehen: [`how-to-modul-aus-core-umziehen.md`](how-to-modul-aus-core-umziehen.md).
Abweichungen = ADR-Pflicht. Messlatten K1–K10: PRD §9.

## Topologie

```
Handy (PWA) ── Tailscale serve (HTTPS) ──> Hub-Daemon (Node, loopback)
                                              │
                                   AdapterRegistry · WorkerRunner
                                              │
                                    data/sessions/<id>/
                                    events.jsonl · snapshot.json · blobs/
```

## Code-Struktur (ADR-0146)

Erst Fach, dann Schicht. Frontend und Backend bestehen aus **Features**;
jedes Feature hat bis zu vier Schichten. Verbotene Importrichtungen brechen
Editor, pre-push und CI (`check:arch`, `check:di`, `check:feature-cycles`,
Lint-Grenzregeln). Leere Schichten entfallen.

```
apps/hub/src/                         Backend (Name bleibt: Betriebspfade)
  main.ts                             nur wire…(), startAll, stopAll
  composition/<feature>.ts            bindet Ports (≤ 150 Z.)
  composition/disabled/               laute Null-Objekte (nie stilles No-op)
  features/<feature>/
    domain/                           Regeln, Zustände — rein, kein I/O
    application/                      Use Cases + Ports
    infrastructure/                   DB/FS/JSONL/tmux — implementiert Ports
    presentation/                     HTTP, WS, hubctl-Befehle
    config.ts · index.ts              Schema; öffentlich nur application-API
  shared/                             nur .shared-allowlist.json (logging, session)
apps/pwa/src/
  app/                                Shell, Router, Fenster — Composition
  features/<feature>/                 dieselben vier Schichten + i18n.ts
  shared/                             logging, session, ui, i18n-Laufzeit
packages/contracts/                   API-DTOs + Adapter-SPI — nur Typen
packages/adapters|workers|loops/      Plugins nur über contracts
```

`packages/core` wandert Modul für Modul nach `apps/hub/src/features/*`
(EPIC-P106; Stand: `npm run check:core-migration -- --status`). Bis T106.67 gelten
für core die ADR-0020-Regeln. Große Module (workspace, fabric, sessions) kommen in
gestapelten PRs; Infrastruktur bindet über Häfen und `composition/wire*`, nicht über
neue `RouteDeps`-Felder. `hubctl` ist presentation des Backends und nutzt die
öffentliche application-API. Vorlagen: `features/vault` auf beiden Seiten, im Backend
die bereits umgezogenen Module (u. a. access, devices, inference, workspace).

### Schichtregeln

| Schicht | darf | darf nicht |
|---|---|---|
| presentation | application desselben Features | infrastructure, fremde Features |
| application | domain, `shared/*` (Allowlist) | infrastructure, presentation, andere Features, `node:*`, `fetch` |
| domain | domain desselben Features, `contracts`-Typen | alles andere; Uhr/Zufall injiziert |
| infrastructure | Ports, domain, `shared/*` | presentation |
| Composition | alles | nur `composition/` + `main.ts` bzw. `app/` |

Zwischen Features **keine Importe** (auch keine Typen). Verbindung nur in der
Composition Root: Frontend über Routen und injizierte Callbacks aus `app/`
(Features importieren nie `app/`); Backend über Ports, die
`composition/<A>.ts` an B bindet. Kein Feature-Bus, keine globalen
`ancientvoid:*`-CustomEvents.

### `shared/` — Anti-Pattern mit Ausnahmeliste

Standard ist Kopie je Feature. `shared/` nur für Einträge in
`.shared-allowlist.json` (Logging, Session-Handling; Frontend zusätzlich
UI-Grundbausteine und i18n-Laufzeit). Weitere Ausnahmen: ADR → menschliche
Akzeptanz → Code-Owner-PR. Agenten tragen nichts ein und legen nichts Neues
unter `shared/` an ([AGENTS.md](../AGENTS.md) Regel 7).

### Dependency Injection (D1–D9)

Ohne DI-Bibliothek: Port in `application/ports.ts`, Implementierung in
`infrastructure/`, Bindung nur in `composition/<feature>.ts`. Je Feature
`create<F>Feature(deps)` mit genau einem Parameter und Pflichtfeldern. Keine
Nachinjektion (`enable*`/`inject*`/`set*Deps`), kein Service-Locator, keine
Decorators/Container. Details: EPIC-P101 §3.8. Übergang: `RouteDeps` ist der
Service-Locator der noch nicht umgezogenen Routen; er schrumpft mit jedem Umzug,
neue Felder sperrt die Sperrklinke von `check:core-migration`.

## Pakete & Abhängigkeitsrichtung

```
@ancientvoid/contracts   ← Hub-Features / (Übergang) @ancientvoid/core
       ↑
       ├── @ancientvoid/workers
       ├── @ancientvoid/adapter-*
       ├── @ancientvoid/loop-*
       └── @ancientvoid/models
```

Abhängigkeiten zeigen nur zu contracts, nie quer zwischen
Implementierungspaketen. Adapter importieren ausschließlich contracts und
sehen nur `AdapterContext`.

## Laufzeit-Kern (Verhalten unverändert)

- **EventStore:** `events.jsonl` append-only; K5 (> 4 KB → Blob); gebatchtes
  fsync; `replay()` überspringt torn Zeilen.
- **Sessions:** Statusmaschine idle→…→stopped/error; jede Änderung als
  System-Event + Snapshot; `recoverAll()` (K7, Ziel < 3 s).
- **WorkerRunner:** tmux default, process-Fallback; Adapter nur über Registry.
- **Hub:** Fastify REST + WS-Tail (Seq, Resync, drop-on-slow); Device-Token /
  Einmal-Ticket am Tail (ADR-0124); PWA statisch aus `pwaDir`.
- **PWA:** Preact, dark-first; Projection über WS-Deltas, kein Client-State-
  Monolith.

Persistenz (SQLite `node:sqlite`): Session-Index, Device-Token-Hashes,
Config-Keys, `_migrations`. Tabellen und Migrationen wandern je Feature;
bestehende bleiben bis T106.65 in `core/platform/db.ts`. Bestands-DBs ohne
Datenverlust (Snapshot `apps/hub/test/fixtures/db-schema.sql`).

## Durchsetzung

| Stufe | Werkzeug |
|---|---|
| Editor | Grenzregeln (`eslint-plugin-boundaries` / `no-restricted-imports`); kein `eslint-disable` dafür |
| pre-push | lint, typecheck, `check:arch`, `check:di` |
| Gate / CI | dazu `check:feature-cycles`, `check:shared-allowlist`, `check:max-lines`, `check:core-migration` (Inventar, Regeln je Modul, Sperrklinke gegen main), Sperrklinken |
| Review | Code-Owner-Freigabe für `packages/core/**` und die Wächterdateien (`CODEOWNERS`, Ruleset `main-gate`) |

Baselines (`--ignore-known`, Zyklus-/Zeilen-Ausnahmen) schrumpfen nur;
T106.67 entfernt die core-Einträge. Codemod: `scripts/move-feature.mjs`.

## Entscheidungs-Log

Strukturentscheidungen: [ADR-0146](adr/0146-feature-schichten-architektur.md),
Übergang [ADR-0020](adr/0020-modular-monolith-structure.md). Alle weiteren
ADRs: `docs/adr/`. Neue Architekturentscheidungen: ADR + PR.
