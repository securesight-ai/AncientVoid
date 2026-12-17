import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DarkFactory } from "../../../src/composition/dark-factory.ts";
import type { DarkPublication } from "../../../src/features/dark-factory/application/factory.ts";
import { darkTrails } from "../../../src/features/dark-factory/application/trails.ts";

/** EPIC-P91 T91.4 / AC-P91-4 (ADR-0129 §4): Not-Aus, Tageslimits, Dedupe, Historie und Wiederanlauf. */
let dir: string;
let now: number;
const dead = new Set<string>();

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "av-dark-"));
  for (const name of ["a", "b", "c"]) mkdirSync(join(dir, name));
  now = Date.parse("2026-11-29T10:00:00Z");
  dead.clear();
  config({ enabled: true });
});
afterEach(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));

const configPath = () => join(dir, "hub.config.json");
function config(darkFactory: Record<string, unknown>): void {
  writeFileSync(configPath(), JSON.stringify({ darkFactory }));
}
const factory = () => new DarkFactory({ root: join(dir, "dark"), configPath: configPath(), sessionState: (id) => (dead.has(id) ? "dead" : "alive"), now: () => now });
const run = (project: string, target: string) => ({ project: join(dir, project), target });
const PR = { number: 1, url: "https://github.test/o/r/pull/1" };
const merged = { result: "merged" as const, prUrl: "https://github.test/o/r/pull/1" };

describe("Not-Aus", () => {
  it("Vorgabe ist aus: ohne Abschnitt startet nichts, die Ablehnung steht in der Historie", async () => {
    writeFileSync(configPath(), "{}");
    const f = factory();
    expect(await f.gateFor("s1").admit(run("a", "EPIC-1"))).toMatchObject({ ok: false, reason: expect.stringContaining("Not-Aus") });
    expect(f.preflight(join(dir, "a"), "EPIC-1")).toMatchObject({ ok: false, code: "off" });
    expect(f.status()).toMatchObject({ enabled: false, refusals: [expect.objectContaining({ code: "off" }), expect.objectContaining({ sessionId: "s1" })] });
  });

  it.each([
    ["fehlende Datei", () => rmSync(configPath())],
    ["kaputtes JSON", () => writeFileSync(configPath(), "{ enabled")],
    ["vertippter Schlüssel", () => config({ enabled: true, maxRunPerDay: 99 })],
    ["falscher Typ", () => config({ enabled: "ja" })],
  ])("unlesbar heißt aus: %s", async (_name, arrange) => {
    arrange();
    const f = factory();
    expect((await f.gateFor("s1").admit(run("a", "EPIC-1"))).ok).toBe(false);
    expect(f.status().enabled).toBe(false);
  });

  it("greift ohne Neustart mitten im Lauf: kein weiterer Schritt, keine Merge-Freigabe", async () => {
    const gate = factory().gateFor("s1");
    expect((await gate.admit(run("a", "EPIC-1"))).ok).toBe(true);
    config({ enabled: false });
    expect(await gate.check()).toMatchObject({ ok: false, reason: expect.stringContaining("Not-Aus"), mergeAuthorized: false });
    expect(await gate.authorizeMerge(PR)).toMatchObject({ ok: false, mergeAuthorized: false });
    config({ enabled: true });
    expect((await gate.check()).ok).toBe(true);
  });

  it("die Limits kommen frisch aus der Config", async () => {
    config({ enabled: true, maxDiffLines: 7, requiredChecks: ["verify", "e2e"], baseBranch: "trunk", ciTimeoutMinutes: 2, reviewTimeoutMinutes: 3 });
    const gate = factory().gateFor("s1");
    expect(await gate.admit(run("a", "EPIC-1"))).toEqual({
      ok: true,
      mergeAuthorized: false,
      limits: {
        baseBranch: "trunk",
        requiredChecks: ["verify", "e2e"],
        maxDiffLines: 7,
        ciTimeoutMs: 120_000,
        reviewTimeoutMs: 180_000,
        maxRepairs: 3,
        promotion: "auto",
      },
    });
  });
});

describe("EPIC-P96 T96.9: Shadow und Legacy-merge", () => {
  it("Legacy darkFactory.merge:false wird akzeptiert und mapped auf shadowed (Q21)", async () => {
    config({ enabled: true, merge: false });
    const gate = factory().gateFor("s1");
    const verdict = await gate.admit(run("a", "EPIC-1"));
    expect(verdict).toMatchObject({ ok: true, limits: { promotion: "shadowed" } });
    expect(await gate.authorizeMerge(PR)).toMatchObject({
      ok: false,
      reason: expect.stringContaining("Shadow"),
      mergeAuthorized: false,
    });
  });

  it("promotion:shadowed: authorizeMerge nie; settle shadowed (Q20)", async () => {
    config({ enabled: true, promotion: "shadowed" });
    const f = factory();
    const gate = f.gateFor("s1");
    await gate.admit(run("a", "EPIC-1"));
    expect(await gate.authorizeMerge(PR)).toMatchObject({ ok: false, mergeAuthorized: false });
    gate.settle({ result: "shadowed", prUrl: "https://github.test/o/r/pull/9", reason: "Shadow" });
    expect(f.outcome("s1")).toEqual({
      result: "shadowed",
      prUrl: "https://github.test/o/r/pull/9",
      reason: "Shadow",
    });
    expect(f.status().today.merges).toBe(0);
  });

  it("explizites promotion schlägt Legacy-merge", async () => {
    config({ enabled: true, merge: false, promotion: "auto" });
    const gate = factory().gateFor("s1");
    expect(await gate.admit(run("a", "EPIC-1"))).toMatchObject({ ok: true, limits: { promotion: "auto" } });
    expect(await gate.authorizeMerge(PR)).toMatchObject({ ok: true, mergeAuthorized: true });
  });
});

describe("Dedupe und Tageslimits", () => {
  it("ein offener Lauf je Ziel und je Projekt (auch über einen Symlink)", async () => {
    symlinkSync(join(dir, "a"), join(dir, "link"));
    const f = factory();
    await f.gateFor("s1").admit(run("a", "EPIC-1"));
    expect(await f.gateFor("s2").admit(run("b", "EPIC-1"))).toMatchObject({ ok: false, reason: expect.stringContaining("läuft schon") });
    expect(f.preflight(join(dir, "link"), "EPIC-2")).toMatchObject({ ok: false, code: "duplicate" });
    expect(f.busy(join(dir, "link"))).toBe(true);
    expect((await f.gateFor("s3").admit(run("b", "EPIC-2"))).ok).toBe(true);
    f.gateFor("s1").settle(merged);
    expect(f.busy(join(dir, "a"))).toBe(false);
    expect(f.outcome("s1")).toEqual(merged);
  });

  it("zweimal admit derselben Session zählt einmal; eine fremde Angabe wird abgelehnt", async () => {
    const f = factory();
    const gate = f.gateFor("s1");
    await gate.admit(run("a", "EPIC-1"));
    expect((await gate.admit(run("a", "EPIC-1"))).ok).toBe(true);
    expect((await gate.admit(run("b", "EPIC-9"))).ok).toBe(false);
    expect(f.status().today.runs).toBe(1);
  });

  it("Tageslimit Läufe gilt je UTC-Tag", async () => {
    config({ enabled: true, maxRunsPerDay: 1 });
    const f = factory();
    await f.gateFor("s1").admit(run("a", "EPIC-1"));
    f.gateFor("s1").settle(merged);
    expect(await f.gateFor("s2").admit(run("b", "EPIC-2"))).toMatchObject({ ok: false, reason: expect.stringContaining("Tageslimit Läufe") });
    expect(f.preflight(join(dir, "b"), "EPIC-2")).toMatchObject({ code: "limit" });
    now = Date.parse("2026-11-30T00:00:01Z");
    expect((await f.gateFor("s3").admit(run("b", "EPIC-2"))).ok).toBe(true);
  });

  it("Tageslimit Merges verweigert die Freigabe; eine erteilte zählt nach Neustart nicht doppelt", async () => {
    config({ enabled: true, maxMergesPerDay: 1 });
    const first = factory();
    await first.gateFor("s1").admit(run("a", "EPIC-1"));
    await first.gateFor("s2").admit(run("b", "EPIC-2"));
    expect(await first.gateFor("s1").authorizeMerge(PR)).toMatchObject({ ok: true, mergeAuthorized: true });
    const second = factory();
    expect(await second.gateFor("s1").authorizeMerge(PR)).toMatchObject({ ok: true, mergeAuthorized: true });
    expect(await second.gateFor("s2").authorizeMerge(PR)).toMatchObject({ ok: false, reason: expect.stringContaining("Tageslimit Merges"), mergeAuthorized: false });
    expect(second.status().today).toEqual({ runs: 2, merges: 1 });
  });

  it("EPIC-P105: je PR eine Merge-Freigabe — der zweite PR eines Laufs zählt, derselbe nicht doppelt", async () => {
    config({ enabled: true, maxMergesPerDay: 2 });
    const f = factory();
    await f.gateFor("s1").admit(run("a", "EPIC-1"));
    const second = { number: 2, url: "https://github.test/o/r/pull/2" };
    expect(await f.gateFor("s1").authorizeMerge(PR)).toMatchObject({ ok: true, mergeAuthorized: true });
    expect(await f.gateFor("s1").authorizeMerge(PR)).toMatchObject({ ok: true, mergeAuthorized: true });
    expect(await f.gateFor("s1").authorizeMerge(second)).toMatchObject({ ok: true, mergeAuthorized: true });
    // Nach Neustart steht die Freigabe je PR; ein dritter PR überschreitet das Tageslimit.
    const again = factory();
    expect(await again.gateFor("s1").authorizeMerge(second)).toMatchObject({ ok: true, mergeAuthorized: true });
    expect(await again.gateFor("s1").authorizeMerge({ number: 3, url: "u3" })).toMatchObject({ ok: false, reason: expect.stringContaining("Tageslimit Merges") });
    expect(again.status().today.merges).toBe(2);
  });

  it("eine tote Session sperrt nichts: ihr Lauf wird als blocked gebucht", async () => {
    const f = factory();
    await f.gateFor("s1").admit(run("a", "EPIC-1"));
    dead.add("s1");
    expect((await f.gateFor("s2").admit(run("a", "EPIC-1"))).ok).toBe(true);
    expect(f.outcome("s1")).toMatchObject({ result: "blocked", reason: expect.stringContaining("Session beendet") });
    expect(f.outcome("nie")).toBeNull();
  });
});

describe("EPIC-P96 T96.2b: Single-Factory-Plan am Dark-Pfad", () => {
  it("ohne Branch null; nach record Ein-Knoten-Plan ohne Regression der Bremsen", async () => {
    const f = factory();
    const gate = f.gateFor("s1");
    await gate.admit(run("a", "EPIC-1"));
    expect(f.singleFactoryPlan("s1")).toBeNull();
    gate.record!({
      branch: "ralph/EPIC-1",
      baseSha: "a".repeat(40),
      criteria: [
        { id: "T1.1", text: "Erste" },
        { id: "AC-P91-1", text: "Trennung" },
      ],
      requirement: "Baue den Export",
    });
    const plan = f.singleFactoryPlan("s1");
    expect(plan).toMatchObject({
      planRevision: 1,
      project: { id: "project-epic-1", promotion: "auto", qualification: "automated", provenanceProfile: "best-effort" },
      factory: { id: "factory-epic-1", blueprint: "general-purpose", dependencies: [] },
      task: { id: "task-epic-1", dependsOn: [] },
    });
    expect(plan!.project.requirements).toContain("REQ-T1-1");
    expect(plan!.project.acceptanceCriteria).toEqual(["AC-P91-1"]);
    expect(plan!.factory.projectId).toBe(plan!.project.id);
    expect((await gate.check()).ok).toBe(true);
  });
});

describe("ADR-0133: Wiederaufnahme und Vorgänger", () => {
  const state = { branch: "ralph/EPIC-1", baseSha: "a".repeat(40), criteria: [{ id: "T1.1", text: "Erste" }], requirement: "Baue den Export" };
  const blocked = { result: "blocked" as const, gate: "ci" as const, reason: "CI rot: verify" };

  it("ein blockierter Lauf wird neu zugelassen und bekommt Branch, Basis, Kriterien und Grund zurück", async () => {
    const gate = factory().gateFor("s1");
    await gate.admit(run("a", "EPIC-1"));
    gate.record!(state);
    gate.settle(blocked);
    const restarted = factory();
    expect(await restarted.gateFor("s1").admit(run("a", "EPIC-1"))).toMatchObject({ ok: true, mergeAuthorized: false, previous: { ...state, merged: false, gate: "ci", reason: "CI rot: verify" } });
    expect(restarted.outcome("s1")).toBe("open");
    expect(restarted.status().today.runs).toBe(2);
    // Auch nach einem weiteren Neustart bleibt der Branch bekannt.
    restarted.gateFor("s1").settle(blocked);
    expect(await factory().gateFor("s2").admit(run("a", "EPIC-1"))).toMatchObject({ ok: true, previous: { branch: "ralph/EPIC-1" } });
  });

  it("die Wiederaufnahme geht durch alle Bremsen: Not-Aus, Tageslimit, ein Lauf pro Ziel", async () => {
    const f = factory();
    await f.gateFor("s1").admit(run("a", "EPIC-1"));
    f.gateFor("s1").settle(blocked);
    config({ enabled: false });
    expect(await f.gateFor("s1").admit(run("a", "EPIC-1"))).toMatchObject({ ok: false, reason: expect.stringContaining("Not-Aus") });
    config({ enabled: true, maxRunsPerDay: 1 });
    expect(await f.gateFor("s1").admit(run("a", "EPIC-1"))).toMatchObject({ ok: false, reason: expect.stringContaining("Tageslimit Läufe") });
    config({ enabled: true });
    await f.gateFor("s2").admit(run("a", "EPIC-1"));
    expect(await f.gateFor("s1").admit(run("a", "EPIC-1"))).toMatchObject({ ok: false, reason: expect.stringContaining("läuft schon") });
  });

  it("ein gemergter Lauf wird nie neu zugelassen; sein Nachfolger sieht ihn als gemergt", async () => {
    const gate = factory().gateFor("s1");
    await gate.admit(run("a", "EPIC-1"));
    gate.record!(state);
    gate.settle(merged);
    expect(await factory().gateFor("s1").admit(run("a", "EPIC-1"))).toMatchObject({ ok: false });
    expect(await factory().gateFor("s2").admit(run("a", "EPIC-1"))).toMatchObject({ ok: true, previous: { merged: true } });
  });

  it("ein Eintrag über den Branch zählt nur am offenen Lauf, ohne Lauf gar nicht", async () => {
    const f = factory();
    f.gateFor("nie").record!(state);
    await f.gateFor("s1").admit(run("a", "EPIC-1"));
    f.gateFor("s1").settle(blocked);
    f.gateFor("s1").record!(state);
    expect(await factory().gateFor("s2").admit(run("a", "EPIC-1"))).not.toHaveProperty("previous");
  });
});

describe("K7: Journal", () => {
  it("offener Lauf und Ergebnis überleben den Neustart; beendet bleibt beendet, bis neu zugelassen wird", async () => {
    await factory().gateFor("s1").admit(run("a", "EPIC-1"));
    const restarted = factory();
    expect(restarted.outcome("s1")).toBe("open");
    expect(restarted.preflight(join(dir, "a"), "EPIC-1")).toMatchObject({ code: "duplicate" });
    restarted.gateFor("s1").settle({ result: "blocked", gate: "ci", reason: "x".repeat(900) });
    const third = factory();
    const outcome = third.outcome("s1");
    expect(outcome).toMatchObject({ result: "blocked", gate: "ci" });
    expect(typeof outcome === "object" && outcome?.result === "blocked" ? outcome.reason.length : 0).toBe(300);
    expect(await third.gateFor("s1").check()).toMatchObject({ ok: false, reason: expect.stringContaining("bereits beendet") });
  });

  it("ein halb geschriebener Schluss wird verworfen", async () => {
    await factory().gateFor("s1").admit(run("a", "EPIC-1"));
    appendFileSync(join(dir, "dark", "journal.jsonl"), '{"type":"sett');
    const f = factory();
    expect(f.outcome("s1")).toBe("open");
    f.gateFor("s1").settle(merged);
    expect(factory().outcome("s1")).toEqual(merged);
  });

  it("ein beschädigtes Journal sperrt alles laut", async () => {
    await factory().gateFor("s1").admit(run("a", "EPIC-1"));
    appendFileSync(join(dir, "dark", "journal.jsonl"), "kaputt\n");
    const f = factory();
    expect(await f.gateFor("s1").check()).toMatchObject({ ok: false, reason: expect.stringContaining("beschädigt") });
    expect((await f.gateFor("s2").admit(run("b", "EPIC-2"))).ok).toBe(false);
    expect(f.status()).toMatchObject({ enabled: false, error: expect.stringContaining("beschädigt") });
  });
});

describe("T91.12: Trail zum Lauf", () => {
  const publication = { branch: "ralph/EPIC-1", prUrl: "https://github.test/o/r/pull/1" };
  const linking = (seen: DarkPublication[]) =>
    new DarkFactory({
      root: join(dir, "dark"), configPath: configPath(), sessionState: () => "alive", now: () => now,
      linkTrail: darkTrails({
        linkBranch: async (project, input) => {
          seen.push({ project, target: input.title, branch: input.branch, baseBranch: input.base, prUrl: input.body });
          return { ok: true, number: 7, action: "created" };
        },
      }),
    });

  it("nur für den eigenen Branch eines zugelassenen Laufs; das Ergebnis steht in der Historie", async () => {
    const seen: DarkPublication[] = [];
    const f = linking(seen);
    const gate = f.gateFor("s1");
    expect(await gate.linkTrail!(publication)).toMatchObject({ linked: false });
    await gate.admit(run("a", "EPIC-1"));
    expect(await gate.linkTrail!({ ...publication, branch: "main" })).toMatchObject({ linked: false });
    expect(seen).toEqual([]);
    expect(await gate.linkTrail!(publication)).toEqual({ linked: true, detail: "Trail #7 angelegt" });
    expect(seen).toEqual([{ project: expect.stringMatching(/a$/), target: "Ralph dark: EPIC-1", branch: "ralph/EPIC-1", baseBranch: "main", prUrl: expect.stringContaining(publication.prUrl) }]);
    expect(factory().status().runs[0]!.trail).toEqual({ linked: true, detail: "Trail #7 angelegt" });
  });

  it("Not-Aus: kein Schreiben nach außen", async () => {
    const seen: DarkPublication[] = [];
    const gate = linking(seen).gateFor("s1");
    await gate.admit(run("a", "EPIC-1"));
    config({ enabled: false });
    expect(await gate.linkTrail!(publication)).toMatchObject({ linked: false, detail: expect.stringContaining("Not-Aus") });
    expect(seen).toEqual([]);
  });

  it("AC-P91-8: ohne Entire oder mit Fehler übersprungen, nie geworfen", async () => {
    const without = factory().gateFor("s1");
    await without.admit(run("a", "EPIC-1"));
    expect(await without.linkTrail!(publication)).toEqual({ linked: false, detail: expect.stringContaining("nicht eingerichtet") });
    const failing = new DarkFactory({ root: join(dir, "dark"), configPath: configPath(), sessionState: () => "alive", now: () => now, linkTrail: async () => { throw new Error("boom"); } });
    expect(await failing.gateFor("s1").linkTrail!(publication)).toEqual({ linked: false, detail: "boom" });
  });
});

describe("Allowlist", () => {
  it("nur eingetragene Projekte, Symlinks aufgelöst", () => {
    symlinkSync(join(dir, "a"), join(dir, "link"));
    config({ enabled: true, projects: [join(dir, "a")] });
    const f = factory();
    expect(f.allowsProject(join(dir, "a"))).toBe(true);
    expect(f.allowsProject(`${join(dir, "link")}/`)).toBe(true);
    expect(f.allowsProject(join(dir, "b"))).toBe(false);
    expect(f.allowsProject(dir)).toBe(false);
  });
});
