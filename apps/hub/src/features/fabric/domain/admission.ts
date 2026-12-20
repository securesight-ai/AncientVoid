import {
  BUILDER_DEFAULT_CAPABILITIES,
  BUILDER_FORBIDDEN_CAPABILITIES,
  BUILDER_FORBIDDEN_RESOURCES,
  BUILDER_FORBIDDEN_WRITE_GLOBS,
  ChildGrant,
  FABRIC_SCHEMA_VERSION,
  fabricChildPolicyFor,
  type ChildGrant as ChildGrantT,
  type FabricBudget,
  type FabricCapability,
  type FabricOwnership,
  type FactoryContract,
  type RootProjectGrant,
} from "@ancientvoid/contracts";
import { FabricBudgetLedger, poolForRole, type BudgetReservation, type BudgetRolePool } from "./budget-ledger.ts";
import { intersectOwnership, pathCoveredBy } from "./ownership.ts";

/**
 * EPIC-P96 T96.3 / ADR-0143: Capability-Broker — interne Child-Admission.
 * Schnittmenge aus Root/Parent-Grant, Policy, Factory-Contract und Restbudget.
 * Revocation/Not-Aus wird vor Außenwirkung frisch geprüft (`mayAct`).
 */

type AdmitChildRole = ChildGrantT["role"];

export interface AdmitChildInput {
  root: RootProjectGrant;
  /**
   * Parent-Grant als Referenz (Root oder bereits attenuiertes Child); Default = Root.
   * PM96-1: der Broker löst die ID im eigenen Ledger auf — ein Aufrufer kann einem Parent
   * keine Capabilities, Ownership oder „nicht widerrufen" unterschieben.
   */
  parent?: { id: string };
  contract: FactoryContract;
  role: AdmitChildRole;
  /** Gewünschtes Budget-Slice; Default = Contract-Budget (gedeckelt). */
  requestedBudget?: FabricBudget;
  requestedCapabilities?: readonly FabricCapability[];
  taskId?: string | null;
  /** Frischer Not-Aus (wie darkFactory.enabled). */
  fabricEnabled: boolean;
  /** Projekt in Allowlist / freigegebenen Wurzeln. */
  projectAllowed: boolean;
  /** Neue Grant-ID (crypto.randomUUID-Slug oder deterministisch in Tests). */
  grantId: string;
  issuedAt: string;
}

export type AdmitChildResult =
  | { ok: true; grant: ChildGrantT; pool: BudgetRolePool }
  | { ok: false; reason: string };

export type ActCheckResult = { ok: true } | { ok: false; reason: string };

const ROLE_CAPS: Record<AdmitChildRole, readonly FabricCapability[]> = {
  builder: BUILDER_DEFAULT_CAPABILITIES,
  recovery: ["task.execute", "task.read", "workspace.write", "git.commit.taskref", "recovery.retry", "policy.read"],
  integration: ["task.read", "integration.merge", "policy.read", "verification.run"],
  verification: ["task.read", "verification.run", "policy.read", "evidence.produce"],
};

function intersectCaps(
  parent: readonly FabricCapability[],
  role: AdmitChildRole,
  requested: readonly FabricCapability[] | undefined,
): FabricCapability[] {
  const parentSet = new Set(parent);
  const roleSet = new Set(ROLE_CAPS[role]);
  const want = requested ?? ROLE_CAPS[role];
  const out: FabricCapability[] = [];
  for (const cap of want) {
    if (!parentSet.has(cap)) continue;
    if (!roleSet.has(cap)) continue;
    if (role === "builder" && (BUILDER_FORBIDDEN_CAPABILITIES as readonly string[]).includes(cap)) continue;
    if (!out.includes(cap)) out.push(cap);
  }
  return out;
}

function clampBudget(requested: FabricBudget, ceiling: FabricBudget): FabricBudget {
  return {
    maxActiveAgents: Math.min(requested.maxActiveAgents, ceiling.maxActiveAgents),
    maxRepairAttempts: Math.min(requested.maxRepairAttempts, ceiling.maxRepairAttempts),
    maxReplans: Math.min(requested.maxReplans, ceiling.maxReplans),
    maxRuntimeMinutes: Math.min(requested.maxRuntimeMinutes, ceiling.maxRuntimeMinutes),
    completionReserveMinutes: 0,
  };
}

function sameRepoTarget(
  parent: RootProjectGrant["target"],
  contractProjectId: string,
  rootProjectId: string,
): boolean {
  return contractProjectId === rootProjectId && parent.repo.length > 0;
}

/** Builder: geschützte Fixtures/Secrets auch bei Parent-`**` entfernen (AC-P96-8). */
function attenuateBuilderOwnership(ownership: FabricOwnership): FabricOwnership {
  const forbiddenWrites = BUILDER_FORBIDDEN_WRITE_GLOBS as readonly string[];
  const forbiddenResources = new Set(BUILDER_FORBIDDEN_RESOURCES as readonly string[]);
  return {
    write: ownership.write.filter((p) => !pathCoveredBy(p, forbiddenWrites) && !forbiddenWrites.includes(p)),
    read: ownership.read.filter((p) => !pathCoveredBy(p, forbiddenWrites) && !forbiddenWrites.includes(p)),
    resources: ownership.resources.filter((r) => !forbiddenResources.has(r)),
  };
}

/**
 * In-Memory Capability-Broker + Budget-Ledger für ein Fabric-Projekt.
 * Persistenz folgt in T96.4; hier: deterministische Admission/Revocation.
 */
/** K7 (T96.16): der dauerhafte Stand des Brokers — Root, Child-Grants, Budget-Reservierungen. */
export interface AdmissionSnapshot {
  root: RootProjectGrant;
  grants: ChildGrantT[];
  reservations: BudgetReservation[];
}

export class FabricAdmission {
  readonly ledger: FabricBudgetLedger;
  private readonly grants = new Map<string, ChildGrantT>();
  private root: RootProjectGrant;
  private persist: ((snapshot: AdmissionSnapshot) => void) | null = null;

  constructor(root: RootProjectGrant) {
    this.root = root;
    this.ledger = new FabricBudgetLedger(root.budget);
  }

  snapshot(): AdmissionSnapshot {
    return structuredClone({ root: this.root, grants: [...this.grants.values()], reservations: [...this.ledger.reservations()] });
  }

  /** Stellt den Broker nach einem Hub-Neustart aus dem Snapshot wieder her (Grants und Budget bleiben gebucht). */
  static restore(snapshot: AdmissionSnapshot): FabricAdmission {
    const admission = new FabricAdmission(structuredClone(snapshot.root));
    for (const grant of snapshot.grants) admission.grants.set(grant.id, structuredClone(grant));
    admission.ledger.restore(snapshot.reservations);
    return admission;
  }

  /**
   * Append-before-effect: `persist` läuft, bevor `admitChild` den Grant herausgibt, und nach jedem Widerruf.
   * Wirft `persist` bei einer Zulassung, wird sie zurückgenommen — kein Grant ohne gebuchtes Budget im Journal.
   */
  setPersist(persist: ((snapshot: AdmissionSnapshot) => void) | null): void {
    this.persist = persist;
  }

  private save(): void {
    this.persist?.(this.snapshot());
  }

  rootGrant(): RootProjectGrant {
    return this.root;
  }

  child(grantId: string): ChildGrantT | undefined {
    return this.grants.get(grantId);
  }

  children(): readonly ChildGrantT[] {
    return [...this.grants.values()];
  }

  /**
   * Frische Prüfung vor Außenwirkung (Schreiben/Merge/Dispatch).
   * Not-Aus oder Revocation → deny (Q05).
   */
  mayAct(grantId: string, fabricEnabled: boolean): ActCheckResult {
    if (!fabricEnabled) return { ok: false, reason: "Not-Aus: Fabric deaktiviert" };
    if (this.root.revokedAt) return { ok: false, reason: "Root-Grant widerrufen" };
    if (grantId === this.root.id) {
      return { ok: true };
    }
    const child = this.grants.get(grantId);
    if (!child) return { ok: false, reason: "Unbekannter Child-Grant" };
    if (child.revokedAt) return { ok: false, reason: "Child-Grant widerrufen" };
    // Parent-Kette: Root oder Zwischen-Child.
    if (child.parentGrantId !== this.root.id) {
      const parent = this.grants.get(child.parentGrantId);
      if (!parent || parent.revokedAt) return { ok: false, reason: "Parent-Grant widerrufen" };
    }
    return { ok: true };
  }

  /** Root oder Child widerrufen; Children propagieren; Budget freigeben. */
  revoke(grantId: string, at: string): string[] {
    const revoked = this.revokeInMemory(grantId, at);
    if (revoked.length > 0) this.save();
    return revoked;
  }

  private revokeInMemory(grantId: string, at: string): string[] {
    const revoked: string[] = [];
    if (grantId === this.root.id) {
      this.root = { ...this.root, revokedAt: at };
      revoked.push(grantId);
      for (const child of this.grants.values()) {
        if (!child.revokedAt) {
          this.grants.set(child.id, { ...child, revokedAt: at });
          this.ledger.release(child.id);
          revoked.push(child.id);
        }
      }
      return revoked;
    }
    const target = this.grants.get(grantId);
    if (!target || target.revokedAt) return revoked;
    const queue = [grantId];
    const seen = new Set<string>();
    while (queue.length) {
      const id = queue.pop()!;
      if (seen.has(id)) continue;
      seen.add(id);
      const g = this.grants.get(id);
      if (!g || g.revokedAt) continue;
      this.grants.set(id, { ...g, revokedAt: at });
      this.ledger.release(id);
      revoked.push(id);
      for (const c of this.grants.values()) {
        if (c.parentGrantId === id && !c.revokedAt) queue.push(c.id);
      }
    }
    return revoked;
  }

  admitChild(input: AdmitChildInput): AdmitChildResult {
    const parentId = input.parent?.id ?? this.root.id;
    // PM96-1: die Wahrheit über den Parent steht im Ledger, nie im Aufruf.
    const parent = parentId === this.root.id ? this.root : this.grants.get(parentId);
    if (!parent) return { ok: false, reason: "Parent-Grant unbekannt" };

    if (fabricChildPolicyFor("fabric.childAdmit", {
      fabricEnabled: input.fabricEnabled,
      parentActive: parent.revokedAt === null,
      projectAllowed: input.projectAllowed,
    }) !== "allow") {
      return { ok: false, reason: "Policy verweigert Child-Admission (Not-Aus, Parent oder Projekt)" };
    }

    if (input.root.projectId !== this.root.projectId || input.root.id !== this.root.id) {
      return { ok: false, reason: "Root-Grant stimmt nicht mit Admission überein" };
    }
    if (input.contract.projectId !== this.root.projectId) {
      return { ok: false, reason: "FactoryContract gehört nicht zu diesem Projekt" };
    }
    if (!sameRepoTarget(parent.target, input.contract.projectId, this.root.projectId)) {
      return { ok: false, reason: "Ziel-Repo außerhalb Parent-Grant" };
    }
    // Child darf Target-Ref nicht ausweiten — gleiche Repo + Ref wie Parent/Root.
    if (parent.target.repo !== this.root.target.repo || parent.target.targetRef !== this.root.target.targetRef) {
      return { ok: false, reason: "Parent-Target weicht vom Root ab" };
    }

    const capabilities = intersectCaps(parent.capabilities, input.role, input.requestedCapabilities);
    if (capabilities.length === 0) {
      return { ok: false, reason: "Capability-Schnittmenge leer" };
    }
    if (input.role === "builder" && capabilities.some((c) => (BUILDER_FORBIDDEN_CAPABILITIES as readonly string[]).includes(c))) {
      return { ok: false, reason: "Builder darf Merge/Secret-Capabilities nicht erhalten" };
    }

    let ownership = intersectOwnership(parent.ownership, input.contract.ownership);
    if (input.role === "builder") ownership = attenuateBuilderOwnership(ownership);
    if (ownership.write.length === 0 && input.role === "builder") {
      return { ok: false, reason: "Builder ohne Schreib-Ownership nach Schnittmenge" };
    }

    const pool = poolForRole(input.role);
    const requested = input.requestedBudget ?? {
      ...input.contract.budget,
      completionReserveMinutes: 0,
    };
    const ceiling =
      pool === "spendable"
        ? this.ledger.remainingSpendable()
        : {
            maxActiveAgents: this.root.budget.maxActiveAgents,
            maxRepairAttempts: this.root.budget.maxRepairAttempts,
            maxReplans: this.root.budget.maxReplans,
            maxRuntimeMinutes: this.ledger.remainingReserveMinutes(),
            completionReserveMinutes: 0,
          };
    const slice = clampBudget(requested, ceiling);
    if (slice.maxRuntimeMinutes < 1) {
      return { ok: false, reason: pool === "spendable" ? "Kein Spendable-Budget (Abschlussreserve geschützt)" : "Kein Reserve-Budget (Abschlussreserve aufgebraucht)" };
    }

    const reserved = this.ledger.reserve(input.grantId, slice, pool);
    if (!reserved.ok) return { ok: false, reason: reserved.reason };

    const grant = ChildGrant.parse({
      schemaVersion: FABRIC_SCHEMA_VERSION,
      id: input.grantId,
      parentGrantId: parent.id,
      projectId: this.root.projectId,
      factoryId: input.contract.id,
      taskId: input.taskId ?? null,
      role: input.role,
      capabilities,
      ownership,
      budget: slice,
      target: {
        repo: this.root.target.repo,
        targetRef: this.root.target.targetRef,
        ...(this.root.target.baseSha ? { baseSha: this.root.target.baseSha } : {}),
      },
      policyRef: this.root.policyRef,
      contractRevision: input.contract.revision,
      issuedAt: input.issuedAt,
      revokedAt: null,
    });

    this.grants.set(grant.id, grant);
    try {
      this.save();
    } catch (error) {
      this.grants.delete(grant.id);
      this.ledger.release(grant.id);
      throw error;
    }
    return { ok: true, grant, pool };
  }
}
