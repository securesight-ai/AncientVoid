import {
  FABRIC_SCHEMA_VERSION,
  FactoryContract,
  ProjectSpec,
  TaskSpec,
  type FactoryContract as FactoryContractT,
  type ProjectSpec as ProjectSpecT,
  type TaskSpec as TaskSpecT,
} from "@ancientvoid/contracts";

/**
 * EPIC-P96 T96.2b / ADR-0143: bestehender Feature-/Dark-Pfad als trivialer
 * Ein-Knoten-Plan. Kein DAG, keine Child-Admission — ein ProjectSpec, eine
 * Factory, ein Task. Deterministisch, ohne LLM.
 */

export interface SingleFactoryCriterion {
  id: string;
  text: string;
}

export interface SingleFactoryLimits {
  maxRepairs?: number;
  ciTimeoutMs?: number;
  reviewTimeoutMs?: number;
  requiredChecks?: readonly string[];
  baseBranch?: string;
}

/** Eingabe aus Dark-Lauf / Feature-Pfad (ADR-0129/0133). */
export interface SingleFactoryPlanInput {
  /** Absoluter oder registrierter Projektpfad. */
  project: string;
  /** Zielkennung (Epic, Task, Bug, ADR, …). */
  target: string;
  /** Base-SHA des Laufs (40 Hex). */
  baseSha: string;
  /** Zielbranch; Vorgabe aus Dark-Limits `baseBranch`. */
  targetRef?: string;
  requirement?: string | null;
  criteria?: readonly SingleFactoryCriterion[];
  limits?: SingleFactoryLimits;
  /** Dark merged bei Grün — Vorgabe `auto`. */
  promotion?: "auto" | "shadowed" | "ask";
  /** Legacy-Dark: Entire best-effort (ADR-0132); neue Projekte später `required`. */
  provenanceProfile?: "required" | "best-effort";
  syncPolicy?: "local-only" | "private-required";
  policyRef?: string;
  acceptanceProfile?: string;
}

/** Trivialer Ein-Knoten-Plan: genau eine Factory, genau ein Task, keine Kanten. */
export interface SingleFactoryPlan {
  planRevision: 1;
  project: ProjectSpecT;
  factory: FactoryContractT;
  task: TaskSpecT;
}

const clip = (s: string, max: number): string => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

/** Fabric-ID: slug `[a-z][a-z0-9-]{0,63}`. */
export function toFabricId(raw: string, prefix?: string): string {
  const body = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, prefix ? 48 : 56);
  const core = /^[a-z]/.test(body) ? body : `x${body ? `-${body}` : ""}`;
  const id = prefix ? `${prefix}-${core}` : core;
  return id.slice(0, 64).replace(/-+$/g, "") || "x-plan";
}

/** Dark-Kriterium → geschützte REQ-ID (Schema `REQ-…`). */
export function toReqId(criterionId: string): string {
  if (/^REQ-[A-Z0-9][A-Z0-9_-]{0,62}$/.test(criterionId)) return criterionId;
  if (criterionId === "REQ") return "REQ-ROOT-001";
  const body = criterionId
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 58);
  return `REQ-${body || "FEATURE-001"}`;
}

function toAcId(criterionId: string): string | null {
  if (/^AC-[A-Z0-9][A-Z0-9_-]{0,62}$/.test(criterionId)) return criterionId;
  return null;
}

function toNfrId(criterionId: string): string | null {
  if (/^NFR-[A-Z0-9][A-Z0-9_-]{0,62}$/.test(criterionId)) return criterionId;
  return null;
}

function budgetOf(limits: SingleFactoryLimits | undefined) {
  const repairs = limits?.maxRepairs ?? 3;
  const runtimeMs = (limits?.ciTimeoutMs ?? 3_600_000) + (limits?.reviewTimeoutMs ?? 7_200_000);
  const maxRuntimeMinutes = Math.min(10_080, Math.max(1, Math.ceil(runtimeMs / 60_000)));
  return {
    maxActiveAgents: 1,
    maxRepairAttempts: Math.min(32, Math.max(0, repairs)),
    maxReplans: 0,
    maxRuntimeMinutes,
    completionReserveMinutes: 0,
  };
}

function classifyCriteria(criteria: readonly SingleFactoryCriterion[]): {
  requirements: string[];
  acceptanceCriteria: string[];
  nfrs: string[];
} {
  const requirements: string[] = [];
  const acceptanceCriteria: string[] = [];
  const nfrs: string[] = [];
  const seen = new Set<string>();
  const push = (bucket: string[], id: string) => {
    if (seen.has(id)) return;
    seen.add(id);
    bucket.push(id);
  };
  for (const c of criteria) {
    const ac = toAcId(c.id);
    if (ac) {
      push(acceptanceCriteria, ac);
      continue;
    }
    const nfr = toNfrId(c.id);
    if (nfr) {
      push(nfrs, nfr);
      continue;
    }
    push(requirements, toReqId(c.id));
  }
  if (requirements.length === 0) push(requirements, "REQ-FEATURE-001");
  return { requirements, acceptanceCriteria, nfrs };
}

/**
 * Mappt einen Dark-/Feature-Lauf auf den trivialen Ein-Knoten-Plan.
 * Wirft bei Schemaverletzung (fail loud) — Aufrufer dürfen den Dark-Pfad
 * dadurch nicht blockieren, wenn sie absichern.
 */
export function buildSingleFactoryPlan(input: SingleFactoryPlanInput): SingleFactoryPlan {
  const target = input.target.trim() || "feature";
  const projectId = toFabricId(target, "project");
  const factoryId = toFabricId(target, "factory");
  const taskId = toFabricId(target, "task");
  const { requirements, acceptanceCriteria, nfrs } = classifyCriteria(input.criteria ?? []);
  const objective = clip((input.requirement?.trim() || `Feature-Lauf ${target}`).replace(/\s+/g, " "), 4_000);
  const rootIntent = clip(objective, 8_000);
  const budget = budgetOf(input.limits);
  const targetRef = input.targetRef?.trim() || input.limits?.baseBranch?.trim() || "main";
  const checks = input.limits?.requiredChecks?.length
    ? [...input.limits.requiredChecks]
    : ["verify", "review", "ci", "merge"];
  const policyRef = input.policyRef?.trim() || "dark-factory-v1";
  const acceptanceProfile = input.acceptanceProfile?.trim() || "dark-gates";

  const project = ProjectSpec.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    id: projectId,
    rootIntent,
    requirements,
    acceptanceCriteria,
    nfrs,
    assumptions: [],
    target: {
      repo: input.project,
      baseSha: input.baseSha,
      targetRef,
      environment: "local",
    },
    riskProfile: "medium",
    budget,
    policyRef,
    acceptanceProfile,
    promotion: input.promotion ?? "auto",
    provenanceProfile: input.provenanceProfile ?? "best-effort",
    syncPolicy: input.syncPolicy ?? "local-only",
  });

  const factory = FactoryContract.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    id: factoryId,
    blueprint: "general-purpose",
    projectId,
    revision: 1,
    objective,
    requirements,
    ownership: { write: ["**"], read: ["**"], resources: [] },
    dependencies: [],
    deliverables: ["implementation", "verification-evidence"],
    verification: { required: checks.slice(0, 32) },
    budget,
    policyRef,
  });

  const task = TaskSpec.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    id: taskId,
    factoryId,
    projectId,
    planRevision: 1,
    objective,
    requirements,
    dependsOn: [],
    ownership: { write: ["**"], read: ["**"], resources: [] },
    budget,
  });

  return { planRevision: 1, project, factory, task };
}
