# Architektur

**Art:** erklaerung

Stand: 2026-12-30. Zielbild und Durchsetzung:
[ADR-0146](adr/0146-feature-schichten-architektur.md) (Feature-Schichten,
akzeptiert; ersetzt [ADR-0020](adr/0020-modular-monolith-structure.md)).
Umbau: [EPIC-P101](../epics/done/EPIC-P101-architektur-feature-schichten.md), Backend aus
`packages/core` (seit T106.67 gelöscht): [EPIC-P106](../epics/done/EPIC-P106-backend-umzug-aus-core.md).
Weg zur Note 1 (Zielstruktur §3.4, Messlatte N1–N26, `check:architektur`; Endstand: [Bewertung 15.12.](2026-12-15_architektur-bewertung.md)):
[EPIC-P112](../epics/done/EPIC-P112-architektur-note-1.md). P112 ist abgeschlossen (27.12.2026,
alle 170 Aufgaben mit Beleg in `main`, Abschlussvermerk am Ende der Epic-Datei); die
Note-1-Bewertung bleibt Menschen-Abnahme in P000 (T000.59).
Feature anlegen: [`howto-feature-anlegen.md`](howto-feature-anlegen.md).
Abweichungen = ADR-Pflicht. Messlatten K1–K10: PRD §9; Architektur-Note: N1–N26.

## Topologie

```
Handy (PWA) ── Tailscale serve (HTTPS) ─────────────┐
            └─ NetBird-Proxy (HTTPS, ADR-0150) ─────┴─> Hub-Daemon (Node, loopback)
                                                        │
                                            AdapterRegistry · WorkerRunner
                                                        │
                                                 data/sessions/<id>/
                                             events.jsonl · snapshot.json · blobs/
```

Der Hub lauscht auf Loopback. Geräte erreichen ihn über `tailscale serve` oder über einen
Proxy im NetBird-Netz ([`zugang-netbird.md`](zugang-netbird.md), ADR-0150); jedes Gerät
wählt seinen Weg.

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
    presentation/                     HTTP, WS, hubctl-Befehle — nur Übersetzung
    config.ts · index.ts              Schema; öffentlich nur application-API
  shared/                             nur .shared-allowlist.json (logging, session)
  # kein platform/, modules/, route-context.ts (P112 §3.4 / N8)
apps/pwa/src/
  app/                                Shell, Router, Fenster — Composition
  features/<feature>/                 dieselben vier Schichten + i18n.ts
  shared/                             logging, session, ui, i18n-Laufzeit
packages/contracts/                   API-DTOs, Adapter-SPI, Schemata, reine Regeln — I/O nur in routing/
packages/adapters|workers|loops|models/  Plugins nur über contracts
apps/hubctl · broker · gateway-mcp · companion · site   eigene Programme neben Hub und PWA
```

Die Zugangserkennung in `contracts/src/access/detect.ts` liefert bei einer
API-Störung nur ein eindeutiges HTTPS-Ziel mit Pfadanfang. Das Hub-Feature
`access` prüft, ob es dazu eine Karte anbieten kann. Ein früherer allgemeiner
Hinweis unterdrückt nur weitere Hinweise und lässt spätere Karten zu.

Der Vermittler (`apps/broker`) läuft als eigenes, rechteloses Systemkonto; Hub und
Agenten sehen keine Werte. Sein Geräteformular kann selbst nichts als root tun: Das
Passwort für die Admin-Stufe prüft eine eigene Socket-Unit, die nur `ja` oder `nein`
antwortet ([ADR-0170](adr/0170-admin-stufe-der-eintragsform.md)).

Das Feature `netz` liest andere Rechner nur über eine feste Sonde
(`scripts/netz-probe.sh`); der Hub schickt ihr keine Eingaben
([ADR-0173](adr/0173-abzug-der-hosts-eine-sonde-feste-reihen-kein-eingang.md)).

Das frühere `packages/core` ist nach `apps/hub/src/features/*` umgezogen und gelöscht
(EPIC-P106, T106.67). Infrastruktur bindet über Häfen und `composition/wire*`; es gibt
keinen gemeinsamen Routen-Kontext mehr: jede Route deklariert ihre eigenen schmalen
Deps. Der Hub-Boot läuft in Stufen (`composition/hub.ts`). `hubctl` ist presentation des Backends und nutzt die
öffentliche application-API. Vorlagen: `features/vault` auf beiden Seiten, im Backend
die bereits umgezogenen Module (u. a. access, devices, inference, workspace).

### Stand der Umstellung (2026-12-17)

Die Messgrößen N1–N20 erreichten am 15.12. ihre Zielwerte (siehe
[Bewertung 15.12.](2026-12-15_architektur-bewertung.md)). Den aktuellen Stand liefert
`node scripts/check-architektur.mjs --status`; `npm run check:architektur-note1` bricht, sobald eine Größe das Ziel verfehlt.

Nachgemessen am 30.12.2026: N1–N22, N24 und N26 stehen auf 0, N23 bei 17 (Höchstwert 30),
N25 bei 9 (die neun Browser-API-Fälle: `fleet` 5, `files` 3, `terminal` 1).

Seit P112 T112.123 prüft `npm run check:architektur` in `verify` zusätzlich
die Verstöße gegen die Anwendungsgrenzen; die frühere Startliste ist seit T112.126 leer und gelöscht, jeder neue Fund bricht. Die TypeScript-Prüfung in
`scripts/check-application.mjs` erfasst im Hub und in der PWA in `application/`
Modulvariablen, direkte Schreibzugriffe auf konstante Modulspeicher, SQL über
`prepare` und Prozesssignale über `process.kill`. Sie erkennt auch freie Setter,
Übergaben an Modulvariablen und späte Port- oder Callback-Zuweisungen wie
`rt.host = host`. Die Erkennung folgt direkten Zugriffen und Bindungen in
derselben Datei. Indirekte Übergaben über andere Module bleiben Teil des Reviews.

Jede Zeile enthält Pfad, Regel, umgebenden Namen, Ziel und einen Hash des
formatierten Ausdrucks ohne Kommentare. Beim Abbau genau die gemeldeten
Einträge entfernen und zuletzt die Datei löschen. Die Prüfung misst auch
`origin/main` (lokal alternativ `--ref REV`) mit denselben Regeln und zählt
identische Treffer einzeln. Eine neue Zeile in der Liste gibt keine neue
Fundstelle frei. Bei einem Fehlalarm den Fall mit Test zur Entscheidung vorlegen.

Seit P112 Stufe F (T112.148, Nachprüfung vom 21.12.2026) misst derselbe Scanner
sechs weitere Größen. Vier haben das Ziel 0: `application/` und `domain/` lesen
keine Prozessumgebung (N21), Hub-`presentation/` hat keine Klasse außer
Fehlerklassen und keinen Modulzustand (N22), an den PWA-Nähten gibt es keine
Typ-Umgehung `as never`/`as unknown` (N24), und das globale `fetch` wird in
Hub-Features nicht als Wert gereicht (N26). Zwei Bestände dürfen nur sinken:
I/O, das Hub-`presentation/` selbst treibt (N23), und Ablaufsteuerung in
PWA-`presentation/` (N25: Aufrufe des HTTP-Clients sowie `await`, `.then(`,
`.catch(`). Der Höchstwert von N23 ist der Stand bei Einführung, der von N25
der Stand vom 23.12. (neun Browser-API-Fälle); gegen die Merge-Basis sperrt
die Klinke jeden Zuwachs.

### Schichtregeln

| Schicht | darf | darf nicht |
|---|---|---|
| presentation | application desselben Features | infrastructure, fremde Features, I/O (N19); Hub: keine Klasse außer Fehlerklassen, kein Modulzustand (N22), kein neues I/O (N23); PWA: keine Typ-Umgehung (N24), kein direkter Client-Aufruf (N25) |
| application | domain, `shared/*` (Allowlist) | infrastructure, presentation, andere Features, `node:*`, `fetch` (auch als Wert, N26), `process.env` (N21) |
| domain | domain desselben Features, `contracts`-Typen | alles andere; Uhr/Zufall injiziert |
| infrastructure | Ports, domain, `shared/*` | presentation |
| Composition | alles | nur `composition/` + `main.ts` bzw. `app/` |

**Umgebung (N21):** `process.env` liest im Hub nur `composition/` und
`infrastructure/`. Ein Use Case bekommt die Umgebung als Abhängigkeit
(Pflichtfeld der Deps oder des Ports, das er bedient); `composition/<f>.ts`
bindet `process.env`. Vorgabepfade, die von der Umgebung abhängen, liegen in
`infrastructure/`.

**Netz (N26):** Das globale `fetch` reicht eine Hub-Feature-Schicht nicht als
Wert weiter — kein Rückfall `cfg.fetch ?? fetch`, kein Alias, keine Kurzform.
Die Netzfunktion ist Pflicht der Modell- oder Server-Konfiguration
(`fetch: typeof fetch` wie bei `inference`), und `composition/` bindet sie;
`infrastructure/` darf sie verwenden. Der direkte Aufruf zählt schon N6 und N19.

**Hub-`presentation/` (N22, N23):** Routen, WS und hubctl-Befehle übersetzen
nur. Zustand, Klassen und Abläufe gehören in `application/`, Regeln in
`domain/`, I/O in `infrastructure/`. Ein Objekt, das den App-Rahmen
(`FastifyInstance`) im Konstruktor bekommt, ist Transport und darf eine Klasse
sein. Der Bestand an Routen, die selbst I/O treiben, ist mit N23 gesichert und
sinkt nur: Wer eine dieser Dateien anfasst, zieht den Aufruf in einen Use Case.

**PWA: Laden und Speichern über Hooks (N24, N25).** An den Nähten (`app/`,
`presentation/`) gibt es keine Typ-Umgehung `as never` oder `as unknown`: Ist
ein Port zu weit, bekommt er den genauen Typ. `presentation/` zeigt und ruft
Hooks der `application/` auf; den HTTP-Client (`api` im Frame) ruft sie nicht
selbst und steuert keinen Ablauf (`await`, `.then(`, Lade-Effekte, Polling,
Abbruch, busy/error) — das tut der Hook und liefert Daten, Zustand und
Aktionen. Reine Durchreichungen des Clients zählen nicht als Hook. Bewusst
bleiben Browser-APIs in Handlern (dynamischer `import()`, Kamera). N25 hält
diesen Stand; er sinkt nur.

Beispiel Zugänge ([ADR-0166](adr/0166-vom-geraet-bestaetigte-regelvorschlaege.md)):
Der Session-Frame öffnet den Dialog über den in `app/` verdrahteten Port.
`useCopyPath` liefert die Kopierrückmeldung für lokale Regelbeispiele.
`useProposalFlow` verfolgt die Probe nur für eine Vorschlags-ID. Das
Geräteformular nimmt den Wert auf einer eigenen Origin entgegen.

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

**PWA (EPIC-P112 T112.126):** Die Verdrahtung eines Features liegt nicht in einer
Modulvariablen, sondern in einem Preact-Context. `create<F>Feature(deps)` baut den
`<F>Frame` und liefert `Provider` und `frame`; `app/wire-frame.ts` sammelt die
Provider (`app/frame-providers.ts`) und setzt sie einmal an der App-Wurzel
(`app/main.tsx`). Komponenten und Hooks lesen den Frame über `use<F>Frame()`
(`application/frame-context.ts`). Ergebnis: je App-Instanz eigener Zustand, kein
Modulspeicher, keine Nachinjektion.

**Chat-Fassade ([ADR-0170](adr/0170-chat-fassade-zweite-oberflaeche-mit-hub-schalter.md)):** `features/chat` ist in der PWA eine
zweite Fläche innerhalb derselben App. Die Adressen `#/chat`, `#/chat/<id>` und `#/chat/<id>/seq/<n>` (Route in `app/route.ts`,
Ansicht `app/ChatView.tsx`) zeigen sie statt der klassischen Hülle; alle anderen Adressen bleiben unverändert. Ob es den Chat gibt,
sagt das Hub-Profil (`GET /api/chat/profile`, Policy-Operation `read`, Composition in `apps/hub/src/composition/chat.ts`). Der
Umschalter erscheint nur, wenn es „an“ sagt; abgeschaltet und 501 heißen „kein Chat“, ein gescheiterter Abruf wird wiederholt.
Der Frame kommt als Provider an die App-Wurzel (`app/wire-frame.ts`), die Präsentation liest ihn über `useChatFrame()`.
Gespräche sind gewöhnliche Sessions des Chat-Projekts und nutzen deren Verträge (Sessions, Events, Attachments, STT/TTS). Eigene
lesende Zugänge gibt es für Startdauern und Verdichtungsläufe (`features/chat`), Quellen und Weiterfragen (`features/sessions`),
Orte in der Nähe (`features/nearby`, [ADR-0193](adr/0193-standort-im-chat.md); der Standort bleibt im Speicher) und die
Gesprächssuche (`features/search`, [ADR-0191](adr/0191-gespraechssuche-im-chat.md)). Deren Wortindex liegt nur im Speicher des Hubs und entsteht aus `transcript_lines` neu (K7).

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
  Die Session-Zeile in SQLite folgt im Ereignisstrom demselben Takt (100 ms, BUG-0430);
  Statuswechsel, Kosten und alle anderen Tabellen sichert jeder Commit voll.
- **Sessions:** Statusmaschine idle→…→stopped/error; jede Änderung als
  System-Event + Snapshot; `recoverAll()` (K7, Ziel < 3 s).
- **WorkerRunner:** tmux default, process-Fallback; Adapter nur über Registry.
- **Hub:** Fastify REST + WS-Tail (Seq, Resync, drop-on-slow); Device-Token /
  Einmal-Ticket am Tail (ADR-0124); PWA statisch aus `pwaDir`.
- **PWA:** Preact, dark-first; Projection über WS-Deltas, kein Client-State-
  Monolith. Die App-Shell setzt bei verdecktem Dokument `data-hidden`.
  CSS pausiert dort dekorative Schleifen. Nyx und die Glocke zeigen
  Zustände über ihre Ruhepose bzw. Ringfarbe auch nach dem Animationsende.
  Jeder weitere Bildschirm ist eine volle App mit eigenem Arbeitsbereich
  (`app/desks/`, [ADR-0172](adr/0172-mehrere-bildschirme-volle-app.md)).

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
| Gate / CI | dazu `check:feature-cycles`, `check:shared-allowlist`, `check:max-lines`, `check:core-migration` (Inventar, Regeln je Modul, Sperrklinke gegen main), `check:architektur` (N1–N26, nie schlechter als main; N23 und N25 mit Höchstwert), Sperrklinken |
| Review | Selbst-Merge nach grünem `verify`; ein Reviewer ist der eigene Agent (Ruleset `main-gate`, kein CODEOWNERS mehr) |

Es gibt keine Baselines mehr (T112.110): `.dependency-cruiser-known-violations.json`,
`eslint-suppressions.json` und `.max-lines-exceptions.json` sind gelöscht, `check:arch-ratchet`
meldet jede wieder auftauchende Datei. Codemod: `scripts/move-feature.mjs`.

## Entscheidungs-Log

Strukturentscheidungen: [ADR-0146](adr/0146-feature-schichten-architektur.md),
Übergang [ADR-0020](adr/0020-modular-monolith-structure.md). Alle weiteren
ADRs: `docs/adr/`. Neue Architekturentscheidungen: ADR + PR.
