import { describe, it, expect } from "vitest";
import { EmittedEvent } from "@ancientvoid/contracts";
import { makeRecordingContext, waitFor } from "@ancientvoid/adapter-testkit";
import { createAdapter } from "../src/index.ts";
import { loadFixture, fakeClaudeProcess, fakeStreamingClaude, stdinPrompt } from "./adapter.support.ts";

/**
 * `@ancientvoid/adapter-testkit`'s `runContractTests()` cannot exercise this
 * adapter: its internal AdapterContext always throws on `spawnWorker`
 * (testkit/src/index.ts:39) with no override hook, so any adapter that
 * actually spawns a worker — as every real (non-dummy) adapter must — fails
 * the suite's very first `start()` check before its own logic runs at all.
 * Filed as a follow-up (the testkit needs a spawnWorker override option);
 * until then, real adapters build their own lifecycle test directly on
 * `makeRecordingContext({ spawnWorker: ... })`, which IS override-able.
 */






describe("claude adapter — lifecycle against a real captured stream", () => {
  it("identity + capabilities are honest", () => {
    const adapter = createAdapter();
    expect(adapter.id).toBe("claude");
    expect(adapter.version).toMatch(/^\d+\.\d+\.\d+/);
    expect(adapter.capabilities()).toMatchObject({
      reasoning: true,
      tools: true,
      cost: true,
      steer: true,
      usage: true,
      nativeDiscovery: "none",
      nativeResume: "native",
    });
    expect(adapter.capabilities().features).toMatchObject({ followUp: true, interrupt: true, toolGate: "native", questions: true, skills: true, agents: true, modelChoice: "start" });
    // EPIC-P35 T35.3: „Weitermachen“ nach Unterbrechung — der Idle-Pfad
    // (start ohne Prompt, ADR-0040) ist die hub-fähige promptlose Übernahme.
    expect(adapter.capabilities().resume).toMatchObject({ ref: "native", hub: true });
    expect(createAdapter({ permissionPrompts: "off" }).capabilities().features).toMatchObject({ toolGate: "allowlist", questions: false });
    // ADR-0018: the flag the live hub runs with means every tool runs unasked.
    expect(createAdapter({ extraArgs: ["--dangerously-skip-permissions"] }).capabilities().features.toolGate).toBe("bypass");
    expect(createAdapter({ extraArgs: ["--permission-mode", "bypassPermissions"] }).capabilities().features.toolGate).toBe("bypass");
    // BUG-0488: die Einwilligung für „Alles erlauben“ allein umgeht nichts — jede Entscheidung geht weiter über die Brücke.
    expect(createAdapter({ extraArgs: ["--allow-dangerously-skip-permissions"] }).capabilities().features.toolGate).toBe("native");
    // ADR-0014: recover() adopts a surviving turn or resumes natively.
    expect(typeof adapter.recover).toBe("function");
  });

  it("BUG-0488: die Einwilligung für „Alles erlauben“ in extraArgs gilt nicht als Umgehung — die Freigabe-Brücke bleibt eingebunden", async () => {
    const spawned: string[][] = [];
    const ctx = makeRecordingContext({
      permissionBridge: async () => ({ mcpConfigPath: "/bruecke/mcp.json", toolName: "mcp__ancientvoid__permission" }),
      spawnWorker: async (cmd) => {
        spawned.push(cmd);
        return fakeStreamingClaude();
      },
    });
    await createAdapter({ extraArgs: ["--allow-dangerously-skip-permissions"] }).start({ adapter: "claude", project: "/tmp", prompt: "los" }, ctx);
    expect(spawned[0]).toEqual(expect.arrayContaining(["--mcp-config", "/bruecke/mcp.json", "--permission-prompt-tool", "mcp__ancientvoid__permission"]));
  });

  it("headless: ein Zug ohne Menschen in Standardform, ohne die extraArgs der Registrierung (ADR-0140, live 01.12.2026)", () => {
    expect(createAdapter({ command: "/opt/claude", extraArgs: ["--model", "opus"] }).capabilities().headless).toEqual({
      argv: ["/opt/claude", "-p", "--dangerously-skip-permissions", "{prompt}"],
      model: ["--model", "{model}"],
    });
  });

  it("EPIC-P35 T35.7/ADR-0054: modelsCommand schlägt die dokumentierten Aliase; ohne Config bleiben sie", async () => {
    const eingebaut = await createAdapter().models!();
    expect(eingebaut.map((m) => [m.id, m.label])).toEqual([
      ["fable", "Fable"],
      ["opus", "Opus"],
      ["sonnet", "Sonnet"],
      ["haiku", "Haiku"],
      ["claude-fable-5-2", "Fable 5.2"],
      ["claude-opus-5-6", "Opus 5.6"],
      ["claude-opus-5-5", "Opus 5.5"],
      ["claude-sonnet-5-6", "Sonnet 5.6"],
      ["claude-sonnet-5-5", "Sonnet 5.5"],
      ["claude-haiku-5-5", "Haiku 5.5"],
    ]);
    const configured = createAdapter({ modelsCommand: ["printf", "zai/glm-5.3\tGLM 5.3\nclaude-fable"] });
    expect(await configured.models!()).toEqual([
      { id: "zai/glm-5.3", label: "GLM 5.3" },
      { id: "claude-fable" },
    ]);
  });

  it("start() emits schema-valid events from a chunked, split-mid-line stream", async () => {
    const content = loadFixture("tool-use.jsonl");
    const ctx = makeRecordingContext({ spawnWorker: async () => fakeClaudeProcess(content, 37) });
    const adapter = createAdapter();

    const handle = await adapter.start({ adapter: "claude", project: "/tmp", prompt: "run echo" }, ctx);
    expect(handle.sessionId).toBe(ctx.sessionId);

    await waitFor(() => ctx.events.some((e) => e.type === "tool_result"));
    await waitFor(() => ctx.events.some((e) => (e.payload as { kind?: string }).kind === "claude.result"));

    for (const ev of ctx.events) {
      const parsed = EmittedEvent.safeParse(ev);
      expect(parsed.success).toBe(true);
    }
    expect(ctx.events.some((e) => e.type === "tool_use")).toBe(true);
    expect(ctx.events.some((e) => e.type === "assistant")).toBe(true);
  });

  it("BUG-0008: a clean one-shot exit (turn finished normally) stays healthy, never down", async () => {
    // claude -p is one-shot per turn — every successful turn's process
    // exits by design. Found via a real end-to-end claude run: the
    // process exiting cleanly used to unconditionally flip status() to
    // "down", so T1.9's heartbeat marked the session "error" seconds
    // after it had actually finished successfully.
    const ctx = makeRecordingContext({ spawnWorker: async () => fakeClaudeProcess(loadFixture("trivial-text.jsonl")) });
    const adapter = createAdapter();
    const handle = await adapter.start({ adapter: "claude", project: "/tmp", prompt: "x" }, ctx);

    await waitFor(() => ctx.events.some((e) => (e.payload as { kind?: string }).kind === "claude.result"));
    // Give the process's exit callback (fires after the same macrotask
    // queue) a chance to run before asserting nothing changed.
    await new Promise((r) => setTimeout(r, 20));
    expect((await adapter.status(handle)).state).toBe("healthy");
  });

  it("BUG-0008: an abnormal exit (nonzero code) still correctly reports down", async () => {
    const ctx = makeRecordingContext({
      spawnWorker: async () => fakeClaudeProcess(loadFixture("trivial-text.jsonl"), undefined, 1),
    });
    const adapter = createAdapter();
    const handle = await adapter.start({ adapter: "claude", project: "/tmp", prompt: "x" }, ctx);

    let state = "healthy";
    for (let i = 0; i < 100 && state !== "down"; i++) {
      state = (await adapter.status(handle)).state;
      if (state !== "down") await new Promise((r) => setTimeout(r, 10));
    }
    expect(state).toBe("down");
  });

  it("stop() kills the worker and clears live state", async () => {
    let killed = false;
    const ctx = makeRecordingContext({
      spawnWorker: async () => {
        const proc = fakeClaudeProcess("");
        return { ...proc, kill: async () => { killed = true; } };
      },
    });
    const adapter = createAdapter();
    const handle = await adapter.start({ adapter: "claude", project: "/tmp", prompt: "x" }, ctx);
    await adapter.stop(handle, ctx);
    expect(killed).toBe(true);
    expect((await adapter.status(handle)).state).toBe("down");
  });

  it("steer(prompt) nach Exit resumed mit der session_id aus der init-Zeile des Streams", async () => {
    const spawnedCmds: string[][] = [];
    const proc = fakeStreamingClaude();
    const thresholds: (string | undefined)[] = [];
    const ctx = makeRecordingContext({
      spawnWorker: async (cmd, opts) => {
        thresholds.push(opts?.env?.CLAUDE_AUTOCOMPACT_PCT_OVERRIDE);
        spawnedCmds.push(cmd);
        return proc;
      },
    });
    const adapter = createAdapter({ autoCompactAtPercent: 65 });
    const handle = await adapter.start({ adapter: "claude", project: "/tmp", prompt: "first" }, ctx);
    // die session_id aus der system/init-Zeile der Fixture übernehmen
    proc.pushLines(`${JSON.stringify({ type: "system", subtype: "init", cwd: "/tmp", session_id: "d154ee1b-a065-42dc-b523-c5810f077d2d", tools: [] })}\n`);
    proc.exitWith(0);
    await proc.exited();

    const ack = await adapter.steer(handle, { kind: "prompt", text: "follow up" }, ctx);
    expect(ack.ok).toBe(true);
    expect(spawnedCmds).toHaveLength(2);
    expect(thresholds).toEqual(["65", "65"]);
    expect(spawnedCmds[1]).toContain("--resume");
    expect(spawnedCmds[1]).toContain("d154ee1b-a065-42dc-b523-c5810f077d2d");
  });

  it("T1.5-10: args.skill prefixes every prompt with /skill — initial send and steering alike", async () => {
    const proc = fakeStreamingClaude();
    const ctx = makeRecordingContext({
      spawnWorker: async () => proc,
    });
    const adapter = createAdapter();
    const handle = await adapter.start(
      { adapter: "claude", project: "/tmp", prompt: "fix it", args: { skill: "bugfix" } },
      ctx,
    );
    expect(stdinPrompt(proc.writes[0]!).message.content).toBe("/bugfix\n\nfix it");

    await adapter.steer(handle, { kind: "prompt", text: "follow up" }, ctx);
    // Reapplied on the steered turn too — a skill choice is fixed for the
    // whole session, not re-selectable per turn (ADR-0005).
    expect(stdinPrompt(proc.writes[1]!).message.content).toBe("/bugfix\n\nfollow up");
  });

  it("T1.5-10: args.agent appends --agent on the initial spawn only, never on a resume", async () => {
    const spawnedCmds: string[][] = [];
    const proc = fakeStreamingClaude();
    const ctx = makeRecordingContext({
      spawnWorker: async (cmd) => {
        spawnedCmds.push(cmd);
        return proc;
      },
    });
    const adapter = createAdapter();
    const handle = await adapter.start(
      { adapter: "claude", project: "/tmp", prompt: "go", args: { agent: "hub-dev" } },
      ctx,
    );
    expect(spawnedCmds[0]).toContain("--agent");
    expect(spawnedCmds[0]).toContain("hub-dev");
    proc.exitWith(0);
    await proc.exited();

    await adapter.steer(handle, { kind: "prompt", text: "follow up" }, ctx);
    // ADR-0005: whether --agent still does anything on --resume is
    // unverified, so it's deliberately never re-added.
    expect(spawnedCmds[1]).not.toContain("--agent");
  });

});
