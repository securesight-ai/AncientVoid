# Architektur

**Art:** erklaerung

Stand: 2026-12-14. Zielbild und Durchsetzung:
[ADR-0146](adr/0146-feature-schichten-architektur.md) (Feature-Schichten,
akzeptiert; ersetzt [ADR-0020](adr/0020-modular-monolith-structure.md)).
Umbau: [EPIC-P101](../epics/EPIC-P101-architektur-feature-schichten.md), Backend aus
`packages/core` (seit T106.67 gelöscht): [EPIC-P106](../epics/EPIC-P106-backend-umzug-aus-core.md).
Rest zur Note 1 (Zielstruktur §3.4, Messlatte N1–N19, `check:architektur`):
[EPIC-P112](../epics/EPIC-P112-architektur-note-1.md).
Feature anlegen: [`howto-feature-anlegen.md`](howto-feature-anlegen.md).
Abweichungen = ADR-Pflicht. Messlatten K1–K10: PRD §9; Architektur-Note: N1–N19.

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
  main.ts · index.ts                  Einstieg; Paket-Tür
  composition/<feature>.ts            bindet Ports (≤ 150 Z.)
  composition/disabled/               laute Null-Objekte (nie stilles No-op)
  features/<feature>/
    domain/                           Regeln, Zustände — rein, kein I/O
    application/                      Use Cases + Ports
    infrastructure/                   DB/FS/JSONL/tmux — implementiert Ports
    presentation/                     HTTP, WS, hubctl-Befehle
    config.ts · index.ts              Schema; öffentlich nur application-API
  shared/                             nur .shared-allowlist.json (logging, session)
  # kein platform/, modules/, route-context.ts (P112 §3.4 / N8)
apps/pwa/src/
  app/                                Shell, Router, Fenster — Composition
  features/<feature>/                 dieselben vier Schichten + i18n.ts
  shared/                             logging, session, ui, i18n-Laufzeit
packages/contracts/                   API-DTOs + Adapter-SPI — nur Typen
packages/adapters|workers|loops|models/  Plugins nur über contracts
apps/hubctl · broker · gateway-mcp · companion · site   eigene Programme neben Hub und PWA
```

Das frühere `packages/core` ist nach `apps/hub/src/features/*` umgezogen und gelöscht
(EPIC-P106, T106.67). Infrastruktur bindet über Häfen und `composition/wire*`; es gibt
keinen gemeinsamen Routen-Kontext mehr: jede Route deklariert ihre eigenen schmalen
Deps. Der Hub-Boot läuft in Stufen (`composition/hub.ts`). `hubctl` ist presentation des Backends und nutzt die
öffentliche application-API. Vorlagen: `features/vault` auf beiden Seiten, im Backend
die bereits umgezogenen Module (u. a. access, devices, inference, workspace).

### Offen in der PWA (Stand 2026-12-14, gemessen mit `check:architektur`)

Das Bild oben ist im Backend bis auf einzelne `presentation/`-Dateien erreicht,
in der PWA noch nicht ganz:

- Wenige `presentation/`-Dateien machen noch selbst I/O, im Hub und in der PWA
  (N19, T112.119).
- `pwa/shared/` enthält noch lose Dateien außerhalb der Ausnahmeliste, darunter
  `api.ts` (N13, T112.104).
- Die Texte der meisten Features liegen noch in `shared/i18n/`; nur wenige
  Features haben eine eigene `i18n.ts` (N14).
- `app/` und `features/session` haben noch Baseline-Einträge (N15, T112.102/.103).

Den aktuellen Stand liefert `node scripts/check-architektur.mjs --status`; die
Zahlen stehen bewusst nicht hier, weil sie mit jedem PR sinken.

### Schichtregeln

| Schicht | darf | darf nicht |
|---|---|---|
| presentation | application desselben Features | infrastructure, fremde Features, I/O (N19) |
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
Decorators/Container. Details: EPIC-P101 §3.8. Der frühere Routen-Kontext
(`RouteDeps`) ist mit T106.67 gelöscht.

## Pakete & Abhängigkeitsrichtung

```
@ancientvoid/contracts   ← Hub-Features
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
Config-Keys, `_migrations`. Tabellen und Migrationen liegen je Feature
(`features/<f>/infrastructure/migrations.ts`), zusammengesetzt in
`composition/db.ts` und `composition/migrations.ts`. Bestands-DBs ohne
Datenverlust (Snapshot `apps/hub/test/fixtures/db-schema.sql`).

## Durchsetzung

| Stufe | Werkzeug |
|---|---|
| Editor | Grenzregeln (`eslint-plugin-boundaries` / `no-restricted-imports`); kein `eslint-disable` dafür |
| pre-push | lint, typecheck, `check:arch`, `check:di` |
| Gate / CI | dazu `check:feature-cycles`, `check:shared-allowlist`, `check:max-lines`, `check:core-migration` (Inventar, Regeln je Modul, Sperrklinke gegen main), `check:architektur` (N1–N19, nie schlechter als main), Sperrklinken |
| Review | Selbst-Merge nach grünem `verify`; ein Reviewer ist der eigene Agent (Ruleset `main-gate`, kein CODEOWNERS mehr) |

Es gibt keine Baselines mehr (T112.110): `.dependency-cruiser-known-violations.json`,
`eslint-suppressions.json` und `.max-lines-exceptions.json` sind gelöscht, `check:arch-ratchet`
meldet jede wieder auftauchende Datei. Codemod: `scripts/move-feature.mjs`.

## Entscheidungs-Log

Strukturentscheidungen: [ADR-0146](adr/0146-feature-schichten-architektur.md),
Übergang [ADR-0020](adr/0020-modular-monolith-structure.md). Alle weiteren
ADRs: `docs/adr/`. Neue Architekturentscheidungen: ADR + PR.
