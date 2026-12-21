import { describe, expect, it } from "vitest";
import { currentVersion, withVersion } from "./prepare.mjs";

const pkg = '{\n  "name": "x",\n  "version": "0.1.0",\n  "private": true\n}\n';
const lock = '{\n  "name": "x",\n  "version": "0.1.0",\n  "lockfileVersion": 3,\n  "packages": {\n    "": {\n      "name": "x",\n      "version": "0.1.0",\n      "workspaces": ["a"]\n    },\n    "a": {\n      "version": "0.1.0"\n    }\n  }\n}\n';

describe("release:prepare — schreibt die Version nur an die eine Quelle", () => {
  it("setzt package.json und die zwei Lockfile-Stellen, lässt Workspace-Einträge unberührt", () => {
    const out = withVersion(pkg, lock, "1.0.0");
    expect(currentVersion(out.packageJson)).toBe("1.0.0");
    const l = JSON.parse(out.lockfile);
    expect(l.version).toBe("1.0.0");
    expect(l.packages[""].version).toBe("1.0.0");
    expect(l.packages.a.version).toBe("0.1.0");
  });
  it("ist idempotent und ändert sonst nichts am Text", () => {
    const once = withVersion(pkg, lock, "1.0.0");
    expect(withVersion(once.packageJson, once.lockfile, "1.0.0")).toEqual(once);
    expect(once.packageJson.replace("1.0.0", "0.1.0")).toBe(pkg);
  });
  it("fehlende version-Zeile ist ein Fehler, kein stilles Nichts", () => {
    expect(() => withVersion('{ "name": "x" }', lock, "1.0.0")).toThrow(/version-Zeile/);
  });
});
