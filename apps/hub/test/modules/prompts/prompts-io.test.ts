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
    await createCliOneShot(one.io, {})("claude", "Hallo", "/arbeit").catch(() => undefined);
    expect(one.procs).toEqual(["claude"]);
    expect(two.procs).toEqual([]);
    await createCliOneShot(two.io, {})("codex", "Hallo", "/arbeit").catch(() => undefined);
    expect(two.procs).toEqual(["codex"]);
    expect(one.procs).toEqual(["claude"]);
  });

  it("dsh und pi starten mit der gereichten Umgebung, nicht mit der des Testprozesses", async () => {
    const seen: NodeJS.ProcessEnv[] = [];
    const io = {
      ...defaultPromptsIo(),
      readHomeFileUtf8: async () => "  datei-wert  \n",
      execFile: async (_file: string, _args: readonly string[], opts?: { env?: NodeJS.ProcessEnv }) => (
        seen.push(opts?.env ?? {}), { stdout: "", stderr: "" }
      ),
    };
    const env: NodeJS.ProcessEnv = { PATH: "/nur-test", OFFEN: "a" };
    const run = createCliOneShot(io, env);
    await run("dsh", "Hallo", "/arbeit").catch(() => undefined);
    await run("pi", "Hallo", "/arbeit", {
      module: "pi",
      config: { env: { OFFEN: "b" }, envFiles: { AUS_DATEI: "~/.pi/token" } },
    }).catch(() => undefined);
    expect(seen[0]).toEqual({ PATH: "/nur-test", OFFEN: "a", DSH_PERMISSION_MODE: "read-only" });
    expect(seen[1]).toEqual({ PATH: "/nur-test", OFFEN: "b", AUS_DATEI: "datei-wert" });
    expect(env).toEqual({ PATH: "/nur-test", OFFEN: "a" });
  });

  it("projectContext liest über das übergebene I/O", async () => {
    const one = recording();
    const two = recording();
    await projectContext("/projekt-a", [], one.io).catch(() => undefined);
    expect(one.files.some((p) => p.startsWith("/projekt-a"))).toBe(true);
    expect(two.files).toEqual([]);
  });
});
