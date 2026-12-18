import { describe, expect, it } from "vitest";
import { createCliOneShot, defaultPromptsIo, projectContext } from "../../../src/features/prompts/index.ts";

/** EPIC-P112 T112.124: Enhancer und Kontext arbeiten über das I/O ihrer Instanz, nicht über einen Modulzustand. */
describe("prompts: I/O pro Instanz", () => {
  const recording = () => {
    const files: string[] = [];
    const procs: string[] = [];
    const io = {
      ...defaultPromptsIo(),
      realpath: async (p: string) => (files.push(p), p),
      readFileUtf8: async (p: string) => (files.push(p), ""),
      readdir: async () => [],
      execFile: async (file: string) => (procs.push(file), { stdout: "", stderr: "" }),
    };
    return { io, files, procs };
  };

  it("zwei Runner starten ihre CLI über ihr eigenes I/O", async () => {
    const one = recording();
    const two = recording();
    await createCliOneShot(one.io)("claude", "Hallo", "/arbeit").catch(() => undefined);
    expect(one.procs).toEqual(["claude"]);
    expect(two.procs).toEqual([]);
    await createCliOneShot(two.io)("codex", "Hallo", "/arbeit").catch(() => undefined);
    expect(two.procs).toEqual(["codex"]);
    expect(one.procs).toEqual(["claude"]);
  });

  it("projectContext liest über das übergebene I/O", async () => {
    const one = recording();
    const two = recording();
    await projectContext("/projekt-a", [], one.io).catch(() => undefined);
    expect(one.files.some((p) => p.startsWith("/projekt-a"))).toBe(true);
    expect(two.files).toEqual([]);
  });
});
