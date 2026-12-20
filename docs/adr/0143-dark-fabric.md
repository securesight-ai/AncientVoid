# ADR-0143 — Dark Fabric: ein Execution Core, Hub steuert, Factory belegt

**Status:** Accepted (EPIC-P96 Runtime T96.2–T96.13b + Qualifikation T96.12,
02.12.2026; Merge nach `main` über Hub/CI) · **Betrifft:**
Nachtrag zu [ADR-0129](0129-dark-factory-ralph-connector-merge.md),
[ADR-0133](0133-dark-factory-autonom.md), [ADR-0132](0132-entire-neben-git.md),
[ADR-0038](0038-loop-dark-factory.md); `packages/contracts`, `packages/core`
(DarkFactory / Fabric), `packages/loops/ralph-hub`, Spur F /
`packages/loops/securesight-factory` · **Grundlage:**
[EPIC-P96](../../epics/EPIC-P96-dark-fabric-entire.md),
[Konzept](../2026-11-30_dark-fabric-konzept.md),
[Ist-Analyse T96.1](../2026-12-02_T96.1-ist-analyse-dark-fabric.md)

## Kontext

P91 Spur A liefert einen einzelnen Dark-Lauf: Connector merged, Hub bremst
(`DarkFactory` + Journal), `automation` startet nur `ralph-hub`/`dark` auf der
Allowlist, rote Gates reparieren sich begrenzt selbst. P96 verlangt dasselbe
für ein **Projekt** mit mehreren abhängigen Paketen/Factories — ohne zweite
Execution Engine, ohne öffentliche `loops.start`-Rechte für Agent/Bridge und
ohne dass Builder ihre eigene Abnahme steuern.

Epic-Vorschlag war ADR-0134; die Nummer ist seit dem E2E-PR-Gate belegt
([ADR-0134](0134-e2e-im-pr-gate-fuer-oberflaechen-prs.md)). Freie Nummer nach
Repo-Abgleich: **0143**.

## Entscheidung

### 1. Ein Core, zwei Betriebsgrößen

Single Factory und Multi-Factory Fabric teilen denselben Execution Core
(bestehende Dark Loops / Step Contracts). Ein Feature-Lauf ist der triviale
Ein-Knoten-Plan; ein Projekt-Lauf ist derselbe Core plus persistenter DAG,
Reconciler und Integration. Kein Temporal/Kubernetes als MVP-Pflicht
(Premortem PM96-10).

### 2. Rollengrenze Hub ↔ Factory

| Rolle | Darf | Darf nicht |
|---|---|---|
| **Hub (AncientVoid)** | Admission, ProjectSpec/DAG/State, Policy/Broker, DarkFactory-Bremsen, Integration/Promotion, UI, Provenance-Broker | In Factory-Projektdateien schreiben; Orakel-Secrets halten |
| **Factory (`securesight-factory`)** | Ausführung, Sandbox, Orakel, Evidence Producer | Merge-Token; Hub-Policy lockern; Dark-Merge im Factory-Connector |

Der Hub beobachtet Factory nur über die dokumentierte Schnittstelle
([factory-schnittstelle.md](../factory-schnittstelle.md)): CLI lesen, Dateien
lesen — nie schreiben (ADR-0038 / P26).

### 3. Policy bleibt additiv und eng

- Öffentliches `loops.start` bleibt für `agent:` / `bridge:` (und Fleet/
  Display/Companion) **deny** — belegt in `policy.test.ts` (ADR-0129 §5).
- `AUTOMATION_GRANT` bleibt genau `loops.start` + `ralph-hub` + `dark` auf
  Allowlist-Projekt. Jede Erweiterung braucht einen **neuen** ADR.
- Interne Child-Admission (T96.3) erzeugt attenuierte Grants als **Schnittmenge**
  aus Root-Grant, aktueller Policy, Factory-Contract und Restbudget — nie als
  Vereinigung. Revocation/Not-Aus wird vor Außenwirkung frisch gelesen
  (wie `darkFactory.enabled` heute).
- Drei interne Operationen, additiv (T96.18): `fabric.childAdmit` nur der Hub selbst — für jeden
  HTTP-Akteur deny; `fabric.read` für Mensch, Fleet, Agent und Display; `fabric.control`
  (Stop/Resume/Cancel) nur für den Menschen. Matrix in `packages/contracts/src/approvals/policy.ts`,
  belegt in `policy.test.ts`. Die Policy-Prüfung schlägt jede Grant-Erweiterung; der Broker selbst
  liest den Parent-Grant nur aus seinem Ledger (PM96-1).

### 4. Abnahme nur mit unabhängiger Evidence

`completed` / Merge nur, wenn Pflicht-REQ/AC/NFR auf dem **integrierten**
Kandidaten durch authentifizierte Evidence belegt sind. Manipuliert,
unvollständig, `stale` oder `unknown` blockiert Pflichtkriterien (AC-P96-5).
Builder ohne Zugriff auf hidden fixtures, Evaluator-Secrets und Merge-Token.
Schwesterplan Factory **0058** (Vergleichs-Orakel) liefert den Evidence-Rand;
AncientVoid **ADR-0058** (Projekt-Explorer) ist ein anderes Thema und wird
nicht umgedeutet.

### 5. Contract-Owner und Schemas

Schema-Owner für Fabric-Artefakte ist `@ancientvoid/contracts` (ein Repo,
versionierte Zod/JSON-Schemas). Geplante Typen ab T96.2a: `ProjectSpec`,
`FactoryContract`, `TaskSpec`, `PlanPatch`, `Evidence`, `FactoryResult`,
`ProvenanceManifest`. Factory behält Step Contracts (S02/S04) und
Stuck-Recovery-Fingerprints (E26) als untergeordnete Ausführungsschicht;
Hub konsumiert nur stabilisierte Evidence-/Manifest-Verträge.

### 6. Persistenz und Entire

- Projektzustand folgt K7: Journal/Snapshot rekonstruierbar; Reconciler-Tick
  ohne LLM (T96.4). Dark-Journal (`<dataDir>/dark/journal.jsonl`) bleibt
  Vorbild für Zulassung/Merge-Freigabe.
- Entire ergänzt Git um Session/Checkpoint-Provenance ([ADR-0132](0132-entire-neben-git.md)):
  Checkpoint ≠ Grant ≠ bestandener Test. Neue autonome Projekte: Capture-Profil
  `required` (T96.13a); Sync nur autorisiert privat; kein Cloud-Zwang.

### 7. Shadow und Legacy

Shadow (`promotion: shadowed`) erzeugt Verdict/PR laut Policy, **nie** Merge
(T96.9). Legacy-`darkFactory.merge` bekommt einen Migrationspfad; kein stiller
Umbau bestehender Installationen.

## Alternativen

- **Zweite Engine / Temporal zuerst:** Premortem PM96-10; verworfen für MVP.
- **`loops.start` für Agent-Token:** Rechteausweitung (PM96-1); verworfen.
- **Builder-seitige Promotion:** Reward Hacking (PM96-2); verworfen.
- **ADR-Nummer 0134:** bereits belegt; verworfen zugunsten 0143.

## Folgen

- T96.2a legt Schemas unter `packages/contracts` an; Consumer-Tests rot-dann-grün.
- T96.2b mappt den bestehenden Dark-Pfad auf einen Ein-Knoten-Plan ohne
  Regression der `ralph-hub` dark Tests.
- T96.3/T96.4 erweitern Policy und Persistenz additiv; `agent:`/`bridge:` bleiben deny.
- Spur F (T96.6/7/10b/13b): Evidence-Contract + FS-Emission
  (`writeFactoryHarnessFiles` / `scripts/fabric-harness-emit.mjs`); Hub-Connector
  beobachtet `.factory/evidence/fabric/`; kein Dark-Merge im Factory-Connector.
- Runtime liegt in `@ancientvoid/contracts` / `@ancientvoid/core` / Loops.

## Beleg (T96.1)

Ist-Analyse [docs/2026-12-02_T96.1-ist-analyse-dark-fabric.md](../2026-12-02_T96.1-ist-analyse-dark-fabric.md);
Gates: `check:epics`, `check:ids`, `check:context`, gezielter Lauf
`packages/contracts/test/approvals/policy.test.ts`.

## Nachtrag 20.12.2026 — Anlegen über die API (EPIC-P96 T96.14)

Konzept und Slice-Plan: [T96.14](../2026-12-20_T96.14-fabric-laufzeit-konzept.md).

1. **Neue Operation `fabric.create`** (additiv zu §3): `POST /api/fabric/projects` legt ein Fabric-Projekt an.
   Nur der Mensch darf es; `fleet`, `agent`, `bridge`, `companion`, `display` bleiben `deny`
   (`packages/contracts/src/approvals/policy.ts`, belegt in `policy.test.ts`).
   Stop/Resume/Cancel bleiben `fabric.control`, Lesen `fabric.read`. `AUTOMATION_GRANT` und
   öffentliches `loops.start` bleiben unverändert.
2. **Auftrag `FabricProjectIntent`** (`packages/contracts/src/fabric/intent.ts`): Der Client liefert nie `baseSha`,
   Projekt-ID oder `policyRef` — das Schema lehnt sie ab; der Hub liest die Basis aus dem Repo
   und leitet die ID aus dem `Idempotency-Key` ab.
3. **Auswertbarkeit ist Teil der Entscheidung:** Der Auftrag kann ein `measurement`-Label tragen;
   Zeiten, Versuche, Tokens und Kosten je Task und Projekt werden als Ereignisse im K7-Journal
   geführt (Konzept §10). Fehlende Provider-Werte bleiben `null`, nie geschätzt.
