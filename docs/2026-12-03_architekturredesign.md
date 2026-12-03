# Architekturredesign AncientVoid — Vorschlag 2026-12-03

Vorschlag zur [Architekturanalyse](2026-12-03_architekturanalyse.md).
Umsetzungsplan: [EPIC-P101](../epics/EPIC-P101-architektur-feature-schichten.md).
Wird er angenommen, braucht er ADR-0146 (ersetzt ADR-0020).

**Kern:** Erst Fach, dann Schicht. Frontend und Backend bestehen aus Features,
jedes Feature hat vier Schichten, und jede verbotene Importrichtung bricht den
Build — im Editor, vor dem Push und in CI.

**Leitsatz (Nutzerentscheid 03.12.2026):** `shared/` ist ein **Anti-Pattern**.
Lieber Code je Feature doppelt als ein großer gemeinsamer Bereich, von dem
alles abhängt. `shared/` enthält nur eine kurze, benannte Ausnahmeliste:
**Logging** und **Session-Handling** auf beiden Seiten, im Frontend zusätzlich
**UI-Grundbausteine** und die **i18n-Laufzeit**. Jede weitere Ausnahme
genehmigen nur Menschen in drei Stufen (ADR-Antrag, Akzeptanz,
Code-Owner-Review); **ein Agent darf keine Ausnahme genehmigen oder
eintragen**. Genehmigungsweg: EPIC-P101 §3.2.

## Zielbild

```mermaid
flowchart LR
  subgraph FE["Frontend · apps/pwa"]
    direction TB
    APP["app/ · Shell, Router, Fenster<br/>Composition Root"]
    subgraph FEF["features/*"]
      FP[presentation] --> FA[application] --> FD[domain]
      FI[infrastructure] --> FA
    end
    FSH["shared/ · logging, session, ui, i18n-Laufzeit"]
    APP --> FEF --> FSH
  end
  subgraph BE["Backend · apps/hub"]
    direction TB
    MAIN["main.ts + composition/<br/>Composition Root: bindet Ports"]
    subgraph BEF["features/*"]
      BP[presentation] --> BA[application] --> BD[domain]
      BI[infrastructure] --> BA
    end
    KER["shared/ · nur logging + session"]
    MAIN --> BEF --> KER
  end
  CON["packages/contracts · API-DTOs + Adapter-SPI"]
  PLG["packages/adapters · workers · loops"]
  FI -- "HTTP / WS" --> BP
  FEF -.-> CON
  BEF -.-> CON
  PLG -.-> CON
  BI --> PLG
```

## Struktur

```text
apps/hub/src/                       Backend (Name bleibt wegen Betriebspfaden)
  main.ts                           nur Reihenfolge: wire…(), startAll, stopAll
  composition/<feature>.ts          Composition Root: bindet Ports an Implementierungen (je Feature)
  composition/adapters/, disabled/  fremdes Feature → eigener Port; laute Null-Objekte
  features/<feature>/
    domain/                         Regeln, Statusmaschinen, Werte — rein, kein I/O
    application/                    Use Cases + Ports (Interfaces), die das Feature braucht
    infrastructure/                 eigene Tabellen + Migrationen, JSONL, tmux, Dateisystem
    presentation/                   HTTP-Routen, WS, hubctl-Befehle
    config.ts                       eigenes Config-Schema (Ausschnitt aus hub.config.json)
    index.ts                        öffentlich: nur application/index
  shared/
    logging/                        Logger
    session/                        Port „Session-Kontext“ (Session lesen, Arbeitsverzeichnis,
                                    Ereignisse abonnieren) + Auth; implementiert von features/sessions
apps/pwa/src/                       Frontend
  app/                              Shell, Router, Fenster, Theme — verdrahtet und injiziert
  features/<feature>/
    domain/  application/  infrastructure/  presentation/
    i18n.ts                         eigene Texte (de/en) statt zentraler Textdatei
    index.ts
  shared/                           nur Einträge aus .shared-allowlist.json
    logging/
    session/                        Token, Geräte-Lease, HTTP-/WS-Verbindung mit Auth,
                                    aktuelle Session
    ui/                             fachfreie UI-Grundbausteine
    i18n/                           nur die Laufzeit; Texte liegen je Feature
packages/contracts/                 bleibt: API-Vertrag Frontend ↔ Backend, Adapter-SPI — nur Typen
packages/adapters|workers|loops/    bleiben: Infrastruktur-Plugins, nur über contracts
```

`packages/core` geht schrittweise in `apps/hub/src/features/*` auf. `hubctl`
wird eine zweite presentation (CLI) und nutzt die öffentliche application-API
statt `HubDatabase` direkt.

### Was aus den heutigen gemeinsamen Bereichen wird

| Heute | Umfang | Ziel |
|---|---|---|
| `pwa/shared/api.ts` | 1852 Z., 112 Importeure, Typkopien aus contracts | je Feature `infrastructure/api.ts`; Token/HTTP-Basis nach `shared/session`; Typkopien entfallen (contracts direkt) |
| `pwa/shared/i18n` | 5634 Z., 143 Importeure | Texte je Feature (`i18n.ts`); Laufzeit bleibt in `shared/i18n` (E1) |
| `pwa/shared/ui` | 612 Z., 106 Importeure | bleibt `shared/ui` (E1), nur fachfreie Grundbausteine |
| übrige `pwa/shared/*` (audio, stt, clipboard, speech …) | ~4300 Z. | in das Feature, das sie nutzt; bei mehreren Nutzern: kopieren |
| `core/platform/db.ts` | 785 Z., alle Migrationen | Verbindung in `main.ts`; Tabellen und Migrationen je Feature |
| `core/platform/config.ts` | 613 Z., ganzes Schema | Schema-Ausschnitt je Feature; `main.ts` setzt zusammen |
| `core/platform/eventstore.ts` | 316 Z. | `features/sessions/infrastructure`; Zugriff anderer über `shared/session` |
| `core/platform/logger.ts` | 68 Z. | `shared/logging` |
| `hub/route-context.ts` | 48 Felder an alle Routen | entfällt; jedes Feature bekommt in `composition/<feature>.ts` nur seine Ports |

## Schichten und erlaubte Richtungen

| Schicht | Verantwortung | darf importieren | darf nicht |
|---|---|---|---|
| presentation | HTTP/WS/CLI bzw. Komponenten | application desselben Features | infrastructure, fremde Features |
| application | Use Cases, Ports, Ablauf | domain desselben Features, `shared/*` | infrastructure, presentation, andere Features, `node:*`, `fetch` |
| domain | Regeln, Zustände, Werte | nur domain desselben Features, `contracts`-Typen | alles andere; kein `node:*`, keine Uhr, kein Zufall (werden injiziert) |
| infrastructure | implementiert Ports | application (Ports), domain, `shared/*` | presentation |
| Composition Root | bindet Interfaces an Implementierungen | alles | — (nur `composition/` + `main.ts` bzw. `app/`) |

Zwischen Features gibt es **keine Importe** (Regel `features-isoliert`).
Verbunden wird ausschließlich in der Composition Root:

- **Frontend:** „Öffne X“ läuft über Routen (`#/dateibaum?pfad=…`), nicht über
  Importe. Fensteraktionen (abdocken, Kachel öffnen) injiziert `app/` als
  Callbacks. Die globalen `CustomEvent`s entfallen, ohne einen Ersatz-Bus
  in `shared/`.
- **Backend:** Braucht Feature A etwas von B, definiert A einen Port in seiner
  application; `composition/<A>.ts` steckt B dahinter. A importiert B nicht.

## Inversion of Control und Dependency Injection

Reine Dependency Injection ohne Bibliothek: Jedes Feature hat genau eine
Fabrik `create<F>Feature(deps)` mit Pflichtfeldern; Interfaces liegen beim
Verbraucher (`application/ports.ts`); gebunden wird nur in
`apps/hub/src/composition/<feature>.ts`, `main.ts` regelt nur Reihenfolge,
Start und Stopp. Keine Nachinjektion, kein Service-Locator, kein Container,
keine Decorators (Node strip-types parst sie nicht). Abgeschaltet heißt ein
lautes Null-Objekt, nie `undefined`. Rückwege werden Abonnements.

Alle neun Regeln D1–D9 sind technisch erzwungen (dependency-cruiser,
`check:di`, ESLint, `composition.test.ts`) — Tabelle, Code-Skizze und
Auslöser für den Ausweg `typed-inject`:
[EPIC-P101 §3.8](../epics/EPIC-P101-architektur-feature-schichten.md).

## Durchsetzung: Verstoß bricht den Build

| Stufe | Werkzeug | heute | neu |
|---|---|---|---|
| Editor | `eslint-plugin-boundaries` | fehlt | Verstoß rot beim Tippen |
| pre-push-Hook | lint, typecheck, `check:arch` | ohne `check:arch` | `check:arch` dazu |
| CI `verify` (Pflicht-Check) | `dependency-cruiser`, `check:di`, `composition.test.ts` | läuft, Schichtregeln fehlen | Schicht-, Feature-, Shared-, DI- und Zyklusregeln |
| `main` | Branch-Schutz | Pflicht-Check `verify` | unverändert |

Damit die Regeln nicht umgangen werden: `eslint-disable` für Grenz-Regeln ist
verboten, und Änderungen an `.dependency-cruiser.cjs`, `.shared-allowlist.json`
und `apps/*/src/shared/**` brauchen ein Code-Owner-Review durch einen
Menschen. `check:shared-allowlist` weist zusätzlich jeden Agenten-Commit ab,
der die Allowlist ändert oder eine Datei in `shared/` neu anlegt.

Regel-Skizze (`$1` = `hub|pwa`, `$2` = Feature):

```js
const F = "^apps/(hub|pwa)/src/features/([^/]+)/";
[
  { name: "domain-rein", from: { path: F + "domain/" },
    to: { pathNot: ["^apps/$1/src/features/$2/domain/", "^packages/contracts/"] } },
  { name: "application-ohne-infra", from: { path: F + "application/" },
    to: { path: "/(infrastructure|presentation)/" } },
  { name: "presentation-ohne-infra", from: { path: F + "presentation/" },
    to: { path: "/infrastructure/" } },
  { name: "features-isoliert", from: { path: F },
    to: { path: "^apps/(hub|pwa)/src/features/[^/]+/", pathNot: "^apps/$1/src/features/$2/" } },
  { name: "verdrahtung-nur-in-composition",
    from: { pathNot: ["^apps/hub/src/(composition/|main\\.ts$)", "^apps/pwa/src/app/", "^apps/(hub|pwa)/src/features/"] },
    to: { path: "^apps/(hub|pwa)/src/features/[^/]+/(index\\.ts$|infrastructure/)" } },
  { name: "composition-nur-aus-main", from: { pathNot: "^apps/hub/src/(composition/|main\\.ts$)" },
    to: { path: "^apps/hub/src/composition/" } },
  { name: "keine-di-container", from: {},
    to: { path: "node_modules/(tsyringe|inversify|typedi|awilix|@nestjs)/" } },
  { name: "features-nicht-in-app", from: { path: F },
    to: { path: "^apps/pwa/src/app/" } },
  // Liste aus .shared-allowlist.json erzeugt — Änderung nur über den Genehmigungsweg
  { name: "shared-nur-ausnahmeliste", from: { path: "^apps/(hub|pwa)/src/" },
    to: { path: "^apps/(hub|pwa)/src/shared/", pathNot: "^apps/[^/]+/src/shared/(logging|session|ui|i18n)/" } },
]
// dazu: options.tsPreCompilationDeps = true (Typ-Importe zählen mit)
```

Zyklen zwischen Features prüft ein eigenes `check:feature-cycles`
(Modulgraph mit Tarjan-SCC), weil `dependency-cruiser` nur Dateizyklen sieht.

## Umbau ohne Big Bang

| Phase | Inhalt | Ergebnis |
|---|---|---|
| 0 Leitplanken | Regeln + Baseline (`--ignore-known`), Sperrklinke gegen wachsende Baseline, `check:arch` im pre-push, Editor-Plugin, Größengrenze, Umzugs-Codemod | **neue Verstöße ab sofort unmöglich** |
| 1 Frontend-Rahmen | Fenster/Shell nach `app/`, Integration über Routen und injizierte Callbacks, `CustomEvent`s raus, `shared/session` | der 26er-Zyklus bricht |
| 2 Pilot | `vault` in vier Schichten auf beiden Seiten, eigene Texte, eigene Tabellen | Vorlage für alle Features |
| 3 sessions Backend | `SessionManager` in Use Cases + Ports; `shared/session` als Port | größter Hotspot weg |
| 4 session Frontend | `SessionTail` in presentation + application-Hooks | zweitgrößter Hotspot weg |
| 5 Rest | übrige Features, `shared/` auf die Ausnahmeliste, Baseline auf null | Q1–Q5 erfüllt |

Details, Aufgaben und Premortem: [EPIC-P101](../epics/EPIC-P101-architektur-feature-schichten.md).

## Entscheidungen

- **E1 (entschieden 03.12.2026):** UI-Grundbausteine und i18n-Laufzeit sind
  Ausnahmen in `shared/` des Frontends. Doppelte Logik sieht niemand, doppelte
  Buttons sieht jeder. Die Texte wandern trotzdem ins Feature.
- **E2 (entschieden 03.12.2026):** „Session-Handling“ = Anmeldung/Token,
  Geräte-Lease, Verbindung sowie lesender Zugriff auf die aktuelle
  Agent-Session.

## Offene Entscheidungen

- `apps/hub` umbenennen in `apps/backend`? Vorschlag: nein, Betriebspfade
  (systemd, `fleet-deploy.sh`, `pwaDir`) hängen am Namen.
- `hubctl` als presentation des Backends statt eigenes Paket mit
  core-Zugriff? Vorschlag: ja.
