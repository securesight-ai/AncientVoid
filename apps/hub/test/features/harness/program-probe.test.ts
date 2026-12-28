import { describe, expect, it } from "vitest";
import { onceEach, probeHarnesses, probePrograms, programOf, HARNESS_CATALOG, type ProbeRunner } from "../../../src/features/harness/application/inventory.ts";

/** Ausgaben, wie sie die Programme am 28.12.2026 auf omarchy geschrieben haben. */
const OUTPUT: Record<string, string> = {
  opencode: "opencode v2.6.6\n",
  dsh: "0.3.0-rc.4\n",
  "cursor-agent": "2026.12.15-99da7c2\n",
  "/opt/hermes/venv/bin/hermes":
    "the dependency environment is built for Python 3.14, but this process runs Python 3.11; keeping this interpreter's own packages\n" +
    "Hermes Agent v1.1.1+426.g9fb552f (2026.9.24) · stable · local 9fb552feaae4\nPython: 3.11.16\n",
};

function recorder(): { runner: ProbeRunner; calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    runner: {
      async run(command) {
        calls.push(command);
        const output = OUTPUT[command];
        return output === undefined ? { code: 127, output: "", missing: true } : { code: 0, output };
      },
    },
  };
}

describe("programOf: das Programm, das eine Registrierung startet (T128.7)", () => {
  it("ordnet ACP-Registrierungen über ihr Preset dem Katalog zu", () => {
    expect(programOf({ id: "zweites-konto", adapterId: "acp", config: { preset: "opencode" } })).toEqual({ adapterId: "zweites-konto", harness: "opencode", command: "opencode" });
    expect(programOf({ id: "deepseek", adapterId: "acp", config: { preset: "dsh" } })).toEqual({ adapterId: "deepseek", harness: "deepseek", command: "dsh" });
  });

  it("nimmt einen eigenen Pfad aus der Konfiguration vor dem Katalog", () => {
    expect(programOf({ id: "hermes", adapterId: "hermes", config: { command: "/opt/hermes/venv/bin/hermes" } })).toEqual({ adapterId: "hermes", harness: "hermes", command: "/opt/hermes/venv/bin/hermes" });
    // ACP: eine ganze Befehlszeile, geprüft wird das Programm vorn.
    expect(programOf({ id: "eigen", adapterId: "acp", config: { command: "/usr/local/bin/opencode acp" } })).toEqual({ adapterId: "eigen", harness: "opencode", command: "/usr/local/bin/opencode" });
  });

  it("cursor prüft cursor-agent, nicht die IDE; Leser ohne Programm haben keins", () => {
    expect(programOf({ id: "cursor", adapterId: "cursor" }).command).toBe("cursor-agent");
    expect(programOf({ id: "cursor-clip", adapterId: "cursor-clip" })).toEqual({ adapterId: "cursor-clip", harness: null, command: null });
  });
});

describe("probePrograms", () => {
  it("liest die Version des gestarteten Programms, auch hinter einer Warnzeile", async () => {
    const { runner } = recorder();
    const programs = await probePrograms(
      [
        { id: "hermes", adapterId: "hermes", config: { command: "/opt/hermes/venv/bin/hermes" } },
        { id: "zweites-konto", adapterId: "acp", config: { preset: "opencode" } },
        { id: "cursor", adapterId: "cursor" },
        { id: "cursor-clip", adapterId: "cursor-clip" },
        { id: "claude", adapterId: "claude" },
      ],
      runner,
    );
    const by = Object.fromEntries(programs.map((p) => [p.adapterId, p]));
    // Ohne die Versionszeile stand hier „3.14“ — die Python-Version aus der Warnung.
    expect(by.hermes).toMatchObject({ version: "1.1.1+426.g9fb552f", note: "Probe: 1.1.1+426.g9fb552f." });
    expect(by["zweites-konto"]).toMatchObject({ harness: "opencode", version: "2.6.6" });
    expect(by.cursor).toMatchObject({ version: "2026.12.15-99da7c2" });
    expect(by["cursor-clip"]).toMatchObject({ command: null, version: null });
    expect(by.claude).toMatchObject({ version: null, note: "Probe: binary missing." });
  });

  it("fragt jede Befehlszeile je Abfrage nur einmal", async () => {
    const { runner, calls } = recorder();
    const once = onceEach(runner);
    await Promise.all([
      probeHarnesses(HARNESS_CATALOG, once),
      probePrograms([{ id: "opencode", adapterId: "acp", config: { preset: "opencode" } }, { id: "zweites-konto", adapterId: "acp", config: { preset: "opencode" } }], once),
    ]);
    expect(calls.filter((c) => c === "opencode")).toHaveLength(1);
  });
});
