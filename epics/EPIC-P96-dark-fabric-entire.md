# EPIC-P96 — Dark Fabric: autonome Multi-Factory-Produktion mit Git + Entire

**Status:** umgesetzt 21.12.2026; reale Läufe (T96.12) liegen als Menschenabnahme in EPIC-000 (T000.68) · **Phase:** P96 · **Dauer:** nach Spike (T96.1/T96.6) neu schätzen; grob 4–6 Agenten-Wochen plus reale Messläufe · **Tracker:** [#696](https://github.com/securesight-ai/AncientVoid/issues/696)
**Abschluss-Wächter:** finish-gate — Aufgaben werden nur mit Beleg (`scripts/finish-gate.mjs tick`, Regel K3 in `check:epics`) abgehakt; ein Agent hakt selbst nichts ab.

**Abhängigkeit:** baut auf P91 Spur A (ADR-0129/0133), P19/ADR-0038, P26 Factory-Schnittstelle, P54/`ralph-hub` auf. P30/P31 bleiben On hold. Schwesterplan `securesight-factory` `0058` (Vergleichs-Orakel) über gemeinsamen Evidence-Contract. Architekturanhang: [docs/2026-11-30_dark-fabric-konzept.md](../docs/2026-11-30_dark-fabric-konzept.md). Ersetzt den geschlossenen, nicht gemergten Shadow-only-Entwurf (PR #572); Nummer P96 bewusst wiederverwendet.

## 0. Loop-Wahl (verbindlich für Abarbeitung)

| Loop | Wann | Warum |
|---|---|---|
| **`ralph-hub` + `dark` (Standard)** | Spur H, Spur X, Spur Q und jeder Task mit Owner `hub` | Hub-gesteuert (`agents: "hub"`), Dark-Merge nur im Connector (ADR-0129), Restart/Repair (ADR-0133), Automation-Grant nur für `ralph-hub`/`dark`. ~¾ der Codepfade liegen in AncientVoid. |
| **`securesight-factory` Project-Mode** | Spur F (Orakel, Sandbox, Evidence, 0058) | Harness/Orakel leben im Factory-Repo; Hub-Connector beobachtet nur und schreibt nie ([factory-schnittstelle.md](../docs/factory-schnittstelle.md)). Kein Dark-Merge in diesem Connector. |

**Empfehlung:** Starte mit **`ralph-hub` dark** auf dem AncientVoid-Repo. Factory-Tasks erst, wenn Contracts aus T96.2 stabil sind; dann eigener Lauf mit Zielrepo `securesight-factory` (Project-Mode `/factory` oder `ralph-hub` mit `projectRoot` = Factory-Checkout). Cursor-`/loop`-Timer ist kein Ersatz.

Ein Task hat **genau einen** Loop-Owner. Keine Mischläufe über Repo-Grenzen in einem Dark-Lauf.

## 1. Ziel

Eine autorisierte Eingabe (Bug, Feature, PRD, Projekt) wird ohne verpflichtende menschliche Zwischenschritte in ein nachweislich geprüftes Ergebnis überführt. Single Factory und Multi-Factory Fabric teilen denselben Execution Core. `completed` nur mit belegten Pflicht-REQ auf dem integrierten Kandidaten. Unlösbarkeit, fehlende Rechte oder erschöpftes Budget enden ehrlich terminal — keine Endlosschleife, keine stille Scope-Reduktion.

**Feste Regeln, dynamische Organisation.** LLMs schlagen vor; deterministische Komponenten autorisieren, schedulen, reconciliieren und promoten.

## 2. Scope (In / Out)

### In
- Fabric-Admission, ProjectSpec/FactoryContract, persistenter DAG, Reconciler, Leases, Budget, Child-Capability-Broker
- Bestehende Dark Loops / Step Contracts wiederverwenden; keine zweite Execution Engine
- Unabhängige Evidence, optional Shadow, Fingerprint-Recovery, Lernsätze (ohne globale Auto-Policy)
- Git + Entire Provenance (`required` für neue autonome Projekte), CLI/UI, Restart/Cancel
- MVP: ein Repo; wenige parallele Factories/Worker

### Out
- AncientVeil als Produkt-Shell; offene Agentenschwärme; rekursive Manager-LLMs
- Neue öffentliche `loops.start`-Rechte; P30/P31; Pflicht-K8s/Temporal
- Entire-Cloud-Zwang; Multi-Repo-Release-Transaktion im MVP
- Produktionsdeployment ohne explizite Root-Policy

## 3. Design-Kurzform

```
Intent → Fabric (Hub) → Factory-Contracts → Loops (ralph-hub | securesight-factory)
                              ↓
                     Evidence + Entire-Manifest → Integration/Promotion
```

- **Hub (AncientVoid):** Admission, State/DAG, Policy/Broker, DarkFactory-Bremsen, Integration, UI, Provenance-Broker.
- **Factory:** Ausführung, Sandbox, Orakel, Evidence Producer; Hub liest CLI/Dateien, schreibt nicht.
- Modi orthogonal: `scope`, `execution`, `promotion`, `target`, `provenance`, `qualification`.
- Normative Details, Mermaid und Entire-Abschnitte: Konzeptanhang. Bei Widerspruch: Root-Policy → ADR → dieses Epic → Konzept.

## 4. Aufgaben (Loop-geschnitten)

Jeder Task: ein Loop, ein Repo, erfüllte Dependencies, Handover mit SHA/Tests (Vorlage Konzept §16.1). Statusvokabular: offen bis Go; danach in-progress je Task.

### Spur 0 — Intake (Mensch / Doku, kein Loop-Lauf)

- [x] **T96.0** Epic + Konzept in AncientVoid, Loop-Schnitt, README-Index. Verifiziert 02.12.2026 (`check:epics`/`check:ids`, Konzept §16.1/§16.4 geschlossen). → Gate: Go des Menschen Beleg: https://github.com/securesight-ai/AncientVoid/pull/640 @1dad825b84a7c0163847aced74be40586ad5c547

### Spur H — Hub / `ralph-hub` dark (AncientVoid)

- [x] **T96.1** _Erledigt in PR #674._ ADR-Entwurf (**0143**; Vorschlag 0134 belegt) + Ist-Analyse ADR-0129/0133, `policy.test.ts`, K7, DarkFactory, Entire, S02/S04/E26, 0058-Rand. Keine Runtime. Verifiziert 02.12.2026. **Loop:** `ralph-hub` · **AC:** AC-P96-1/2/5 · **Deps:** Go · Belege: [ADR-0143](../docs/adr/0143-dark-fabric.md), [Ist-Analyse](../docs/2026-12-02_T96.1-ist-analyse-dark-fabric.md) Beleg: https://github.com/securesight-ai/AncientVoid/pull/674 @51c206187a1535efc215c860b6df5a11fc81ca05
- [x] **T96.2a** _Erledigt in PR #674._ Versionierte Schemas in `packages/contracts`: ProjectSpec, FactoryContract, TaskSpec, PlanPatch, Evidence, FactoryResult, ProvenanceManifest + Consumer-Tests. Verifiziert 02.12.2026. **Loop:** `ralph-hub` · **AC:** AC-P96-3 · **Deps:** T96.1 · Belege: `packages/contracts/src/fabric/`, `packages/contracts/test/fabric/schemas.test.ts` Beleg: https://github.com/securesight-ai/AncientVoid/pull/674 @51c206187a1535efc215c860b6df5a11fc81ca05
- [x] **T96.2b** _Erledigt in PR #674._ Single-Factory-Adapter: bestehender Feature-/Dark-Pfad als trivialer Ein-Knoten-Plan ohne Regression (`ralph-hub` dark Tests grün). Verifiziert 02.12.2026. **Loop:** `ralph-hub` · **AC:** AC-P96-1 · **Deps:** T96.2a · Belege: `packages/core/src/modules/fabric/`, `DarkFactory.singleFactoryPlan` Beleg: https://github.com/securesight-ai/AncientVoid/pull/674 @51c206187a1535efc215c860b6df5a11fc81ca05
- [x] **T96.3** _Erledigt in PR #674._ Interne Child-Admission, attenuierte Grants, Budget-Ledger inkl. Abschlussreserve, Revocation/Not-Aus; Policy-Matrix additiv, `agent:`/`bridge:` bleiben deny. Verifiziert 02.12.2026. **Loop:** `ralph-hub` · **AC:** AC-P96-2/8 · **Deps:** T96.2a · Belege: `packages/core/src/modules/fabric/admission.ts`, `packages/contracts/src/fabric/grant.ts`, `policy.test.ts` / `admission.test.ts` Beleg: https://github.com/securesight-ai/AncientVoid/pull/674 @51c206187a1535efc215c860b6df5a11fc81ca05
- [x] **T96.4** _Erledigt in PR #674._ Persistenter Projektzustand, DAG, Reconciler/Ready-Queue, Leases/Fencing, Outbox, Restart-Idempotenz (kein LLM im Tick). Verifiziert 02.12.2026. **Loop:** `ralph-hub` · **AC:** AC-P96-3/7 · **Deps:** T96.2a · Belege: `packages/core/src/modules/fabric/{dag,project-runtime,store,reconciler}.ts`, `packages/contracts/src/fabric/state.ts` Beleg: https://github.com/securesight-ai/AncientVoid/pull/674 @51c206187a1535efc215c860b6df5a11fc81ca05
- [x] **T96.5** _Erledigt in PR #674._ Planner-Adapter + deterministischer PlanPatch-Validator (add/split/merge/reassign/…); REQ-Erhalt, Rechte, Budget, Zyklen; Evidenz transitive invalidieren. Verifiziert 02.12.2026. **Loop:** `ralph-hub` · **AC:** AC-P96-3/4 · **Deps:** T96.3, T96.4 · Belege: `packages/core/src/modules/fabric/{planner,plan-patch-validator,evidence-index}.ts`, `packages/core/test/modules/fabric/plan-patch.test.ts` Beleg: https://github.com/securesight-ai/AncientVoid/pull/674 @51c206187a1535efc215c860b6df5a11fc81ca05
- [x] **T96.8** _Erledigt in PR #674._ Integration Controller, kombinierter Kandidat, Release-Gate, CAS/Merge-Queue, Abschlussbericht; keine Builder-Promotion. Verifiziert 02.12.2026. **Loop:** `ralph-hub` · **AC:** AC-P96-1/5/6/7 · **Deps:** T96.5, T96.7, T96.13a · Belege: `packages/core/src/modules/fabric/{integration-controller,release-gate,merge-queue}.ts`, `packages/contracts/src/fabric/integration.ts`, `integration.test.ts` Beleg: https://github.com/securesight-ai/AncientVoid/pull/674 @51c206187a1535efc215c860b6df5a11fc81ca05
- [x] **T96.9** _Erledigt in PR #674._ Shadow-Modus `shadowed`, `loop.verdict`/`loop.shadow`, Watch/Parität, automatisches Qualifikationsprofil; Shadow nie merge; Legacy-`darkFactory.merge` Migrationspfad. Verifiziert 02.12.2026. **Loop:** `ralph-hub` · **AC:** AC-P96-9 · **Deps:** T96.3, T96.4 · Belege: `packages/core/src/modules/fabric/shadow.ts`, `packages/contracts/src/fabric/shadow.ts`, `DarkFactory` Migration/`authorizeMerge`, `ralph-hub` dark Shadow-Pfad Beleg: https://github.com/securesight-ai/AncientVoid/pull/674 @51c206187a1535efc215c860b6df5a11fc81ca05
- [x] **T96.10a** _Erledigt in PR #674._ Fingerprint v2 Registry, deduplizierte Recovery-Leases, Retry/Repair/Replan/Block im Hub; Fingerprint kein Skip von Pflichtgates. Verifiziert 02.12.2026. **Loop:** `ralph-hub` · **AC:** AC-P96-4/10 · **Deps:** T96.5, T96.13a · Belege: `packages/contracts/src/fabric/fingerprint.ts`, `packages/core/src/modules/fabric/fingerprint-registry.ts`, `fingerprint.test.ts` Beleg: https://github.com/securesight-ai/AncientVoid/pull/674 @51c206187a1535efc215c860b6df5a11fc81ca05
- [x] **T96.11** _Erledigt in PR #674._ CLI/UI: Projekt-DAG, Status, Budget, Evidence, Blocker, Stop/Resume, Capture-/Sync-Status; LoopPanel erhalten; E2E. Verifiziert 02.12.2026. **Loop:** `ralph-hub` · **AC:** AC-P96-7/11 · **Deps:** T96.8, T96.9, T96.10a, T96.13a · Belege: `packages/core/src/modules/fabric/{observability,service}.ts`, `apps/hub/src/modules/fabric/`, `apps/hubctl/src/fabric.ts`, `apps/pwa/src/features/fabric/`, `e2e/specs/fabric.spec.ts` (T96.13a Capture deferred) Beleg: https://github.com/securesight-ai/AncientVoid/pull/674 @51c206187a1535efc215c860b6df5a11fc81ca05
- [x] **T96.13a** _Erledigt in PR #674._ Hub-`EntireAdapter` (probe/prepare/observe/resolve/syncApproved), ProvenanceManifest-Validierung, Root-Profile `required|best-effort` + Sync-Policy, keine stillen Downgrades. Verifiziert 02.12.2026. **Loop:** `ralph-hub` · **AC:** AC-P96-12/13 · **Deps:** T96.2a, T96.3, T96.4, T96.6 · Belege: `packages/core/src/modules/fabric/entire-adapter.ts`, `packages/contracts/src/fabric/entire-adapter.ts`, `entire-adapter.test.ts` Beleg: https://github.com/securesight-ai/AncientVoid/pull/674 @51c206187a1535efc215c860b6df5a11fc81ca05

### Spur F — Factory / `securesight-factory` (Factory-Repo)

- [x] **T96.6** _Erledigt in PR #674._ Timeboxed Spike: Worktree/Clone-Isolation, Base-Orakel, Merge-Strategie, Entire-Harness-Matrix; Messbericht; keine echten Merges ohne Go. Verifiziert 02.12.2026. **Loop:** `ralph-hub` auf Fixture **oder** Factory-Spike — Default: `ralph-hub` gegen `AncientVoid-dark` · **AC:** AC-P96-5/6/8 · **Deps:** T96.1 · Belege: [Messbericht](../docs/2026-12-02_T96.6-spike-messbericht.md), `packages/core/src/modules/fabric/isolation-spike.ts`, `isolation-spike.test.ts` Beleg: https://github.com/securesight-ai/AncientVoid/pull/674 @51c206187a1535efc215c860b6df5a11fc81ca05
- [x] **T96.7** _Erledigt in PR #674._ Inner Oracle / Evidence Producer, Holdouts, Negativ-Fixtures, Contract zu 0058 Vergleichs-Orakel; Builder ohne Zugriff auf hidden fixtures/Evaluator-Secrets. Verifiziert 02.12.2026 (+ REPAIR-3 Emission). **Loop:** `securesight-factory` · **AC:** AC-P96-5/6/8 · **Deps:** T96.2a, T96.3, T96.6 · Belege: [Contract](../docs/2026-12-02_T96.7-oracle-0058-contract.md), `oracle.ts`, `evidence-producer.ts`, FS-Emission `oracle-observation.json` Beleg: https://github.com/securesight-ai/AncientVoid/pull/674 @51c206187a1535efc215c860b6df5a11fc81ca05
- [x] **T96.10b** _Erledigt in PR #674._ Factory-seitige Lernsätze / `skills:curate`-Anbindung an Evidence; keine globale Policy-Änderung. Verifiziert 02.12.2026 (+ REPAIR-3 Emission). **Loop:** `securesight-factory` · **AC:** AC-P96-10 · **Deps:** T96.7; Hub-Spiegel nach T96.10a · Belege: [Contract](../docs/2026-12-02_T96.10b-learning-curate-contract.md), `learning-producer.ts`, `skill-curate --lessons`, FS-Emission `learning-feed.json` Beleg: https://github.com/securesight-ai/AncientVoid/pull/674 @51c206187a1535efc215c860b6df5a11fc81ca05
- [x] **T96.13b** _Erledigt in PR #674._ Factory-/Harness-Hooks: Session-Capture, Checkpoint-Zuordnung, Egress-Sperre; qualifizierte Adapter an Hub-Manifest. Verifiziert 02.12.2026 (+ REPAIR-3 CLI/FS). **Loop:** `securesight-factory` · **AC:** AC-P96-12/13 · **Deps:** T96.13a Contract stabil · Belege: [Contract](../docs/2026-12-02_T96.13b-harness-hooks-contract.md), `harness-emission-fs.ts`, `scripts/fabric-harness-emit.mjs`, Connector-Poll `fabric-harness` Beleg: https://github.com/securesight-ai/AncientVoid/pull/674 @51c206187a1535efc215c860b6df5a11fc81ca05

### Spur Q — Qualifikation (nach Go für reale Läufe)

- [ ] **T96.12** Reale E2E: Feature/Bugfix, Greenfield ≥3 Pakete, Brownfield, Crash/Cancel, optional Shadow; Single vs Fabric 2/4 Worker; Bericht mit SHA/REQ/Kosten. Stand 02.12.2026 (PR #674-Review): das Qualifikations-Harness lief mit echten Git-SHAs, säht das Projekt aber per test-only `service.put()` — real erst mit T96.14; zurückgesetzt. **Loop:** `ralph-hub` dark (Steuerung) + Factory nur wo Spur F belegt · **AC:** AC-P96-1…13 · **Deps:** T96.11 und alle Pflichtnachweise · Belege: [Bericht](../docs/2026-12-02_T96.12-qualification-bericht.md), `packages/core/src/modules/fabric/qualification-{e2e,fixture}.ts`, `qualification-e2e.test.ts` **Stand 21.12.2026:** Harness-Nachweis über den echten Weg (Anlegen per API, Tick, Dispatch, Cancel; `runtime-qualification.test.ts`, PR #1540); die realen Agenten-Läufe brauchen das Go eines Menschen — verschoben nach [EPIC-000 T000.68](EPIC-000-testsuite-fuer-menschen.md).

### Spur R — Review-Nacharbeit (PR #674, 02.12.2026)

Review nach `pr-review` am Stand `34260750`: CI grün, 246 Fabric-Tests grün — aber Fabric ist eine Bibliothek mit Qualifikations-Harness, kein Laufzeitpfad. Behoben im Review selbst: PM96-1 (Broker vertraute dem übergebenen Parent-Grant), View-Absturz ab 65 Blockern, erschöpfte Reserve. Offen:

- [x] **T96.14** Laufzeit-Anbindung: ein Intent legt ein Projekt über `FabricService` an, der Tick reconciled, Children werden über den Broker (`admitChild`) zugelassen und dispatcht, der Integration-Controller läuft — ohne test-only `service.put()`; heute ist nur Lesen/Stop/Resume/Cancel angebunden (`apps/hub/src/main.ts`). **Loop:** `ralph-hub` dark · **AC:** AC-P96-1/3/7 · **Deps:** T96.8, T96.11 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1540 @09ae75b2055415ce69bef5b3a727e7abd5226dbd
- [x] **T96.15** _Erledigt in PR #674._ Release-Gate als Trust-Domain: `fail` auf derselben `candidateSha` schlägt `pass`; `oracle`/`runnerId` werden am Gate geprüft, nicht nur im Producer (PM96-2). Erledigt 02.12.2026 (`b45c4b93`: `trustedRunnerIds` am Gate, Harness deklariert seinen Runner; Tests `integration.test.ts`). **Loop:** `ralph-hub` dark · **AC:** AC-P96-5/8 · **Deps:** T96.8 Beleg: https://github.com/securesight-ai/AncientVoid/pull/674 @51c206187a1535efc215c860b6df5a11fc81ca05
- [x] **T96.16** K7 für Grants, Budget-Reservierungen, Merge-Queue, Evidence-/Capture-Status: Journal + Snapshot + Replay über den Hub-Neustart — heute reine In-Memory-Maps (PM96-5, Double Spend). **Loop:** `ralph-hub` dark · **AC:** AC-P96-7/12 · **Deps:** T96.4 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1519 @f432ea4e8e2c5754d9e51ec598c132b04b097e58
- [x] **T96.17** AC-P96-11 messbar: `humanInterventions` und `estimatedCostMinutes` aus echten Quellen statt `0`/`—`; die Budget-Zeile zeigt den Rest, nicht das Root-Budget. **Loop:** `ralph-hub` dark · **AC:** AC-P96-11 · **Deps:** T96.11 Beleg: https://github.com/securesight-ai/AncientVoid/pull/1540 @09ae75b2055415ce69bef5b3a727e7abd5226dbd
- [x] **T96.18** _Erledigt in PR #674._ Config ehrlich: `shadowWatchMinutes` (ungelesen) und `qualification` (kein Leser) entfernt; `merge` bleibt — es hat einen Leser (`migrateLegacyDarkMerge`, Migrationspfad Q21); ADR-0143 §3 nennt `fabric.read`/`fabric.control`; `assertFence` prüft mit `at` die Frist. Erledigt 02.12.2026 (`3c4b2d4f`; Test `reconciler.test.ts`). **Loop:** `ralph-hub` dark · **AC:** AC-P96-2 · **Deps:** T96.13a Beleg: https://github.com/securesight-ai/AncientVoid/pull/674 @51c206187a1535efc215c860b6df5a11fc81ca05
- [x] **T96.19** _Erledigt in PR #674._ AC-P96-13 mit benanntem Test: required-Capture fehlt → bounded recovery oder block; Quarantäne nie umgehen. Erledigt 02.12.2026 (`integration.test.ts`: provenance_quarantined in beiden Profilen, air-gapped mit best-effort, required + private-required lokal → sync_policy_violation). **Loop:** `ralph-hub` dark · **AC:** AC-P96-13 · **Deps:** T96.13a, T96.16 Beleg: https://github.com/securesight-ai/AncientVoid/pull/674 @51c206187a1535efc215c860b6df5a11fc81ca05

### Reihenfolge

```mermaid
flowchart TD
  T0[T96.0_Intake] --> Go[Human_Go]
  Go --> T1[T96.1_ADR]
  T1 --> T2a[T96.2a_Schemas]
  T1 --> T6[T96.6_Spike]
  T2a --> T2b[T96.2b_SingleAdapter]
  T2a --> T3[T96.3_Admission]
  T2a --> T4[T96.4_State]
  T3 --> T5[T96.5_PlanPatch]
  T4 --> T5
  T2a --> T7[T96.7_Oracles_F]
  T3 --> T7
  T6 --> T7
  T2a --> T13a[T96.13a_HubEntire]
  T3 --> T13a
  T4 --> T13a
  T6 --> T13a
  T13a --> T13b[T96.13b_FactoryHooks_F]
  T5 --> T8[T96.8_Integration]
  T7 --> T8
  T13a --> T8
  T3 --> T9[T96.9_Shadow]
  T4 --> T9
  T5 --> T10a[T96.10a_Fingerprint]
  T13a --> T10a
  T7 --> T10b[T96.10b_Learn_F]
  T10a --> T11[T96.11_UI]
  T8 --> T11
  T9 --> T11
  T13a --> T11
  T11 --> T12[T96.12_E2E]
  T8 --> T14[T96.14_Laufzeit]
  T11 --> T14
  T8 --> T15[T96.15_Gate_Trust]
  T4 --> T16[T96.16_K7]
  T11 --> T17[T96.17_Metriken]
  T13a --> T18[T96.18_Config]
  T13a --> T19[T96.19_AC13_Test]
  T16 --> T19
  T14 --> T12
  T15 --> T12
```

Parallel ok: T96.9 neben T96.5 sobald T96.3/4 stehen; T96.7/T96.13b nur nach Contract-Freeze aus Hub-Sicht.

## 5. Acceptance Criteria

- **AC-P96-1 (Autonomie):** Nach Root-Start beendet Single Factory ein Feature und Fabric ein Projekt mit ≥3 abhängigen Paketen inkl. E2E/Build und autorisiertem Ziel — ohne Human-Gate und ohne manuelle Child-Starts. Kontrolliert scheiternde Projekte nie `completed`.
- **AC-P96-2 (Delegation):** Child überschreitet weder Repo/Aktion/Revision/Budget noch gesperrtes Ziel. Öffentliches `loops.start` bleibt für Agent-/Bridge-Token deny. Revocation/Not-Aus greift bei laufenden Children.
- **AC-P96-3 (Dynamik):** Nur Ready-Tasks; Split/Reassign hält REQ/Rechte/Budget/azyklisch; invalidiert nur betroffene Evidence.
- **AC-P96-4 (Recovery):** Gleiche Infrastrukturstörung → höchstens ein Recovery-Task je Scope; unveränderte Wiederholfehler nicht unbeschränkt; Codefehler kein pauschaler Skip.
- **AC-P96-5 (Abnahme):** Manipuliert/unvollständig bleibt unfreigegeben; stale/unknown Evidence blockiert Pflichtkriterien; Kandidat erfüllt Pflicht-AC/NFR auf integriertem Commit.
- **AC-P96-6 (Integration):** Zwei lokal grüne, kombiniert rote Änderungen nicht gemergt; Zielbranch-Drift invalidiert Checks; Bug-Basistest fachlich rot oder autorisierte Alternative.
- **AC-P96-7 (Restart/Cancel):** Crash nach Lease/PR/Merge-vor-Journal/Replan ohne Doppelwirkung; Cancel propagiert.
- **AC-P96-8 (Isolation):** Builder ohne hidden fixtures/Policy/Evaluator-Secrets/Merge-Token/fremde Schreibbereiche; Prüfkommando ohne unautorisierte Außenwirkung.
- **AC-P96-9 (Shadow):** Shadow erzeugt Verdict/PR laut Policy, nie Merge; Auto-Qualifikation ohne Human-Shadow möglich; Legacy-Auto migrationskompatibel.
- **AC-P96-10 (Lernen):** Lernsätze evidenzbasiert; keine globale Auto-Policy; bekannte Störungen blockieren keine gültigen Pflichtchecks.
- **AC-P96-11 (Observability):** Graph, Budget, Evidence, Blocker, Abschluss über CLI/UI; Kosten/Menschen-Eingriffe messbar; Single-vs-Fabric dokumentiert.
- **AC-P96-12 (Provenance):** Checkpoint/Session/Attempt/Lease/Contract/SHA korrekt verknüpft; parallele Worker vermischen nichts; forged/stale Manifest abgewiesen.
- **AC-P96-13 (Capture/Sync):** Lokal/air-gapped ohne Entire-Cloud; nur autorisierter privater Sync; required-Capture fehlt → bounded recovery oder block; Quarantäne nie umgehen.

Störfall-Paarung (← Premortem): AC-P96-2←PM96-1; AC-P96-5/8←PM96-2; AC-P96-3←PM96-3; AC-P96-6←PM96-4; AC-P96-7←PM96-5; AC-P96-4←PM96-6; AC-P96-1←PM96-7; AC-P96-9←PM96-8; AC-P96-12/13←PM96-9.

Negativmatrix Q01–Q25: Konzept §16.4 (IDs dort = Kurzform der AC hier).


### Störfall-ACs (EPIC-P98)
<!-- p98-stoerfall -->

- **AC-P96-14:** Wenn Rechteausweitung: Child oder Agent-Token bekommt `loops.start`/Merge, dann muss das System (laut Epic-Scope) sicherstellen: Policy-Tabellentests; Broker-Schnittmenge; jede Grant-Erweiterung braucht ADR (← PM96-1). Beweis: zugehörige Task-/Contract-Tests bzw. Sichtung im Epic-Review.
- **AC-P96-15:** Wenn Reward Hacking: Builder manipuliert Tests/Evidence, dann muss das System (laut Epic-Scope) sicherstellen: Getrennte Orakel, Negativfixtures, Trust Domains (AC-P96-5/8) (← PM96-2). Beweis: zugehörige Task-/Contract-Tests bzw. Sichtung im Epic-Review.
- **AC-P96-16:** Wenn Plan Drift: Pflicht-REQ verschwinden im Replan, dann muss das System (laut Epic-Scope) sicherstellen: Unveränderliche Pflicht-IDs; Validator lehnt Scope-Drop ab (← PM96-3). Beweis: zugehörige Task-/Contract-Tests bzw. Sichtung im Epic-Review.
- **AC-P96-17:** Wenn Merge Race: Veraltete SHA freigegeben, dann muss das System (laut Epic-Scope) sicherstellen: Queue/CAS; frische kombinierte Evidence (← PM96-4). Beweis: zugehörige Task-/Contract-Tests bzw. Sichtung im Epic-Review.
- **AC-P96-18:** Wenn Crash/Double Spend: Doppel-PR nach Neustart, dann muss das System (laut Epic-Scope) sicherstellen: Outbox, Idempotenz, Fencing (K7) (← PM96-5). Beweis: zugehörige Task-/Contract-Tests bzw. Sichtung im Epic-Review.
- **AC-P96-19:** Wenn Recovery Loop: Endlos gleiche Retries, dann muss das System (laut Epic-Scope) sicherstellen: Fingerprints, Retry-Budget, ehrlicher Terminalzustand (← PM96-6). Beweis: zugehörige Task-/Contract-Tests bzw. Sichtung im Epic-Review.
- **AC-P96-20:** Wenn Unlösbare Ziele als Erfolg, dann muss das System (laut Epic-Scope) sicherstellen: `completed` nur mit harten Gates; sonst blocked/failed/budget_exhausted (← PM96-7). Beweis: zugehörige Task-/Contract-Tests bzw. Sichtung im Epic-Review.
- **AC-P96-21:** Wenn Shadow als Zwang oder heimlicher Merge, dann muss das System (laut Epic-Scope) sicherstellen: Orthogonale Modi; Shadow never merges (← PM96-8). Beweis: zugehörige Task-/Contract-Tests bzw. Sichtung im Epic-Review.
- **AC-P96-22:** Wenn Provenance-Bypass / Session-Leak, dann muss das System (laut Epic-Scope) sicherstellen: Required-Capture, Quarantäne, kein Hook-Egress, Manifest-Validierung (← PM96-9). Beweis: zugehörige Task-/Contract-Tests bzw. Sichtung im Epic-Review.

Planungsunsicherheiten (kein Störfall):
- PM96-10: Planungsunsicherheit, kein Störfall — Zu viel Infrastruktur:.

## 6. Premortem

**Ende P96, gescheitert. Warum?**

1. **PM96-1 Rechteausweitung:** Child oder Agent-Token bekommt `loops.start`/Merge. ⇒ Policy-Tabellentests; Broker-Schnittmenge; jede Grant-Erweiterung braucht ADR.
2. **PM96-2 Reward Hacking:** Builder manipuliert Tests/Evidence. ⇒ Getrennte Orakel, Negativfixtures, Trust Domains (AC-P96-5/8).
3. **PM96-3 Plan Drift:** Pflicht-REQ verschwinden im Replan. ⇒ Unveränderliche Pflicht-IDs; Validator lehnt Scope-Drop ab.
4. **PM96-4 Merge Race:** Veraltete SHA freigegeben. ⇒ Queue/CAS; frische kombinierte Evidence.
5. **PM96-5 Crash/Double Spend:** Doppel-PR nach Neustart. ⇒ Outbox, Idempotenz, Fencing (K7).
6. **PM96-6 Recovery Loop:** Endlos gleiche Retries. ⇒ Fingerprints, Retry-Budget, ehrlicher Terminalzustand.
7. **PM96-7 Unlösbare Ziele als Erfolg:** ⇒ `completed` nur mit harten Gates; sonst blocked/failed/budget_exhausted.
8. **PM96-8 Shadow als Zwang oder heimlicher Merge:** ⇒ Orthogonale Modi; Shadow never merges.
9. **PM96-9 Provenance-Bypass / Session-Leak:** ⇒ Required-Capture, Quarantäne, kein Hook-Egress, Manifest-Validierung.
10. **PM96-10 Zu viel Infrastruktur:** _(Planungsunsicherheit, kein Störfall)_ Temporal/K8s vor Bedarf. ⇒ Bestehende Hub-Laufzeit zuerst; Spike belegt Bedarf.

## 7. Definition of Done

- [x] T96.0–T96.13b und T96.14–T96.19 laut Abhängigkeiten erledigt; AC-P96-1…13 und Premortem-Störfälle durch benannte Tests/Q-Matrix belegt ([Bericht](../docs/2026-12-02_T96.12-qualification-bericht.md), `runtime-qualification.test.ts`); T96.12 mit realen Läufen verschoben nach EPIC-000 T000.68 (Go des Menschen).
- [x] ADR-0143 Accepted (Runtime); `docs/loops.md`, `docs/entire.md`, `docs/configuration.md`, `docs/factory-schnittstelle.md` nachgezogen (REPAIR-3).
- [x] Original-Gates (`lint`, `typecheck`, `check:arch`, `check:context`, `check:epics`, `npm run gate`) und CI `verify` grün — auf `main` nach den P96-PRs (zuletzt #1549/#1550). Der `nightly` ist rot durch den K8-Loadtest, unabhängig von P96 (seit 19.12.): verschoben nach [BUG-0430](../bugs/bug-0430-nightly-k8-loadtest-verliert-events.md).
- [x] Keine Änderung an P30/P31; keine neuen öffentlichen `loops.start`-Akteure.
- [x] Menschen-Geräteabnahme nach [P000](EPIC-000-testsuite-fuer-menschen.md) verschoben, wo UI betroffen.
- [x] Retro angehängt; Knowledge Capture kurz im Epic oder datierter Notiz (Abschnitt „Retro“ unten).

## 8. Startcheckliste vor dem ersten Loop-Lauf

- [x] Menschliches Go zur Implementierung
- [x] `av-zugang list` zeigt benötigte Namen (21.12.2026: `GITHUB_TOKEN`, `GITHUB_BASIC` bereit) (sonst Mensch: `sudo av-zugang-edit secrets|rules`; Agent fragt nie nach Werten)
- [x] Zielrepo je Task klar (`AncientVoid` vs `securesight-factory`) — der Auftrag nennt `target.project`/`targetRef`, der Hub bestimmt die Basis-SHA (PR #1523/#1526)
- [x] T96.1 Baseline gelesen; Contract-Owner (`@ancientvoid/contracts`) und ADR-Nummer (**0143**) dokumentiert
- [x] Ein Task = ein Dark-/Factory-Lauf (Dispatch je Task, PR #1532); Handover-Schema aus Konzept §16.1

## Retro (21.12.2026)

**Ergebnis.** Die Fabric läuft über den echten Weg: Anlegen per `POST /api/fabric/projects` (Intent ohne `baseSha`/ID, Recht `fabric.create` nur Mensch), Tick, Root-Grant, Dispatch je Task über den Dark-Lauf (Fabric-Auftrag als zweite Startvertrag-Quelle, ADR-0129-Nachtrag), Ergebnis, Abschluss, Cancel mit Grant-Kaskade, Messspur und `hubctl fabric create|metrics`. K7 (Journal + Snapshot) trägt Grants, Budget und Merge-Queue über den Neustart (T96.16). Belege: PRs #1519, #1523, #1526, #1531, #1532, #1539, #1540.

**Gut.** Ein vertikaler Schnitt je Slice (S1–S10) mit Test je Slice; die Messspur (`null` statt 0) gleich von Anfang an; Gates lokal vor dem Push.

**Nicht gut.** (1) Mehrere CI-Runden wegen Gates, die ich lokal nicht gefahren hatte (`route-inventory`, `check:knip`, `check:max-lines`) — jetzt Pflicht vor jedem Push. (2) Das alte Qualifikations-Harness baut Projekte weiter direkt auf; der echte Weg ist durch `runtime-qualification.test.ts` belegt, das Harness wurde nicht umgebaut. (3) Die E2E-Shards (~25 min je PR) bremsen jede Serie.

**Lücken / Action Items.** (1) Reale Agenten-Läufe und Kosten-/Tokenzahlen: EPIC-000 T000.68 (Mensch). (2) `darkFactory.agentCommand` ist eine Betreiber-Einstellung ohne Vorgabe; ohne sie startet die Fabric nichts. (3) Ein Dark-Lauf je Projekt (`busy`): Fabric-Tasks desselben Repos laufen seriell — Parallelität (Option B) ist bewusst nicht gebaut. (4) Nightly rot (BUG-0430), unabhängig von P96.
