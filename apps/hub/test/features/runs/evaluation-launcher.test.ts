import { describe, expect, it } from "vitest";
import { defaultRunsIo } from "../../../src/features/runs/index.ts";
import { EvaluationLauncher } from "../../../src/features/runs/presentation/evaluation-launcher.ts";

/** EPIC-P112 T112.124: der Launcher liest über das I/O seiner Instanz, nicht über einen Modulzustand. */
describe("EvaluationLauncher (T112.124)", () => {
  const missing = Object.assign(new Error("fehlt"), { code: "ENOENT" });
  const counted = () => {
    const dirs: string[] = [];
    const io = {
      ...defaultRunsIo(),
      readFileUtf8: async () => { throw missing; },
      readdir: async (path: string) => { dirs.push(path); throw missing; },
    };
    return { dirs, io };
  };

  it("zwei Instanzen lesen jeweils ihr eigenes Verzeichnis über ihr eigenes I/O", async () => {
    const one = counted();
    const two = counted();
    const a = new EvaluationLauncher("/daten/eins", one.io);
    const b = new EvaluationLauncher("/daten/zwei", two.io);
    expect(await a.list()).toEqual({ presets: [], runs: [] });
    expect(one.dirs).toEqual(["/daten/eins/evaluation"]);
    expect(two.dirs).toEqual([]);
    expect(await b.list()).toEqual({ presets: [], runs: [] });
    expect(two.dirs).toEqual(["/daten/zwei/evaluation"]);
    expect(one.dirs).toHaveLength(1);
  });
});
