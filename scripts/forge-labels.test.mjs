import { describe, expect, it } from "vitest";
import { definitions, labelName, labelIssueForm, labelPr, syncPrLabels, labelsForBug, labelsForIssueForm, labelsForIssueTitle, labelsForPrTitle, planDefs, syncBugLabels } from "./forge-labels.mjs";

describe("forge-labels", () => {
  it("schreibt Scoped Labels je Forge unterschiedlich, gleiche Definition", () => {
    expect(labelName("github", "severity", "S2")).toBe("severity: S2");
    expect(labelName("gitlab", "severity", "S2")).toBe("severity::S2");
    const shared = definitions("gitlab").length;
    expect(definitions("github").length).toBeGreaterThan(shared); // nur GitHub kennt risk/intent für PRs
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
  it("leitet Labels für Epics und PR-Titel aus dem Titel ab", () => {
    expect(labelsForIssueTitle("EPIC-P113 Zuverlässigkeit", new Map())).toEqual(["enhancement", "type: epic"]);
    expect(labelsForIssueTitle("EPIC-P113 x", new Map(), "gitlab")).toEqual(["enhancement", "type::epic"]);
    expect(labelsForIssueTitle("BUG-0999 ohne Akte", new Map())).toEqual([]);
    expect(labelsForIssueTitle("Mentions BUG-0007 only", new Map([[7, { severity: "S1" }]]))).toEqual([]);
    expect(labelsForPrTitle("^ F pwa: Einladung")).toEqual(["risk: verified", "intent: feature"]);
    expect(labelsForPrTitle(". d epic-p114: Beleg")).toEqual(["risk: safe", "intent: docs"]);
    expect(labelsForPrTitle("@ F pwa: Zwischenstand")).toEqual(["intent: feature"]);
    expect(labelsForPrTitle("Ohne Notation")).toEqual([]);
  });
  it("definiert risk/intent nur für GitHub und alle Soll-Labels sind definiert", () => {
    const gh = definitions("github").map((l) => l.name), gl = definitions("gitlab").map((l) => l.name);
    expect(gh).toContain("risk: risky"); expect(gl.some((n) => n.startsWith("risk"))).toBe(false);
    for (const l of [...labelsForPrTitle("! B hub: x"), ...labelsForBug({ severity: "S4", area: "hubctl" }), "type: epic", "type: ci-bug"]) expect(gh).toContain(l);
  });
  it("labelPr setzt nur bei Notation", async () => {
    const calls = [];
    const client = { addLabels: async (i, l) => calls.push([i.number, l]) };
    expect(await labelPr(client, 5, "x")).toEqual([]);
    await labelPr(client, 6, "! B hub: y");
    expect(calls).toEqual([[6, ["risk: risky", "intent: bugfix"]]]);
  });
  it("liest Severity/Area aus dem Formular-Body, nur Whitelist-Werte", async () => {
    expect(labelsForIssueForm("### Summary\n\nx\n\n### Severity\n\nS2\n\n### Area\n\npwa\n\n### Logs\n\n")).toEqual(["severity: S2", "area: pwa"]);
    expect(labelsForIssueForm("### Severity\r\n\r\nS1\r\n\r\n### Area\r\n\r\n_No response_")).toEqual(["severity: S1"]);
    expect(labelsForIssueForm("### Severity\n\nS9\n\n### Area\n\nevil, label")).toEqual([]);
    expect(labelsForIssueForm("Freitext mit ### Severity\n\nS1 mitten im Satz")).toEqual([]);
    expect(labelsForIssueForm(undefined)).toEqual([]);
    const calls = [];
    await labelIssueForm({ addLabels: async (i, l) => calls.push([i.number, l]) }, 3, "### Area\n\nhub");
    await labelIssueForm({ addLabels: async () => calls.push("never") }, 4, "nichts");
    expect(calls).toEqual([[3, ["area: hub"]]]);
  });
  it("zieht PR-Labels nach: nur Fehlendes, ohne Notation nichts", async () => {
    const added = [];
    const client = { issueLabels: (p) => p.labels, addLabels: async (p, l) => added.push([p.number, l]),
      pulls: async () => [{ number: 1, title: "^ F pwa: a", labels: ["automerge"] }, { number: 2, title: "^ F pwa: b", labels: ["risk: verified", "intent: feature"] }, { number: 3, title: "Bump x", labels: [] }] };
    expect(await syncPrLabels(client)).toEqual([{ number: 1, add: ["risk: verified", "intent: feature"] }]);
    expect(added).toEqual([]);
    await syncPrLabels(client, { apply: true });
    expect(added).toEqual([[1, ["risk: verified", "intent: feature"]]]);
  });
});
