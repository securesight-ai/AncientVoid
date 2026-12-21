import {
  FABRIC_SCHEMA_VERSION,
  FactoryContract,
  ProjectSpec,
  RootProjectGrant,
  TaskSpec,
  type FabricProjectIntent,
  type FactoryContract as FactoryContractT,
  type ProjectSpec as ProjectSpecT,
  type TaskSpec as TaskSpecT,
} from "@ancientvoid/contracts";

/**
 * EPIC-P96 T96.14 S2 / ADR-0143 Nachtrag 20.12.2026: aus dem Auftrag des Menschen (`FabricProjectIntent`)
 * werden Projekt, Factories und Tasks. Alles, was der Client nicht setzen darf, setzt der Hub hier:
 * Projekt-ID, Basis-SHA, Repo, `policyRef`, Planrevision 1.
 */

export interface IntentHubFields {
  projectId: string;
  repo: string;
  baseSha: string;
  policyRef: string;
}

export interface IntentPlan {
  project: ProjectSpecT;
  factories: FactoryContractT[];
  tasks: TaskSpecT[];
  planRevision: 1;
}

export function buildPlanFromIntent(intent: FabricProjectIntent, hub: IntentHubFields): IntentPlan {
  const project = ProjectSpec.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    id: hub.projectId,
    rootIntent: intent.rootIntent,
    requirements: intent.requirements,
    acceptanceCriteria: intent.acceptanceCriteria,
    nfrs: intent.nfrs,
    assumptions: intent.assumptions,
    target: { repo: hub.repo, baseSha: hub.baseSha, targetRef: intent.target.targetRef, environment: intent.target.environment },
    riskProfile: intent.riskProfile,
    budget: intent.budget,
    policyRef: hub.policyRef,
    acceptanceProfile: intent.acceptanceProfile,
    promotion: intent.promotion,
    qualification: intent.qualification,
    provenanceProfile: intent.provenanceProfile,
    syncPolicy: intent.syncPolicy,
  });

  if (!intent.plan) {
    // Ein-Knoten-Plan (T96.2b): eine Factory, ein Task, alle Pflicht-REQ.
    const childBudget = { ...intent.budget, completionReserveMinutes: 0 };
    const factory = FactoryContract.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      id: "factory-main",
      blueprint: "general-purpose",
      projectId: hub.projectId,
      revision: 1,
      objective: intent.rootIntent.slice(0, 4_000),
      requirements: intent.requirements.slice(0, 128),
      ownership: { write: ["**"], read: ["**"], resources: [] },
      dependencies: [],
      deliverables: ["implementation", "verification-evidence"],
      verification: { required: ["verify"] },
      budget: childBudget,
      policyRef: hub.policyRef,
    });
    const task = TaskSpec.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      id: "task-main",
      factoryId: factory.id,
      projectId: hub.projectId,
      planRevision: 1,
      objective: factory.objective,
      requirements: intent.requirements.slice(0, 64),
      dependsOn: [],
    });
    return { project, factories: [factory], tasks: [task], planRevision: 1 };
  }

  const factories = intent.plan.factories.map((f) =>
    FactoryContract.parse({ ...f, schemaVersion: FABRIC_SCHEMA_VERSION, projectId: hub.projectId, revision: 1, policyRef: hub.policyRef }),
  );
  const tasks = intent.plan.tasks.map((t) =>
    TaskSpec.parse({ ...t, schemaVersion: FABRIC_SCHEMA_VERSION, projectId: hub.projectId, planRevision: 1 }),
  );
  return { project, factories, tasks, planRevision: 1 };
}

/**
 * T96.14 S3: der Root-Grant eines neuen Projekts — Wurzel aller Child-Grants (Schnittmengen, nie Vereinigung).
 * Die Capabilities sind die Obergrenze; Builder bekommen davon nie Merge oder Secrets (Broker, PM96-1).
 */
export function buildRootGrant(project: ProjectSpecT, at: string): RootProjectGrant {
  return RootProjectGrant.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    id: `grant-root-${project.id.slice("project-".length)}`.slice(0, 64),
    projectId: project.id,
    role: "root",
    capabilities: [
      "task.execute",
      "task.read",
      "evidence.produce",
      "workspace.write",
      "git.commit.taskref",
      "recovery.retry",
      "integration.merge",
      "policy.read",
      "verification.run",
    ],
    ownership: { write: ["**"], read: ["**"], resources: [] },
    budget: project.budget,
    target: { repo: project.target.repo, targetRef: project.target.targetRef, baseSha: project.target.baseSha },
    policyRef: project.policyRef,
    issuedAt: at,
    revokedAt: null,
  });
}

/** Kanonisches JSON (Schlüssel sortiert) — gleiche Aufträge ergeben denselben Digest-Eingang. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}
