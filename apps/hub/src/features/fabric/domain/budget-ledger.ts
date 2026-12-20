import type { FabricBudget } from "@ancientvoid/contracts";

/**
 * EPIC-P96 T96.3: Budget-Ledger mit geschützter Abschlussreserve.
 * Builder/Recovery ziehen nur aus dem Spendable; Integration/Verification
 * dürfen die Reserve nutzen. Parent/Child zählen nicht doppelt (eine Reservation
 * je Grant-ID).
 */

export type BudgetRolePool = "spendable" | "reserve";

export interface BudgetReservation {
  grantId: string;
  pool: BudgetRolePool;
  slice: FabricBudget;
}

export type BudgetReserveResult =
  | { ok: true; reservation: BudgetReservation; remainingSpendable: FabricBudget; remainingReserveMinutes: number }
  | { ok: false; reason: string };

function zeroBudget(): FabricBudget {
  return {
    maxActiveAgents: 0,
    maxRepairAttempts: 0,
    maxReplans: 0,
    maxRuntimeMinutes: 0,
    completionReserveMinutes: 0,
  };
}

function add(a: FabricBudget, b: FabricBudget): FabricBudget {
  return {
    maxActiveAgents: a.maxActiveAgents + b.maxActiveAgents,
    maxRepairAttempts: a.maxRepairAttempts + b.maxRepairAttempts,
    maxReplans: a.maxReplans + b.maxReplans,
    maxRuntimeMinutes: a.maxRuntimeMinutes + b.maxRuntimeMinutes,
    completionReserveMinutes: a.completionReserveMinutes + b.completionReserveMinutes,
  };
}

function fits(need: FabricBudget, have: FabricBudget): boolean {
  return (
    need.maxActiveAgents <= have.maxActiveAgents &&
    need.maxRepairAttempts <= have.maxRepairAttempts &&
    need.maxReplans <= have.maxReplans &&
    need.maxRuntimeMinutes <= have.maxRuntimeMinutes
  );
}

function sub(have: FabricBudget, need: FabricBudget): FabricBudget {
  return {
    maxActiveAgents: have.maxActiveAgents - need.maxActiveAgents,
    maxRepairAttempts: have.maxRepairAttempts - need.maxRepairAttempts,
    maxReplans: have.maxReplans - need.maxReplans,
    maxRuntimeMinutes: have.maxRuntimeMinutes - need.maxRuntimeMinutes,
    completionReserveMinutes: have.completionReserveMinutes,
  };
}

/** Welche Pool-Rolle aus dem Root-Budget ziehen darf. */
export function poolForRole(role: "builder" | "recovery" | "integration" | "verification"): BudgetRolePool {
  return role === "builder" || role === "recovery" ? "spendable" : "reserve";
}

export class FabricBudgetLedger {
  private readonly root: FabricBudget;
  private readonly byGrant = new Map<string, BudgetReservation>();

  constructor(root: FabricBudget) {
    this.root = {
      maxActiveAgents: root.maxActiveAgents,
      maxRepairAttempts: root.maxRepairAttempts,
      maxReplans: root.maxReplans,
      maxRuntimeMinutes: root.maxRuntimeMinutes,
      completionReserveMinutes: root.completionReserveMinutes ?? 0,
    };
  }

  /** Spendable = Gesamt-Runtime minus Abschlussreserve (mindestens 0). */
  spendableCeiling(): FabricBudget {
    const reserve = Math.min(this.root.completionReserveMinutes, this.root.maxRuntimeMinutes);
    return {
      maxActiveAgents: this.root.maxActiveAgents,
      maxRepairAttempts: this.root.maxRepairAttempts,
      maxReplans: this.root.maxReplans,
      maxRuntimeMinutes: this.root.maxRuntimeMinutes - reserve,
      completionReserveMinutes: 0,
    };
  }

  remainingReserveMinutes(): number {
    const reserved = [...this.byGrant.values()]
      .filter((r) => r.pool === "reserve")
      .reduce((n, r) => n + r.slice.maxRuntimeMinutes, 0);
    return Math.max(0, Math.min(this.root.completionReserveMinutes, this.root.maxRuntimeMinutes) - reserved);
  }

  remainingSpendable(): FabricBudget {
    const used = [...this.byGrant.values()]
      .filter((r) => r.pool === "spendable")
      .reduce((acc, r) => add(acc, r.slice), zeroBudget());
    return sub(this.spendableCeiling(), used);
  }

  reservation(grantId: string): BudgetReservation | undefined {
    return this.byGrant.get(grantId);
  }

  reservations(): readonly BudgetReservation[] {
    return [...this.byGrant.values()];
  }

  /**
   * Atomare Reservierung je Grant-ID.
   * `reserve`-Pool: nur Runtime-Minuten aus der Abschlussreserve (Agents/Repairs/Replans
   * weiterhin gegen das Gesamtbudget, aber Runtime aus Reserve).
   */
  reserve(grantId: string, slice: FabricBudget, pool: BudgetRolePool): BudgetReserveResult {
    if (this.byGrant.has(grantId)) {
      return { ok: false, reason: `Budget bereits reserviert für Grant ${grantId}` };
    }
    if (slice.completionReserveMinutes > 0) {
      return { ok: false, reason: "Child darf keine eigene Abschlussreserve anlegen" };
    }

    if (pool === "spendable") {
      const left = this.remainingSpendable();
      if (!fits(slice, left)) {
        return { ok: false, reason: "Restbudget (ohne Abschlussreserve) reicht nicht" };
      }
    } else {
      if (slice.maxRuntimeMinutes > this.remainingReserveMinutes()) {
        return { ok: false, reason: "Abschlussreserve reicht nicht" };
      }
      // Agents/Repairs/Replans teilen sich das Root-Gesamtbudget mit Spendable.
      const agentsLeft =
        this.root.maxActiveAgents -
        [...this.byGrant.values()].reduce((n, r) => n + r.slice.maxActiveAgents, 0);
      const repairsLeft =
        this.root.maxRepairAttempts -
        [...this.byGrant.values()].reduce((n, r) => n + r.slice.maxRepairAttempts, 0);
      const replansLeft =
        this.root.maxReplans - [...this.byGrant.values()].reduce((n, r) => n + r.slice.maxReplans, 0);
      if (
        slice.maxActiveAgents > agentsLeft ||
        slice.maxRepairAttempts > repairsLeft ||
        slice.maxReplans > replansLeft
      ) {
        return { ok: false, reason: "Gesamtbudget (Agents/Repairs/Replans) reicht nicht" };
      }
    }

    const reservation: BudgetReservation = {
      grantId,
      pool,
      slice: {
        maxActiveAgents: slice.maxActiveAgents,
        maxRepairAttempts: slice.maxRepairAttempts,
        maxReplans: slice.maxReplans,
        maxRuntimeMinutes: slice.maxRuntimeMinutes,
        completionReserveMinutes: 0,
      },
    };
    this.byGrant.set(grantId, reservation);
    return {
      ok: true,
      reservation,
      remainingSpendable: this.remainingSpendable(),
      remainingReserveMinutes: this.remainingReserveMinutes(),
    };
  }

  /** K7: Reservierungen aus dem Snapshot zurückspielen (Hub-Neustart) — kein Doppel-Ausgeben. */
  restore(reservations: readonly BudgetReservation[]): void {
    this.byGrant.clear();
    for (const r of reservations) this.byGrant.set(r.grantId, structuredClone(r));
  }

  /** Freigabe bei Cancel/Revocation — Budget kehrt in den Pool zurück. */
  release(grantId: string): boolean {
    return this.byGrant.delete(grantId);
  }
}
