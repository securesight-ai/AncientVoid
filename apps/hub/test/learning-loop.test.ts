import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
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
