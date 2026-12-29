import { describe, expect, it } from "vitest";
import {
  AUTOMATION_GRANT,
  FABRIC_CHILD_GRANT,
  POLICY,
  POLICY_OPERATIONS,
  actorKind,
  automationPolicyFor,
  fabricChildPolicyFor,
  policyFor,
} from "../../src/approvals/policy.ts";
import { displayTokenAllows } from "../../src/approvals/display.ts";
import { reporterTokenAllows } from "../../src/sessions/activity.ts";

describe("policy table (T7.4)", () => {
  it("reads the actor from the token label", () => {
    expect(actorKind("pixel-9")).toBe("human");
    expect(actorKind("agent:mcp")).toBe("agent");
    expect(actorKind("bridge:abc")).toBe("bridge");
    expect(actorKind("fleet:workstation")).toBe("fleet");
    expect(actorKind("companion:workstation")).toBe("companion");
    expect(actorKind("display:nyx")).toBe("display");
    expect(actorKind("reporter:s1")).toBe("reporter");
    expect(actorKind(null)).toBe("human");
  });

  it("invariant: an agent never writes directly — at most it requests", () => {
    const READ_OP: Record<string, true> = { read: true, "swarm.read": true, "team.read": true, "knowledge.read": true, "scan.read": true, "fabric.read": true };
    for (const op of POLICY_OPERATIONS) {
      // Lese-Operationen mit demselben Allow-Set wie das generische `read`
      // der Fläche (ADR-0077 Teams, ADR-0096 Nachtrag Knowledge) — kein Schreiben.
      if (READ_OP[op]) continue;
      expect(POLICY[op].agent, op).not.toBe("allow");
    }
  });

  it("EPIC-P74 (ADR-0096 Nachtrag): Agenten lesen Wissen, schreiben nur mit Freigabe", () => {
    expect(policyFor("knowledge.read", "agent:mcp")).toBe("allow");
    expect(policyFor("knowledge.read", "bridge:s1")).toBe("deny");
    expect(policyFor("knowledge.add", "agent:mcp")).toBe("approve");
    expect(policyFor("knowledge.add", "pixel-9")).toBe("allow");
    expect(policyFor("knowledge.add", "display:nyx")).toBe("deny");
  });

  it("invariant: only humans (and a home hub acting for one) decide approvals; the bridge does nothing but ask", () => {
    expect(policyFor("approvals.decide", "agent:mcp")).toBe("deny");
    expect(policyFor("approvals.decide", "bridge:s1")).toBe("deny");
    expect(policyFor("approvals.decide", "pixel-9")).toBe("allow");
    for (const op of POLICY_OPERATIONS) expect(POLICY[op].bridge, op).toBe(op === "tools.ask" ? "allow" : "deny");
    expect(policyFor("tools.ask", "pixel-9"), "a human never answers in the provider's place").toBe("deny");
  });

  it("P27: resume is an explicit human decision, never an agent self-resume", () => {
    expect(policyFor("sessions.resume", "pixel-9")).toBe("allow");
    expect(policyFor("sessions.resume", "fleet:home")).toBe("allow");
    for (const label of ["agent:mcp", "bridge:s1", "display:nyx", "companion:pc"]) {
      expect(policyFor("sessions.resume", label)).toBe("deny");
    }
  });

  it("the emergency stop stays immediate for a human", () => {
    expect(policyFor("sessions.stop", "pixel-9")).toBe("allow");
    expect(policyFor("sessions.stop", "agent:mcp")).toBe("approve");
  });

  it("EPIC-P29 T29.6: Workspace-Retry ist menschlich (ADR-0051 §3) — Preview sehen Mensch und Fleet-Handy", () => {
    expect(policyFor("workspace.retry", "pixel-9")).toBe("allow");
    for (const label of ["agent:mcp", "bridge:s1", "display:nyx", "companion:pc", "fleet:home"]) {
      expect(policyFor("workspace.retry", label)).toBe("deny");
    }
    expect(policyFor("workspace.preview", "pixel-9")).toBe("allow");
    expect(policyFor("workspace.preview", "fleet:home")).toBe("allow");
    for (const label of ["agent:mcp", "bridge:s1", "display:nyx", "companion:pc"]) {
      expect(policyFor("workspace.preview", label)).toBe("deny");
    }
  });

  it("EPIC-P11: the companion does its one job and nothing else; only a person makes it type", () => {
    for (const op of POLICY_OPERATIONS) expect(POLICY[op].companion, op).toBe(op === "desktop.companion" ? "allow" : "deny");
    expect(policyFor("desktop.act", "pixel-9")).toBe("allow");
    expect(policyFor("desktop.act", "agent:mcp")).toBe("deny");
    expect(policyFor("desktop.act", "fleet:workstation")).toBe("deny");
  });

  it("ADR-0048/0069: a display reads, decides write approvals, and may write drafts — nothing else", () => {
    const allow = new Set(["read", "swarm.read", "team.read", "knowledge.read", "scan.read", "fabric.read", "approvals.decide", "drafts.write"]);
    for (const op of POLICY_OPERATIONS) expect(POLICY[op].display, op).toBe(allow.has(op) ? "allow" : "deny");
    expect(policyFor("approvals.decide", "display:nyx")).toBe("allow");
    expect(policyFor("drafts.write", "display:nyx")).toBe("allow");
    expect(policyFor("sessions.stop", "display:nyx")).toBe("deny");
    expect(policyFor("tokens.manage", "display:nyx")).toBe("deny");
  });

  it("ADR-0048/0069: the display token reaches read routes, write-decide, and session draft", () => {
    for (const [m, p] of [["GET", "/api/sessions"], ["GET", "/api/sessions/s1"], ["GET", "/api/approvals"], ["GET", "/api/approvals/a1"], ["GET", "/api/notifications"], ["POST", "/api/approvals/a1/decide"], ["GET", "/api/sessions/s1/draft"], ["PUT", "/api/sessions/s1/draft"]] as const) {
      expect(displayTokenAllows(m, p), `${m} ${p}`).toBe(true);
    }
    for (const [m, p] of [["POST", "/api/sessions"], ["POST", "/api/sessions/s1/stop"], ["POST", "/api/approvals/a1/webauthn/decide"], ["GET", "/api/tokens"], ["GET", "/api/sessions/s1/events"], ["DELETE", "/api/approvals/a1"], ["POST", "/api/sessions/s1/steer"]] as const) {
      expect(displayTokenAllows(m, p), `${m} ${p}`).toBe(false);
    }
  });
});

describe("policy table — prompt cost loop (BUG-0110)", () => {
  it("enhance/recommendation/feedback is no read for agents: it costs money and writes learning data", () => {
    expect(policyFor("prompt.enhance", "agent:mcp")).toBe("deny");
    expect(policyFor("prompt.enhance", "pixel-9")).toBe("allow");
    expect(policyFor("prompt.enhance", "fleet:home")).toBe("allow");
  });
});

describe("policy table — Projektanlage über die Flotte (BUG-0311)", () => {
  it("projects.create gehört dem Menschen und seinem Fleet-Handy — niemand sonst", () => {
    expect(policyFor("projects.create", "pixel-9")).toBe("allow");
    expect(policyFor("projects.create", "fleet:home")).toBe("allow");
    for (const label of ["agent:mcp", "bridge:s1", "display:nyx", "companion:pc"]) {
      expect(policyFor("projects.create", label)).toBe("deny");
    }
  });
});

describe("policy table — Apps des Rechners (EPIC-P125, ADR-0167)", () => {
  it("Lesen und Starten der Starter-Einträge gehören allein dem Menschen", () => {
    for (const op of ["apps.read", "apps.start"] as const) {
      expect(policyFor(op, "pixel-9"), op).toBe("allow");
      for (const label of ["agent:mcp", "bridge:s1", "fleet:home", "display:nyx", "companion:pc"]) {
        expect(policyFor(op, label), `${op} ${label}`).toBe("deny");
      }
    }
  });
});

describe("policy table — Dark Factory (EPIC-P91 T91.4, ADR-0129 §5)", () => {
  const granted = { loop: "ralph-hub", mode: "dark", projectAllowed: true };

  it("loops.start gehört weiter allein dem Menschen", () => {
    expect(POLICY["loops.start"]).toEqual({ human: "allow", fleet: "deny", agent: "deny", bridge: "deny", companion: "deny", display: "deny", reporter: "deny" });
    for (const label of ["agent:mcp", "bridge:s1", "fleet:home", "display:nyx", "companion:pc", "automation:x"]) expect(policyFor("loops.start", label), label).toBe("deny");
  });

  it("der interne Akteur wird am Label erkannt", () => {
    expect(actorKind("automation")).toBe("automation");
    expect(actorKind("automation:aut-1:2:event:BUG-0001")).toBe("automation");
    expect(actorKind("automation-pc")).toBe("human");
  });

  it("über HTTP darf automation nichts — jede Operation einzeln", () => {
    expect([...POLICY_OPERATIONS].filter((op) => policyFor(op, "automation:x") !== "deny" || policyFor(op, "automation") !== "deny")).toEqual([]);
  });

  it("intern genau eine Aktion: loops.start mit ralph-hub + dark auf einem Allowlist-Projekt", () => {
    expect(AUTOMATION_GRANT).toEqual({ operation: "loops.start", loop: "ralph-hub", mode: "dark" });
    expect(POLICY_OPERATIONS.filter((op) => automationPolicyFor(op, granted) === "allow")).toEqual(["loops.start"]);
    for (const scope of [
      { ...granted, loop: "ralph" },
      { ...granted, loop: "aspark-factory" },
      { ...granted, mode: "goal-gate" },
      { loop: "ralph-hub", projectAllowed: true },
      { ...granted, projectAllowed: false },
      { loop: "ralph-hub", mode: "dark" },
    ]) expect(automationPolicyFor("loops.start", scope), JSON.stringify(scope)).toBe("deny");
  });
});

describe("policy table — Dark Fabric Child-Admission (EPIC-P96 T96.3, ADR-0143)", () => {
  const childOk = { fabricEnabled: true, parentActive: true, projectAllowed: true };

  it("fabric.childAdmit ist HTTP-deny für alle Token-Akteure inkl. Mensch (Q04)", () => {
    expect(POLICY["fabric.childAdmit"]).toEqual({
      human: "deny",
      fleet: "deny",
      agent: "deny",
      bridge: "deny",
      companion: "deny",
      display: "deny",
      reporter: "deny",
    });
    for (const label of ["pixel-9", "agent:mcp", "bridge:s1", "fleet:home", "display:nyx", "companion:pc", "automation:x"]) {
      expect(policyFor("fabric.childAdmit", label), label).toBe("deny");
    }
  });

  it("agent:/bridge: behalten loops.start deny — Matrix bleibt additiv (AC-P96-2)", () => {
    expect(policyFor("loops.start", "agent:mcp")).toBe("deny");
    expect(policyFor("loops.start", "bridge:s1")).toBe("deny");
    expect(POLICY["loops.start"].agent).toBe("deny");
    expect(POLICY["loops.start"].bridge).toBe("deny");
  });

  it("intern nur fabric.childAdmit bei frischem Not-Aus, aktivem Parent und Allowlist-Projekt", () => {
    expect(FABRIC_CHILD_GRANT).toEqual({ operation: "fabric.childAdmit" });
    expect(POLICY_OPERATIONS.filter((op) => fabricChildPolicyFor(op, childOk) === "allow")).toEqual(["fabric.childAdmit"]);
    for (const scope of [
      { ...childOk, fabricEnabled: false },
      { ...childOk, parentActive: false },
      { ...childOk, projectAllowed: false },
      { fabricEnabled: true, parentActive: true },
      { fabricEnabled: true, projectAllowed: true },
      { parentActive: true, projectAllowed: true },
    ]) {
      expect(fabricChildPolicyFor("fabric.childAdmit", scope), JSON.stringify(scope)).toBe("deny");
    }
    expect(fabricChildPolicyFor("loops.start", childOk)).toBe("deny");
  });

  it("fabric.read/control: Lesen für Agent, Steuerung nur Mensch (T96.11)", () => {
    expect(policyFor("fabric.read", "handy")).toBe("allow");
    expect(policyFor("fabric.read", "agent:mcp")).toBe("allow");
    expect(policyFor("fabric.control", "handy")).toBe("allow");
    expect(policyFor("fabric.control", "agent:mcp")).toBe("deny");
    expect(policyFor("fabric.control", "bridge:s1")).toBe("deny");
  });

  it("fabric.create: nur der Mensch legt ein Fabric-Projekt an (T96.14, PM96-1)", () => {
    expect(policyFor("fabric.create", "handy")).toBe("allow");
    for (const label of ["agent:mcp", "bridge:s1", "fleet:host", "companion:x", "display:wall"]) {
      expect(policyFor("fabric.create", label), label).toBe("deny");
    }
    // Öffentliches loops.start und die interne Child-Admission bleiben unberührt.
    expect(policyFor("loops.start", "agent:mcp")).toBe("deny");
    expect(POLICY_OPERATIONS.filter((op) => fabricChildPolicyFor(op, { fabricEnabled: true, parentActive: true, projectAllowed: true }) === "allow")).toEqual(["fabric.childAdmit"]);
  });
});

describe("policy table — Zugang nur für Meldungen der eigenen Session (EPIC-P123 T123.8, ADR-0164)", () => {
  it("der Melder darf genau eine Operation: Arbeit seiner eigenen Session melden", () => {
    for (const op of POLICY_OPERATIONS) expect(POLICY[op].reporter, op).toBe(op === "sessions.activity" ? "allow" : "deny");
    expect(policyFor("read", "reporter:s1")).toBe("deny");
    expect(policyFor("sessions.prompt", "reporter:s1")).toBe("deny");
    expect(policyFor("sessions.activity", "reporter:s1")).toBe("allow");
  });

  it("der Weg gehört zur Session des Tokens: fremde Session, anderes Verfahren und jeder andere Weg sind abgewiesen", () => {
    expect(reporterTokenAllows("reporter:s1", "POST", "/api/sessions/s1/activity")).toBe(true);
    expect(reporterTokenAllows("reporter:s1", "POST", "/api/sessions/s1/activity?x=1")).toBe(true);
    for (const what of ["plan", "checkpoint", "access-proposal"]) {
      expect(reporterTokenAllows("reporter:s1", "POST", `/api/sessions/s1/${what}`)).toBe(true);
      expect(reporterTokenAllows("reporter:s1", "POST", `/api/sessions/s2/${what}`)).toBe(false);
      expect(reporterTokenAllows("reporter:s1", "GET", `/api/sessions/s1/${what}`)).toBe(false);
    }
    expect(reporterTokenAllows("reporter:s1", "POST", "/api/sessions/s2/activity")).toBe(false);
    expect(reporterTokenAllows("reporter:s1", "POST", "/api/sessions/s1/activity/mehr")).toBe(false);
    expect(reporterTokenAllows("reporter:s1", "POST", "/api/sessions/s1/prompt")).toBe(false);
    expect(reporterTokenAllows("reporter:s1", "GET", "/api/sessions/s1/activity")).toBe(false);
    expect(reporterTokenAllows("reporter:s1", "GET", "/api/sessions/s1")).toBe(false);
    expect(reporterTokenAllows("bridge:s1", "POST", "/api/sessions/s1/activity")).toBe(false);
  });

  it("ein Agent ohne das Präfix meldet weiter nicht: die Zeile der Agenten bleibt zu", () => {
    expect(policyFor("sessions.activity", "agent:pi")).toBe("deny");
  });
});
