import type { EntireLink, EntireResult, FabricPromotion, FactoryContract, ProjectSpec, TaskSpec } from "@ancientvoid/contracts";

// EPIC-P106 T106.26 (ADR-0146 Regel 7): Ports der Dark Factory nach Bedarf. `fabric` und die
// Config-Prüfung liegen noch in core; `entire` ist ein Hub-Feature. Gebunden wird alles nur in
// `composition/dark-factory.ts`.
// EPIC-P112 T112.24: node:fs/child_process hinter DarkFactoryIo (infrastructure).

/** Kriterium eines Dark-Laufs (Strukturspiegel von `SingleFactoryCriterion`). */
interface DarkPlanCriterion {
  id: string;
  text: string;
}

/** Eingabe für den Ein-Knoten-Plan (Strukturspiegel von `SingleFactoryPlanInput`, nur die genutzten Felder). */
interface DarkPlanInput {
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
  /** EPIC-P96 T96.14: Agenten-CLI für Fabric-Tasks (Betreiber-Einstellung). */
  agentCommand?: string | undefined;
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

/**
 * Hafen für Journal/Config/Trigger/Spawn — application kennt nur diesen Griff;
 * infrastructure bindet node:* (P112 T112.24).
 */
export interface DarkFactoryIo {
  existsSync(path: string): boolean;
  mkdirSync(path: string, opts?: { recursive?: boolean; mode?: number }): void;
  readFileSyncUtf8(path: string): string;
  writeFileSync(path: string, data: string, opts?: { mode?: number; flush?: boolean }): void;
  appendFileSync(path: string, data: string, opts?: { mode?: number; flush?: boolean }): void;
  truncateSync(path: string, len: number): void;
  renameSync(from: string, to: string): void;
  realpathSync(path: string): string;
  byteLength(text: string): number;
  /** Befehl im Projekt; wirft bei Exit ≠ 0. stdout als UTF-8. */
  run(argv: readonly string[], cwd: string): Promise<string>;
}
