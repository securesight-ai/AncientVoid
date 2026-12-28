import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { EmittedEvent } from "@ancientvoid/contracts";
import { ActionRunner } from "../../../src/features/code/index.ts";

/** EPIC-P126 (ADR-0168): getippte Befehle am ActionRunner — eigene Datei, weil `code.test.ts` eingefroren ist (check:core-migration, Regel 6). */
describe("getippte Befehle (EPIC-P126)", () => {
  let root: string;

  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), "ancientvoid-shell-"));
    execFileSync("git", ["init", "-q", "-b", "main"], { cwd: root });
  });
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  it("läuft mit sh -lc im Arbeitsordner, stdin ist zu, das Zeitlimit endet die ganze Gruppe", async () => {
    const events: EmittedEvent[] = [];
    const runner = new ActionRunner({ record: async (_s, e) => void events.push(...e), shellTimeoutMs: 300 });
    const command = 'echo angekommen > datei.txt; read zeile; echo "gelesen=[$zeile]"';
    const ok = await runner.startShell("s3", root, command, "handy");
    await waitFor(() => runner.get("s3", ok.id)?.status !== "running");
    expect(runner.get("s3", ok.id)).toMatchObject({ status: "succeeded", exitCode: 0, actionId: "shell", actor: "handy" });
    // stdin ist zu: `read` findet das Ende sofort, das Programm wartet nicht.
    expect(runner.get("s3", ok.id)!.output).toContain("gelesen=[]");
    expect(existsSync(join(root, "datei.txt"))).toBe(true);
    // Der Befehl steht wörtlich im Ereignis — nie gedeutet, nie ergänzt.
    expect(events[0]).toMatchObject({ type: "tool_use", summary: `! ${command}`, payload: { id: ok.id, name: "shell", kind: "shell.run", input: { command, actor: "handy" } } });
    expect(events.at(-1)).toMatchObject({ type: "tool_result", payload: { toolUseId: ok.id, name: "shell", kind: "shell.result", isError: false, status: "succeeded" } });

    const slow = await runner.startShell("s3", root, "sleep 30 & sleep 30", "handy");
    await waitFor(() => runner.get("s3", slow.id)?.status !== "running");
    expect(runner.get("s3", slow.id)?.status).toBe("timeout");
    expect(events.at(-1)).toMatchObject({ type: "tool_result", payload: { kind: "shell.result", isError: true, status: "timeout" } });
  });

  it("Fehler beim Start stehen im Lauf und im Ereignis, nicht nur auf der Stille", async () => {
    const events: EmittedEvent[] = [];
    const runner = new ActionRunner({ record: async (_s, e) => void events.push(...e) });
    // Der Arbeitsordner fehlt: spawn scheitert (ENOENT), der Lauf endet mit dem Grund.
    const run = await runner.startShell("s4", join(root, "gibt-es-nicht"), "echo hallo", "handy");
    await waitFor(() => runner.get("s4", run.id)?.status !== "running");
    expect(runner.get("s4", run.id)?.status).toBe("failed");
    expect(runner.get("s4", run.id)!.output).toContain("ENOENT");
    expect(events.at(-1)).toMatchObject({ type: "tool_result", payload: { kind: "shell.result", isError: true, status: "failed" } });
  });

  it("ohne Ereignisstrom (Session nicht geöffnet) läuft nichts — auch nicht still im Projektordner", async () => {
    const runner = new ActionRunner({ record: async () => false });
    await expect(runner.startShell("s5", root, "echo nein > still.txt", "handy")).rejects.toThrow("nicht geöffnet");
    expect(runner.list("s5")).toEqual([]);
    expect(existsSync(join(root, "still.txt"))).toBe(false);
  });

  it("stopAll beendet auch, was SIGTERM ignoriert, und lässt danach nichts Neues starten (BUG-0494)", async () => {
    const events: EmittedEvent[] = [];
    const runner = new ActionRunner({ record: async (_s, e) => void events.push(...e) });
    const run = await runner.startShell("s6", root, "trap '' TERM; echo bereit; sleep 30", "handy");
    await waitFor(() => runner.get("s6", run.id)!.output.includes("bereit"));

    await runner.stopAll(200);

    // Nach stopAll steht alles fest: Status, Ereignis — nichts läuft nach.
    expect(runner.get("s6", run.id)?.status).toBe("stopped");
    expect(events.at(-1)).toMatchObject({ type: "tool_result", payload: { toolUseId: run.id, status: "stopped" } });
    await expect(runner.startShell("s6", root, "echo nein > spaet.txt", "handy")).rejects.toThrow("beendet sich");
    expect(existsSync(join(root, "spaet.txt"))).toBe(false);
  });
});

async function waitFor(check: () => boolean): Promise<void> {
  const deadline = Date.now() + 10_000;
  while (!check()) {
    if (Date.now() > deadline) throw new Error("timed out");
    await new Promise((r) => setTimeout(r, 25));
  }
}
