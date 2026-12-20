import { describe, expect, it } from "vitest";
import { FABRIC_SCHEMA_VERSION, FabricProjectIntent } from "@ancientvoid/contracts";
import { budget } from "./schemas.support.ts";

/** EPIC-P96 T96.14 S1: Auftrag zum Anlegen — der Client liefert nie baseSha, Projekt-ID oder Policy-Referenz. */
const minimal = {
  schemaVersion: FABRIC_SCHEMA_VERSION,
  rootIntent: "Auth-App bauen",
  requirements: ["REQ-AUTH-001", "REQ-API-001"],
  target: { project: "/srv/repos/demo", targetRef: "main" },
  budget,
  acceptanceProfile: "default-e2e",
};
const factory = (id: string, requirements: string[], extra: object = {}) => ({
  id,
  blueprint: "backend",
  objective: "Ziel",
  requirements,
  ownership: { write: ["src/**"] },
  deliverables: ["implementation"],
  verification: { required: ["unit-tests"] },
  budget,
  ...extra,
});
const task = (id: string, factoryId: string, requirements: string[], extra: object = {}) => ({ id, factoryId, objective: "Arbeit", requirements, ...extra });

describe("FabricProjectIntent", () => {
  it("ohne Plan: Vorgaben gesetzt (Promotion ask, Capture required, nur lokal)", () => {
    const intent = FabricProjectIntent.parse(minimal);
    expect(intent).toMatchObject({ promotion: "ask", qualification: "automated", provenanceProfile: "required", syncPolicy: "local-only", riskProfile: "medium" });
    expect(intent.target.environment).toBe("local");
  });

  it("lehnt vom Client gesetzte Hub-Felder ab: baseSha, id, policyRef", () => {
    for (const extra of [{ baseSha: "a".repeat(40) }, { id: "project-evil" }, { policyRef: "locker" }]) {
      expect(FabricProjectIntent.safeParse({ ...minimal, ...extra }).success, JSON.stringify(extra)).toBe(false);
    }
    expect(FabricProjectIntent.safeParse({ ...minimal, target: { ...minimal.target, baseSha: "a".repeat(40) } }).success).toBe(false);
  });

  it("Plan: gültiger Zwei-Knoten-Plan mit vollständiger REQ-Abdeckung", () => {
    const parsed = FabricProjectIntent.safeParse({
      ...minimal,
      plan: {
        factories: [factory("factory-auth", ["REQ-AUTH-001"]), factory("factory-api", ["REQ-API-001"], { dependencies: ["factory-auth"] })],
        tasks: [task("task-auth", "factory-auth", ["REQ-AUTH-001"]), task("task-api", "factory-api", ["REQ-API-001"], { dependsOn: ["task-auth"] })],
      },
    });
    expect(parsed.success).toBe(true);
  });

  it("Plan: Pflicht-REQ ohne Task, unbekannte Factory/REQ/Abhängigkeit und Dubletten scheitern mit Pfad", () => {
    const f = [factory("factory-a", ["REQ-AUTH-001", "REQ-API-001"])];
    const cases: Array<[string, unknown]> = [
      ["Pflicht-REQ ohne Task", { factories: f, tasks: [task("task-a", "factory-a", ["REQ-AUTH-001"])] }],
      ["unbekannte Factory", { factories: f, tasks: [task("task-a", "factory-x", ["REQ-AUTH-001", "REQ-API-001"])] }],
      ["unbekannte REQ", { factories: f, tasks: [task("task-a", "factory-a", ["REQ-AUTH-001", "REQ-API-001", "REQ-FREMD-1"])] }],
      ["ungültige Abhängigkeit", { factories: f, tasks: [task("task-a", "factory-a", ["REQ-AUTH-001", "REQ-API-001"], { dependsOn: ["task-a"] })] }],
      ["doppelte Task-IDs", { factories: f, tasks: [task("task-a", "factory-a", ["REQ-AUTH-001"]), task("task-a", "factory-a", ["REQ-API-001"])] }],
    ];
    for (const [name, plan] of cases) {
      const r = FabricProjectIntent.safeParse({ ...minimal, plan });
      expect(r.success, name).toBe(false);
    }
  });

  it("doppelte REQ/AC/NFR-IDs und ein Messlabel mit Großbuchstaben scheitern", () => {
    expect(FabricProjectIntent.safeParse({ ...minimal, requirements: ["REQ-A-1", "REQ-A-1"] }).success).toBe(false);
    expect(FabricProjectIntent.safeParse({ ...minimal, measurement: { label: "Lauf-1" } }).success).toBe(false);
    expect(FabricProjectIntent.safeParse({ ...minimal, measurement: { label: "lauf-1", baselineOf: "project-base", seed: 96 } }).success).toBe(true);
  });
});
