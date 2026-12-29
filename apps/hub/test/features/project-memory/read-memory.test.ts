import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Fastify from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { projectMemoryPath } from "@ancientvoid/contracts";
import { createProjectMemoryFeature } from "../../../src/features/project-memory/index.ts";
import { memoryFiles } from "../../../src/features/project-memory/infrastructure/files.ts";

let dir = "";
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "av-gedaechtnis-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const write = (rel: string, text: string): void => {
  mkdirSync(join(dir, rel, ".."), { recursive: true });
  writeFileSync(join(dir, rel), text);
};
const git = (...args: string[]): string => execFileSync("git", ["-C", dir, "-c", "user.name=t", "-c", "user.email=t@t", ...args], { encoding: "utf8" });
const commit = (message: string, at: string): string => execFileSync("git", ["-C", dir, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", message], { encoding: "utf8", env: { ...process.env, GIT_COMMITTER_DATE: at, GIT_AUTHOR_DATE: at } });

describe("Projektgedächtnis lesen (EPIC-P132 T132.3)", () => {
  it("liest Akten, Entscheidungen, Stand und Skills aus dem Repo und meldet die Lücken", async () => {
    git("init", "-q");
    write("sim/INDEX.md", "# SIM index\n");
    write("docs/adr/0001-start.md", "# 0001: Start\n\n- **Status:** accepted\n");
    git("add", ".");
    commit("eins", "2026-12-01T10:00:00Z");
    write("sim/P0001-abbruch.md", "---\nid: P0001\ntitle: Abbruch\nstatus: open\n---\n- V1 2026-12-02\n  - **Result:** 11 Fehler\n  - **Evidence:** log.txt\n- V2\n  - **Result:** TODO\n");
    write(".agents/skills/messen/SKILL.md", "---\nname: messen\n---\n");
    git("add", ".");
    commit("zwei", "2026-12-05T10:00:00Z");
    write("PROGRESS.md", "# Stand\n\nalt");
    utimesSync(join(dir, "PROGRESS.md"), new Date("2026-12-03T00:00:00Z"), new Date("2026-12-03T00:00:00Z"));

    const feature = createProjectMemoryFeature({ places: () => ({ progress: "PROGRESS.md", sim: "sim", adr: "docs/adr" }), files: memoryFiles, now: () => "2026-12-29T00:00:00.000Z" });
    const view = await feature.read(dir);
    expect(view).toMatchObject({
      status: { path: "PROGRESS.md", inRepo: true, at: "2026-12-03T00:00:00.000Z", text: "# Stand\n\nalt", truncated: false },
      counts: { decisions: 1, checked: 1 },
      newestAt: "2026-12-05T10:00:00.000Z",
      skills: { names: ["messen"] },
    });
    expect(view?.experiments.items).toEqual([{ id: "P0001", title: "Abbruch", status: "open", at: "2026-12-05T10:00:00.000Z", attempts: 2, checked: 1 }]);
    expect(view?.gaps).toEqual([{ kind: "attempt_without_result", ref: "P0001" }, { kind: "index_stale" }, { kind: "status_stale" }]);
  });

  it("liest den verwalteten Bereich mit absoluten Pfaden; ohne Stand fehlt die Statusseite", async () => {
    const managed = join(dir, "verwaltet");
    write("verwaltet/docs/adr/0001-a.md", "# 0001: A\n\nStatus: angenommen\n");
    const feature = createProjectMemoryFeature({ places: () => ({ progress: join(managed, "PROGRESS.md"), sim: join(managed, "sim"), adr: join(managed, "docs", "adr") }), files: memoryFiles, now: () => "x" });
    const view = await feature.read(join(dir, "projekt"));
    expect(view).toMatchObject({ status: { inRepo: false, text: null, at: null }, decisions: { inRepo: false }, counts: { decisions: 1, checked: 0 }, gaps: [{ kind: "no_status" }] });
  });

  it("die Route liest nur Projekte unter den Wurzeln (PM132-4)", async () => {
    const app = Fastify();
    const feature = createProjectMemoryFeature({ places: () => ({ progress: "PROGRESS.md", sim: "sim", adr: "docs/adr" }), files: memoryFiles, now: () => "x" });
    feature.registerRoutes(app, { projectRoots: [dir], isProjectPathAllowed: async (project, roots) => roots.some((root) => project.startsWith(root)) });
    const get = async (query: string) => (await app.inject({ method: "GET", url: `${projectMemoryPath}${query}` })).statusCode;
    expect(await get("")).toBe(400);
    expect(await get(`?project=${encodeURIComponent("/etc")}`)).toBe(422);
    expect(await get(`?project=${encodeURIComponent(dir)}`)).toBe(200);
    await app.close();
  });
});
