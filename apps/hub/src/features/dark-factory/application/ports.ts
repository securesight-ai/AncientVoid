import type { EntireLink, EntireResult, FabricPromotion, FactoryContract, ProjectSpec, TaskSpec } from "@ancientvoid/contracts";

// EPIC-P106 T106.26 (ADR-0146 Regel 7): Ports der Dark Factory nach Bedarf. `fabric` und die
// Config-Prüfung liegen noch in core; `entire` ist ein Hub-Feature. Gebunden wird alles nur in
// `composition/dark-factory.ts`.

/** Kriterium eines Dark-Laufs (Strukturspiegel von `SingleFactoryCriterion`). */
export interface DarkPlanCriterion {
  id: string;
  text: string;
}

/** Eingabe für den Ein-Knoten-Plan (Strukturspiegel von `SingleFactoryPlanInput`, nur die genutzten Felder). */
export interface DarkPlanInput {
  project: string;
  target: string;
  baseSha: string;
  targetRef?: string;
  requirement?: string | null;
  criteria?: readonly DarkPlanCriterion[];
  limits?: {
    maxRepairs?: number;
    ciTimeoutMs?: number;
    reviewTimeoutMs?: number;
    requiredChecks?: readonly string[];
    baseBranch?: string;
  };
  promotion?: FabricPromotion;
  provenanceProfile?: "required" | "best-effort";
}

/** Trivialer Ein-Knoten-Plan (Strukturspiegel von `SingleFactoryPlan`). */
export interface DarkPlan {
  planRevision: 1;
  project: ProjectSpec;
  factory: FactoryContract;
  task: TaskSpec;
}

/** Port `fabric`: genau die drei Verfahren, die die Dark Factory braucht. */
export interface DarkFabric {
  buildSingleFactoryPlan(input: DarkPlanInput): DarkPlan;
  migrateLegacyDarkMerge(input: { merge?: boolean; promotion?: FabricPromotion }): FabricPromotion;
  shadowAllowsMerge(promotion: FabricPromotion): boolean;
}

/** Der Abschnitt `darkFactory` der Hub-Config (Strukturspiegel von `DarkFactoryConfig` in core/platform; das Schema bleibt dort). */
export interface DarkFactoryConfig {
  enabled: boolean;
  projects: string[];
  maxRunsPerDay: number;
  maxMergesPerDay: number;
  maxDiffLines: number;
  maxRepairAttempts: number;
  requiredChecks: string[];
  baseBranch: string;
  ciTimeoutMinutes: number;
  reviewTimeoutMinutes: number;
  triggerPollSeconds: number;
  promotion?: FabricPromotion | undefined;
  merge?: boolean | undefined;
}

/** Port Config: der `darkFactory`-Abschnitt gehört dem Hub-Config-Schema (core/platform). */
export interface DarkConfigSchema {
  safeParse(
    raw: unknown,
  ): { success: true; data: DarkFactoryConfig } | { success: false; error: { issues: ReadonlyArray<{ path: ReadonlyArray<PropertyKey>; message: string }> } };
}

/** Port `entire`: die Trail-Brücke kommt von außen (Composition) — `entire` ist ein Hub-Feature. */
export interface TrailBridge {
  linkBranch(projectRoot: string, input: { branch: string; base: string; title: string; body: string }): Promise<EntireResult<EntireLink>>;
}
