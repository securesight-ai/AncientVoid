import { describe, expect, it } from "vitest";
import { applyGuardWaivers, next, parseSubject } from "./version.mjs";
import { renderNotes } from "./notes.mjs";
import { parseCommitNotation } from "../../apps/hub/src/features/release-notes/domain/notation.ts";

const c = (subject, i = 1) => ({ sha: String(i).repeat(40), subject });

describe("next() — Tabelle (AC-P116-1/2)", () => {
  it.each([
    ["nur d/t/r/e/a/m: keine Änderung", ["^ r hub: x", ". d adr: y", ". t e2e: z", ". e ci: w", ". a lock: v", ". m repo: u"], "1.2.3", "none"],
    ["B hebt Patch", [". d adr: y", "^ B hub: Fix"], "1.2.4", "patch"],
    ["F hebt Minor und gewinnt gegen B", ["^ B hub: Fix", "^ F pwa: Neu"], "1.3.0", "minor"],
    ["PR-Nummer am Ende stört nicht", ["^ F pwa: Neu (#12)"], "1.3.0", "minor"],
  ])("%s", (_n, subjects, version, level) => {
    expect(next({ base: "v1.2.3", commits: subjects.map(c) })).toMatchObject({ version, level });
  });
  it("Wächter-Datei, die Zeilen verliert, hebt Major, auch ohne F/B", () => {
    expect(next({ base: "v1.2.3", commits: [c(". d adr: y")], guards: [{ file: "packages/contracts/src/a.ts", deleted: 2 }] })).toMatchObject({ version: "2.0.0", level: "major" });
  });
  it("Wächter-Datei nur mit hinzugefügten Zeilen hebt mindestens Minor, nie Major", () => {
    expect(next({ base: "v1.2.3", commits: [c(". d adr: y")], guards: [{ file: "x", deleted: 0 }] })).toMatchObject({ version: "1.3.0", level: "minor" });
    expect(next({ base: "v1.2.3", commits: [c("^ B hub: z")], guards: [{ file: "x", deleted: 0 }] }).level).toBe("minor");
  });
  it("Ausnahme für Wächter-Zeilen: nur für den Basis-Tag, höchstens N Zeilen, mit Begründung", () => {
    const w = { "v1.1.0": { "a.ts": { deleted: 3, reason: "additiv" } } };
    expect(applyGuardWaivers([{ file: "a.ts", deleted: 3 }], w, "v1.1.0")).toEqual([{ file: "a.ts", deleted: 0 }]);
    expect(applyGuardWaivers([{ file: "a.ts", deleted: 4 }], w, "v1.1.0")).toEqual([{ file: "a.ts", deleted: 1 }]);
    expect(applyGuardWaivers([{ file: "a.ts", deleted: 3 }], w, "v1.2.0")).toEqual([{ file: "a.ts", deleted: 3 }]);
    expect(applyGuardWaivers([{ file: "b.ts", deleted: 3 }], w, "v1.1.0")).toEqual([{ file: "b.ts", deleted: 3 }]);
    expect(() => applyGuardWaivers([{ file: "a.ts", deleted: 3 }], { "v1.1.0": { "a.ts": { deleted: 3, reason: " " } } }, "v1.1.0")).toThrow(/ungültig/);
  });
  it("Wächter vor 1.0: 0.x → 1.0.0 bei inkompatibler Änderung", () => {
    expect(next({ base: "0.4.2", commits: [], guards: [{ file: "x", deleted: 1 }] }).version).toBe("1.0.0");
  });
  it("gleiche Eingabe, gleiche Ausgabe (deterministisch)", () => {
    const input = { base: "v0.1.0", commits: [c("^ F pwa: a", 1), c("^ B hub: b", 2)] };
    expect(next(input)).toEqual(next(JSON.parse(JSON.stringify(input))));
  });
  it("Commit ohne Notation oder „@“ bricht ab und nennt den Commit (AC-P116-9)", () => {
    expect(() => next({ base: "v1.0.0", commits: [c("Merge branch x", 7)] })).toThrow(/777777777.*ohne Notation.*Merge branch x/);
    expect(() => next({ base: "v1.0.0", commits: [c("@ F pwa: wip")] })).toThrow(/Zwischenstand/);
  });
  it("Basis muss X.Y.Z sein", () => {
    expect(() => next({ base: "main", commits: [] })).toThrow(/Keine Version/);
  });
});

describe("Notation: Skript und Hub lesen dasselbe", () => {
  it.each(["^ F pwa: Einladung (#5)", ". d adr: ADR-0019", "! B adapter-claude: Fix", "hub/pwa: kaputt", "^ F hub/pwa: beides", "Merge pull request #1"])("%s", (subject) => {
    const hub = parseCommitNotation(subject);
    const mine = parseSubject(subject);
    if (hub.unparsed) expect(mine).toBeNull();
    else expect(mine).toEqual({ risk: hub.risk, intent: hub.intent, area: hub.area, summary: hub.summary, prNumber: hub.prNumber });
  });
});

describe("renderNotes — jeder Commit genau einmal, nach Absicht (AC-P116-5)", () => {
  const commits = [c("^ F pwa: Neu (#7)", 1), c(". d adr: Doku", 2), c("^ B hub: Fix (#9)", 3), c("Ohne Form", 4)];
  const md = renderNotes(commits);
  it("gruppiert und verlinkt", () => {
    expect(md.indexOf("## Neu")).toBeLessThan(md.indexOf("## Behoben"));
    expect(md).toContain("[#7](https://github.com/securesight-ai/AncientVoid/pull/7)");
    expect(md).toContain("## Ohne Notation");
  });
  it("jeder SHA kommt genau einmal vor", () => {
    for (const x of commits) expect(md.split(x.sha.slice(0, 9)).length - 1).toBe(1);
  });
});

describe("Korrekturliste für Merge-Titel ohne Notation (applyOverrides)", () => {
  it("ersetzt den Titel nur für den genannten SHA und braucht Notation und Begründung", async () => {
    const { applyOverrides } = await import("./version.mjs");
    const a = c("pwa: ohne Notation (#9)", 1), b = c("^ F pwa: Neu", 2);
    const ok = { [a.sha]: { subject: "^ r pwa: ohne Notation (#9)", reason: "Titel verfehlt" } };
    expect(applyOverrides([a, b], ok).map((x) => x.subject)).toEqual(["^ r pwa: ohne Notation (#9)", "^ F pwa: Neu"]);
    expect(() => applyOverrides([a], { [a.sha]: { subject: "kaputt", reason: "x" } })).toThrow(/ungültig/);
    expect(() => applyOverrides([a], { [a.sha]: { subject: "^ r pwa: x", reason: " " } })).toThrow(/ungültig/);
    expect(() => next({ base: "v1.0.0", commits: applyOverrides([a], ok) })).not.toThrow();
  });
});
