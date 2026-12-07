# Architektur

**Art:** erklaerung

Stand: 2026-12-03. Zielbild und Durchsetzung:
[ADR-0146](adr/0146-feature-schichten-architektur.md) (Feature-Schichten;
ersetzt nach Akzeptanz [ADR-0020](adr/0020-modular-monolith-structure.md)).
Umbau: [EPIC-P101](../epics/EPIC-P101-architektur-feature-schichten.md).
Feature anlegen: [`howto-feature-anlegen.md`](howto-feature-anlegen.md).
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

`packages/core` wandert schrittweise nach `apps/hub/src/features/*` (EPIC-P106;
ADR-0020-Regeln für die verbleibenden Kernmodule gelten weiter). Stand: 15 von
47 Kernmodulen sind draussen — `artifacts`, `attachments`, `commands`,
`desktop`, `diagnostics`, `fleet`, `git-graph`, `graph`, `identity`,
`observability`, `platform`, `player`, `push`, `skills`, `vcs` (Zählweise:
`check:core-migration`, Inventar in `.core-migration.json`). Besitz: die
Instanz einer Fläche hält `composition/<feature>.ts`, das Feature liefert eine
Fabrik `create<Feature>Feature(ports)` mit genau einem Pflicht-Objekt
(`check:di` D4); `composition/legacy.ts` ruft nur noch diese Verdrahtung und
wächst nicht (Zeilenlatte).

Was im Kern bleibt, ist **Werkzeug und Plumbing**, nicht Fachfläche: Text-
und Büroformat-Auslese (`platform/extract.ts`) sowie die Einstellungs-Tabelle
(`platform/settings-store.ts`). Teilt ein Kernmodul Verfahren mit einer
Hub-Fläche, steht der Hafen in
`packages/contracts` (Muster: `TrailBridge` für entire, `AttachmentGriff` für
media) — Kernmodul und Feature importieren einander nie. `hubctl` ist
presentation des Backends und nutzt die öffentliche application-API.
Pilot-Vorlage: `features/vault` auf beiden Seiten.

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
Decorators/Container. Details: EPIC-P101 §3.8.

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
Bestands-DBs ohne Datenverlust.

## Durchsetzung

| Stufe | Werkzeug |
|---|---|
| Editor | Grenzregeln (`eslint-plugin-boundaries` / `no-restricted-imports`); kein `eslint-disable` dafür |
| pre-push | lint, typecheck, `check:arch`, `check:di` |
| Gate / CI | dazu `check:feature-cycles`, `check:shared-allowlist`, `check:max-lines`, Sperrklinken |

Baselines (`--ignore-known`, Zyklus-/Zeilen-Ausnahmen) schrumpfen nur;
T101.31 entfernt sie. Codemod: `scripts/move-feature.mjs`.

## Entscheidungs-Log

Strukturentscheidungen: [ADR-0146](adr/0146-feature-schichten-architektur.md),
Übergang [ADR-0020](adr/0020-modular-monolith-structure.md). Alle weiteren
ADRs: `docs/adr/`. Neue Architekturentscheidungen: ADR + PR.
