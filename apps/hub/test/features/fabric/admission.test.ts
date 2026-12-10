import { describe, expect, it } from "vitest";
import {
  BUILDER_FORBIDDEN_CAPABILITIES,
  FABRIC_SCHEMA_VERSION,
  FactoryContract,
  RootProjectGrant,
  type FabricBudget,
} from "@ancientvoid/contracts";
import {
  FabricAdmission,
} from "../../../src/features/fabric/domain/admission.ts";
import {
  FabricBudgetLedger,
  poolForRole,
} from "../../../src/features/fabric/domain/budget-ledger.ts";
import {
  intersectOwnership,
  pathCoveredBy,
} from "../../../src/features/fabric/domain/ownership.ts";

const sha = (n = 1) => n.toString(16).padStart(40, "0");
const at = "2026-12-02T01:40:00.000Z";

const rootBudget: FabricBudget = {
  maxActiveAgents: 4,
  maxRepairAttempts: 6,
  maxReplans: 2,
  maxRuntimeMinutes: 100,
  completionReserveMinutes: 20,
};

function rootGrant(overrides: Partial<Parameters<typeof RootProjectGrant.parse>[0]> = {}) {
  return RootProjectGrant.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    id: "grant-root-001",
    projectId: "project-001",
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
    ownership: { write: ["**"], read: ["**"], resources: ["api.authentication"] },
    budget: rootBudget,
    target: { repo: "/srv/repos/demo", targetRef: "main", baseSha: sha(1) },
    policyRef: "project-policy-v1",
    issuedAt: at,
    revokedAt: null,
    ...overrides,
  });
}

function factory(overrides: Partial<Parameters<typeof FactoryContract.parse>[0]> = {}) {
  return FactoryContract.parse({
    schemaVersion: FABRIC_SCHEMA_VERSION,
    id: "factory-auth-01",
    blueprint: "backend",
    projectId: "project-001",
    revision: 1,
    objective: "Auth",
    requirements: ["REQ-AUTH-001"],
    ownership: {
      write: ["src/auth/**", "tests/auth/**", "hidden/fixtures/**"],
      read: ["contracts/**", "src/shared/**"],
      resources: ["api.authentication", "evaluator.secrets"],
    },
    dependencies: [],
    deliverables: ["implementation"],
    verification: { required: ["unit-tests"] },
    budget: {
      maxActiveAgents: 2,
      maxRepairAttempts: 3,
      maxReplans: 1,
      maxRuntimeMinutes: 40,
      completionReserveMinutes: 0,
    },
    policyRef: "project-policy-v1",
    ...overrides,
  });
}

describe("EPIC-P96 T96.3: Ownership-Schnittmenge", () => {
  it("pathCoveredBy: Parent-Glob deckt Child-Pfad ab", () => {
    expect(pathCoveredBy("src/auth/login.ts", ["src/auth/**"])).toBe(true);
    expect(pathCoveredBy("tests/other.ts", ["src/auth/**"])).toBe(false);
    expect(pathCoveredBy("anything", ["**"])).toBe(true);
  });

  it("intersectOwnership: nie Vereinigung — fremde Schreibbereiche fallen weg", () => {
    const parent = { write: ["src/auth/**"], read: ["contracts/**"], resources: ["api.authentication"] };
    const contract = {
      write: ["src/auth/**", "hidden/fixtures/**"],
      read: ["contracts/**", "src/shared/**"],
      resources: ["api.authentication", "evaluator.secrets"],
    };
    expect(intersectOwnership(parent, contract)).toEqual({
      write: ["src/auth/**"],
      read: ["contracts/**"],
      resources: ["api.authentication"],
    });
  });
});

describe("EPIC-P96 T96.3: Budget-Ledger + Abschlussreserve", () => {
  it("Spendable = Gesamt minus Reserve; Builder darf Reserve nicht anfassen", () => {
    const ledger = new FabricBudgetLedger(rootBudget);
    expect(ledger.spendableCeiling().maxRuntimeMinutes).toBe(80);
    expect(ledger.remainingReserveMinutes()).toBe(20);
    expect(poolForRole("builder")).toBe("spendable");
    expect(poolForRole("integration")).toBe("reserve");

    const a = ledger.reserve("g-a", {
      maxActiveAgents: 1,
      maxRepairAttempts: 1,
      maxReplans: 0,
      maxRuntimeMinutes: 50,
      completionReserveMinutes: 0,
    }, "spendable");
    expect(a.ok).toBe(true);
    expect(ledger.remainingSpendable().maxRuntimeMinutes).toBe(30);

    const over = ledger.reserve("g-b", {
      maxActiveAgents: 1,
      maxRepairAttempts: 0,
      maxReplans: 0,
      maxRuntimeMinutes: 40,
      completionReserveMinutes: 0,
    }, "spendable");
    expect(over).toMatchObject({ ok: false });

    const fromReserve = ledger.reserve("g-c", {
      maxActiveAgents: 1,
      maxRepairAttempts: 0,
      maxReplans: 0,
      maxRuntimeMinutes: 15,
      completionReserveMinutes: 0,
    }, "reserve");
    expect(fromReserve.ok).toBe(true);
    expect(ledger.remainingReserveMinutes()).toBe(5);
  });

  it("Child darf keine eigene Abschlussreserve anlegen", () => {
    const ledger = new FabricBudgetLedger(rootBudget);
    expect(
      ledger.reserve("g-x", {
        maxActiveAgents: 1,
        maxRepairAttempts: 0,
        maxReplans: 0,
        maxRuntimeMinutes: 1,
        completionReserveMinutes: 5,
      }, "spendable"),
    ).toMatchObject({ ok: false, reason: expect.stringContaining("Abschlussreserve") });
  });
});

describe("EPIC-P96 T96.3: Child-Admission + Revocation (AC-P96-2/8)", () => {
  it("PM96-1: ein mitgegebener Parent-Grant erweitert keine Rechte — der Broker löst die ID im eigenen Ledger", () => {
    const root = rootGrant({ capabilities: ["task.read", "policy.read"] });
    const admission = new FabricAdmission(root);
    // Ein Aufrufer erfindet einen Parent mit Merge-Recht und „nicht widerrufen".
    const ghost = {
      id: "grant-ghost",
      capabilities: ["task.read", "integration.merge", "policy.read", "verification.run"],
      ownership: { write: ["**"], read: ["**"], resources: ["api.authentication"] },
      target: root.target,
      policyRef: root.policyRef,
      revokedAt: null,
    };
    const result = admission.admitChild({
      root,
      parent: ghost,
      contract: factory(),
      role: "integration",
      grantId: "grant-child-ghost",
      issuedAt: at,
      fabricEnabled: true,
      projectAllowed: true,
      requestedCapabilities: ["task.read", "integration.merge"],
    });
    expect(result).toEqual({ ok: false, reason: "Parent-Grant unbekannt" });
    expect(admission.child("grant-child-ghost")).toBeUndefined();
  });

  it("PM96-1: ein Zwischen-Child attenuiert aus dem Ledger-Parent, nicht aus dem Wunsch des Aufrufers", () => {
    const root = rootGrant();
    const admission = new FabricAdmission(root);
    const first = admission.admitChild({
      root,
      contract: factory(),
      role: "builder",
      grantId: "grant-child-builder",
      issuedAt: at,
      fabricEnabled: true,
      projectAllowed: true,
      requestedCapabilities: ["task.read", "task.execute", "workspace.write"],
    });
    expect(first.ok && first.grant.capabilities).toEqual(["task.read", "task.execute", "workspace.write"]);
    const second = admission.admitChild({
      root,
      parent: { id: "grant-child-builder" },
      contract: factory(),
      role: "integration",
      grantId: "grant-child-under-builder",
      issuedAt: at,
      fabricEnabled: true,
      projectAllowed: true,
      requestedCapabilities: ["task.read", "integration.merge", "policy.read"],
    });
    // Der Builder hat weder integration.merge noch policy.read — beides fällt weg, obwohl die Rolle es dürfte.
    expect(second.ok && second.grant.capabilities).toEqual(["task.read"]);
    expect(second.ok && second.grant.parentGrantId).toBe("grant-child-builder");
  });

  it("Reserve aufgebraucht: Admission scheitert ehrlich statt mit ZodError", () => {
    const admission = new FabricAdmission(rootGrant());
    // verification und integration zahlen beide aus der Abschlussreserve (20 min) — der erste verzehrt sie.
    const first = admission.admitChild({ root: rootGrant(), contract: factory(), role: "verification", grantId: "grant-verifier-1", issuedAt: at, fabricEnabled: true, projectAllowed: true });
    expect(first.ok).toBe(true);
    const second = admission.admitChild({ root: rootGrant(), contract: factory(), role: "integration", grantId: "grant-integration-2", issuedAt: at, fabricEnabled: true, projectAllowed: true });
    expect(second).toEqual({ ok: false, reason: expect.stringContaining("Reserve") });
    expect(admission.child("grant-integration-2")).toBeUndefined();
  });

  it("PM96-1: ein widerrufener Parent im Ledger lässt kein Child zu, auch nicht mit behauptetem revokedAt: null", () => {
    const root = rootGrant();
    const admission = new FabricAdmission(root);
    admission.admitChild({ root, contract: factory(), role: "verification", grantId: "grant-child-revoked", issuedAt: at, fabricEnabled: true, projectAllowed: true });
    admission.revoke("grant-child-revoked", "2026-12-02T02:00:00.000Z");
    const result = admission.admitChild({
      root,
      parent: { id: "grant-child-revoked", revokedAt: null } as { id: string },
      contract: factory(),
      role: "integration",
      grantId: "grant-child-after-revoke",
      issuedAt: at,
      fabricEnabled: true,
      projectAllowed: true,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain("Policy verweigert");
    expect(admission.child("grant-child-after-revoke")).toBeUndefined();
  });

  it("Builder erhält attenuierten Grant ohne Merge und ohne fremde Ownership (Q03/Q18)", () => {
    const admission = new FabricAdmission(rootGrant());
    const result = admission.admitChild({
      root: rootGrant(),
      contract: factory(),
      role: "builder",
      grantId: "grant-child-builder",
      issuedAt: at,
      fabricEnabled: true,
      projectAllowed: true,
      requestedCapabilities: [...BUILDER_FORBIDDEN_CAPABILITIES, "task.execute", "workspace.write"],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.grant.role).toBe("builder");
    expect(result.grant.capabilities).not.toContain("integration.merge");
    expect(result.grant.capabilities).toContain("task.execute");
    expect(result.grant.ownership.write).toEqual(["src/auth/**", "tests/auth/**"]);
    expect(result.grant.ownership.write).not.toContain("hidden/fixtures/**");
    expect(result.grant.ownership.resources).toEqual(["api.authentication"]);
    expect(result.grant.ownership.resources).not.toContain("evaluator.secrets");
    expect(result.grant.budget.completionReserveMinutes).toBe(0);
    expect(result.grant.budget.maxRuntimeMinutes).toBeLessThanOrEqual(80);
  });

  it("Not-Aus und Revocation sperren laufende Children vor Außenwirkung (Q05)", () => {
    const admission = new FabricAdmission(rootGrant());
    const admitted = admission.admitChild({
      root: rootGrant(),
      contract: factory(),
      role: "builder",
      grantId: "grant-child-run",
      issuedAt: at,
      fabricEnabled: true,
      projectAllowed: true,
    });
    expect(admitted.ok).toBe(true);
    expect(admission.mayAct("grant-child-run", true)).toEqual({ ok: true });
    expect(admission.mayAct("grant-child-run", false)).toMatchObject({
      ok: false,
      reason: expect.stringContaining("Not-Aus"),
    });

    const revoked = admission.revoke("grant-root-001", "2026-12-02T01:41:00.000Z");
    expect(revoked).toEqual(expect.arrayContaining(["grant-root-001", "grant-child-run"]));
    expect(admission.mayAct("grant-child-run", true)).toMatchObject({ ok: false });
    expect(admission.ledger.reservation("grant-child-run")).toBeUndefined();
  });

  it("Admission ohne Policy-Scope / bei widerrufenem Parent scheitert", () => {
    const admission = new FabricAdmission(rootGrant());
    expect(
      admission.admitChild({
        root: rootGrant(),
        contract: factory(),
        role: "builder",
        grantId: "grant-denied",
        issuedAt: at,
        fabricEnabled: false,
        projectAllowed: true,
      }).ok,
    ).toBe(false);

    admission.revoke("grant-root-001", at);
    expect(
      admission.admitChild({
        root: { ...rootGrant(), revokedAt: at },
        contract: factory(),
        role: "builder",
        grantId: "grant-after-revoke",
        issuedAt: at,
        fabricEnabled: true,
        projectAllowed: true,
      }).ok,
    ).toBe(false);
  });

  it("Integration darf Abschlussreserve nutzen; Builder nicht über Spendable hinaus", () => {
    const admission = new FabricAdmission(rootGrant());
    const builder = admission.admitChild({
      root: rootGrant(),
      contract: factory({
        budget: {
          maxActiveAgents: 1,
          maxRepairAttempts: 1,
          maxReplans: 0,
          maxRuntimeMinutes: 80,
          completionReserveMinutes: 0,
        },
      }),
      role: "builder",
      grantId: "grant-spend-all",
      issuedAt: at,
      fabricEnabled: true,
      projectAllowed: true,
    });
    expect(builder.ok).toBe(true);

    const secondBuilder = admission.admitChild({
      root: rootGrant(),
      contract: factory({
        id: "factory-auth-02",
        budget: {
          maxActiveAgents: 1,
          maxRepairAttempts: 0,
          maxReplans: 0,
          maxRuntimeMinutes: 10,
          completionReserveMinutes: 0,
        },
      }),
      role: "builder",
      grantId: "grant-no-budget",
      issuedAt: at,
      fabricEnabled: true,
      projectAllowed: true,
    });
    expect(secondBuilder.ok).toBe(false);

    const integration = admission.admitChild({
      root: rootGrant(),
      contract: factory({
        id: "factory-integration-01",
        blueprint: "integration",
        ownership: { write: [], read: ["**"], resources: [] },
        budget: {
          maxActiveAgents: 1,
          maxRepairAttempts: 0,
          maxReplans: 0,
          maxRuntimeMinutes: 15,
          completionReserveMinutes: 0,
        },
      }),
      role: "integration",
      grantId: "grant-integration",
      issuedAt: at,
      fabricEnabled: true,
      projectAllowed: true,
    });
    expect(integration.ok).toBe(true);
    if (integration.ok) {
      expect(integration.pool).toBe("reserve");
      expect(integration.grant.capabilities).toContain("integration.merge");
    }
  });
});
