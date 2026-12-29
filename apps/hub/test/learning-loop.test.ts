import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createLearningLoop } from "../src/composition/learning-loop.ts";

let root = "";
const before = process.env.ANCIENTVOID_LEARNING_LOOP_GLOBAL;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "av-loop-"));
  process.env.ANCIENTVOID_LEARNING_LOOP_GLOBAL = join(root, "heim", "global.md");
});
afterEach(() => {
  process.env.ANCIENTVOID_LEARNING_LOOP_GLOBAL = before;
  rmSync(root, { recursive: true, force: true });
});
const projekt = (name: string) => {
  const dir = join(root, name);
  mkdirSync(dir, { recursive: true });
  return dir;
};

describe("Learning-Loop-Dateien legt der Hub an (ADR-0180)", () => {
  it("legt beide an, je Projekt eine eigene, und lässt das Projekt unberührt", () => {
    const loop = createLearningLoop(vi.fn());
    const [a, b] = [projekt("a/shop"), projekt("b/shop")];
    const eins = loop(a);
    const zwei = loop(b);
    expect(eins).toMatchObject({ globalExists: true, projectExists: true });
    expect(readFileSync(eins.global, "utf8")).toContain("Globale Learning-Loop");
    expect(readFileSync(eins.project, "utf8")).toMatch(/# Learning-Loop shop[\s\S]*Gilt für `[^`]*a\/shop`/);
    expect(eins.project).not.toBe(zwei.project);
    expect(readdirSync(a)).toEqual([]);
  });

  it("überschreibt nichts: vorhandene Dateien bleiben, die des Projekts hat Vorrang", () => {
    const loop = createLearningLoop(vi.fn());
    const dir = projekt("eigen");
    const { global, project } = loop(dir);
    writeFileSync(global, "meine Regeln");
    writeFileSync(project, "ausgefüllt");
    expect(loop(dir)).toMatchObject({ project, projectExists: true });
    expect(readFileSync(global, "utf8")).toBe("meine Regeln");
    expect(readFileSync(project, "utf8")).toBe("ausgefüllt");
    mkdirSync(join(dir, "docs"));
    writeFileSync(join(dir, "docs", "learning-loop.md"), "vom Projekt");
    expect(loop(dir).project).toBe(join(dir, "docs", "learning-loop.md"));
  });

  it("kann der Hub nicht schreiben, sagt er es einmal im Log und meldet die Datei als fehlend", () => {
    writeFileSync(join(root, "heim"), "eine Datei, kein Ordner");
    const warn = vi.fn();
    const loop = createLearningLoop(warn);
    const dir = projekt("x");
    expect(loop(dir)).toMatchObject({ globalExists: false, projectExists: false });
    loop(dir);
    expect(warn).toHaveBeenCalledTimes(2);
    expect(existsSync(dirname(loop(dir).project))).toBe(false);
  });
});

/** Alle Dateien unter `dir` mit Inhalt und Änderungszeit — zum Beweis, dass nichts geschrieben wurde. */
const snapshot = (dir: string): Record<string, string> => {
  const out: Record<string, string> = {};
  const walk = (d: string): void => {
    for (const entry of readdirSync(d, { withFileTypes: true })) {
      const path = join(d, entry.name);
      if (entry.isDirectory()) walk(path);
      else out[path] = `${statSync(path).mtimeMs}:${readFileSync(path, "utf8")}`;
    }
  };
  walk(dir);
  return out;
};
const gitRepo = (name: string): string => {
  const dir = projekt(name);
  execFileSync("git", ["init", "-q", dir]);
  return dir;
};
const porcelain = (dir: string): string => execFileSync("git", ["-C", dir, "status", "--porcelain"], { encoding: "utf8" });
const vorlage = (name: string): string => readFileSync(fileURLToPath(new URL(`../../../docs/${name}`, import.meta.url)), "utf8");

describe("Lernorte außerhalb des Arbeitsbaums (EPIC-P132, ADR-0187)", () => {
  it("AC-P132-1: ein frisches Projekt bekommt Stand, Versuche und Entscheidungen im verwalteten Bereich, das Repo bleibt sauber", () => {
    const dir = gitRepo("frisch");
    const { project, places } = createLearningLoop(vi.fn())(dir);
    const managed = project.replace(/\.md$/, "");
    expect(places).toEqual({ progress: join(managed, "PROGRESS.md"), sim: join(managed, "sim"), adr: join(managed, "docs", "adr") });
    expect(readFileSync(places!.progress, "utf8")).toContain("# Stand frisch");
    expect(existsSync(places!.sim) && existsSync(places!.adr)).toBe(true);
    expect(porcelain(dir)).toBe("");
    expect(readdirSync(dir)).toEqual([".git"]);
  });

  it("AC-P132-2: beim zweiten Öffnen ändert sich keine Datei", () => {
    const dir = gitRepo("zweimal");
    createLearningLoop(vi.fn())(dir);
    const vorher = snapshot(join(root, "heim"));
    createLearningLoop(vi.fn())(dir);
    expect(snapshot(join(root, "heim"))).toEqual(vorher);
    expect(porcelain(dir)).toBe("");
  });

  it("AC-P132-3: was das Projekt im Repo führt, gilt relativ; dafür legt der Hub nichts an", () => {
    const dir = gitRepo("eigen-orte");
    mkdirSync(join(dir, "sim"));
    mkdirSync(join(dir, "docs", "decisions"), { recursive: true });
    const { project, places } = createLearningLoop(vi.fn())(dir);
    const managed = project.replace(/\.md$/, "");
    expect(places).toMatchObject({ sim: "sim", adr: "docs/decisions", progress: join(managed, "PROGRESS.md") });
    expect(existsSync(join(managed, "sim")) || existsSync(join(managed, "docs"))).toBe(false);
    // Mit eigener Learning-Loop entscheidet das Projekt allein: nur Namen im Repo, nichts im verwalteten Bereich.
    const ganz = gitRepo("ganz-eigen");
    mkdirSync(join(ganz, "docs"));
    writeFileSync(join(ganz, "docs", "learning-loop.md"), "vom Projekt");
    expect(createLearningLoop(vi.fn())(ganz).places).toEqual({ progress: "PROGRESS.md", sim: "sim", adr: "docs/adr" });
    expect(readdirSync(join(root, "heim", "projekte")).some((name) => name.startsWith("ganz-eigen"))).toBe(false);
  });

  it("AC-P132-4: scheitert das Schreiben, nennt der Hub die Orte trotzdem und meldet nur die beiden Dateien", () => {
    writeFileSync(join(root, "heim"), "eine Datei, kein Ordner");
    const warn = vi.fn();
    const state = createLearningLoop(warn)(projekt("kaputt"));
    expect(state.places && isAbsolute(state.places.sim)).toBe(true);
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it("AC-P132-5: eine frühere Fassung der globalen Datei wird gehoben, eine eigene bleibt mit einem Hinweis", () => {
    const global = process.env.ANCIENTVOID_LEARNING_LOOP_GLOBAL!;
    mkdirSync(dirname(global), { recursive: true });
    writeFileSync(global, readFileSync(join(dirname(fileURLToPath(import.meta.url)), "fixtures", "learning-loop-global-fassung-1.md"), "utf8"));
    createLearningLoop(vi.fn())(projekt("alt"));
    expect(readFileSync(global, "utf8")).toBe(vorlage("learning-loop-global.md"));
    expect(readFileSync(global, "utf8")).toContain("**Fassung:** 2");

    writeFileSync(global, "meine eigenen Regeln");
    const warn = vi.fn();
    const loop = createLearningLoop(warn);
    loop(projekt("eigen-global"));
    loop(projekt("eigen-global"));
    expect(readFileSync(global, "utf8")).toBe("meine eigenen Regeln");
    expect(warn).toHaveBeenCalledTimes(1);
  });
});
