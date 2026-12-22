# ADR-0146 — Feature-Schichten-Architektur

**Status:** akzeptiert (04.12.2026, SiLenTTz — ausdrückliche Nutzerfreigabe im
Auftrag „Du hast alle 4 Freigaben“; ein Agent hat sie nur protokolliert, nicht
erteilt) · **Ersetzt:** [ADR-0020](0020-modular-monolith-structure.md)
(Regeln für `packages/core` gelten bis EPIC-P101 T101.30) · **Bezug:**
[EPIC-P101](../../epics/EPIC-P101-architektur-feature-schichten.md),
[Architekturanalyse](../2026-12-03_architekturanalyse.md),
[Architekturredesign](../2026-12-03_architekturredesign.md) · **Betrifft:**
`apps/hub`, `apps/pwa`, `apps/hubctl`, schrittweise Auflösung von
`packages/core`, `.dependency-cruiser.cjs`, Composition Root, `shared/`

## Kontext

ADR-0020 hat den Code nach Fach (Module mit `index.ts`) geschnitten und
Grenzen im Gate geprüft. Das reicht nicht mehr:

- `pwa/shared` ist ~12.700 Zeilen groß (`api.ts` mit 112, `i18n` mit 143,
  `ui` mit 106 Importeuren) und koppelt jedes Feature an jedes andere.
- `core/platform` hält DB mit allen Migrationen und das ganze Config-Schema;
  14 Module hängen daran.
- `SessionManager` (4131 Z. in drei Vererbungsdateien) und
  `SessionTail.tsx` (3226 Z.) sind Datei-, keine Verantwortungsschnitte.
- `main.ts` verdrahtet mit Positionsparametern, Nachinjektion und
  `RouteDeps` als Service-Locator; Feature-Zyklen (PWA-SCC = 26) und
  gegenseitige Importe bleiben möglich.

Nutzerentscheid vom 03.12.2026: **Code je Feature zu duplizieren ist in
Ordnung; es entsteht kein großer gemeinsamer Bereich, von dem alles
abhängt.** `shared/` gilt als Anti-Pattern. Ausnahmen genehmigen nur
Menschen, nie ein Agent.

## Entscheidung

**Features mit vier Schichten, Grenzen erzwungen, reine DI ohne Bibliothek.**
Frontend und Backend bestehen aus Features; jedes Feature hat die Schichten
presentation, application, domain und infrastructure. Jede verbotene
Importrichtung bricht den Build — im Editor, vor dem Push und in CI. Das
Produktverhalten ändert sich nicht.

### Struktur

```text
apps/hub/src/                       Backend — Name bleibt (Betriebspfade:
                                    systemd, fleet-deploy.sh, pwaDir)
  main.ts                           nur Reihenfolge: wire…(), startAll, stopAll
  composition/<feature>.ts          bindet Ports an Implementierungen
  composition/adapters/, disabled/  fremdes Feature → Port; laute Null-Objekte
  features/<feature>/
    domain/                         Regeln, Zustände, Werte — rein, kein I/O
    application/                    Use Cases + Ports (Interfaces)
    infrastructure/                 Tabellen/Migrationen, JSONL, tmux, FS
    presentation/                   HTTP-Routen, WS, hubctl-Befehle
    config.ts                       eigenes Config-Schema
    index.ts                        öffentlich: nur application-API
  shared/                           nur Einträge aus .shared-allowlist.json
    logging/                        Logger
    session/                        Port „Session-Kontext“ + Auth
apps/pwa/src/
  app/                              Shell, Router, Fenster, Theme (Composition)
  features/<feature>/               dieselben vier Schichten + i18n.ts + index.ts
  shared/                           logging, session, ui, i18n-Laufzeit
packages/contracts/                 bleibt: API-DTOs + Adapter-SPI — nur Typen
packages/adapters|workers|loops/    bleiben: Plugins nur über contracts
```

`packages/core` geht schrittweise in `apps/hub/src/features/*` auf.
**`hubctl` ist presentation des Backends** (CLI) und nutzt die öffentliche
application-API — kein direkter Zugriff auf `HubDatabase` / core-Interna.
Leere Schichten entfallen; die Regeln prüfen Richtungen, nicht die Existenz
von Ordnern.

### Schichtregeln

| Schicht | darf importieren | darf nicht |
|---|---|---|
| presentation | application desselben Features | infrastructure, fremde Features |
| application | domain desselben Features, `shared/*` (Allowlist) | infrastructure, presentation, andere Features, `node:*`, `fetch` |
| domain | nur domain desselben Features, `contracts`-Typen | alles andere; kein `node:*`, keine Uhr, kein Zufall (injiziert) |
| infrastructure | application (Ports), domain, `shared/*` | presentation |
| Composition Root | alles | nur `composition/` und die Einstiegspunkte (`main.ts`, `index.ts`, `apps/hubctl/src/cli.ts`) bzw. `app/` |

Zwischen Features gibt es **keine Importe** (auch keine Typen). Verbunden
wird ausschließlich in der Composition Root:

- **Frontend:** Navigation über Routen; Fensteraktionen injiziert `app/` als
  Callbacks. Globale `CustomEvent`s (`ancientvoid:*`) entfallen; es entsteht
  kein Bus in `shared/`. Features importieren nie aus `app/`
  (`features-nicht-in-app`).
- **Backend:** Braucht Feature A etwas von B, definiert A einen Port;
  `composition/<A>.ts` steckt B dahinter. A importiert B nicht.

### `shared/` — Anti-Pattern mit Ausnahmeliste

Standard ist die Kopie je Feature. `shared/` gibt es nur für Einträge in
`.shared-allowlist.json`. Fachlich entschieden am 03.12.2026 (E1, E2):

| Ausnahme | Backend | Frontend |
|---|---|---|
| `shared/logging` | Logger | Logger |
| `shared/session` | Port „Session-Kontext“ (lesen, Arbeitsverzeichnis, Ereignisse) + Auth; implementiert von `features/sessions` | Token, Geräte-Lease, HTTP-/WS mit Auth, aktuelle Session |
| `shared/ui` | — | fachfreie UI-Grundbausteine; fachliche Komponenten bleiben im Feature |
| `shared/i18n` | — | nur die Laufzeit; Texte liegen je Feature |

Alles andere aus heutigem `shared/` und `platform/` wandert ins nutzende
Feature; bei mehreren Nutzern wird **Technik kopiert**. Eine **Fachregel**
gehört genau einem Feature.

**Genehmigungsweg** (alle Stufen, in dieser Reihenfolge):

1. **Antrag** — ADR „Shared-Ausnahme: \<Name\>“, warum Kopie nicht reicht;
   nur ein Mensch stellt ihn (ein Agent formuliert höchstens auf Auftrag).
2. **Fachliche Genehmigung** — ADR-Status „akzeptiert“ mit Datum und Namen
   (nur ein Mensch); `check:shared-allowlist` verlangt akzeptiertes ADR.
3. **Freigabe im Code** — Eintrag in `.shared-allowlist.json`, eigener PR;
   Code-Owner-Review, nicht der PR-Autor.

Die vier Ausnahmen oben hält dieses ADR nach Akzeptanz als Stufe 1+2 fest;
danach folgt der erste Allowlist-PR mit Code-Owner-Review (Stufe 3). Agenten
genehmigen keine Ausnahme, ändern weder Allowlist noch CODEOWNERS noch
Grenzregeln und legen nichts Neues in `shared/` an.

### Dependency Injection (D1–D9)

Reine Dependency Injection mit Composition Root, **ohne DI-Bibliothek**
(Node strip-types parst keine Decorators; namensbasierte Container
verschenken die Compiler-Prüfung):

- Port beim Verbraucher (`application/ports.ts`); Ausnahme `shared/session`.
- Implementierung in `features/<f>/infrastructure/`.
- Bindung nur in `apps/hub/src/composition/<feature>.ts` (`wire<F>()`);
  `main.ts` ruft nur `wire…()`, `startAll`, `stopAll` auf.
- **Jeder Einstiegspunkt ist Composition Root** (Nachtrag 05.12.2026, Kai;
  Nachtrag 11.12.2026 / P112 T112.12: `app.ts`-Shim entfällt):
  `main.ts`, `index.ts` (öffentliche Tür, `createHubApp` aus `composition/app.ts`,
  auch für Tests ohne Start) und `apps/hubctl/src/cli.ts` rufen `wire<F>()` aus
  `composition/`; in Feature-Schichten greifen sie nie (D2 bleibt). Zentral in
  `composition/`: Port → Implementierung (Repositories, Fabriken, Application-
  und Domain-Services), der Migrations-Runner (Migrationen definiert je Feature
  in `infrastructure/`, registriert zentral) und das Logging-Setup.
- Frontend: `apps/pwa/src/app/` verdrahtet über Props/Context.
- Je Feature `create<F>Feature(deps)` mit genau einem Parameter; alle Felder
  Pflicht (kein `?`, kein `| undefined`).
- Keine Nachinjektion (`enable*` / `inject*` / `set*Deps`), kein
  Service-Locator, keine Decorators, kein Container (tsyringe, inversify,
  typedi, awilix, `@nestjs/*`).
- Abgeschaltet = lautes Null-Objekt in `composition/disabled/`, nie stilles
  No-op.
- Rückwege sind Abonnements (`onDecision`), nicht Callbacks nachträglich
  gesetzt.
- Größen: `composition/<f>.ts` ≤ 150 Z., `main.ts` ≤ 200 Z.

Erzwungen durch dependency-cruiser (D1–D3, D6), `check:di` (D4, D5, D9),
ESLint (D5–D7), `composition.test.ts` (D8). Ausweg `typed-inject` nur per
ADR und nur in `composition/`.

### Durchsetzung

Vier Stationen: Editor (`eslint-plugin-boundaries` bzw. Fallback
`no-restricted-imports`), pre-push (`check:arch`), CI `verify`
(Schicht-, Feature-, Shared-, DI-, Zyklusregeln, Sperrklinken), Branch-Schutz
auf `main`. Es gibt keine Baseline: bestehende Verstöße wurden aufgelöst (Nachtrag
unten). `eslint-disable` für Grenzregeln ist verboten.

## Konsequenzen

- Neue Funktionen haben einen festen Ort: Feature + Schicht; gemeinsamer
  Code entsteht nur über den Genehmigungsweg.
- Grenzverletzungen fallen im Editor und im Gate auf, nicht erst im Review.
- Nach Akzeptanz dieses ADR wird ADR-0020 auf „ersetzt durch ADR-0146“
  gestellt; die ADR-0020-Regeln für `packages/core` bleiben, bis core
  aufgelöst ist (EPIC-P101 T101.31).
- Umbau ohne Big Bang über Phasen 0–5 in EPIC-P101; Messlatten K1/K2/K7/K8
  sind das Regressionsnetz.
- P30/P31 (On hold) und Adapter/Workers/Loops bleiben unberührt.
`)

## Nachtrag 15.12.2026 (EPIC-P112 „Architektur Note 1“)

Die Regeln aus EPIC-P112 §3.3 gelten zusätzlich und sind erzwungen:

- `application-ohne-io`: kein I/O (Dateisystem, Netz, Prozess, Storage, `fetch`) in
  `application/` und `domain/`; I/O liegt in `infrastructure/` und kommt per Port/Injektion herein.
- `presentation-ohne-infra`: `presentation/` importiert nichts aus `infrastructure/`, auch keine Typen;
  Messgröße N19 zählt I/O in `presentation/`.
- `keine-vererbung`, `zielstruktur`, `import-nur-literal`, D4b (`check:di`): keine Klassenvererbung
  in `domain/`/`application/`, nur die Zielstruktur oben in `src`, nur literale `import()`-Pfade,
  keine ungelesenen Felder in `create<F>Feature`-Deps.
- `apps/hubctl` ist `presentation` des Backends: Features nur über `index.ts`, `composition/` nur in
  `cli.ts` (N20).
- `apps/pwa/src/shared/` hält nur Allowlist-Dateien mit Eigentümer; Feature-Texte liegen im Feature (N13, N14).

Endstand: Es gibt keine Baselines mehr. `.dependency-cruiser-known-violations.json`,
`eslint-suppressions.json` und `.max-lines-exceptions.json` sind gelöscht; `check:arch-ratchet`
meldet jede wieder auftauchende Datei. `check:architektur -- --note-1` (npm-Skript
`check:architektur-note1`) läuft in `verify` und `gate`: alle Messgrößen N1–N20 müssen am Ziel stehen.
N18 (Tests und `expect` sinken nie) prüft weiter das Standardskript `check:architektur` gegen `origin/main`.

## Nachtrag 18.12.2026 (EPIC-P112 T112.127: PWA, ein HTTP-Zugang je App-Instanz)

Der Vorschlag der Bewertung wird übernommen, weil er das Verhalten nicht ändert und die Isolation
prüfbar macht:

- Die PWA-Features halten keinen Modul-Global für Netz und Token. `createHttp({ token, send })`
  (`shared/session/http.ts`) liefert `api`, `apiResponse`, `stamped` und `token` je Instanz;
  `app/` legt genau eine an (`appHttp`) und reicht sie den Features durch.
- Jede `create<F>HttpClient`-Fabrik und jede Feature-Fabrik nimmt `Http` als Pflichtparameter.
  Zustand (Statusauskunft, Cache je Host, Player) lebt in der Fabrik, nicht im Modul.
- Roh-Aufrufe (`fetch`, SSE, WebSocket) holen das Token über `http.token()`, nie über `getToken()`.
- Belegt: `test/shared/http-isolation.test.ts` (zwei Instanzen teilen kein Token, Kontowechsel
  greift beim nächsten Aufruf) und `test/shared/http-keine-globalen.test.ts` (kein Feature importiert
  `shared/session/http.ts` oder `token.ts` als Wert). Kontowechsel räumt weiter `setToken` auf
  (BUG-0405: Entwürfe, Tail-Kopien, Review-Ausgang, API-Cache).
- Nicht Teil dieses Nachtrags: `app/api.ts` (`hubApi`) bleibt der Sammelpunkt der App-Ebene und
  nutzt den Zugang der App.

## Nachtrag 21.12.2026 (EPIC-P112 T112.128: Bausteine im Konstruktor)

Ein Objekt ist nach seinem Konstruktor vollständig. `check:architektur` meldet deshalb in `application/`,
`composition/` und den Feature-Türen zusätzlich:

- **Nachfüllfeld:** eine Klasseneigenschaft mit `!` (`queries!: SessionQueries`). Der Compiler glaubt dann an einen
  Wert, den erst jemand nachträgt.
- **Nachinjektion** auch dann, wenn eine importierte Klasse zugewiesen wird (`rt.queries = new SessionQueries(…)`).
  Eingebaute Klassen wie `Date`, `Map` oder `AbortController` sind Daten und bleiben erlaubt.

Brauchen sich zwei Bausteine gegenseitig, bekommt einer den anderen als Funktion, die ihn erst beim Aufruf liest
(`composition/session-kernel-calls.ts`). Ein Zugriff während des Aufbaus scheitert sofort.

## Nachtrag 21.12.2026 (EPIC-P112 T112.148: Nachprüfung — Umgebung, Zustand, Nähten, Clients)

Die Nachprüfung vom 21.12.2026 fand vier Lücken, die keine Messgröße erfasste. Der Scanner
`scripts/check-application.mjs` meldet sie jetzt; `check:architektur` führt sie als N21 bis N26:

- **Umgebung (N21, Ziel 0):** `application/` und `domain/` lesen keine Prozessumgebung — kein
  `process.env`, kein `import.meta.env`, kein Import von `env` aus `node:process`. Die Umgebung
  ist eine Abhängigkeit: Pflichtfeld der Deps oder des Ports, das der Use Case bedient;
  `composition/` bindet `process.env`. Vorgabepfade, die von ihr abhängen, liegen in
  `infrastructure/`.
- **Zustand (N22, Ziel 0):** Hub-`presentation/` hat keine Klasse außer Fehlerklassen (Name oder
  Basis endet auf `Error`) und keinen Modulzustand (`let`, Schreibzugriff auf Modulspeicher).
  Ein Objekt, das den App-Rahmen (`FastifyInstance`) im Konstruktor bekommt, ist Transport und
  darf eine Klasse sein.
- **I/O in presentation (N23, sinkt nie):** kein neuer Eintrag „treibt I/O“ in Hub-`presentation/`
  — Import eines `*Io`-Ports aus `application/ports.ts`, globales `fetch(`, `process.env`,
  `app.inject(`, `new WebSocket(`. Der Bestand bleibt, bis die Datei ohnehin angefasst wird.
- **Typ-Umgehungen (N24, Ziel 0):** in `apps/pwa/src/app/**` und PWA-`presentation/` gibt es
  kein `as never`, `as unknown` oder `<never>`. Ist ein Port weiter als nötig, bekommt er den
  genauen Typ.
- **Client-Aufrufe (N25, sinkt nie):** PWA-`presentation/` ruft den HTTP-Client nicht selbst auf;
  Laden und Speichern liegen in Hooks der `application/`. Wer eine Komponente anfasst, zieht ihre
  Aktionen in einen Hook.
- **Netz hinter Ports (N26, Ziel 0):** in Hub-`application/`, `domain/` und `presentation/`
  wird das globale `fetch` nicht als Wert gereicht — kein Rückfall `cfg.fetch ?? fetch`, kein
  Alias, keine Kurzform `{ fetch }`. Die Netzfunktion ist eine Abhängigkeit der
  Modell-Konfiguration, gebunden in `composition/`; `infrastructure/` darf sie verwenden. Der
  direkte Aufruf `fetch(…)` zählt schon N6 und N23.

Höchstwerte statt Null: N23 und N25 sind Bestände, deren Abbau fachliche Umbauten an Routen und
Komponenten bräuchte. Sie sind am Ziel, solange sie höchstens den Stand bei Einführung haben; gegen
die Merge-Basis sperrt die Klinke jeden Zuwachs. Ein Abbau braucht keinen Eintrag an einer
Baseline — es gibt weiterhin keine. N26 hatte bei der Einführung 14 Fundstellen; EPIC-P112 T112.150
baut sie ab, deshalb gilt dort 0.
