# EPIC-P101 — Architektur-Refactoring: Features mit vier Schichten, Grenzen erzwungen

**Status:** abgeschlossen (15.12.2026: Backend über [EPIC-P106](EPIC-P106-backend-umzug-aus-core.md) erledigt, alle übrigen Aufgaben über [EPIC-P112](EPIC-P112-architektur-note-1.md) — Messwerte und Bewertung: [Bewertung 15.12.](../docs/2026-12-15_architektur-bewertung.md); die offenen Kästchen unten sind dorthin übernommen. Umsetzung freigegeben 04.12.2026, ADR-0146 akzeptiert; E1/E2 entschieden am 03.12.2026) · **Phase:** P101 · **Dauer:** 5–7 Agenten-Wochen (grobe Schätzung) · **Abhängigkeit:** keine blockierende (Quer-Epic wie P59/P66/P81); baut auf dem Dateischnitt aus [P82 Audit-Räumen](EPIC-P82-audit-raeumen-inventar-schnitt-haertung.md) auf; P30/P31 On hold bleiben unberührt; Umzugsfenster je Feature mit laufenden Epics abstimmen (z. B. P100 an Session-Karten). **Tracker:** [#796](https://github.com/securesight-ai/AncientVoid/issues/796).

---

> **Vorbemerkung — Befund und Leitsatz.** Grundlage sind die
> [Architekturanalyse](../docs/2026-12-03_architekturanalyse.md) (Note 5
> gegen die Qualitätsanforderung) und das
> [Architekturredesign](../docs/2026-12-03_architekturredesign.md).
> Nutzerentscheid vom 03.12.2026: **Code je Feature zu duplizieren ist in
> Ordnung; es entsteht kein großer gemeinsamer Bereich, von dem alles
> abhängt.** `shared/` gilt als **Anti-Pattern**. Ausnahmen (entschieden:
> Logging, Session-Handling, UI-Grundbausteine, i18n-Laufzeit) genehmigen nur
> Menschen in mehreren Stufen, **nie ein Agent** (3.2). Heute ist genau so
> ein Bereich der Engpass: `pwa/shared` (~12.700 Z.; `api.ts` mit 112,
> `i18n` mit 143, `ui` mit 106 Importeuren) und `core/platform` (DB mit allen
> Migrationen, ganzes Config-Schema; 14 Module hängen daran).
>
> **Nachtrag 04.12.2026:** Der Backend-Umzug (Backend-Anteile von
> T101.18–T101.20, T101.22, T101.27 und T101.29–T101.31) läuft als
> [EPIC-P106](EPIC-P106-backend-umzug-aus-core.md): je Modul eine Aufgabe mit
> Prüfbefehl, eingefrorenem Testinventar und Pflicht-Review durch einen
> zweiten Menschen.

## 1. Ziel

Frontend und Backend bestehen aus Features; jedes Feature hat die Schichten
presentation, application, domain und infrastructure. Jede verbotene
Importrichtung bricht den Build — im Editor, vor dem Push und in CI. Das
Verhalten des Produkts ändert sich nicht.

Messlatten-Bezug: Das Epic baut keine Funktion, es muss K1 (Approve-Latenz),
K2 (Tail ohne Frame-Lag), K7 (State-Restore) und K8 (20 Sessions) **halten**.
Diese vier sind das Regressionsnetz (T101.2, T101.32).

## 2. Scope

**In:**
- Zielstruktur `apps/hub/src/features/*` und `apps/pwa/src/features/*` mit vier Schichten.
- Regeln, Baseline, Sperrklinken, Editor-Rückmeldung, pre-push, CI.
- Umzugs-Codemod; Umzug aller Features; Auflösung von `packages/core`,
  `core/platform`, `pwa/shared` und `hub/route-context.ts`.
- Zerlegung von `SessionManager` (4131 Z. in drei Dateien) und
  `SessionTail.tsx` (3226 Z.).
- ADR-0146, `docs/architecture.md`, AGENTS.md, betroffene Skills.

**Out:**
- Neue Funktionen, UI-Änderungen, geänderte API (contracts bleibt inhaltlich
  gleich; jede Vertragsänderung bräuchte ein eigenes ADR).
- Umbenennung `apps/hub` (Betriebspfade: systemd, `fleet-deploy.sh`, `pwaDir`).
- Adapter, Loops, Worker: schon isoliert, bleiben eigene Pakete.
- Wechsel von Fastify, Preact, `node:sqlite`.
- P30/P31 (On hold).

## 3. Design-Details

### 3.1 Zielstruktur

Wie im [Redesign](../docs/2026-12-03_architekturredesign.md#struktur):
`features/<f>/{domain,application,infrastructure,presentation}` plus
`index.ts` (nur application-API), Feature-eigene `config.ts` (Backend) bzw.
`i18n.ts` (Frontend). Composition Root ist `apps/hub/src/composition/` mit
`main.ts` (3.8) bzw. `apps/pwa/src/app/`. Leere Schichten entfallen — die
Regeln prüfen Richtungen, nicht die Existenz von Ordnern.

### 3.2 `shared/` ist ein Anti-Pattern

Ein gemeinsamer Bereich, von dem alles abhängt, koppelt jedes Feature an
jedes andere, wächst unbemerkt (heute ~12.700 Z. in `pwa/shared`) und
verhindert, dass ein Feature allein umgebaut werden kann. Standard ist
deshalb die Kopie je Feature. `shared/` gibt es nur für eine Ausnahmeliste
in `.shared-allowlist.json`; vom Nutzer am 03.12.2026 entschieden (E1, E2):

| Ausnahme | Backend | Frontend |
|---|---|---|
| `shared/logging` | Logger | Logger |
| `shared/session` | Port „Session-Kontext“ (Session lesen, Arbeitsverzeichnis, Ereignisse abonnieren) + Auth; implementiert von `features/sessions` | Token, Geräte-Lease, HTTP-/WS-Verbindung mit Auth, aktuelle Session |
| `shared/ui` | — | fachfreie UI-Grundbausteine (heute `shared/ui`, 612 Z.); fachliche Komponenten bleiben im Feature |
| `shared/i18n` | — | nur die Laufzeit (Übersetzungsfunktion, Sprachwahl); die Texte liegen je Feature |

Alles andere aus `shared/` und `platform/` wandert ins nutzende Feature; bei
mehreren Nutzern wird **Technik kopiert**. Eine **Fachregel** gehört genau
einem Feature und wird über dessen `index.ts` oder einen Port genutzt, nicht
kopiert. Auch `app/` ist kein Ausweg: Features importieren nie aus `app/`
(Regel `features-nicht-in-app`), sonst würde `app/` zum versteckten `shared/`.

**Genehmigungsweg für eine Ausnahme** — alle Stufen, in dieser Reihenfolge:

| Stufe | Was | Wer | technisch gesichert durch |
|---|---|---|---|
| 1 Antrag | ADR „Shared-Ausnahme: \<Name\>“: warum Kopie je Feature nicht reicht, Nutzer, Eigentümer, was hinein darf und was nicht | ein Mensch; ein Agent formuliert ihn höchstens auf ausdrücklichen Auftrag | — |
| 2 Fachliche Genehmigung | ADR-Status „akzeptiert“, mit Datum und Namen | ein Mensch | `check:shared-allowlist`: jeder Eintrag verweist auf ein akzeptiertes ADR |
| 3 Freigabe im Code | Eintrag in `.shared-allowlist.json`, eigener PR | Code-Owner, nicht der PR-Autor | CODEOWNERS + Branch-Schutz „Require review from Code Owners“ |

Die vier Ausnahmen oben hat der Nutzer am 03.12.2026 fachlich entschieden.
ADR-0146 hält sie fest (Stufe 1 und 2); danach folgt der erste
Allowlist-PR mit Code-Owner-Review (Stufe 3). Jede Ausnahme wird bei jeder
Architekturanalyse erneut geprüft (T101.32); sie ist kein Dauerzustand.

**Agenten genehmigen keine Ausnahme.** Ein Agent darf weder ein Shared-ADR
akzeptieren noch die Allowlist, CODEOWNERS oder die Regeln
`shared-nur-ausnahmeliste`/`features-nicht-in-app` ändern, keine neue Datei
und keine neue Zuständigkeit in `shared/` anlegen und die Regeln nicht
umgehen (`eslint-disable`, Verschieben nach `app/`). Braucht er etwas
gemeinsam, kopiert er es ins Feature und meldet den Bedarf als Issue.
Bestehender Code in `shared/` darf bis zu seinem Umzug gepflegt werden.
Technisch: `check:shared-allowlist` weist jeden Commit mit Agenten-Trailer
(u. a. `Co-Authored-By: Claude`) ab, der die Allowlist ändert oder eine Datei
unter `shared/` neu anlegt; die harte Stufe ist das Code-Owner-Review durch
einen Menschen, das kein Agent geben kann.

### 3.3 Regeln und Durchsetzung

Regelsatz und Skizze: [Redesign, Durchsetzung](../docs/2026-12-03_architekturredesign.md#durchsetzung-verstoß-bricht-den-build).
Vier Stationen:

| Station | Prüfung | Aufgabe |
|---|---|---|
| Editor | `eslint-plugin-boundaries` (Fallback `no-restricted-imports`) | T101.6 |
| pre-push-Hook | lint, typecheck, `check:arch` | T101.7 |
| CI `verify` | `check:arch`, `check:arch-ratchet`, `check:feature-cycles`, `check:shared-allowlist`, `check:di`, `composition.test.ts`, `max-lines` | T101.3–T101.7, T101.9, T101.33, T101.34 |
| `main` | Branch-Schutz mit Pflicht-Check `verify` | besteht |

**Sperrklinke statt Großumbau:** Bestehende Verstöße stehen in einer
Baseline (`--ignore-known`). CI scheitert, wenn ihre Zahl gegenüber
`origin/main` steigt, wenn die größte Feature-SCC wächst oder wenn die
`max-lines`-Ausnahmeliste länger wird. Neue Verstöße sind damit ab Phase 0
unmöglich; alte nehmen nur ab.

### 3.4 Umzugs-Codemod

141 von 181 core-Tests und 108 von 111 Hub-Tests importieren tief aus `src/`;
dazu Skripte (`loadtest.mjs`, `messlauf-approve-latency.mjs`,
`gen-reference.mjs`). `scripts/move-feature.mjs` (TypeScript-Compiler-API,
keine neue Abhängigkeit) verschiebt per `git mv` nach einer Zuordnungstabelle
und schreibt alle relativen Importe in `src`, `test`, `scripts` und `e2e` um.
Anforderungen: `--dry-run`, idempotent, eigener Test. Nach einem Rebase wird
der Codemod neu ausgeführt, statt Konflikte von Hand zu lösen.

### 3.5 Zerlegung `SessionManager`

P82 hat die Klasse in eine **Vererbungskette** über drei Dateien verteilt —
ein Datei-, kein Verantwortungsschnitt (Stand `cb89eeed`):

| Datei | Klasse | Zeilen | Methoden öffentlich/privat |
|---|---|---|---|
| `session-manager-runtime.ts` | `abstract SessionManagerRuntime`, Konstruktor mit 14 Positionsparametern | 1673 | 54 / 29 |
| `session-manager-workspace.ts` | `abstract SessionManagerWorkspace extends …Runtime` | 1187 | 19 / 20 |
| `session-manager-lifecycle.ts` | `SessionManager extends …Workspace` | 1271 | 11 / 25 |

Die Gruppen unten schneiden quer durch die Kette (z. B. liegt `create` in
workspace, `steer` und `recoverAll` in lifecycle, die Freigaben in runtime).
Die Vererbung wird deshalb nicht weiter verfeinert, sondern Gruppe für Gruppe
durch Komposition ersetzt:

| Gruppe | Methoden heute (Datei) | Ziel |
|---|---|---|
| Abfragen | `list`, `get`, `require`, `sessionCounts`, `hasLiveWorker`, `workdirOf`, `openActivities`, `tail`, `tokenTotals`, `readBlob`, `writeBlobRef`, `runEstimate`, `turnMetrics*`, `backfillTurnMetrics`, `getAdapterUsage` (runtime) | `SessionQueries`; andere Features lesen über `shared/session` |
| Lebenszyklus | `create`, `delete`, `archive`, `setArchived`, `setMeta`, `setAutoResumeOnLimit` (workspace); `resume`, `repair`, `park`, `stop` (lifecycle) | `StartSession`, `ResumeSession`, `RepairSession`, `ParkSession`, `StopSession`, `DeleteSession`, `ArchiveSession`, `UpdateSessionMeta` |
| Steuerung & Warteschlange | `steer`, `queued`, `sendQueuedNow`, `unqueue`, `editQueued` (lifecycle) | `SteerSession` + `PromptQueue`; `steerQueue`/`inFlightInputs` bleiben in **einem** Baustein |
| Freigaben, Budget, Tool-Rechte | u. a. `requestToolPermission`, `applyApprovedSteer`, `applyBudgetTopUp` (runtime) | `SessionApprovals` über Port `ApprovalGate` |
| Arbeitsplatz & Main-Sync | u. a. `mainSyncApply`, `workspaceService`, `refreshMirror` (workspace) | Feature `workspace`; sessions sieht es über Port `Workplace` |
| Ereignisse & Benachrichtigungen | `subscribe`, `subscribeFrames`, `recordHubEvents`, `onNotification`, `notifications`, `pushNotification` (runtime) | EventLog in `sessions/infrastructure`; Abonnieren über `shared/session`; Feature `notifications` über Port `Notifier` |
| Wiederherstellung & Betrieb | `recoverAll`, `shutdown` (lifecycle); `runHeartbeat` (runtime) | `RecoverSessions`, `ShutdownSessions`, `Heartbeat` — K7-kritisch, zuletzt |
| Sonstiges | `discover`, `handover`, `handoverDraft`, `activity`, `registerActivity`, `endActivity`, `enableAiTitles` (runtime) | Features `discovery`, `handover` bzw. sessions/application |

Vorgehen nach Strangler-Muster: `SessionManager` bleibt als dünne Fassade
stehen und delegiert, bis alle 26 Aufrufer-Dateien außerhalb des Moduls
umgestellt sind; die abstrakten Zwischenklassen fallen mit der letzten Gruppe.

### 3.6 Zerlegung `SessionTail`

3226 Zeilen mit 63 `useState` und 36 `useEffect`. Die Zustände bilden sieben
Gruppen, jede wird ein Hook in `application/`:

| Hook | Zustand heute |
|---|---|
| `useTailEvents` | `events`, `filter`, `expanded`, `olderNote`, `jumpTick`, `tailMaxHeight`, `lastVerlaufFilter`, `promptVerlaufTick`, `liveText`, `status`, `conn`, `online` |
| `useReply` | `reply`, `replyBusy`, `replyError`, `replyAttachments`, `midTurnInput`, `delivery`, `leaseHeld`, `steerSupported`, `observerOnly`, `adapterEnhance`, `adapterCommands`, `suggestingFocus` |
| `useMainSync` | `mainSync`, `mainSyncBusy`, `mainSyncResult`, `mainSyncModalOpen` |
| `useSessionMeta` | `record`, `pinned`, `renaming`, `titleDraft`, `titleModalOpen`, `archived`, `deleteAsk` |
| `useSessionPanes` | `activeTab`, `graphFull`, `moreOpen`, `runOpen`, `openFile`, `openFileRendered`, `openedInReadingTab`, `loadedDiff`, `diffErrorId`, `hashTick`, `controlsHidden` |
| `useSessionMetrics` | `usage`, `quotaUsage`, `estimate`, `tokenTotals`, `tokenRefresh`, `contextWindow`, `now`, `reportNumbersReal` |
| `useRecovery` | `recoveryHandover`, `adapterResume`, `queueTick`, `features`, `hostNames`, `copyFlash` |

Reine Helfer liegen schon als Einzeldateien vor (`event-filter`,
`status-from-events`, `turns`, `word-diff`, `diff-lines`, `run-stats`) und
werden nach Prüfung auf I/O zur domain.

### 3.7 Integration ohne Feature-Kanten

- **Frontend:** „Öffne X“ läuft über Routen. Fensteraktionen (abdocken,
  Kachel) injiziert `app/` als Callbacks. Theme und Skalierung sind Sache von
  `app/` (CSS-Variablen). Die globalen `window`-`CustomEvent`s
  (`ancientvoid:*`) entfallen ersatzlos; es entsteht kein Bus in `shared/`.
- **Backend:** Braucht Feature A etwas von B, definiert A einen Port; die
  Composition Root steckt B dahinter (3.8). `RouteDeps` (48 Felder, 45 davon
  optional) entfällt; jedes Feature registriert seine Routen mit genau seinen
  Anwendungsfällen.

### 3.8 Inversion of Control und Dependency Injection — erzwungen

**Entscheidung:** reine Dependency Injection mit einer Composition Root,
ohne DI-Bibliothek. Das ist der in der Literatur übliche Ausgangspunkt
(Fowler, „Dependency Composition“). Container mit Decorators (tsyringe,
inversify, typedi) scheiden aus, weil Node strip-types Decorators nicht
parst und `tsconfig.json` nicht liest. Container mit Auflösung über Namen
zur Laufzeit (Awilix) verschenken die Prüfung durch den Compiler. Heute
verdrahtet `main.ts` (917 Z.) schon von Hand, aber mit Positionsparametern
samt `undefined`-Platzhaltern, Nachinjektion (`enableToolPermissions`,
`enableWorkspaceApprovals`, `enableAiTitles`, `onNotification`) und
`RouteDeps` als Service-Locator.

**Wo was liegt:**

| Was | Wo |
|---|---|
| Interface (Port) | `features/<verbraucher>/application/ports.ts` — gehört dem, der es braucht; einzige Ausnahme `shared/session` (E2) |
| Implementierung | `features/<f>/infrastructure/` |
| Fremdes Feature als Port | Adapter in `apps/hub/src/composition/adapters/` |
| **Bindung Interface → Implementierung** | **`apps/hub/src/composition/<feature>.ts`**, je Feature eine Datei `wire<F>()` |
| Reihenfolge, Start, Stopp | `apps/hub/src/main.ts` — ruft nur `wire…()`, `startAll`, `stopAll` |
| Abgeschaltete Funktion | Null-Objekt in `composition/disabled/`, meldet laut „nicht eingerichtet“ (AGENTS.md Regel 6) |
| Frontend | `apps/pwa/src/app/` ist die Composition Root; Bindung über Props/Context, die `app/` erzeugt |

```ts
// features/sessions/index.ts — einzige Tür, genau ein Parameter, alle Felder Pflicht
export interface SessionsDeps { repo: SessionRepository; events: EventLog; workers: WorkerPort;
  approvals: ApprovalGate; clock: Clock; config: SessionsConfig }
export function createSessionsFeature(deps: SessionsDeps): SessionsFeature { /* … */ }

// composition/sessions.ts — hier und nur hier wird gebunden
export function wireSessions(root: Root, approvals: ApprovalsFeature): SessionsFeature {
  return createSessionsFeature({
    repo: new SqliteSessionRepository(root.db), events: new JsonlEventLog(root.dataDir),
    workers: new TmuxWorkerPort(root.runner), clock: systemClock, config: root.config.sessions,
    approvals: root.config.requireStepApprovals ? approvalGateFrom(approvals) : allowAllGate,
  });
}
```

Rückwege werden Abonnements: `approvals` bietet `onDecision(listener)`,
`sessions` abonniert beim Verdrahten. So zeigt jede Abhängigkeit in genau
eine Richtung. Tests bauen ein Feature mit Fakes je Port.

**Jede Regel ist erzwungen** — im Editor, im pre-push-Hook und in CI
`verify`; die Regeldateien stehen unter CODEOWNERS (T101.9),
`eslint-disable` dafür ist verboten (T101.6):

| | Regel | erzwungen durch |
|---|---|---|
| D1 | Features importieren keine anderen Features (auch keine Typen) | dependency-cruiser `features-isoliert` |
| D2 | `features/*/index.ts` und `features/*/infrastructure/**` importieren nur `composition/` und `main.ts` (Backend) bzw. `app/` (Frontend) | dependency-cruiser `verdrahtung-nur-in-composition` |
| D3 | Kein Feature kennt die Composition (kein Root-Objekt, kein Container als Parameter) | dependency-cruiser `composition-nur-aus-main`: nur `main.ts` importiert `composition/` |
| D4 | Je Feature eine Fabrik `create<F>Feature(deps)` mit genau einem Parameter; alle Felder Pflicht (kein `?`, kein `\| undefined`) | `check:di` (TypeScript-Compiler-API über `features/*/index.ts`) |
| D5 | Keine Nachinjektion: keine Methoden `enable*`, `inject*`, `set*Deps` in Features | ESLint `no-restricted-syntax` (Editor) + `check:di` |
| D6 | Kein DI-Container, keine Decorators | dependency-cruiser `keine-di-container` (tsyringe, inversify, typedi, awilix, `@nestjs/*`); ESLint `no-restricted-syntax` für Decorators; Node bricht zusätzlich beim Parsen |
| D7 | Die Composition bleibt klein: `composition/<f>.ts` ≤ 150 Z., `main.ts` ≤ 200 Z. | ESLint `max-lines` mit eigenen Grenzen, ohne Ausnahmeliste |
| D8 | Alles verdrahtet, Start und Stopp in Reihenfolge | `composition.test.ts` fährt die ganze Composition mit Fakes hoch und herunter (Tier A) |
| D9 | Abgeschaltet heißt laut, nie stilles No-op | Null-Objekte nur in `composition/disabled/`; `check:di` verlangt je Datei dort einen Test, der „nicht eingerichtet“ prüft |

Das Backend startet ohne Baseline: `apps/hub/src/features/` gibt es noch
nicht, jedes umgezogene Feature fällt sofort unter D1–D9. Im Frontend
stehen die heutigen Feature-Kanten bis Phase 1 in der Baseline (T101.4).

**Ausweg mit Auslöser:** Wird D7 trotz Aufteilung dauerhaft gerissen, wird
`typed-inject` geprüft (ohne Decorators, Typen aus der Provider-Kette, vom
Compiler geprüft) — nur per ADR, nur in `composition/`; erst dann gibt die
Regel `keine-di-container` es frei.

## 4. Aufgaben

> **Verweis 11.12.2026.** Der Backend-Anteil ist mit [EPIC-P106](EPIC-P106-backend-umzug-aus-core.md)
> umgesetzt. Die offenen Frontend- und Abschlussaufgaben T101.15, T101.17,
> T101.23–T101.26, T101.28, T101.31 und T101.32 setzt [EPIC-P112](EPIC-P112-architektur-note-1.md)
> messbar um (nach dessen M0). Dort arbeiten und abhaken, nicht hier.

### Phase 0 — Entscheidung und Leitplanken

- [x] **T101.1** ADR-0146 „Feature-Schichten-Architektur“ (ersetzt ADR-0020): Struktur, Schichtregeln, Ausnahmeliste `shared/` (logging, session, ui, i18n-Laufzeit; Nutzerentscheid 03.12.2026) samt Genehmigungsweg aus 3.2, DI nach 3.8, Integration ohne Feature-Kanten, `apps/hub` bleibt, `hubctl` als presentation. Ein Agent legt es als Entwurf an; akzeptiert wird es von einem Menschen. Danach ADR-0020 auf „ersetzt durch ADR-0146“. Beleg: https://github.com/securesight-ai/AncientVoid/pull/754 @6d8304c7a31411b12c2066a861fdaa99520bf756
- [x] **T101.2** Ausgangsmessung (Skill `messlauf`): K1 `messlauf:approve-latency`, K2 `scripts/k2-frame-lag.mjs`, K7 `messlauf:p5-recovery`, K8 `loadtest`; Werte und Toleranz hier eintragen. Coverage von `session-manager-*.ts` und `SessionTail.tsx` messen, Lücken in den Pfaden aus 3.5 notieren. Beleg: https://github.com/securesight-ai/AncientVoid/pull/743 @77867f508a009994b5157cea7639b8419c10f71c
  Messlauf: [`docs/messlauf/2026-12-03-p101-ausgang.md`](../docs/messlauf/2026-12-03-p101-ausgang.md) · Stand `6f287fb6` (+ K2-Skript-Login-Fix).
  **Werte (2026-12-03, omarchy, Fremdlast Load ~5–8):** K1 p95 **15 ms** (n=20, PASS); K2 p95 **21 ms** (600 s: 50/18136 über 200 ms unter Fremdlast; 30 s Ruhe: 0 über 200 ms); K7 `recovery_ms` max **52 ms**, ready p95 1246 ms (PASS); K8 **600 ev/s**, 0 Verluste (PASS).
  **Toleranz (T101.32 / AC-P101-6):** K1 p95 ≤ 100 ms; K2 p95 ≤ 50 ms und (Load < 2 → 0 über 200 ms, sonst Anteil ≤ 0,5 %); K7 recovery max ≤ 500 ms, ready p95 ≤ 2000 ms; K8 0 Verluste und ≥ 500 ev/s. Coverage: lifecycle 83 % / runtime 61 % / workspace 47 % Stmts; `SessionTail.tsx` **0 %**. Lücken §3.5: Abfrage-Helfer, Freigabe-/Budget-Rand, `mainSyncApply`/`workspaceService`, Frame-/Notify-Pfade; Frontend-Hooks ohne Unit-Coverage → T101.17.
- [x] **T101.3** Regeln in `.dependency-cruiser.cjs`: `domain-rein`, `application-ohne-infra`, `presentation-ohne-infra`, `features-isoliert`, `verdrahtung-nur-in-composition`, `composition-nur-aus-main`, `keine-di-container`, `features-nicht-in-app`, `shared-nur-ausnahmeliste` (liest `.shared-allowlist.json`); `tsPreCompilationDeps: true`. ADR-0020-Regeln bleiben, solange `packages/core` existiert. Regeltests mit absichtlichen Verstößen unter `test/fixtures/arch/`. Beleg: https://github.com/securesight-ai/AncientVoid/pull/745 @2d95657d68e85bb1a6477066bfc5a12243b62a0c
- [x] **T101.4** Baseline + Sperrklinke: `depcruise-baseline` → `.dependency-cruiser-known-violations.json`; `check:arch` mit `--ignore-known`; `check:arch-ratchet` vergleicht die Anzahl mit `origin/main`. In `ci.yml` (`verify`) und `gate`. Beleg: https://github.com/securesight-ai/AncientVoid/pull/745 @2d95657d68e85bb1a6477066bfc5a12243b62a0c
- [x] **T101.5** `check:feature-cycles` (Tarjan-SCC inkl. Typ-Importe, Skript aus der Analyse) für Backend, Frontend und übergangsweise `packages/core/src/modules`; Sperrklinke: größte SCC wächst nicht (heute PWA = 26). Beleg: https://github.com/securesight-ai/AncientVoid/pull/745 @2d95657d68e85bb1a6477066bfc5a12243b62a0c
- [x] **T101.6** Editor: Spike `eslint-plugin-boundaries` mit ESLint 10 (Flat Config); Fallback `no-restricted-imports`, aus derselben Regeltabelle erzeugt. `eslint-disable` für Grenzregeln wird von einem Lint-Check abgewiesen. Beleg: https://github.com/securesight-ai/AncientVoid/pull/745 @2d95657d68e85bb1a6477066bfc5a12243b62a0c
- [x] **T101.7** `pre-push`-Hook + `check:arch` (~9 s). `max-lines` (Vorschlag 400 für `.ts`, 300 für `.tsx`; i18n-Texte ausgenommen) mit eingefrorener Ausnahmeliste und Sperrklinke. Beleg: https://github.com/securesight-ai/AncientVoid/pull/745 @2d95657d68e85bb1a6477066bfc5a12243b62a0c
- [x] **T101.8** Codemod `scripts/move-feature.mjs` nach 3.4, mit Test. Beleg: https://github.com/securesight-ai/AncientVoid/pull/745 @2d95657d68e85bb1a6477066bfc5a12243b62a0c
- [x] **T101.9** Genehmigungsweg nach 3.2: `.shared-allowlist.json` (jeder Eintrag mit ADR-Verweis); `check:shared-allowlist` (Eintrag ohne akzeptiertes ADR → rot; Commit mit Agenten-Trailer, der die Allowlist ändert oder eine Datei unter `shared/` neu anlegt → rot) in `verify` und `gate`; CODEOWNERS für `.shared-allowlist.json`, `apps/*/src/shared/**`, `.dependency-cruiser.cjs`, Baseline und ESLint-Grenzregeln; Branch-Schutz „Require review from Code Owners“. CODEOWNERS-Personen und Branch-Schutz legt der Repo-Owner fest; das Agenten-Konto hat nur Schreibrechte und setzt beides nicht selbst. Beleg: https://github.com/securesight-ai/AncientVoid/pull/774 @e8b3131667cd7cedd3bc279bc294864620711522
- [x] **T101.33** DI-Prüfungen nach 3.8: `check:di` (D4, D5, D9) mit TypeScript-Compiler-API und eigenem Test; ESLint `no-restricted-syntax` für `enable*`/`inject*`/`set*Deps`-Methoden in Features und für Decorators (D5, D6); `max-lines` 150 für `composition/**` und 200 für `main.ts` (D7); dependency-cruiser-Regeln D1–D3 und D6 kommen mit T101.3. Alles in pre-push, `verify` und `gate`; Fixture-Verstoß je Regel. Beleg: https://github.com/securesight-ai/AncientVoid/pull/745 @2d95657d68e85bb1a6477066bfc5a12243b62a0c

### Phase 1 — Frontend-Rahmen

- [x] **T101.10** `shared/session` und `shared/logging` (PWA) aus `api.ts`, `api-context.ts` und `ws.ts` herauslösen: Token, Geräte-Lease, HTTP-Basis mit Auth und Fehlern, WS-Verbindung, aktuelle Session. Beleg: https://github.com/securesight-ai/AncientVoid/pull/747 @50c1b66d445d18586ddb15f90c14bca28c5fe5e4
- [x] **T101.11** `shell`, `windows`, `workspace` nach `app/`. Was 9–10 Features heute daraus importieren, wird nach 3.7 umgedreht (Route oder injizierter Callback; kein Import aus `app/`). Beleg: https://github.com/securesight-ai/AncientVoid/pull/747 @50c1b66d445d18586ddb15f90c14bca28c5fe5e4
- [x] **T101.12** Die globalen `CustomEvent`s (`ancientvoid:*`) nach 3.7 ersetzen; kein neuer Bus. Beleg: https://github.com/securesight-ai/AncientVoid/pull/747 @50c1b66d445d18586ddb15f90c14bca28c5fe5e4
- [x] **T101.13** Restliche gegenseitige Feature-Kanten (heute 19 Paare) auflösen: kopieren, Route oder Port. Exit: PWA-SCC = 0. Beleg: https://github.com/securesight-ai/AncientVoid/pull/747 @50c1b66d445d18586ddb15f90c14bca28c5fe5e4

### Phase 2 — Pilot `vault`

- [x] **T101.14** Backend: `core/modules/vault` + `hub/modules/vault` → `apps/hub/src/features/vault/*`, eigenes Config-Schema, eigene Tabellen/Migration, `createVaultFeature(deps)` und Bindung in `composition/vault.ts` nach 3.8, Tests mit Fakes je Port nach `apps/hub/test/features/vault/`. Beleg: https://github.com/securesight-ai/AncientVoid/pull/748 @fe13b84cfa1f988dae07d18eb3faef15e485a974
- [x] **T101.34** Composition-Gerüst nach 3.8: `apps/hub/src/composition/`, `startAll`/`stopAll` in Reihenfolge, `composition/disabled/`, `composition.test.ts` (D8); `main.ts` ruft nur noch `wire…()` auf. Die heutige Verdrahtung zieht zunächst unverändert in `composition/legacy.ts` und schrumpft mit jedem umgezogenen Feature. Beleg: https://github.com/securesight-ai/AncientVoid/pull/748 @fe13b84cfa1f988dae07d18eb3faef15e485a974
- [ ] **T101.15** Frontend: vier Schichten, eigene `infrastructure/api.ts` (Methoden aus `api.ts` heraus), eigene `i18n.ts`, nur Ausnahmeliste aus `shared/`. → übernommen in [EPIC-P112](EPIC-P112-architektur-note-1.md) T112.69 (`vault`); hier nicht abhaken. (verschoben nach P112)
- [x] **T101.16** Vorlage festschreiben: `docs/architecture.md` neu, AGENTS.md „Wohin neuer Code gehört“ (Budget ≤ 200 Z.), Skills `architecture-best-practices` und `write-tests`, how-to „Feature anlegen“ in `docs/`. Beleg: https://github.com/securesight-ai/AncientVoid/pull/749 @6621a395752170debda7846f48842fd5f41008a9

### Phase 3 — `sessions` im Backend

- [ ] **T101.17** Charakterisierungstests, wo T101.2 Lücken zeigt: Steuer-Serialisierung (`steerQueue`, `inFlightInputs`, Timeout), Stop vs. Native-Binding, `recoverAll` mit überlebendem Worker, Warteschlange, Freigabe-Fluss. → umgesetzt unter [EPIC-P112](EPIC-P112-architektur-note-1.md) T112.45 (`p112-characterization-*`); hier nicht abhaken. (verschoben nach P112)
- [x] **T101.18** domain herauslösen: `session-state`, `budget-guard`, `session-queue`, `token-totals`, `session-title` — ohne `node:*`, Uhr injiziert. Beleg: https://github.com/securesight-ai/AncientVoid/pull/750 @443feaf1efea9639395bb92a74dc52a43338f6bf
- [x] **T101.19** Ports `EventLog`, `SessionRepository`, `WorkerPort`, `AdapterPort`, `Clock`, `ApprovalGate`, `Workplace`, `Notifier`; Options-Objekt statt 14 Positionsparametern; Nachinjektion (`enableToolPermissions`, `enableWorkspaceApprovals`, `enableAiTitles`, `onNotification`) wird Bindung in `composition/sessions.ts`; der Freigabe-Rückweg (`applyApprovedSteer`) wird ein Abonnement auf `approvals.onDecision` (3.8). Beleg: https://github.com/securesight-ai/AncientVoid/pull/773 @0af944cd318202589e576512f45b03488ef53ac6
- [x] **T101.20** Use Cases nach 3.5, **ein PR je Gruppe**, Fassade delegiert. Reihenfolge: Abfragen → Lebenszyklus → Steuerung → Freigaben → Arbeitsplatz → Ereignisse → Wiederherstellung. K7 und K8 nach jeder Gruppe. Beleg: https://github.com/securesight-ai/AncientVoid/pull/1001 @7b136718048474caed58f46e4dea63b98cf175aa
- [x] **T101.21** `shared/session` (Backend) als Port; files, code, forge, reviews u. a. lesen Sessions nur noch darüber. Beleg: https://github.com/securesight-ai/AncientVoid/pull/750 @443feaf1efea9639395bb92a74dc52a43338f6bf
- [x] **T101.22** presentation: `sessions.routes.ts`, WS, hubctl-Befehle nach `features/sessions/presentation`; Fassade, Vererbungskette und sessions-Felder in `RouteDeps` entfernen. K1/K2/K7/K8 nachmessen. Beleg: https://github.com/securesight-ai/AncientVoid/pull/1005 @9b2ec515fd30ab1f07cf19b836e7a197de7baaf6

### Phase 4 — `session` im Frontend

- [ ] **T101.23** Reine Helfer aus `features/session` nach `domain/` (nach Prüfung auf I/O). → übernommen in [EPIC-P112](EPIC-P112-architektur-note-1.md) T112.101/T112.102; hier nicht abhaken. (verschoben nach P112)
- [ ] **T101.24** Sieben Hooks nach 3.6; `SessionTail.tsx` wird Zusammensetzung ≤ 300 Z. → übernommen in [EPIC-P112](EPIC-P112-architektur-note-1.md) T112.101/T112.102; hier nicht abhaken. (verschoben nach P112)
- [ ] **T101.25** infrastructure: Session-Methoden aus `api.ts`, Tail-Cache, Blob-Abruf. K2 nachmessen; `e2e/specs/session.spec.ts` und verwandte Specs grün; bei Layoutzweifeln Skill `layout-beweis`. → übernommen in [EPIC-P112](EPIC-P112-architektur-note-1.md) T112.101/T112.102; hier nicht abhaken. (verschoben nach P112)
- [ ] **T101.26** `composer`, `overview`, `settings` (je > 1000 Z.) nach demselben Muster. → übernommen in [EPIC-P112](EPIC-P112-architektur-note-1.md) T112.66, T112.67, T112.72; hier nicht abhaken. (verschoben nach P112)

### Phase 5 — Rest und Abschluss

- [ ] **T101.27** Übrige Backend-Features, klein vor groß; Kleinstmodule zusammenlegen, wo fachlich passend (`handover` 110 Z. → sessions, `reporting` 74 Z. → observability, `custom-models` 108 Z. → connections). → verschoben nach P106, erledigt: [EPIC-P106](EPIC-P106-backend-umzug-aus-core.md) (übernommen in [EPIC-P112](EPIC-P112-architektur-note-1.md), Stufe B).
  Stand 11.12.2026 (Korrektur nach Review Kai): Backend, nicht P112. Alle Backend-Features liegen über P106 in `features/*`; das Zusammenlegen der Kleinstmodule (`handover`, `reporting`, `custom-models`) wurde bewusst nicht gemacht. Kein einzelner Beleg-PR, Häkchen setzt ein Mensch beim Abschluss von P101.
- [ ] **T101.28** Übrige Frontend-Features; `shared/` außerhalb der Ausnahmeliste leer (übrige ~4300 Z. ins nutzende Feature, bei mehreren Nutzern kopieren); Texte je Feature, `check:i18n` auf das neue Muster. → übernommen in [EPIC-P112](EPIC-P112-architektur-note-1.md) T112.62–T112.100, T112.103, T112.104; hier nicht abhaken. (verschoben nach P112)
- [x] **T101.29** `platform/` auflösen: Logger → `shared/logging`; DB-Verbindung und Migrations-Runner → `main.ts`, Tabellen/Migrationen je Feature (Bestands-DBs ohne Datenverlust); Config-Schema je Feature, `gen-reference.mjs` liest die Teilschemata. Beleg: https://github.com/securesight-ai/AncientVoid/pull/1040 @eb255090ed9b3251ebabad7a12c40a8ea262d585
- [ ] **T101.30** `hubctl` als presentation des Backends; `packages/core` leer und entfernt; Skripte auf neue Pfade. → verschoben nach P112: [EPIC-P112](EPIC-P112-architektur-note-1.md) T112.115 (`hubctl` als presentation, Beleg dort); `packages/core` ist durch P106 entfernt.
  Stand 11.12.2026: `packages/core` entfernt und Skripte auf neue Pfade (P106 T106.66, PR #1041); der Teil „hubctl als presentation“ geht an P112 T112.115 über.
- [ ] **T101.31** Baseline auf null: `--ignore-known`, Baseline-Datei und `max-lines`-Ausnahmeliste entfernen; ADR-0020-Regeln für `packages/core` löschen. → übernommen in [EPIC-P112](EPIC-P112-architektur-note-1.md) T112.110; hier nicht abhaken. (verschoben nach P112)
- [ ] **T101.32** Abschlussmessung K1/K2/K7/K8 gegen T101.2; Architekturanalyse mit gleicher Methode wiederholen und datiert in `docs/` ablegen. → übernommen in [EPIC-P112](EPIC-P112-architektur-note-1.md) T112.112/T112.113; hier nicht abhaken. (verschoben nach P112)

## 5. Acceptance Criteria

- **AC-P101-1** `check:arch` ohne `--ignore-known` und ohne Baseline-Datei: 0 Verstöße; alle Regeln aus 3.3 aktiv für alle Features beider Seiten.
- **AC-P101-2** `check:feature-cycles`: 0 Zyklen im Backend und im Frontend.
- **AC-P101-3** Jeder Regeltyp ist mit einem Fixture-Verstoß an drei Stationen belegt: `npm run lint` (Editor-Pfad), `pre-push`-Hook, CI `verify`.
- **AC-P101-4** `shared/` beider Seiten enthält nur Einträge aus `.shared-allowlist.json`, jeder mit akzeptiertem ADR.
- **AC-P101-5** Keine Quelldatei über der `max-lines`-Grenze (i18n-Texte ausgenommen); `SessionManager` samt Zwischenklassen und `RouteDeps` gibt es nicht mehr; `SessionTail.tsx` ≤ 300 Z.
- **AC-P101-6** Verhalten unverändert: volle Suite, E2E und `nightly.yml` grün; K1, K2, K7, K8 innerhalb der Toleranz aus T101.2.
- **AC-P101-7** Ein bestehendes Datenverzeichnis startet nach dem Umbau ohne Datenverlust; K7-Restore < 3 s.
- **AC-P101-8** ADR-0146 akzeptiert, ADR-0020 ersetzt; `docs/architecture.md`, AGENTS.md und Skills zeigen die neue Struktur.
- **AC-P101-9** Genehmigungsweg belegt: (a) ein PR, der `.shared-allowlist.json` ändert, ist ohne Code-Owner-Review nicht mergebar; (b) ein Commit mit Agenten-Trailer, der die Allowlist ändert oder eine Datei unter `shared/` neu anlegt, scheitert in CI; (c) ein Allowlist-Eintrag ohne akzeptiertes ADR scheitert in CI; (d) ein Import aus `app/` in ein Feature scheitert.
- **AC-P101-10** D1–D9 aus 3.8 sind aktiv und ohne Baseline grün; für jede Regel gibt es einen Fixture-Verstoß, der in `npm run lint` bzw. `check:arch`/`check:di`, im pre-push-Hook und in CI `verify` rot wird. `route-context.ts` und alle `enable…`-Methoden sind gelöscht.

## 6. Premortem

1. **Paralleler Feature-Strom (~60 Commits/Tag) lässt Umzugs-PRs veralten.**
   Mitigation: Codemod neu ausführen statt Konflikte lösen (T101.8); ein
   Feature je PR, am selben Tag mergen; Umzugsfenster je Feature in der
   Statuszeile ankündigen; reine Umzüge als `^ r` ohne Verhaltensänderung.
2. **Die Baseline wird Dauerzustand** — so ist ADR-0020 verfallen
   (`SessionManager` 1787 → 3757 Z.; die spätere Aufteilung per Vererbung hat
   die Verantwortung nicht geteilt). Mitigation: Sperrklinken in CI (T101.4,
   T101.5, T101.7); jede Phase nennt ihre Zielzahl; Abschluss nur bei
   Baseline null (AC-P101-1).
3. **Die Zerlegung des `SessionManager` bricht Nebenläufigkeit oder
   Recovery.** Mitigation: Charakterisierungstests zuerst (T101.17),
   Fassade nach Strangler-Muster, Wiederherstellung als letzte Gruppe,
   K7/K8 nach jeder Gruppe.
4. **Kopieren erzeugt fachliche Drift** (zwei Fassungen derselben Regel).
   Mitigation: Kopiert wird nur Technik; jede Fachregel hat genau ein
   Feature als Eigentümer (3.2). Die Optik hält die Ausnahme `shared/ui`
   zusammen.
5. **Feature-eigene Migrationen zerlegen eine laufende DB falsch.**
   Mitigation: Migrations-IDs bleiben global eindeutig und geordnet; Test
   „alte DB hochziehen“ mit anonymisierten echten Datenverzeichnissen;
   `acquireBackupLock` vor der ersten Migration.
6. **Zeremonie bei Kleinstfeatures** (vier Ordner mit je einer Datei).
   Mitigation: leere Schichten entfallen; Kleinstmodule zusammenlegen (T101.27).
7. **Das Editor-Plugin passt nicht zu ESLint 10.** Mitigation: Spike zuerst
   (T101.6), Fallback `no-restricted-imports`.
8. **Agenten schleusen gemeinsamen Code ein oder weichen die Regel auf**
   (neue Datei in `shared/`, Allowlist erweitert, `eslint-disable`,
   Gemeinsames in `app/` versteckt) — der bequemste Weg für einen Agenten
   unter Zeitdruck. Mitigation: AGENTS.md-Regel 7; `check:shared-allowlist`;
   Regel `features-nicht-in-app`; Code-Owner-Review als Stufe, die nur ein
   Mensch geben kann. Der Trailer-Check allein reicht nicht, weil ein
   Trailer weggelassen werden kann.
9. **Die Composition Root wird die nächste Gott-Datei** (`main.ts` hat
   heute 917 Z.) oder Null-Objekte verschlucken Fehlkonfiguration still.
   Mitigation: eine Datei je Feature, harte `max-lines`-Grenzen ohne
   Ausnahmeliste (D7), `composition.test.ts` (D8), Null-Objekte nur mit Test
   auf „nicht eingerichtet“ (D9); `typed-inject` als Ausweg nur per ADR.

## 7. Definition of Done

- `npm run gate` lokal grün; GitHub Actions `verify` auf jedem PR und
  `nightly.yml` nach dem Abschluss grün. Rot allein wegen der Umgebung wird
  benannt, nie als Pass gezählt.
- Jeder Umzugs-PR: Commit-Notation `^ r`, gezielte Tests der verschobenen
  Dateien, `check:arch`, typecheck, lint.
- AC-P101-1 bis AC-P101-10 mit Beleg abgehakt.
- Menschen-Abnahme: keine nötig (verhaltensneutral). Die Sichtprüfung der
  Session-Ansicht auf dem Gerät nach Phase 4 ist nach P000 verschoben.
- Tracker-Issue angelegt und in der Statuszeile; alle Issues des Epics gesichtet.
- Kein TODO ohne Epic-Referenz.
