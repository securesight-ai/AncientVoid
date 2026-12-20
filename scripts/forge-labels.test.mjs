import { describe, expect, it } from "vitest";
import { definitions, labelName, labelsForBug, planDefs, syncBugLabels } from "./forge-labels.mjs";

describe("forge-labels", () => {
  it("schreibt Scoped Labels je Forge unterschiedlich, gleiche Definition", () => {
    expect(labelName("github", "severity", "S2")).toBe("severity: S2");
    expect(labelName("gitlab", "severity", "S2")).toBe("severity::S2");
    expect(definitions("github").map((l) => l.name).length).toBe(definitions("gitlab").length);
  });
  it("leitet Labels aus der Akte ab und ignoriert Unbekanntes", () => {
    expect(labelsForBug({ severity: "S1", area: "adapters, pwa, foo" })).toEqual(["bug", "severity: S1", "area: adapters", "area: pwa"]);
    expect(labelsForBug({}, "gitlab")).toEqual(["bug"]);
  });
  it("plant nur Fehlendes/Abweichendes; Altlabels bleiben unangetastet", () => {
    const wanted = definitions("github");
    const p = planDefs([{ name: "bug", color: "ffffff" }, { name: "severity: S1", color: "000000" }], wanted);
    expect(p.create.some((l) => l.name === "bug")).toBe(false);
    expect(p.update.map((l) => l.name)).toEqual(["severity: S1"]);
  });
  it("ergänzt Issue-Labels additiv und lässt zugeordnete Labels in Ruhe", async () => {
    const added = [];
    const client = { forge: "github", number: (i) => i.number, issueLabels: (i) => i.labels, addLabels: async (i, l) => added.push([i.number, l]),
      issues: async () => [{ number: 1, title: "BUG-0007 x", labels: ["bug"] }, { number: 2, title: "Ohne Bezug", labels: [] }, { number: 3, title: "BUG-0007 y", labels: ["bug", "severity: S2", "area: pwa"] }] };
    const ch = await syncBugLabels(client, [{ nummer: 7, frontmatter: { severity: "S2", area: "pwa" } }], { apply: true });
    expect(ch).toEqual([{ number: 1, add: ["severity: S2", "area: pwa"] }]);
    expect(added).toEqual([[1, ["severity: S2", "area: pwa"]]]);
  });
});
