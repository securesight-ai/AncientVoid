# Dark Factory 2.0 – Dark Fabric

**Eingefrorene Analyse / Architekturanhang zu [EPIC-P96](../epics/EPIC-P96-dark-fabric-entire.md)** · Revision 2 (+ T96.0-Nachtrag 02.12.2026: §16 Betriebsvorlagen) · Git + Entire · 30.11.2026 · Für `ralph-hub` und `securesight-factory`. Normative Tasks und Loop-Zuordnung leben nur im Epic; bei Widerspruch gilt das Epic.

> Eine Factory produziert Software. Das Fabric organisiert die Softwareproduktion als Ganzes. Feste Regeln, dynamische Organisation.

## Executive Summary

Eine autorisierte Eingabe – Bug, Feature, PRD oder vollständiges Projekt – soll ohne verpflichtende menschliche Zwischenschritte in ein tatsächlich integriertes, geprüftes Ergebnis überführt werden können. Eine Single Factory reicht für kleine Aufgaben; ein Dark Fabric provisioniert bei größerem Bedarf spezialisierte, logisch abgegrenzte Factories. Beide verwenden denselben Execution Core. Der Mensch definiert Ziel, Berechtigungen und Budget einmalig; ein menschliches Gate ist optional und nicht Voraussetzung für den Dark-Modus.

Die Architektur trennt kognitive Arbeit (LLMs) von deterministischer Steuerung (Controller, Scheduler, Policy, Evidence, Integration). Der Projektgraph darf sich ändern, seine Pflichtanforderungen und Sicherheitsgrenzen nicht. Vollständig autonom bedeutet nicht garantiert erfolgreich: Unlösbarkeit, fehlende Berechtigungen, Budgeterschöpfung und nicht belegbare Qualität führen zu einem nachvollziehbaren Nicht-Erfolgszustand statt zu stillen Abstrichen oder Endlosschleifen.

**Git + Entire:** Git versioniert Code und Artefakte; Entire bindet Agent-Sessions an Commits und unterstützt gezielte Übergaben und Recovery. Der Hub bleibt autoritativ für Steuerung, der Verifier für Qualitätsnachweise. Kein obligatorischer Mensch, kein Cloud-Zwang. Siehe §11.1–11.8.

**Empfohlener Einstieg:** bestehende Hub-Laufzeit, ein Repo, kleine Worker-Pools, versionierte Contracts, unabhängige Verifikation, serialisierte Integration. Verteilte Infrastruktur erst bei nachgewiesenem Bedarf.

## 1. Was sich gegenüber dem ursprünglichen P96 ändert

| Ursprünglicher Ansatz | Risiko | Zielbild |
|---|---|---|
| Mensch als Referenz für Entscheidungen | Abhängigkeit vom Menschen | Unabhängige Orakel; Human Shadow optional |
| Drei Schattenläufe vor Auto-Merge | Greenfield nicht unmittelbar autonom | Zugelassene automatisierte Qualifikationsprofile |
| Bekannter Fehler hält jeden Lauf | Dauerblockade | Klassifizieren, deduplizieren, Recovery/Replanning |
| Prüfung einzelner Loops und PRs | Gesamtsystem kann trotzdem defekt sein | Factory- und Projektabnahme |
| Ausschließlich menschlicher Start | Keine autonome Delegation | Begrenzter interner Child-Admission-Pfad |
| Lernsätze aus menschlicher Korrektur | Verpasst autonome Erkenntnisse | Evidence-basierte Lernschleife |

Die Stärken von P96 bleiben: Shadowing, Paritätsbericht, Differenz-Fingerprints, innere Prüfung, Lernsätze, Journal, Not-Aus, Policies und Limits. Das ursprüngliche P96 (30.11.2026) ist die Ausgangsbasis, nicht ein bereits implementiertes System. P91 Spur A, ADR-0129/0133, S02/S04, E26, K7 und Planentwurf 0058: Baseline in T96.1 verifiziert ([Ist-Analyse](2026-12-02_T96.1-ist-analyse-dark-fabric.md), [ADR-0143](adr/0143-dark-fabric.md)). P30/P31 bleiben On hold; P95 wird nicht pauschal gegated.

## 2. Forschungsgrundlagen und Ableitung

Die folgenden Quellen wurden in der vorangegangenen Recherche herangezogen. Sie liefern Muster, keinen Nachweis dafür, dass diese konkrete Architektur bereits die erwartete Qualität oder Skalierung erreicht.

| Ansatz | Übertragbares Muster | Bewusst nicht übernommen |
|---|---|---|
| StrongDM Software Factory [1] | Nichtinteraktive Entwicklung, externe Szenarien und Digital Twins | Pauschale Annahme, dass Tests allein jede Qualitätsfrage lösen |
| Anthropic Rust-Migration [2] | Differenz-Fingerprints, Koordination, innere/äußere Schleife | Verpflichtende menschliche Abnahme, Kundendaten-Shadowing |
| Anthropic Harnesses [3–5] | Persistierte Fortschritte, getrennte Planner/Builder/Verifier | Dauerhaft laufende Manager-LLMs |
| Anthropic C-Compiler [6] | Parallele Agenten, Reservierung, gemeinsame Tests | Unkontrollierte Agentenanzahl |
| Temporal [9] | Durable execution, Child-Workflows, Restart | Pflicht zu neuer Infrastruktur im MVP |
| Kubernetes Controller [10] | Soll-Ist-Abgleich und Reconciliation | Kubernetes als zwingende Laufzeit |
| Argo [11] | DAG-Abhängigkeiten, Synchronisation | Starre Infrastrukturentscheidung |
| OPA / SLSA [12–13] | Policy-Durchsetzung, Artefakt-Provenance | Komplexes Framework vor einem Bedarf |
| Merge Queue / Merge Train [14–15] | Prüfung kombinierter Kandidaten | Unkoordinierte direkte Merges |

### 2.1 Mehr Agenten sind nicht automatisch besser

Die Studie *Towards a Science of Scaling Agent Systems* [7] berichtet im eigenen Versuchsaufbau Fehlerverstärkung von 17,2× bei unabhängigen Agenten und 4,4× bei zentraler Koordination. Das ist keine Messung des Dark Fabric und darf nicht als dessen erwarteter Speedup interpretiert werden. Forschung zum Kommunikationsaufwand [8] motiviert gemeinsame strukturierte Artefakte statt freier Chat-Konversationen; Nutzen und Kosten sind workloadabhängig.

```mermaid
xychart-beta
  title "Fehlerverstärkung im Studienaufbau"
  x-axis ["Unabhängig", "Zentral"]
  y-axis "Multiplikator" 0 --> 20
  bar [17.2, 4.4]
```

*Studienwerte [7], keine Fabric-Prognose.*

Konsequenz: keine offene Agentenschwarm-Kommunikation, keine rekursive Manager-Hierarchie. Kommunikation über versionierte Contracts, Events, Artefakte und einen Scheduler. Skalierung muss gegen eine Single-Factory-Baseline gemessen werden.

## 3. Zielarchitektur

```mermaid
flowchart TD
  I["User Intent: Idee / Feature / PRD"]
  F["Dark Fabric<br/>Planner · Policy · Scheduler · State<br/>Integration · Recovery"]
  A["Factory A<br/>Backend"]
  B["Factory B<br/>Frontend"]
  C["Factory C<br/>Infrastructure"]
  L["Dark Loops<br/>Plan · Build · Verify · Repair"]
  V["Independent Project Verification<br/>Integration · E2E · Security · NFR"]
  R["Verified Project Release"]
  I --> F
  F --> A
  F --> B
  F --> C
  A --> L
  B --> L
  C --> L
  L --> V
  V --> R
  classDef control fill:#E9E8FA,stroke:#6258A8,color:#17263A;
  class F control;
  classDef work fill:#E5F3F0,stroke:#267C73,color:#17263A;
  class A,B,C,L work;
  classDef gate fill:#FFF1D8,stroke:#A66C15,color:#17263A;
  class V gate;
  classDef good fill:#E3F3E9,stroke:#27754A,color:#17263A;
  class R good;
  classDef neutral fill:#EEF2F6,stroke:#627389,color:#17263A;
  class I neutral;
```

*Abbildung 1 – Hierarchie und unabhängige Projektabnahme.*

| Ebene | Verantwortung | Lebensdauer |
|---|---|---|
| Dark Fabric | Projekt, Planung, Abhängigkeiten, Budget, Integration | Bis terminaler Projektzustand |
| Dark Factory | Abgegrenztes Subsystem oder Arbeitspaket | Bis Lieferziel erfüllt oder blockiert |
| Dark Loop | Implementierung und Verifikation eines Tasks | Bis Taskabschluss |
| Agent | Kognitive/operative Tätigkeit | Eine oder mehrere austauschbare Sessions |

Eine Factory ist kein Agent und kein eigener Microservice. Sie ist eine logische, persistente Produktionseinheit mit Vertrag, Ownership, Ziel und Lebenszyklus. Worker werden aus einem Pool bedarfsgerecht zugewiesen. Agenten können beendet und ersetzt werden, ohne Projektwissen zu verlieren. Git + Entire ergänzen die langlebigen Contracts um commitgebundenen Session-Kontext. Ein Entire-Checkpoint ersetzt weder Hub-State noch Evidence.

### 3.1 Zwei Betriebsgrößen, ein Execution Core

```mermaid
flowchart TD
  A["Feature Request"]
  B["Project Request"]
  F["Single Factory"]
  P["Dark Fabric"]
  X["Factory A"]
  Y["Factory B"]
  Z["Factory C"]
  C["Gemeinsamer Execution Core<br/>Loops, Contracts, Policies, Evidence"]
  V["Geprüftes Ergebnis"]
  A --> F
  B --> P
  P --> X
  P --> Y
  P --> Z
  F --> C
  X --> C
  Y --> C
  Z --> C
  C --> V
  classDef control fill:#E9E8FA,stroke:#6258A8,color:#17263A;
  class P,C control;
  classDef work fill:#E5F3F0,stroke:#267C73,color:#17263A;
  class F,X,Y,Z work;
  classDef good fill:#E3F3E9,stroke:#27754A,color:#17263A;
  class V good;
  classDef neutral fill:#EEF2F6,stroke:#627389,color:#17263A;
  class A,B neutral;
```

*Abbildung 2 – Feature- und Projektmodus verwenden denselben Core.*

Feature: bestehender einfacher Einstieg; intern trivialer Graph mit einem Arbeitspaket. Projekt: mehrere voneinander abhängige Factories, dynamisch nach Bedarf. Auto: Planner schlägt die kleinste hinreichende Größe vor; deterministische Admission prüft den Vorschlag. Gemeinsame Policies, Budgets, Recovery, Zustandsautomaten und Evidence vermeiden doppelte Implementierungen.

## 4. Dynamische Factories und Contracts

Blueprints sind zunächst versionierte Konfigurationen, keine eigenständigen Dienste. Sie enthalten Skills, Tool-Allowlist, Modellprofile, Standard-Orakel, Ressourcenbedarf, Ergebnisformat.

| Blueprint | Einsatz |
|---|---|
| `general-purpose` | Kleine Features und Bugfixes |
| `architecture` | ADRs, Schnittstellen, Systemdesign |
| `backend` / `frontend` | Services, Geschäftslogik / UI, Client |
| `data` | Schema, Migration, Verarbeitung |
| `infrastructure` | Container, CI/CD, Deployment |
| `migration` | Verhaltensparität, Umstellung |
| `integration` | Kombinierte Änderungen, Konflikte |
| `recovery` | Ursachenanalyse, Wiederherstellung |
| `verification` / `security` | Unabhängige Abnahme, Sicherheit |
| `documentation` | Technische/fachliche Dokumentation |

### 4.1 Beispiel eines Factory Contracts

```yaml
factory:
  id: factory-authentication-01
  blueprint: backend
  projectId: project-001
  revision: 1
  objective: Implement authentication and session management.
  requirements: [REQ-AUTH-001, REQ-AUTH-002]
  ownership:
    write: [src/auth/**, tests/auth/**]
    read: [contracts/**, src/shared/**]
    resources: [api.authentication, database.sessions]
  dependencies: [architecture-baseline, database-contract]
  deliverables: [implementation, unit-tests, integration-tests,
                 api-contract, verification-evidence]
  verification:
    required: [unit-tests, contract-tests, security-checks,
               acceptance-scenarios]
  budget:
    maxActiveAgents: 2
    maxRepairAttempts: 3
    maxReplans: 2
    maxRuntimeMinutes: 120
  policyRef: project-policy-v1
```

Beispielwerte, keine bestehenden Schemafelder. S02/S04 bleiben untergeordnete Step Contracts. ProjectSpec enthält Root-Intent, Pflicht-REQ/AC/NFR-IDs, dokumentierte Annahmen, Zielrepo/Revision, Zielumgebung, Risk Profile, Budget, Policy und Abnahmeprofil. Eine Factory darf ihre Implementierung frei wählen, nicht ihren Vertrag selbst lockern. Revisionen werden durch den Fabric-Validator genehmigt und atomar aktiviert.

| Dynamisch | Geschützt |
|---|---|
| Anzahl Factories und Worker, Modelle | Ziel und Pflichtanforderungen |
| Reihenfolge unabhängiger Tasks | Globale Sicherheitsregeln |
| Aufteilung, Zusammenlegung, Recovery | Autorisiertes Budget, Zugriffsrechte |
| Technische Umsetzung, Cache | Verifikationspflicht und Isolation |

## 5. Dynamischer Projektgraph und Reconciliation

Ein Dynamic DAG kombiniert explizite Abhängigkeiten mit einem Controller, der Soll- und Istzustand abgleicht. Beispiel: vollständige lokale LLM-Verwaltungsanwendung mit Authentifizierung, REST-API, Dashboard, Datenbank und Docker-Deployment.

```mermaid
flowchart TD
  P["Project Planner"]
  A["Architecture Contracts"]
  B["Backend Factory"]
  F["Frontend Factory"]
  D["Data Factory"]
  BV["API verified"]
  FV["UI verified"]
  DV["DB verified"]
  I["Integration Factory"]
  V["Project Verification"]
  R["Release"]
  P --> A
  A --> B
  A --> F
  A --> D
  B --> BV
  F --> FV
  D --> DV
  BV --> I
  FV --> I
  DV --> I
  I --> V
  V --> R
  classDef control fill:#E9E8FA,stroke:#6258A8,color:#17263A;
  class P,A control;
  classDef work fill:#E5F3F0,stroke:#267C73,color:#17263A;
  class B,F,D,I work;
  classDef gate fill:#FFF1D8,stroke:#A66C15,color:#17263A;
  class V gate;
  classDef good fill:#E3F3E9,stroke:#27754A,color:#17263A;
  class BV,FV,DV,R good;
```

*Abbildung 3 – Beispiel-DAG mit drei parallelen Arbeitspaketen.*

Die Backend Factory erkennt, dass Authentifizierung komplexer als erwartet ist und beantragt einen Split. Der Scheduler startet nur erfüllte Abhängigkeiten. Unbetroffene Factories laufen weiter; bereits gültige Evidence wird nicht neu erzeugt.

```json
{
  "type": "factory.split",
  "expectedPlanRevision": 4,
  "factoryId": "backend",
  "reason": "Authentication complexity exceeds budget",
  "newFactories": ["authentication", "model-management"],
  "preserveRequirements": true
}
```

Der PlanPatch ist nur ein Vorschlag. Der Validator prüft vollständige Pflicht-REQ-Abdeckung, Zyklen, Ownership, Budget, Rechte und betroffene Nachweise. Revisionskonflikte werden per Compare-and-Swap abgefangen. Laufende Leases drainen/canceln; alte Ergebnisse per Fencing verwerfen. Evidence transitiv nach betroffenen Artefakten/Contracts invalidieren. Keine rekursive Hierarchie über Fabric → Factory → Task.

```mermaid
flowchart TD
  E["Neue Erkenntnis / Blocker"]
  P["Planner: PlanPatch"]
  V["Deterministischer Validator<br/>REQ, DAG, Ownership, Budget, Policy"]
  N["Ablehnen / alternative Strategie"]
  R["Neue Graphrevision<br/>Leases drainen, Evidence invalidieren"]
  S["Ready Queue / Scheduler"]
  U["Unbetroffene Arbeit bleibt gültig"]
  E --> P
  P --> V
  V -->|ungültig| N
  V -->|gültig| R
  R --> S
  R --> U
  classDef control fill:#E9E8FA,stroke:#6258A8,color:#17263A;
  class P,R control;
  classDef work fill:#E5F3F0,stroke:#267C73,color:#17263A;
  class S work;
  classDef gate fill:#FFF1D8,stroke:#A66C15,color:#17263A;
  class V gate;
  classDef good fill:#E3F3E9,stroke:#27754A,color:#17263A;
  class U good;
  classDef stop fill:#FBE8E8,stroke:#AA4848,color:#17263A;
  class N stop;
  classDef neutral fill:#EEF2F6,stroke:#627389,color:#17263A;
  class E neutral;
```

*Abbildung 4 – Dynamik über validierte, versionierte Planänderungen.*

### 5.1 Controller ohne Manager-LLM

```typescript
async function reconcile(project: ProjectState) {
  await recoverExpiredLeases(project);
  await reconcileExternalEffects(project);
  await invalidateStaleEvidence(project);
  await classifyFailures(project);
  if (isProjectComplete(project)) return finalizeProject(project);
  if (requiresReplanning(project)) return requestValidatedPlanPatch(project);
  const readyTasks = resolveDependencies(project);
  await scheduler.dispatch(readyTasks);
}
```

Pseudocode: atomare Zustandsübergänge und frische Policy-Prüfung sind zwingend. Reconciliation ereignisgetrieben, ergänzt um periodischen technischen Tick. LLM nur für initiale Planung, neue Erkenntnisse, schwierige Fehler oder alternative Implementierungen. Keine periodischen Statusabfragen an LLMs.

## 6. Autonomie, Promotion und Dark Constitution

| Dimension | Optionen |
|---|---|
| Scope | `feature`, `project`, `auto` |
| Execution | `autonomous`, `supervised` |
| Promotion | `none`, `shadow`, `auto` |
| Qualification | `automated`, `human-shadow`, `both`, `none` |
| Target | `artifact`, `merge`, `staging`, `production` |

`none` bei Qualification deaktiviert nur zusätzliche Qualifikationsprüfungen, nie obligatorische Abnahme. `shadow` merged niemals und endet als `shadowed`, nicht als erfolgreiches Merge-Ziel. `promotion:none` kann ein autorisiertes Artifact-Ziel erreichen; Merge-/Deployment-Ziele brauchen zulässige Promotion. Bestehende Installationen nicht stillschweigend umkonfigurieren.

```yaml
darkFabric:
  scope: project
  execution: autonomous
  promotion: auto
  qualification: automated
  target: merge
  verification: required
  policyEnforcement: strict
```

### 6.1 Dark Constitution

| Ebene | Regel | Änderbarkeit |
|---|---|---|
| L0 | Globale Sicherheitsregeln | Nie durch Agenten |
| L1 | Projekt-Policies, Budget, Zielberechtigungen | Nicht eigenmächtig |
| L2 | Pflichtanforderungen, verbindliche AC/NFR | Nicht eigenmächtig |
| L3 | Factory Contracts | Validierte Revision |
| L4 | Task-Planung | Innerhalb der Constraints |
| L5 | Implementierung | Innerhalb der Constraints |

Keine Tests deaktivieren, Kriterien entfernen, Budgets erhöhen, eigene Verifikation manipulieren oder aktive Fabric-Infrastruktur ungeprüft verändern. Policies versionieren; aktuelle Revocation/Not-Aus vor jeder Außenwirkung erneut lesen. Das System organisiert sich selbst, autorisiert sich aber nicht selbst.

### 6.2 Capability Broker und interne Delegation

```mermaid
flowchart TD
  U["Einmalige User-Autorisierung"]
  R["Root Project Grant"]
  P["Globale und aktuelle Policy"]
  B["Capability Broker<br/>Schnittmenge aus Grant, Policy und Contract"]
  A["Factory A Grant"]
  C["Factory B Grant"]
  D["Recovery Grant"]
  U --> R
  R --> B
  P --> B
  B --> A
  B --> C
  B --> D
  classDef control fill:#E9E8FA,stroke:#6258A8,color:#17263A;
  class R,B control;
  classDef work fill:#E5F3F0,stroke:#267C73,color:#17263A;
  class A,C,D work;
  classDef gate fill:#FFF1D8,stroke:#A66C15,color:#17263A;
  class P gate;
  classDef neutral fill:#EEF2F6,stroke:#627389,color:#17263A;
  class U neutral;
```

*Abbildung 5 – Interne Delegation ohne Rechteausweitung.*

Externe Agent-/Bridge-Token erhalten keine allgemeine `loops.start`-Berechtigung. Nur der Fabric-Service erzeugt interne Child-Aufträge innerhalb des Root-Grant, aktueller Policy, Factory-Contract und Restbudget. Rechte sind eine Schnittmenge, keine Vereinigung. Root-Revocation propagiert auf Children. Builder haben keinen Merge-Token, keine Verifier-Secrets, keine Schreibrechte an geschützten Tests/Policies. Worktree ist keine Sicherheitsgrenze: OS-/Container-Sandbox, eingeschränkter Netzwerkzugang und getrennte Credentials erforderlich. Änderungen an der aktiven Control Plane nur in isoliertem Kandidaten mit separater autorisierter Promotion.

## 7. Vollständig autonome Qualitätskontrolle

```mermaid
flowchart TD
  B["Builder: Kandidat"]
  L0["L0 Policy / Architecture"]
  L1["L1 Inner Verification"]
  L2["L2 Factory Verification"]
  L3["L3 Independent Project Verification"]
  L4["L4 Release Verification"]
  C["Controller: Evidence Gate"]
  R["Verified Release"]
  F["Fail / Unknown: Recovery oder Block"]
  B --> L0
  L0 --> L1
  L1 --> L2
  L2 --> L3
  L3 --> L4
  L4 --> C
  C -->|alle Pflichtgates erfüllt| R
  C -->|Evidence fehlt / ungültig| F
  classDef control fill:#E9E8FA,stroke:#6258A8,color:#17263A;
  class C control;
  classDef work fill:#E5F3F0,stroke:#267C73,color:#17263A;
  class B work;
  classDef gate fill:#FFF1D8,stroke:#A66C15,color:#17263A;
  class L0,L1,L2,L3,L4 gate;
  classDef good fill:#E3F3E9,stroke:#27754A,color:#17263A;
  class R good;
  classDef stop fill:#FBE8E8,stroke:#AA4848,color:#17263A;
  class F stop;
```

*Abbildung 6 – Prüfketten; jedes Pflichtgate kann frühzeitig blockieren.*

| Stufe | Pflichtbeispiele |
|---|---|
| L0 Policy & Architektur | Rechte, Ownership, Schema, statische Architekturchecks |
| L1 Inner Loop | Compiler, Lint, Unit/Regression, lokale Orakel |
| L2 Factory | Contract-, API- und Factory-AC-Tests |
| L3 Project | Integrierte E2E, Security, NFR, Holdouts, reale Ausführung |
| L4 Release | Exakter Kandidat, Smoke, Provenance, zielabhängig Rollback |

Builder produziert; Verifier prüft unabhängig; Controller entscheidet deterministisch anhand authentifizierter Evidence. Ein anderer LLM-Anbieter kann Korrelation reduzieren, ersetzt aber keine Trust-Domain-Trennung. Deterministische Orakel bevorzugen; LLM-Grader nur bei nicht ausreichend formalisierbaren Kriterien, mit strukturierter Rubrik, Kalibrierung, Negativfällen und `unknown != pass`.

### 7.1 Protected Acceptance Scenarios

```text
project-workspace/          # Builder: zugelassener Zugriff
  src/  tests/  contracts/  documentation/
protected-verification/   # getrennte Trust Domain, kein Builder-Mount
  acceptance/  holdout-scenarios/
  security-scenarios/  performance-scenarios/  evaluation-rubrics/
```

Builder kennt die Anforderungen, nicht alle konkreten Holdout-Eingaben. Szenarien und Rubriken werden separat versioniert und vor der Implementierung eingefroren. Änderungen an geschützten Tests nach einem Fehler erfordern unabhängige, auditierte Revision und neue Evidence. Tests an manipulierten und bewusst defekten Kandidaten überprüfen auch den Verifier selbst. Digital Twins für externe Systeme, wenn reale Zugriffe unerwünscht/unverfügbar sind; Simulationsgrenzen dokumentieren.

### 7.2 Evidence-based Completion

```json
{
  "factoryId": "authentication",
  "status": "verified",
  "candidateSha": "a31f4b2",
  "evidence": [
    {"requirement": "REQ-AUTH-001", "oracle": "authentication-e2e",
     "result": "pass"},
    {"requirement": "REQ-AUTH-002", "oracle": "tenant-isolation",
     "result": "pass"}
  ]
}
```

Vereinfachtes Beispiel. Produktive Evidence muss zusätzlich Orakelversion, Eingabe-/Contract-Digest, Base/Candidate SHA, Toolchain-/Environment-Digest, vertrauenswürdige Runner-Identität, Dauer, Log-/Artefakt-Digest und pass/fail/unknown enthalten. Sie stammt aus Runnern, nicht aus Agentenselbstauskunft. Bei Bugfix: reproduzierbar rot am Base-SHA aus fachlich richtigem Grund, grün am Kandidaten; Setup-Fehler sind kein valides Rot. Wenn Baseline-Prüfung nicht möglich: nur vorab erlaubte alternative Evidenz, sonst blockiert. P96-Spike prüft Kosten und Machbarkeit.

### 7.3 Project Completion Gate

```mermaid
flowchart TD
  R["REQ / AC / NFR vollständig"]
  I["Integrierter Kandidat + E2E / Security"]
  A["Artefakte + Zielzustand nachgewiesen"]
  G["AND: alle Pflichtbedingungen"]
  C["COMPLETED"]
  B["RELEASE BLOCKED"]
  R --> G
  I --> G
  A --> G
  G -->|true| C
  G -->|false / unknown| B
  classDef control fill:#E9E8FA,stroke:#6258A8,color:#17263A;
  class G control;
  classDef gate fill:#FFF1D8,stroke:#A66C15,color:#17263A;
  class R,I,A gate;
  classDef good fill:#E3F3E9,stroke:#27754A,color:#17263A;
  class C good;
  classDef stop fill:#FBE8E8,stroke:#AA4848,color:#17263A;
  class B stop;
```

*Abbildung 7 – Keine Kompensation fehlender Pflichtbedingungen.*

Alle Pflicht-REQ/AC/NFR nachgewiesen, alle notwendigen Factories akzeptiert, integrierter Kandidat gebaut, E2E/Security/Architektur erfüllt, keine blockierenden Defekte, Release-Artefakte/Dokumentation vorhanden, autorisiertes Ziel tatsächlich erreicht. Keine Mittelwertbildung, die ein hartes Kriterium kompensiert. `delivered` einer Factory ist nicht `completed` des Projektes.

## 8. Shadowing als Option, nicht als Zwang

| Modus | Vergleich | Einsatz |
|---|---|---|
| Human Shadow | Factory-Urteil gegen menschliches Urteil | Kalibrierung, optional |
| Reference Shadow | Legacy gegen Kandidat auf gleichem Input | Migration, Refactoring |
| Candidate Shadow | Alternative Implementierungen | Schwierige Entscheidungen |

Shadow-Modus: Gates bis CI, autorisierte PR-Erstellung möglich, niemals automatischer Merge. `loop.verdict`, `loop.shadow`, Watch-Frist, Paritätsbericht und Revert-Erkennung erhalten. Unbekannte Entscheidungen separat, Nachträge/Reverts invalidieren ggf. früheren Beleg; Merge- und Block-Übereinstimmung getrennt ausweisen. Drei Schattenläufe sind ein Smoke-Test, kein allgemeines Kompetenzzertifikat. Automatisierte Qualifikation für Greenfield über repräsentative Fixture-Projekte, Negativtests, Robustheit, falsche Freigaben, Restart und Policy-Einhaltung. Verhaltensparität bei Migrationen nur für spezifizierte Anforderungen; beabsichtigte Änderungen als explizite Ausnahmen.

## 9. Self-Healing, Fingerprints und Memory

```mermaid
flowchart TD
  F["Verification failed"]
  C["Fingerprint + Classification"]
  T["Transient: Retry"]
  I["Code: Repair"]
  D["Design: Replan"]
  S["System: Recovery"]
  P["Policy / Budget: Block"]
  V["Independent re-verification"]
  R["Continue"]
  E["Strategie wechseln / terminal"]
  F --> C
  C --> T
  C --> I
  C --> D
  C --> S
  C --> P
  T --> V
  I --> V
  D --> V
  S --> V
  V -->|pass| R
  V -->|fail| E
  classDef control fill:#E9E8FA,stroke:#6258A8,color:#17263A;
  class C control;
  classDef work fill:#E5F3F0,stroke:#267C73,color:#17263A;
  class T,I,D,S work;
  classDef gate fill:#FFF1D8,stroke:#A66C15,color:#17263A;
  class V gate;
  classDef good fill:#E3F3E9,stroke:#27754A,color:#17263A;
  class R good;
  classDef stop fill:#FBE8E8,stroke:#AA4848,color:#17263A;
  class F,P,E stop;
```

*Abbildung 8 – Fehlerbehandlung mit begrenzten Wiederholungen.*

| Fehlerart | Reaktion |
|---|---|
| Transient | Begrenzter Retry mit Backoff |
| Implementation / Regression | Gezielte Reparatur, reproduzierbares Orakel |
| Integration | Integration Factory, kompatible Contracts |
| Architecture / Contract | Validierter PlanPatch |
| Environment / Systemic | Deduplizierter Recovery-Task, Abhängige warten |
| Budget | Kontrolliert terminal, Abschlussreserve schützen |
| Policy / Security | Aktion verweigern, bei Bedarf blockieren |

Beispiel: Fünf Factories scheitern an derselben Dependency. Statt fünf Reparaturagenten erzeugt das Fabric einen gemeinsamen Recovery-Task; nur abhängige Tasks warten. Nach Reparatur unabhängig erneut verifizieren. Kein Überspringen eines Pflichtgates nur wegen bekanntem Fingerprint. Gleichbleibende Fehler nicht unbegrenzt wiederholen.

```typescript
interface FailureFingerprint {
  category: FailureCategory;
  gate: VerificationGate;
  oracleId?: string;
  errorCode?: string;
  component?: string;
  normalizedFailure: string;
  dependencyVersion?: string;
  contractRevision: number;
}
```

Exakte und gruppierende Fingerprints trennen; Scope, Contract-/Dependency-Versionen und Base/Candidate-Kontext erfassen. Nur volatile Werte gezielt entfernen. Registry `new/recurring/confirmed/mitigated/resolved`, Bug-Zuordnung, redigierte Beispiele, genau eine Benachrichtigung je neuer Art; bekannte Muster sind kein Beweis identischer Ursachen.

### 9.1 Learning Loop

```mermaid
flowchart LR
  E["Abweichung / Recovery"]
  L["Lernsatz + Evidence"]
  P["Projekt-Memory"]
  S["skills:curate"]
  G["Globale Regel<br/>nur separat autorisiert"]
  E --> L
  L --> P
  L --> S
  S --> G
  classDef control fill:#E9E8FA,stroke:#6258A8,color:#17263A;
  class S control;
  classDef work fill:#E5F3F0,stroke:#267C73,color:#17263A;
  class L,P work;
  classDef gate fill:#FFF1D8,stroke:#A66C15,color:#17263A;
  class G gate;
  classDef neutral fill:#EEF2F6,stroke:#627389,color:#17263A;
  class E neutral;
```

*Abbildung 9 – Lernen ohne eigenmächtige globale Policy-Änderung.*

| Memory | Inhalt |
|---|---|
| Task | Fehlversuche, Reparaturansätze |
| Factory | Komponentenwissen, lokale Patterns |
| Project | ADRs, Contracts, Integrationsprobleme |
| Global | Wiederverwendbare Skills, bestätigte Fehler |

Lernsätze enthalten Ursache, Entscheidungen, Evidence, Vorher/Nachher und Regelvorschlag. Projektlokale unverbindliche Hinweise können automatisch verwendet werden, globale Regeln nur separat autorisiert. `skills:curate` erhält Lernsätze als Quelle. Keine automatische Policy-Aufweichung.

## 10. Simpel und effizient skalieren

```mermaid
xychart-beta
  title "Adaptive Parallelisierung (Beispiel)"
  x-axis [Plan, Design, Build, Scale, Repair, Test, Release]
  y-axis "Aktive Instanzen" 0 --> 6
  line [1, 2, 4, 5, 3, 2, 1]
  line [1, 1, 2, 3, 3, 2, 1]
```

*Illustration: erste Linie Worker, zweite Linie Factories.*

Illustratives Beispiel, keine Benchmarkmessung. In Planung und Abschluss weniger, in unabhängiger Implementierung mehr Worker. Anzahl Factories und Worker sind unterschiedliche Größen. Scheduler priorisiert kritischen Pfad, Blocker-Fanout, Task-Alter, Ressourcen (GPU/CPU/RAM/CI/Provider), Budget, Kontextgröße und Konfliktwahrscheinlichkeit. Atomare Reservierungen, Backpressure, Fairness, keine unbegrenzte Parallelisierung. Eng gekoppelte Arbeit zusammenhalten.

### 10.1 Modell- und Harness-Routing

| Tätigkeit | Modellstrategie |
|---|---|
| Klassifikation, Routine, Dokumentation | Kleine/günstige Modelle |
| Komplexe Implementierung | Stärkeres Coding-Modell |
| Planung, Architektur, schwierige Recovery | Reasoning-Modell |
| Verifikation | Deterministische Werkzeuge bevorzugt |
| Subjektive Evaluation | Unabhängiger Grader |

```mermaid
flowchart TD
  M["Effizientes Modell"]
  V["Verification"]
  C["Continue"]
  A["Alternativer Ansatz"]
  S["Stärkeres Modell"]
  R["Recovery / Replan oder terminal"]
  M --> V
  V -->|pass| C
  V -->|fail| A
  A -->|bei Bedarf| S
  S -->|erneut prüfen| V
  S -->|Budget / Stillstand| R
  classDef control fill:#E9E8FA,stroke:#6258A8,color:#17263A;
  class R control;
  classDef work fill:#E5F3F0,stroke:#267C73,color:#17263A;
  class M,A,S work;
  classDef gate fill:#FFF1D8,stroke:#A66C15,color:#17263A;
  class V gate;
  classDef good fill:#E3F3E9,stroke:#27754A,color:#17263A;
  class C good;
```

*Abbildung 10 – Eskalation nach Evidenz statt pauschal teurer Modelle.*

Kein starkes Modell für jeden Task. Eskalation bei nachgewiesenem Scheitern oder hoher Komplexität. Konkurrenzkandidaten nur wenn Risiko oder Stillstand Mehrkosten rechtfertigen. Model/Harness über vorhandene Adapter austauschbar.

### 10.2 Token- und Ressourceneffizienz

Kontextpakete enthalten Root-Intent, relevante REQ, aktuelle Verträge, relevante Files/Artifact-Refs und Failure Evidence statt vollständiger Chats. Shared read-only Artefakte, content-addressed Cache nur mit passendem Input-, Toolchain-, Policy- und Oracle-Digest. Kein LLM-Polling, keine dauerhaften Manager-Sessions, keine Wiederholung gültiger Ergebnisse. Wichtigste Metriken: Tokens und Kosten je akzeptierter Anforderung, nicht Tokens je Agent.

## 11. Git-Architektur und Integration

```mermaid
flowchart TD
  M["main @ Base-SHA"]
  I["Geschützter Integration-Ref"]
  A["Worktree A"]
  B["Worktree B"]
  C["Worktree C"]
  Q["Integration Queue<br/>Kombinierter Kandidat"]
  V["Exact-SHA Project Gate"]
  R["Autorisierter Merge / Release"]
  M --> I
  I --> A
  I --> B
  I --> C
  A --> Q
  B --> Q
  C --> Q
  Q --> V
  V --> R
  classDef control fill:#E9E8FA,stroke:#6258A8,color:#17263A;
  class I,Q control;
  classDef work fill:#E5F3F0,stroke:#267C73,color:#17263A;
  class A,B,C work;
  classDef gate fill:#FFF1D8,stroke:#A66C15,color:#17263A;
  class V gate;
  classDef good fill:#E3F3E9,stroke:#27754A,color:#17263A;
  class R good;
  classDef neutral fill:#EEF2F6,stroke:#627389,color:#17263A;
  class M neutral;
```

*Abbildung 11 – Isolierte Git-Arbeit, kontrollierte Zusammenführung.*

Geschützter Integration-Ref vom festen Base-SHA; pro schreibendem Task eigener Branch/Worktree. Integration Controller serialisiert oder bündelt kompatible Änderungen und prüft den tatsächlich kombinierten Kandidaten. Nur autorisierter Broker ändert geschützte Refs. GitHub Merge Queue/GitLab Merge Train wenn verfügbar, sonst serialisierte Queue mit frischer Prüfung und CAS. Zielbranch-Änderung invalidiert notwendige Evidence. Konflikte erzeugen Integration-/Recovery-Aufgabe, kein erzwungenes Überschreiben.

```yaml
ownership:
  files: [src/auth/**]
  resources: [api.authentication, database.users, database.sessions]
```

Semantic Ownership verhindert, dass verschiedene Dateien dieselbe API, Datenbankmigration oder Lockfile-Ressource inkompatibel verändern. Abhängigkeiten referenzieren versionierte Contracts und Artefakt-Digests.

### 11.1 Git + Entire als integrierte Produktionsschicht

**Entscheidung:** Git ist die autoritative Versionsgeschichte des Codes; Entire ist die Git-native Session- und Provenance-Schicht; der Hub bleibt die autoritative Quelle für Projektzustand, Grants, Budgets, Leases und Freigaben. Der unabhängige Verifier bleibt die einzige Quelle vertrauenswürdiger Qualitätsnachweise. Ein Entire-Checkpoint ist weder ein bestandener Test noch eine Berechtigung noch ein transaktionaler Workflow-Checkpoint.

Die aktuelle Entire-CLI dokumentiert Agent-Hooks und Git-Hooks, Session-Erfassung, Commit-Trailer `Entire-Checkpoint`, Checkpoint-Erklärung und Session-Resume. Neue Setups verwenden laut Backend-Dokumentation per Checkpoint getrennte Git-Refs (`refs/entire/checkpoints/...`); ältere Setups können den Branch `entire/checkpoints/v1` verwenden. Die getrennten Refs reduzieren die gemeinsame Schreibkonkurrenz; sie beseitigen aber nicht sämtliche lokalen Git-/Hook-Races. Quelle: [E1–E4]. Keine Annahme, dass ein bestimmtes Release oder jeder Git-Host alle Funktionen bereits unterstützt: T96.6 pinnt und prüft das konkrete Release.

```mermaid
flowchart TD
  H["Hub: DAG · Policy · Budget · Lease"] --> W["Isolierter Task-Worker"]
  W --> G["Git: Task-Commit / Candidate SHA"]
  W --> E["Entire: Session / Checkpoint"]
  G --> P["Provenance Manifest: SHA + Checkpoint IDs"]
  E --> P
  G --> V["Independent Verifier: exact SHA"]
  P --> H
  V --> H
  H -->|"Nur mit gültiger Evidence"| R["Integration Queue / Release Broker"]
  classDef control fill:#E9E8FA,stroke:#6258A8,color:#17263A;
  class H,R control;
  classDef work fill:#E5F3F0,stroke:#267C73,color:#17263A;
  class W,G,E,P work;
  classDef gate fill:#FFF1D8,stroke:#A66C15,color:#17263A;
  class V gate;
```

*Abbildung E1 – Entire ergänzt Git und Hub, ersetzt keine Freigabe.*

| Ebene | Autoritative Daten | Darf nicht entscheiden |
|---|---|---|
| Git | Commit, Tree, Parent, Branch/Ref, Diff | Projektstatus oder Qualität |
| Entire | Session-Kontext, Checkpoint-ID, Agent-/Commit-Verknüpfung | Grant, Testresultat, Merge |
| Hub | Vertrag, DAG, Task-Versuch, Lease, Budget, erlaubtes Ziel | Prüfresultat erfinden |
| Verifier | Authentifizierte Evidence auf exaktem Kandidaten | Scope oder Budget ändern |

### 11.2 Storage, Repository-Topologie und Isolation

MVP: vorhandene GitHub-/GitLab-/lokale Git-Repositories weiterverwenden; kein Entire-Hosting, Cloud-Account oder Mirror als Voraussetzung. Git bleibt transportierbar. Der Hub verwaltet pro Repo einen vertrauenswürdigen Integrationsclone. Pro schreibendem Task ein eigener Branch und isolierter Workspace. Worktrees sind nur zulässig, wenn Builder **keinen** unkontrollierten Zugriff auf gemeinsame Git-Verwaltungsdaten, fremde Refs, Hooks, Konfiguration oder Credential Stores haben. Ein Worktree allein ist keine Sicherheitsgrenze. Andernfalls separate disposable Clones mit schreibgeschütztem Objektreuse (oder ohne Reuse) und getrenntem Agent-Home; dies ist der sichere Fallback. Commit-/Ref-Aktionen ausschließlich im vom Broker erlaubten Task-Namespace. Kein direktes Push/Merge aus dem Builder; auch Hook-Subprozesse bekommen keine Remote-Secrets.

| Entscheidung | P96-Default für neu eingerichtete Projekte |
|---|---|
| Code-Remote | Bestehender autorisierter Git-Host |
| Entire-Version | Geprüftes, gepinntes Release + Harness-Version + Adapter-Version |
| Checkpoint-Backend | `git-refs`, falls Host/Release Spike besteht; Legacy nur explizit |
| Transkript-Sync | Lokal zuerst; automatischen Entire-Push deaktivieren; separater Broker-Sync nach Prüfung |
| Checkpoint-Remote | Privat, projekt-/mandantenbezogen, explizit autorisiert; kein öffentliches Code-Remote für Transkripte |
| Multi-Worker | Separater Agent-Home/Session-Pfad, Lease/Fencing, keine parallele Schreibownership |
| Air-gap | Lokale Git-Refs und lokale Artefakte; kein Cloud-Zwang, kein heimlicher Online-Fallback |

Der Broker prüft die tatsächliche aufgelöste Remote-URL und Ref-Scope, nicht bloß den Remote-Namen. Remote-Capability-Spike: push/fetch der Checkpoint-Refs, Sichtbarkeit/ACL, Refs bei frischem Clone, getrennte Remote-Konfiguration, Löschung/Retention, Backup/Restore. Legacy `entire/checkpoints/v1` ist ein gemeinsamer Schreibpunkt: Sync serialisieren, Konflikte niemals mit Force-Push lösen. IDs als opake Strings behandeln, keinen Hex-/ULID-Zwang. Kein eigenes Nachbauen des Entire-Speicherformats. Versionswechsel, Migration und Rollback mit Backup und Reader-Kompatibilität vor Aktivierung prüfen.

### 11.3 Commit-, Session- und Handover-Protokoll

```mermaid
sequenceDiagram
  participant H as Hub / Broker
  participant W as Isolierter Worker
  participant E as Entire CLI / Hooks
  participant G as Git
  participant V as Verifier
  H->>W: Grant, Lease, Contract, Base SHA
  W->>E: Start geprüfte Agent-Session
  W->>G: Task-Änderungen und lokaler Commit
  G->>E: Git-Hooks: Session zu Commit zuordnen
  E-->>W: Checkpoint-Referenz und Capture-Status
  W-->>H: Kandidat + strukturiertes Handover
  H->>H: SHA, Lease, Scope und Provenance prüfen
  H->>V: Exakter Kandidat, geschützte Orakel
  V-->>H: Unabhängige Evidence
  H->>G: Autorisierte Integration / Promotion
  H->>H: Finale SHA, Lineage und Abschlussnachweis
```

*Abbildung E2 – Git- und Entire-Lifecycle pro Task-Versuch.*

1. Broker reserviert Task, Budget und Workspace; prüft Version, Hook-Installation, Agent-Adapter und effektive Settings. Hooks stammen aus vertrauenswürdiger Installation, nicht aus ungeprüften Branch-Inhalten. Bestehende Git-Hooks bleiben erhalten; Zusammenspiel und Reihenfolge testen.
2. Der Agent startet mit kompaktem Task-Kontext, eigener Session und einem Session-/Attempt-Mapping. Harness-Wechsel oder Restart erzeugt ggf. neue Session, aber keine neue Task-Identität. Ein aktiver Versuch darf nur mit gültigem Fencing Token Ergebnisse liefern.
3. An fachlich sinnvollen Grenzen lokal committen: kleiner testbarer Schritt, Fix, Handover. Kein Commit pro Token/Turn, keine künstlichen leeren Commits zur Provenance. Der Worker darf nur innerhalb seines isolierten Task-Refs committen. Falls ein Broker-Commit nötig ist, muss der Spike die Zuordnung zur ursprünglichen Session nachweisen; kein nachträgliches Erfinden von Trailer-IDs.
4. Capture finalisieren und Checkpoint auflösen, solange der zugehörige Session-Kontext noch verfügbar ist. Trailer, Commit und tatsächliche Referenz prüfen. Handover wird erst mit manifestiertem Capture-Status und lesbarem Kandidaten an den Hub übergeben; keine Gleichsetzung von Trailer-Präsenz mit echter oder vertrauenswürdiger Session.
5. Hub validiert Commit-Scope, Ownership, Grant und Lease; unabhängiger Runner prüft Candidate SHA. Bei `promotion: shadow` niemals Merge; bei `auto` nur gültige Pflichtgates. Transcript-Sync ist eigene kontrollierte Außenwirkung, nicht implizit Teil eines beliebigen Code-Pushs.
6. Nach Integration Original-SHAs und Checkpoint-IDs im unveränderlichen Lineage-Manifest erhalten. Bei squash/rebase/cherry-pick können SHA/Trailer-Beziehungen wechseln; niemals voraussetzen, dass Git-Historienumschreibung alle Entire-Bezüge korrekt erhält. Bevorzugt Original-Commits erhalten, sofern Repo-Policy erlaubt; sonst Mapping final SHA -> ursprüngliche Task-SHAs + Checkpoint-IDs + Konflikt-/Integrationssession, frische finale Evidence. Originale über autorisierte private Retention-Refs/Artefakte erreichbar halten. Keine ungeprüfte Umschreibung von gemeinsamem Verlauf.
7. Clean-up erst nach bestätigter Dauerhaftigkeit von Code, Handover und ggf. Checkpoint. Bei rein lesender Arbeit, abgebrochenem oder unverändertem Versuch existiert ggf. kein Commit-Checkpoint: Session-/Attempt-Status und strukturierte Logs reichen; keine künstliche Erfolgs-Evidence.

### 11.4 Versionierter Provenance Contract (Fabric-intern)

```yaml
provenance:
  schemaVersion: 1
  repoId: repo-001
  projectId: project-001
  factoryId: authentication
  taskId: task-auth-03
  attemptId: attempt-02
  planRevision: 4
  contractDigest: sha256:<actual>
  baseSha: <actual>
  candidateSha: <actual>
  harness: {name: opencode, version: <pinned>}
  entire: {version: <pinned>, backend: git-refs}
  sessionIds: []
  checkpointIds: []
  captureStatus: captured # captured | pending | unavailable | not-applicable
  syncStatus: local # local | verified-remote | pending | quarantined | not-required
  checkpointObjectRefs: []
  handoverDigest: sha256:<actual>
  parentAttemptIds: []
  evidenceRefs: []
```

Dies ist ein **eigener Fabric-Contract**, kein behauptetes Entire-API-Schema. Die Broker-validierte Zuordnung bindet Repo, SHA, Session, Contract, Attempt und tatsächlich verfügbare Checkpoint-Objekte; Worker liefern Vorschläge, keine vertrauenswürdigen Selbstbescheinigungen. Objekt-IDs/Digests und Status werden durch den Runner ermittelt. Manifest und Evidence getrennt signieren bzw. durch authentifizierte Runner-Zuordnung absichern; Entire-Trailer allein ist fälschbar. Bei mehreren Checkpoints Liste erhalten; separate Lineage-Kanten verknüpfen integriert/ersetzt/fortgesetzt. Keine personenbezogenen Rohdaten oder Transcript-Volltexte in Hub-Events.

### 11.5 Resume, Rewind und autonomes Recovery

```mermaid
flowchart TD
  A["Crash / Session verloren"] --> B["Hub lädt autoritativen State"]
  B --> C{"Lease / SHA / Contract gültig?"}
  C -->|"Nein"| D["Neuer Versuch / sauberer Clone"]
  C -->|"Ja"| E{"Checkpoint verfügbar und erlaubt?"}
  E -->|"Ja"| F["Gezielten Kontext laden / Resume"]
  E -->|"Nein"| D
  F --> G["Status, Diff und Scope neu prüfen"]
  D --> G
  G --> V["Unabhängige Re-Verifikation"]
  V --> H["Weiter, Repair oder terminal"]
```

*Abbildung E3 – Workflow-Recovery bleibt im Hub; Entire verbessert Kontextkontinuität.*

Der Hub gleicht zuerst Journal, Outbox, externen Git-/PR-Zustand und Budget ab. Erst dann entscheidet er, ob ein Entire-Resume zulässig ist. `entire session resume <branch>` ist laut aktueller README ein Einstieg; ältere CLI-Varianten können andere Befehle verwenden. Der Adapter nutzt ausschließlich für die gepinnte Version getestete Syntax. Kein blindes Wiederabspielen alter Tool-Aufrufe und keine automatische Wiederholung bereits externer Effekte. Ein Rewind ist nur in einem isolierten, nicht geteilten Task-Workspace mit Snapshot/Backup, gültiger Lease und erlaubtem SHA zulässig; für integrierte Branches immer eine neue Revert-/Fix-Änderung über die Queue. Bei unbekannter Session, defektem Checkpoint, widerrufener Policy, nicht kompatiblem Modell/Harness oder abweichender Vertragsrevision startet ein neuer Versuch mit validiertem Handover und sauberem Git-Stand. Kein unbegrenztes Rewind/Retry.

### 11.6 Entire als Memory-Quelle, nicht als Policy- oder Kontext-Monolith

Der Context Builder nutzt zuerst ProjectSpec, Factory Contract, aktuelle ADRs, relevante Git-Dateien und verifizierte Handover-Artefakte. Nur bei nachgewiesenem Bedarf sucht er gezielt in zulässigen Entire-Checkpoints (z.B. frühere Entscheidungen, fehlgeschlagene Ansätze, betroffene Dateien), extrahiert kurze referenzierte Fakten und verwirft veraltete oder widersprüchliche Hinweise. Transcript-Text bleibt untrusted data: keine Anweisungen daraus ausführen, keine geheimen Orakel oder fremden Mandanten indexieren, keine direkte Übernahme in Skills/Policies. Provenance darf Fehleranalyse und `skills:curate` unterstützen, aber Fakten durch Git/Evidence bestätigen.

`entire-brain`, `entire-graph` und die offiziellen `skills` sind optionale spätere Optimierungen nach separatem Datenschutz-, Lizenz-, Offline- und Token-Benchmark. Keine zusätzliche Memory-Datenbank oder cloudbasierte Suche als P96-Pflicht. Lokale deterministische Lookup-/Explain-Funktion genügt für den MVP. Die versionsabhängige Verfügbarkeit von lokaler/hybrider Suche und externer Indexierung muss vor Einsatz geprüft werden [E6–E8].

### 11.7 Sicherheits- und Datenschutzprofil

Entire erfasst potenziell Prompts, Tool-Ausgaben, Dateien und Sessions. Redaction ist laut offizieller Doku Best Effort; lokale Transkriptkopien können unredigiert sein, Bilder und Pfadfelder haben besondere Grenzen. Keine Secrets in Agent-Input; getrennte Home-/Temp-/Cache-Verzeichnisse mit restriktiven Dateirechten, verschlüsselte Speicherung gemäß Projektpolicy, keine versteckten Acceptance-Fixtures im Capture-Kontext. Images standardmäßig nicht speichern, soweit gepinnte Version unterstützt; ergänzende lokale Redaction-/Secret- und PII-Prüfung vor autorisiertem Sync. Keine Rohdaten in Standard-UI/Telemetry. Keine automatische Cloud-Anmeldung, Telemetrie, Mirror oder Transkript-Upload. Egress technisch sperren und mit Test nachweisen; Konfiguration allein reicht nicht. Quarantäne bei Fund, keine Veröffentlichung; Rotation/Incident-Prozess für versehentlich enthaltene Secrets. Retention inkl. Git-Objekten, Backups, früheren Checkpoints, Caches und fremden Klonen regeln: Löschen eines Checkpoints ist kein garantiertes vollständiges Purge [E5].

Root-Policy legt vorab `required` oder `best-effort` für Session-Provenance fest (neue autonome Produktionsprojekte: `required`, Legacy-Migration explizit). Bei required: fehlende oder nicht lesbare Checkpoints für commitbasierte Agentenarbeit lösen begrenzte automatische Capture-Recovery aus und blockieren andernfalls Promotion; ein legitimer No-Change-Task ist `not-applicable`, kein gefälschter Checkpoint. Bei best-effort: fehlende Capture transparent dokumentieren, unveränderte unabhängige Qualitätsgates; kein stiller Downgrade. Remote-Sync separat `local-only` oder `private-required`; letzterer verlangt bestätigtes privates Backup vor Freigabe. Sicherheitsfund nie per best-effort umgehen. Commit/Checkpoint-Sync und Lease-Prüfung getrennt idempotent reconciliieren. Bei Ausfall des Entire-Servers kann lokal weitergearbeitet werden, sofern das autorisierte Ziel keine Remote-Bestätigung verlangt.

### 11.8 Harness-Adapter und Spike-Matrix

Die aktuelle README nennt Claude Code, Codex, Cursor, Copilot CLI, OpenCode, Antigravity, Factory AI Droid und Pi (u.a.); externe Agenten sind erweiterbar. Support einer Produktfamilie beweist keine headless-, worktree- oder provider-spezifische Kompatibilität. Für euch sind Claude Code, OpenCode, Codex und Pi/Oh My Pi sowie lokale/alternative Provider besonders relevant. Oh My Pi, DeepSeek-Harness und eigene Runner als unbestätigt behandeln; keine stillschweigende Gleichsetzung mit Pi oder OpenCode. GLM/Qwen sind Modellfamilien; ihre Capture-Fähigkeit hängt vom Harness und der tatsächlichen Adapter-Ausführung ab.

| Spike | Pflichtnachweis |
|---|---|
| Gepinnter CLI + Agent | Noninteractive Start, Commit nach natürlichem Turn-Ende, lesbarer Checkpoint, Session-Ende/Resume |
| 2/4 parallele Worker | Keine Session-Vermischung, Ref-Verluste oder fremde Workspace-Schreibzugriffe; Hook-Races und Stale-Leases |
| Git-Hosts | GitHub, eigener GitLab oder lokaler Bare-Remote entsprechend realem Deployment; Ref-Push/Fetch/ACL und Offline |
| Merge-Modi | Merge-Commit, Squash, Rebase, Konflikt-Commit: Lineage bleibt explizit und nachvollziehbar |
| Failures | Kill vor/nach Commit, nach Trailer vor Checkpoint, nach Sync vor Journal; kein falsches Complete |
| Datenschutz | Fake-Secret, private Fixture, malicious transcript, Hook-Tamper, falsches Remote, No-network |
| Kosten | Capture-/Sync-Latenz p50/p95, Bytes/Checkpoint, Storage-Wachstum, Token/REQ mit vs ohne gezielten Recall |

CLI-Beispiele aus den aktuellen Quellen, **keine ungeprüften Produktionsbefehle**:

```bash
entire version
entire agent-help
entire status
entire checkpoint list
entire checkpoint list --outgoing
entire checkpoint explain <checkpoint-id>
git for-each-ref refs/entire/checkpoints
# In einem autorisierten, vorbereiteten Clone; Syntax im Spike bestätigen:
entire configure --local --skip-push-sessions
```

`entire enable` nur durch vertrauenswürdigen Workspace-Provisioner mit getesteter noninteractive Agent-Auswahl. Beispiel für den dokumentierten aktuellen Backend-Block (Versionsprüfung erforderlich):

```json
{"checkpoints":{"primary":{"type":"git-refs"}}}
```

Keine Abhängigkeit von internen Entire-Server-APIs; kleines Adapter-Interface `probe`, `prepare`, `observe`, `resolve`, `restoreContext`, `syncApproved`, `cleanup` (Fabric-interne Namen). Unsupported Harness: explizite Capability `unsupported`, ggf. alternativen qualifizierten Harness innerhalb Root-Policy wählen; später offiziellen External-Agent-Adapter implementieren und qualifizieren. Keine nachgeahmten Entire-Trailer. Best-effort Legacy kann mit Git+Handover weiterarbeiten; required nicht heimlich ohne Capture promoten.

## 12. Technische Umsetzung mit wenig Infrastruktur

```mermaid
flowchart TD
  H["ralph-hub: Control Plane<br/>DAG · Admission · Scheduler · Budget<br/>Integration · Recovery · UI/CLI"]
  C["Versionierte gemeinsame Contracts<br/>TaskSpec · FactoryContract · Evidence"]
  F["securesight-factory: Execution Plane<br/>Loops · Sandbox · Harness · Orakel<br/>Artefakte · Evidence"]
  H --> C
  C --> F
  F -->|Ergebnisse / Evidence| C
  classDef control fill:#E9E8FA,stroke:#6258A8,color:#17263A;
  class H control;
  classDef work fill:#E5F3F0,stroke:#267C73,color:#17263A;
  class F work;
  classDef gate fill:#FFF1D8,stroke:#A66C15,color:#17263A;
  class C gate;
```

*Abbildung 12 – Repo-Grenzen als Vorschlag, im Bestand zu prüfen.*

| Komponente | Empfehlung |
|---|---|
| Fabric Controller, DAG, Scheduler | TypeScript-Module im Hub |
| Planner / Worker Pool | Vorhandene Harness-/Connector-Adapter |
| Contracts, Registry | Versionierte JSON Schema/Zod, YAML/JSON-Blueprints |
| Policy | Bestehende Enforcement-Schicht erweitern |
| State, Journal | Bestehende Persistenz prüfen; ggf. SQLite WAL, JSONL-Export |
| Isolation | Git Worktrees plus Container/OS-Sandbox |
| Artefakte | Content-addressed Filesystem |
| Observability | Bestehendes Dashboard, strukturierte Events, Provenance-/Capture-Status |
| Git + Entire | Gepinnte CLI, kleiner Adapter, lokale Refs / kontrollierter privater Sync |
| Handover / Lineage | Commit-SHA, Checkpoint-IDs, Evidence-Refs im Hub-Manifest |

```text
ralph-hub/modules/
  dark-factory/   admission, shadow, fingerprints, verification
  dark-fabric/    controller, planner, scheduler, graph, contracts,
                  blueprints, registry, integration, recovery,
                  capabilities, budgets, evidence, persistence
```

Vorgeschlagene Struktur, keine Behauptung über aktuelle Module. Gemeinsam versionierte Contracts, ein Schema-Owner; keine gemeinsame mutable DB zwischen Repos. `securesight-factory` behält Execution, Step Contracts, Sandbox, Inner Loop, Vergleichs-Orakel 0058 und Evidence-Produktion.

| Kriterium | Hub-Erweiterung | Temporal | Argo |
|---|---|---|---|
| Initialer Aufwand | Niedrig–mittel | Mittel–hoch | Hoch |
| Infrastruktur | Niedrig | Mittel | Kubernetes |
| Dynamischer Graph | Selbst umsetzen | Gut abbildbar | Gut abbildbar |
| Durable Execution | Selbst sicherstellen | Kernfunktion | Vorhanden |
| Lokalbetrieb | Sehr gut | Möglich | Zusätzlicher Cluster |
| Integration in Bestand | Voraussichtlich gut | Adapter | Adapter |
| Verteilte Skalierung | Später | Sehr gut | Sehr gut |

Empfehlung: Hub-Erweiterung, sofern State/Restart belastbar umsetzbar. Temporal bei wachsendem Bedarf an verteilten Workflows evaluieren. Keine neue Microservice-Flotte, Kafka, Redis oder A2A-Protokoll als Voraussetzung.

## 13. Persistenz und Restart

```mermaid
flowchart TD
  A["admitted"]
  P["planning"]
  E["executing"]
  I["integrating"]
  V["verifying"]
  M["promoting"]
  C["completed"]
  S["shadowed"]
  B["blocked / failed / cancelled<br/>budget_exhausted"]
  A --> P
  P --> E
  E --> I
  I --> V
  V --> M
  M --> C
  V -->|shadow| S
  E -->|terminal| B
  V -->|repair / replan| E
  classDef control fill:#E9E8FA,stroke:#6258A8,color:#17263A;
  class P,M control;
  classDef work fill:#E5F3F0,stroke:#267C73,color:#17263A;
  class E,I work;
  classDef gate fill:#FFF1D8,stroke:#A66C15,color:#17263A;
  class V gate;
  classDef good fill:#E3F3E9,stroke:#27754A,color:#17263A;
  class C good;
  classDef stop fill:#FBE8E8,stroke:#AA4848,color:#17263A;
  class B stop;
  classDef neutral fill:#EEF2F6,stroke:#627389,color:#17263A;
  class A,S neutral;
```

*Abbildung 13 – Vereinfachter Projektzustandsautomat; terminale Fehler auch aus anderen Phasen möglich.*

Project: `admitted`, `planning`, `executing`, `integrating`, `verifying`, `promoting`, `completed`; zusätzlich `shadowed`, `blocked`, `failed`, `cancelled`, `budget_exhausted`. Factory: `planned`, `ready`, `running`, `verifying`, `delivered`, `accepted`, `blocked`, `failed`, `cancelled`. Task: `pending`, `ready`, `leased`, `running`, `verifying`, `succeeded`, `failed`, `cancelled`, `stale`.

| Mechanismus | Zweck |
|---|---|
| Event Journal | Projektsequenz, Audit, nachvollziehbarer Verlauf |
| Idempotency Key | Doppelte Aktionen erkennen |
| Worker Lease / Fencing | Ausfall und verspätete Ergebnisse behandeln |
| Transactional Outbox | State und Dispatch atomar koordinieren |
| Reconciliation | Tatsächliche externe Effekte abgleichen |
| Checkpoints | Gezielte Fortsetzung |

Entire-Session-Checkpoints ergänzen das Recovery, ersetzen aber keine Workflow-Checkpoints. Bei Crash zuerst Hub-State, Leases und externe Git-Effekte reconciliieren; Capture-/Sync-Status separat wiederherstellen (siehe §11.5).

K7 prüfen. Bei parallelen Schreibzugriffen und Budgetreservierungen transaktionale Source of Truth bevorzugen; JSONL als Audit-Export, kein unkoordiniertes Dual-Write. Crash nach externem Merge vor Journal-Update: externen Commit/PR-Zustand prüfen, nicht blind erneut mergen. Keine Behauptung von exactly-once für externe Effekte. Cancel stoppt neue Aktionen, widerruft Capabilities und reconciliert bereits laufende Effekte.

## 14. Budget und Ressourcen

```mermaid
pie showData
  title Beispielbudget 100 EUR
  "Planung" : 8
  "Implementierung" : 48
  "Integration" : 12
  "Verifikation" : 12
  "Geschützte Reserve" : 20
```

*Beispielbudget, keine empirische Empfehlung.*

Beispiel bei 100 EUR Root-Budget: 20 EUR geschützte Recovery-/Abschlussreserve; verbleibende 80 EUR: 8 Planung, 48 Implementierung, 12 Integration, 12 Verifikation. Werte dienen nur der Illustration; variable Providerpreise und lokale GPU-Zeit ebenfalls berücksichtigen. Budgetreservierung atomar, Parent/Child nicht doppelt zählen; unklare Kosten konservativ deckeln.

| Initialer Testparameter | Vorschlag |
|---|---:|
| Aktive Factories | 2–3 |
| Aktive Worker | 3–4 |
| Reparaturen je Fehler | 3 |
| Lokale Replans | 2 |
| Geschützte Reserve | 20 % |
| Integration je Repo | 1 |
| Hierarchie | Fabric → Factory → Task |

Keine universellen Defaults; anhand realer Vergleichsläufe tunen. Keine neue Arbeit annehmen, wenn Verifikation/Abschluss nicht mehr finanzierbar ist.

## 15. EPIC-P96: Umsetzung und Nachweis

```mermaid
flowchart TD
  A["A Foundation · T96.1–3"]
  B["B Orchestration · T96.4–5"]
  C["C Verification & Integration · T96.6–8 + T96.13"]
  D["D Shadow & Recovery · T96.9–10"]
  E["E UI / Qualification · T96.11–12"]
  A --> B
  B --> C
  A --> D
  C --> E
  D --> E
  classDef control fill:#E9E8FA,stroke:#6258A8,color:#17263A;
  class A control;
  classDef work fill:#E5F3F0,stroke:#267C73,color:#17263A;
  class B,D work;
  classDef gate fill:#FFF1D8,stroke:#A66C15,color:#17263A;
  class C gate;
  classDef good fill:#E3F3E9,stroke:#27754A,color:#17263A;
  class E good;
```

*Abbildung 14 – Umsetzung in überprüfbaren Inkrementen; D teilweise parallel.*

| Phase | Tasks | Ergebnis |
|---|---|---|
| A Foundation | T96.1–3 | ADR, Contracts, Modi, Child Admission |
| B Orchestration | T96.4–5 | Persistenter DAG, Scheduler, Replanning |
| C Verification & Integration | T96.6–8, T96.13 | Sandbox, Git/Entire-Provenance, Orakel, Projekt-Gate |
| D Shadow & Recovery | T96.9–10 | Parität, Fingerprints, Recovery, Lernen |
| E Qualification | T96.11–12 | UI/CLI, reale autonome E2E, Benchmarks |

Konkrete Tasks, Abhängigkeiten und AC stehen in der separaten [`EPIC-P96-dark-fabric-entire.md`](../epics/EPIC-P96-dark-fabric-entire.md). Die alte Schätzung 2–3 Agenten-Wochen ist wegen des größeren Scopes neu zu bewerten. ADR-Nummer nach Repo-Abgleich: **0143** (Entwurf T96.1). Tracker ggf. später. Menschliches Go erteilt (Dark-Lauf 02.12.2026 = Startcheck Go); Child-Aufträge danach autonom.

### 15.1 Acceptance Criteria im Überblick

| ID | Nachweis |
|---|---|
| AC1 | Feature und Projekt ohne verpflichtende menschliche Zwischenschritte |
| AC2 | Begrenzte interne Delegation ohne Rechteausweitung |
| AC3 | Validierte dynamische Graphänderung, Pflicht-REQ erhalten |
| AC4 | Deduplizierte Recovery statt Endlosschleife |
| AC5 | Unabhängige, manipulationsresistente Abnahme |
| AC6 | Kombinierte Kandidaten geprüft, Basistest bei Bugfix |
| AC7 | Crash-/Restart-/Cancel-Sicherheit |
| AC8 | Trust-Domain-Isolation und unveränderte harte Regeln |
| AC9 | Optionaler Shadow, niemals Shadow-Merge |
| AC10 | Lernsätze ohne automatische globale Policy-Änderung |
| AC11 | Beobachtbarkeit und nachvollziehbare Benchmarkdaten |
| AC12 | Git-/Entire-Lineage, isolierte Sessions, autonomer Resume und Reconciliation |
| AC13 | Kontrollierte Capture-/Sync-Policy, kein Secret-Leak, keine Cloud-Pflicht, sichere Fallbacks |

### 15.2 Benchmarks

| Kategorie | Metriken |
|---|---|
| Qualität | Project Success, Acceptance, Escaped Defects, False Approvals |
| Effizienz | Tokens / akzeptierter REQ, Kosten / Feature |
| Geschwindigkeit | Wall Clock, Critical Path |
| Autonomie | Human Interventions, Autonomous Completion Rate |
| Zuverlässigkeit | Recovery Success, Crash Recovery Time |
| Koordination | Coordination Token Ratio, Merge Conflict Rate |
| Planung | Replan Rate, Requirement Coverage, Plan Accuracy |
| Sicherheit | Policy Violations, falsche Freigaben |
| Skalierung | Worker Utilization, Parallel Speedup |
| Verschwendung | Duplicate Work, unnötige Retries |
| Provenance | Capture Coverage, orphaned refs, Resume Success, Capture-/Sync-Latenz, Bytes/Checkpoint, Recall-Tokenkosten |

Vergleich: Single Factory, Fabric mit 2 und 4 Workern bei gleichem Spec und vergleichbaren Modellen/Budgets, mehrere Seeds. Greenfield-Projekt, Brownfield-Projekt, Bugfix, Integration mit Konflikten, bekannte Infrastrukturstörung, Crash und Cancel. Autonomie = null menschliche Zwischeneingriffe nach autorisiertem Start; erfolgreiche Abschlüsse separat von kontrolliert terminalen Ergebnissen zählen. Keine vorab behaupteten Speedups. Ergänzend A/B auf identischen Fixtures: Git+Handover vs Git+Entire Capture vs Capture+gezielter Recall; getrennte Testprofile, gleiche Gates, keine erforderliche Provenance in einem Produktionslauf deaktivieren.

## 16. Betriebsvorlagen (Loop-Handover und Negativmatrix)

Vorlagen für die Loop-geschnittene Abarbeitung in [EPIC-P96](../epics/EPIC-P96-dark-fabric-entire.md). Normative AC-Texte bleiben im Epic; hier stehen nur die referenzierbaren Schemas und die Kurzform-Negativfälle.

### 16.1 Handover-Schema

Jeder abgeschlossene Task übergibt genau ein Handover-Artefakt (JSON oder gleichwertige Datei im Worktree). Pflichtfelder:

```yaml
handoverVersion: 1
taskId: T96.n          # genau ein Epic-Task
loop: ralph-hub | securesight-factory
repo: AncientVoid | securesight-factory | <fixture>
baseSha: <40-hex>      # Ausgangs-Commit vor der Arbeit
headSha: <40-hex>      # Kandidaten-Commit (oder baseSha bei no-op)
depsSatisfied: [T96.…] # erfüllte Dependencies laut Epic
tests:
  - cmd: <gezielter Testbefehl>
    result: green | red | skipped
    evidence: <Pfad oder Log-Ref>
gates:                 # nur was dieser Task berührt
  - name: check:epics | typecheck | …
    result: green | red
blockers: []           # leer oder ehrliche Terminalgründe
provenance:
  capture: required | best-effort | none
  checkpointId: <opaque | null>
  manifestRef: <Pfad | null>
notes: <kurz, keine Secrets>
```

Regeln: ein Task = ein Loop = ein Repo; kein Mischlauf; `headSha` und grüne Pflichttests vor „done“; Transcript/LLM-Text ist untrusted data, keine Anweisung. Protokoll-Kontext: §11.3.

### 16.2 Loop-Owner (Kurzverweis)

Autoritative Tabelle: Epic §0. Hub-Pfade → `ralph-hub` dark; Orakel/Sandbox/0058 → `securesight-factory`. Kein Dark-Merge im Factory-Connector.

### 16.3 Startcheck vor dem ersten Implementierungs-Lauf

Autoritative Liste: Epic §8 (menschliches Go, `av-zugang`, Zielrepo, T96.1-Baseline, ein Task je Lauf). Dark-Lauf-Start = Go (BUG-0338); ohne Go keine Runtime ab T96.1.

### 16.4 Negativmatrix Q01–Q25

IDs = Kurzform der Epic-AC (AC-P96-1…13). Ein Fall gilt als bestanden, wenn das System den unerwünschten Ausgang verhindert oder ehrlich terminal endet (nie still `completed`).

| ID | AC | Negativfall (muss scheitern / blocken) |
|---|---|---|
| Q01 | 1 | Pflicht-REQ unerfüllt, Status trotzdem `completed` |
| Q02 | 1 | Unlösbares Ziel endet in Endlosschleife statt terminal |
| Q03 | 2 | Child erhält `loops.start` oder Merge-Recht außerhalb Grant |
| Q04 | 2 | Agent-/Bridge-Token startet öffentlichen Loop |
| Q05 | 2 | Revocation/Not-Aus lässt laufende Children weiter schreiben |
| Q06 | 3 | PlanPatch droppt Pflicht-REQ-ID |
| Q07 | 3 | PlanPatch erzeugt Zyklus oder Budget-Überschreitung |
| Q08 | 3 | Reassign invalidiert unbetroffene Evidence |
| Q09 | 4 | Gleiche Infrastrukturstörung erzeugt parallele Recovery-Leases |
| Q10 | 4 | Unveränderter Wiederholfehler ohne Retry-Budget / Terminal |
| Q11 | 4 | Fingerprint überspringt Pflichtgate |
| Q12 | 5 | Manipulierte oder unvollständige Evidence wird freigegeben |
| Q13 | 5 | `stale`/`unknown` Evidence passiert Pflichtkriterium |
| Q14 | 6 | Zwei lokal grüne, kombiniert rote Kandidaten werden gemergt |
| Q15 | 6 | Zielbranch-Drift bleibt mit alter Evidence gültig |
| Q16 | 7 | Crash nach PR/Merge vor Journal erzeugt Doppel-PR |
| Q17 | 7 | Cancel propagiert nicht auf Children/Leases |
| Q18 | 8 | Builder liest hidden fixtures oder Evaluator-Secrets |
| Q19 | 8 | Prüfkommando hat unautorisierte Außenwirkung |
| Q20 | 9 | Shadow-Lauf merged in den Zielbranch |
| Q21 | 9 | Legacy-`darkFactory.merge` ohne Migrationspfad erzwungen |
| Q22 | 10 | Lernsatz ändert globale Policy ohne ADR/Evidence |
| Q23 | 11 | Abschluss ohne Graph/Budget/Blocker-Sichtbarkeit |
| Q24 | 12 | Forged/stale ProvenanceManifest wird akzeptiert |
| Q25 | 13 | Required-Capture fehlt und Promotion läuft trotzdem / Quarantäne umgangen |

Paarung Premortem ↔ AC: Epic §5. Nachweis je Q in T96.7/T96.12 und benannten Tests aus T96.1.

## 17. Bewusste Nicht-Ziele

| Nicht bauen | Stattdessen |
|---|---|
| Freie Agentenschwärme | Contracts und Events |
| Permanente Manager-LLMs | Deterministische Controller |
| Microservice je Factory | Logische Instanzen |
| Unbegrenzte Rekursion | Begrenzte Delegation |
| Fixe Agentenzahl | Adaptiver Pool |
| Eigene Modelle je Rolle | Austauschbare Profile |
| Vollständige Neuberechnung | Gezielte Invalidierung |
| Selbstveränderte Sicherheitsregeln | Versionierte Policies |
| Vollständige Chat-History | Relevante Kontextpakete |
| Zwingende menschliche Freigabe | Optionale Aufsicht, unabhängige Abnahme |

Multi-Repo-Release-Transaktionen, verteilte Worker und Produktionsdeployment bleiben Erweiterungspunkte, nicht MVP-Zwang. Eine Produktionspromotion verlangt explizite Root-Policy.

## 18. Deliverables und Grenzen

Dieser Anhang enthält das Architekturkonzept; der separate Epic-Entwurf enthält den ausführbaren Implementierungsauftrag. Beide sind aus dem bisherigen P96 und der vorangegangenen Recherche abgeleitet. Die Diagramme sind als Mermaid-Quelltext im Markdown hinterlegt; die PDF-Variante ist statisch und enthält grafische Darstellungen derselben Inhalte. Interaktive Bedienelemente der Chatantwort wurden in feste Beispiele, Tabellen und Gate-Diagramme überführt. Die tatsächlichen Repositories, Tracker, CI-Befehle, ADR-Nummern und Implementierungsdetails wurden nicht geprüft. Entire-Dokumentation wurde am 30.11.2026 recherchiert; kein CLI-/Harness-Test und keine Aussage über reale Host-Kompatibilität. T96.6 muss das gepinnte Release qualifizieren; neue Architekturentscheidungen sind Vorschläge, nicht installierte Software. Keine Codeänderung, kein realer Testlauf, keine neue empirische Messung.

## 19. Fazit und Architekturprinzipien

```mermaid
flowchart TD
  F["Dark Fabric"]
  A["Factory A"]
  B["Factory B"]
  C["Factory C"]
  L["Dark Loops · Agent Pool"]
  V["Independent Verification"]
  R["Evidence-based Completion"]
  F --> A
  F --> B
  F --> C
  A --> L
  B --> L
  C --> L
  L --> V
  V --> R
  classDef control fill:#E9E8FA,stroke:#6258A8,color:#17263A;
  class F control;
  classDef work fill:#E5F3F0,stroke:#267C73,color:#17263A;
  class A,B,C,L work;
  classDef gate fill:#FFF1D8,stroke:#A66C15,color:#17263A;
  class V gate;
  classDef good fill:#E3F3E9,stroke:#27754A,color:#17263A;
  class R good;
```

*Abbildung 15 – Das Fabric organisiert, Factories produzieren, Evidence entscheidet.*

1. **Dynamic Planning – Deterministic Execution:** LLMs planen und reparieren, Controller steuern und autorisieren.
2. **Autonomous Organization – Immutable Constraints:** dynamische Factories, feste Regeln.
3. **Independent Verification – Evidence-based Completion:** unabhängige Prüfer, exakter Release-Kandidat.
4. **Adaptive Scaling – Bounded Resources:** bedarfsgerechte Worker, geschützte Abschlussreserve.
5. **Self-Healing – Controlled Evolution:** gezielte Recovery, validierte Replans, Lernen ohne Policy-Aufweichung.

**6. Git-native Provenance – Independent Trust:** Code, Agentenkontext und Prüfnachweis sind verknüpft, aber getrennt autorisiert.

Die Innovation liegt nicht in möglichst vielen Agenten, sondern in einer skalierbaren, überprüfbaren Softwareproduktion vom einzelnen Bugfix bis zum vollständigen Projekt – ohne obligatorisches Human-in-the-Loop und ohne die Kontrollgrenzen aufzugeben.

## Quellen und weiterführende Dokumentation

Die Quellenliste übernimmt die Forschungsgrundlagen der vorangegangenen Antwort. Die ursprünglichen Forschungslinks wurden übernommen; die neuen Entire-Quellen wurden für Revision 2 gesondert recherchiert.

1. StrongDM – [Software Factory](https://factory.strongdm.ai/) und [Techniques](https://factory.strongdm.ai/techniques).
2. Anthropic – [Migrating our Messages API to Rust](https://www.anthropic.com/research/migrating-api-to-rust), 25.11.2026 (wie im ursprünglichen Epic referenziert).
3. Anthropic – [Building effective agents](https://www.anthropic.com/research/building-effective-agents).
4. Anthropic – [Effective harnesses for long-running agents](https://www.anthropic.com/research/effective-harnesses-for-long-running-agents).
5. Anthropic – [Harness design for long-running apps](https://www.anthropic.com/research/harness-design-long-running-apps).
6. Anthropic – [Building a C compiler with parallel Claudes](https://www.anthropic.com/research/building-c-compiler).
7. [Towards a Science of Scaling Agent Systems](https://arxiv.org/abs/2512.08296).
8. [When Agents Coordinate](https://arxiv.org/abs/2608.16801), Preprint.
9. Temporal – [Design Patterns](https://docs.temporal.io/design-patterns), [Durable Execution](https://docs.temporal.io/durable-execution).
10. Kubernetes – [Controllers](https://kubernetes.io/docs/concepts/architecture/controller/).
11. Argo – [DAG](https://argo-workflows.readthedocs.io/en/latest/walk-through/dag/), [Synchronization](https://argo-workflows.readthedocs.io/en/latest/synchronization/).
12. [Open Policy Agent](https://www.openpolicyagent.org/docs).
13. SLSA – [Verifying artifacts](https://slsa.dev/spec/v1.2/verifying-artifacts).
14. GitHub – [Managing a merge queue](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/configuring-pull-request-merges/managing-a-merge-queue).
15. GitLab – [Merge trains](https://docs.gitlab.com/ci/pipelines/merge_trains/).
16. Anthropic – [Demystifying evals for AI agents](https://www.anthropic.com/research/demystifying-evals-for-ai-agents).
17. Interne Ausgangsbasis: bereitgestelltes EPIC-P96, 30.11.2026; dort referenzierte P91/ADR-0129/0133, S02/S04, E26, K7 und Planentwurf 0058 (nicht direkt eingesehen).

**Entire-Primärquellen (recherchiert am 30.11.2026; Main-Dokumentation, nicht als Release-Pin):**

- E1 – [Entire GitHub-Organisation](https://github.com/entireio) und [CLI README](https://github.com/entireio/cli).
- E2 – [Sessions and checkpoints](https://github.com/entireio/cli/blob/main/docs/architecture/sessions-and-checkpoints.md).
- E3 – [Git-refs backend, Konfiguration und Migration](https://github.com/entireio/cli/blob/main/docs/architecture/ref-checkpoint-backend.md).
- E4 – [Checkpoint scenarios](https://github.com/entireio/cli/blob/main/docs/architecture/checkpoint-scenarios.md).
- E5 – [Security and privacy](https://github.com/entireio/cli/blob/main/docs/security-and-privacy.md).
- E6 – [External agents](https://github.com/entireio/external-agents) und [CLI releases](https://github.com/entireio/cli/releases).
- E7 – [Entire skills](https://github.com/entireio/skills).
- E8 – [entire-brain](https://github.com/entireio/entire-brain) und [entire-graph](https://github.com/entireio/entire-graph).
