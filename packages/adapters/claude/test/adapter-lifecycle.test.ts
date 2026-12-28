import { describe, it, expect } from "vitest";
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

describe("claude adapter — Lauf, Fehler, Anhänge", () => {

  it("T1.6-6 / ADR-0033: the session's model rides on the first spawn and on every resumed turn", async () => {
    const spawnedCmds: string[][] = [];
    const proc = fakeStreamingClaude();
    const ctx = makeRecordingContext({
      spawnWorker: async (cmd) => {
        spawnedCmds.push(cmd);
        return proc;
      },
    });
    const adapter = createAdapter();
    const handle = await adapter.start({ adapter: "claude", project: "/tmp", prompt: "go", model: "opus" }, ctx);
    expect(spawnedCmds[0]).toContain("--model");
    expect(spawnedCmds[0]).toContain("opus");
    proc.exitWith(0);
    await proc.exited();

    await adapter.steer(handle, { kind: "prompt", text: "follow up" }, ctx);
    // Verified live against claude 2.1.288: --model is honoured on --resume.
    // Dropping it let a resumed turn fall back to the CLI default.
    expect(spawnedCmds[1]).toContain("--model");
    expect(spawnedCmds[1]).toContain("opus");
  });

  describe("ADR-0033 permission mode and model switching", () => {
    const modeOf = (cmd: string[] | undefined) => cmd?.[cmd.indexOf("--permission-mode") + 1];
    const harness = () => {
      const spawned: string[][] = [];
      const proc = fakeStreamingClaude();
      const ctx = makeRecordingContext({
        spawnWorker: async (cmd) => {
          spawned.push(cmd);
          return proc;
        },
      });
      return { spawned, ctx, proc };
    };

    it("declares its modes and model switching in the features", () => {
      const features = createAdapter().capabilities().features;
      expect(features.permissionModes).toEqual(["auto", "manual", "plan", "acceptEdits", "dontAsk", "bypassPermissions"]);
      expect(features.modelSwitch).toBe(true);
    });

    it("starts in the requested mode and keeps it on every later turn", async () => {
      const { spawned, ctx, proc } = harness();
      const adapter = createAdapter();
      const handle = await adapter.start({ adapter: "claude", project: "/tmp", prompt: "go", args: { permissionMode: "plan" } }, ctx);
      proc.exitWith(0);
      await proc.exited();
      await adapter.steer(handle, { kind: "prompt", text: "weiter" }, ctx);
      expect(modeOf(spawned[0])).toBe("plan");
      expect(modeOf(spawned[1])).toBe("plan");
    });

    it("configure changes mode and model from the next turn on", async () => {
      const { spawned, ctx, proc } = harness();
      const adapter = createAdapter();
      const handle = await adapter.start({ adapter: "claude", project: "/tmp", prompt: "go", model: "haiku", args: { permissionMode: "manual" } }, ctx);
      proc.exitWith(0);
      await proc.exited();
      expect((await adapter.steer(handle, { kind: "configure", permissionMode: "auto", model: "sonnet" }, ctx)).ok).toBe(true);
      await adapter.steer(handle, { kind: "prompt", text: "weiter" }, ctx);
      expect(modeOf(spawned[1])).toBe("auto");
      expect(spawned[1]![spawned[1]!.indexOf("--model") + 1]).toBe("sonnet");
    });


    it("waits for the running CLI to acknowledge a model change", async () => {
      const { ctx, proc, spawned } = harness();
      const adapter = createAdapter();
      const handle = await adapter.start({ adapter: "claude", project: "/tmp", prompt: "go", model: "haiku" }, ctx);
      const configure = adapter.steer(handle, { kind: "configure", model: "sonnet" }, ctx);
      const request = JSON.parse(proc.writes[1] ?? "null");
      expect(request).toMatchObject({ type: "control_request", request: { subtype: "set_model", model: "sonnet" } });
      proc.pushLines(JSON.stringify({ type: "control_response", response: {
        subtype: "success", request_id: request.request_id, response: { model: "claude-sonnet-5" },
      } }) + "\n");
      expect(await configure).toEqual({ ok: true });
      expect(spawned).toHaveLength(1);
    });

    it("refuses an unknown mode instead of ignoring it", async () => {
      const { ctx } = harness();
      const adapter = createAdapter();
      const handle = await adapter.start({ adapter: "claude", project: "/tmp", prompt: "go" }, ctx);
      const ack = await adapter.steer(handle, { kind: "configure", permissionMode: "yolo" }, ctx);
      expect(ack.ok).toBe(false);
      expect(ack.detail).toContain("yolo");
    });

    it("the session's mode replaces a --permission-mode an operator put in extraArgs", async () => {
      const { spawned, ctx } = harness();
      const adapter = createAdapter({ extraArgs: ["--permission-mode", "manual", "--verbose-extra"] });
      await adapter.start({ adapter: "claude", project: "/tmp", prompt: "go", args: { permissionMode: "auto" } }, ctx);
      const cmd = spawned[0]!;
      expect(cmd.filter((a) => a === "--permission-mode")).toHaveLength(1);
      expect(modeOf(cmd)).toBe("auto");
      expect(cmd).toContain("--verbose-extra");
    });

    it("without any mode it adds no flag (adapter-wide fallback optional)", async () => {
      const { spawned, ctx } = harness();
      await createAdapter().start({ adapter: "claude", project: "/tmp", prompt: "go" }, ctx);
      expect(spawned[0]).not.toContain("--permission-mode");
      const { spawned: s2, ctx: c2 } = harness();
      await createAdapter({ permissionMode: "acceptEdits" }).start({ adapter: "claude", project: "/tmp", prompt: "go" }, c2);
      expect(modeOf(s2[0])).toBe("acceptEdits");
    });
  });

  it("steer(resume) is an honest no, not a fake success", async () => {
    const ctx = makeRecordingContext({ spawnWorker: async () => fakeClaudeProcess("") });
    const adapter = createAdapter();
    const handle = await adapter.start({ adapter: "claude", project: "/tmp" }, ctx);
    const ack = await adapter.steer(handle, { kind: "resume" }, ctx);
    expect(ack.ok).toBe(false);
  });

  it("a malformed JSON line becomes a visible system event, not a crash", async () => {
    const content = '{"type":"system","subtype":"init","cwd":"/tmp","session_id":"x"}\n{not json\n';
    const ctx = makeRecordingContext({ spawnWorker: async () => fakeClaudeProcess(content) });
    const adapter = createAdapter();
    await adapter.start({ adapter: "claude", project: "/tmp", prompt: "x" }, ctx);
    await waitFor(() => ctx.events.some((e) => e.summary.includes("non-JSON stdout line")));
  });

  it("e2e-Fund 2026-11-20: promptloser Start spawnt NICHTS — die Session bleibt idle, der erste steer spawnt", async () => {
    const spawned: string[][] = [];
    const ctx = makeRecordingContext({
      spawnWorker: async (cmd) => {
        spawned.push(cmd);
        return fakeStreamingClaude();
      },
    });
    const adapter = createAdapter();
    const handle = await adapter.start({ adapter: "claude", project: "/tmp" }, ctx);
    expect(spawned).toHaveLength(0);
    expect((await adapter.status(handle)).state).toBe("healthy");
    await adapter.steer(handle, { kind: "prompt", text: "los" }, ctx);
    expect(spawned).toHaveLength(1);
    expect(spawned[0]).not.toContain("--resume");
  });

  it("BUG-0040: Klartext-Fehler 'Error: No deferred tool marker…' wird als lesbarer Resume-Hinweis gemeldet", async () => {
    const content = "Error: No deferred tool marker found in the resumed session\n";
    const ctx = makeRecordingContext({ spawnWorker: async () => fakeClaudeProcess(content) });
    const adapter = createAdapter();
    await adapter.start({ adapter: "claude", project: "/tmp", prompt: "x" }, ctx);
    await waitFor(() => ctx.events.some((e) => (e.payload as { kind?: string }).kind === "claude.cli_error"));
    const ev = ctx.events.find((e) => (e.payload as { kind?: string }).kind === "claude.cli_error")!;
    expect((ev.payload as { resumeStale?: boolean }).resumeStale).toBe(true);
    expect(ev.summary).toContain("Resume fehlgeschlagen");
    expect(ctx.events.some((e) => e.summary.includes("non-JSON stdout line"))).toBe(false);
  });

  it("BUG-0040: anderer 'Error:'-Klartext wird mit Text gemeldet, resumeStale ist false", async () => {
    const ctx = makeRecordingContext({ spawnWorker: async () => fakeClaudeProcess("Error: boom\n") });
    const adapter = createAdapter();
    await adapter.start({ adapter: "claude", project: "/tmp", prompt: "x" }, ctx);
    await waitFor(() => ctx.events.some((e) => (e.payload as { kind?: string }).kind === "claude.cli_error"));
    const ev = ctx.events.find((e) => (e.payload as { kind?: string }).kind === "claude.cli_error")!;
    expect(ev.summary).toBe("claude: CLI-Fehler — Error: boom");
    expect((ev.payload as { resumeStale?: boolean }).resumeStale).toBe(false);
  });

  it("ADR-0014: recover() without a surviving worker resumes the recorded session on the next prompt", async () => {
    const adapter = createAdapter();
    expect(await adapter.recover!("s1", 0, makeRecordingContext({ adoptWorker: async () => null, nativeSessionId: null }))).toBeNull();
    const spawned: string[][] = [];
    const ctx = makeRecordingContext({
      adoptWorker: async () => null,
      nativeSessionId: "native-1",
      spawnWorker: async (cmd) => {
        spawned.push(cmd);
        return fakeClaudeProcess("");
      },
    });
    const handle = await adapter.recover!("s1", 0, ctx);
    expect(handle).toEqual({ sessionId: "s1" });
    expect((await adapter.steer(handle!, { kind: "prompt", text: "weiter" }, ctx)).ok).toBe(true);
    expect(spawned[0]).toEqual(expect.arrayContaining(["--resume", "native-1"]));
  });

  describe("BUG-0414: recover() und das Modell der Session (ADR-0061)", () => {
    const NATIVE = "d154ee1b-0000-4000-8000-000000000001";
    const modelOf = (cmd: string[]) => cmd[cmd.indexOf("--model") + 1];

    /** Hub-Neustart ohne übernommenen Prozess: der nächste Prompt spawnt `--resume` neu. */
    const nextSpawn = async (model: string | null | undefined): Promise<string[]> => {
      const spawned: string[][] = [];
      const ctx = makeRecordingContext({
        adoptWorker: async () => null,
        nativeSessionId: NATIVE,
        ...(model === undefined ? {} : { model }),
        spawnWorker: async (cmd) => {
          spawned.push(cmd);
          return fakeStreamingClaude();
        },
      });
      const adapter = createAdapter();
      const handle = await adapter.recover!("s1", 0, ctx);
      expect(handle).toEqual({ sessionId: "s1" });
      expect((await adapter.steer(handle!, { kind: "prompt", text: "weiter" }, ctx)).ok).toBe(true);
      expect(spawned).toHaveLength(1);
      expect(spawned[0]).toEqual(expect.arrayContaining(["--resume", NATIVE]));
      return spawned[0]!;
    };

    it("recover trägt das gewählte Modell in den nächsten Neustart", async () => {
      const cmd = await nextSpawn("opus");
      expect(cmd).toContain("--model");
      expect(modelOf(cmd)).toBe("opus");
    });

    it("ohne gewähltes Modell (ctx.model null) läuft der Neustart wie bisher ohne --model", async () => {
      expect(await nextSpawn(null)).not.toContain("--model");
    });

    it("ohne Modell im Kontext läuft der Neustart wie bisher ohne --model", async () => {
      expect(await nextSpawn(undefined)).not.toContain("--model");
    });

    it("ein übernommener Prozess, der später endet, startet ebenfalls mit dem Modell neu", async () => {
      const adopted = fakeStreamingClaude();
      const spawned: string[][] = [];
      const ctx = makeRecordingContext({
        adoptWorker: async () => adopted,
        nativeSessionId: NATIVE,
        model: "opus",
        spawnWorker: async (cmd) => {
          spawned.push(cmd);
          return fakeStreamingClaude();
        },
      });
      const adapter = createAdapter();
      const handle = await adapter.recover!("s1", 0, ctx);
      expect(handle).toEqual({ sessionId: "s1", pid: 4242 });
      await adapter.steer(handle!, { kind: "prompt", text: "im laufenden Prozess" }, ctx);
      expect(spawned).toHaveLength(0);
      adopted.exitWith(0);
      await adopted.exited();
      await adapter.steer(handle!, { kind: "prompt", text: "nach dem Prozessende" }, ctx);
      expect(spawned).toHaveLength(1);
      expect(spawned[0]).toEqual(expect.arrayContaining(["--resume", NATIVE]));
      expect(modelOf(spawned[0]!)).toBe("opus");
    });
  });

  it("ADR-0174: jeder Prozess bekommt die Aufgaben-Werkzeuge — abschaltbar", async () => {
    const switches = async (config: Record<string, unknown>) => {
      const seen: (string | undefined)[] = [];
      const procs = [fakeStreamingClaude(), fakeStreamingClaude()];
      const ctx = makeRecordingContext({ spawnWorker: async (_cmd, opts) => procs[seen.push(opts?.env?.CLAUDE_CODE_ENABLE_TODO_TOOLS) - 1]! });
      const adapter = createAdapter(config);
      const handle = await adapter.start({ adapter: "claude", project: "/tmp", prompt: "hallo" }, ctx);
      procs[0]!.exitWith(0);
      await procs[0]!.exited();
      await adapter.steer(handle, { kind: "prompt", text: "weiter" }, ctx);
      return seen;
    };
    expect(await switches({})).toEqual(["1", "1"]);
    expect(await switches({ planTools: false })).toEqual([undefined, undefined]);
  });

  it("ADR-0018 §3: asks the hub through the permission bridge, with a long MCP tool timeout", async () => {
    const calls: { cmd: string[]; env?: Record<string, string> }[] = [];
    const procs = [fakeStreamingClaude(), fakeStreamingClaude()];
    const ctx = makeRecordingContext({
      spawnWorker: async (cmd, opts) => {
        calls.push({ cmd, ...(opts?.env ? { env: opts.env } : {}) });
        return procs[calls.length - 1]!;
      },
      permissionBridge: async () => ({ mcpConfigPath: "/data/bridges/s.mcp.json", toolName: "mcp__ancientvoid__permission" }),
    });
    const adapter = createAdapter();
    const handle = await adapter.start({ adapter: "claude", project: "/tmp", prompt: "hallo" }, ctx);
    // ADR-0098: der Respawn nach Exit trägt die Brücke genauso wie der erste Prozess.
    procs[0]!.exitWith(0);
    await procs[0]!.exited();
    await adapter.steer(handle, { kind: "prompt", text: "weiter" }, ctx);
    for (const call of calls) {
      expect(call.cmd.join(" ")).toContain("--mcp-config /data/bridges/s.mcp.json --permission-prompt-tool mcp__ancientvoid__permission");
      expect(call.env?.MCP_TOOL_TIMEOUT).toBe("3600000");
    }
    expect(calls).toHaveLength(2);

    const bypass = createAdapter({ extraArgs: ["--dangerously-skip-permissions"] });
    calls.length = 0;
    await bypass.start({ adapter: "claude", project: "/tmp", prompt: "hallo" }, ctx);
    expect(calls[0]!.cmd).not.toContain("--permission-prompt-tool");
  });

  it("says so in the tail when the hub offers no bridge", async () => {
    const ctx = makeRecordingContext({ spawnWorker: async () => fakeClaudeProcess(loadFixture("trivial-text.jsonl")) });
    await createAdapter().start({ adapter: "claude", project: "/tmp", prompt: "hallo" }, ctx);
    expect(ctx.events.some((e) => (e.payload as { kind?: string }).kind === "claude.no_permission_bridge")).toBe(true);
  });

  it("T87.3: maki control_request answers with behavior directly in response", async () => {
    const asked: { toolName: string; input: Record<string, unknown> }[] = [];
    const proc = fakeStreamingClaude();
    const ctx = makeRecordingContext({
      spawnWorker: async (cmd) => {
        expect(cmd).not.toContain("--permission-prompt-tool");
        return proc;
      },
      requestToolPermission: async (req) => {
        asked.push({ toolName: req.toolName, input: req.input });
        return { behavior: "allow", updatedInput: req.input };
      },
    });
    await createAdapter({ command: "maki" }).start({ adapter: "claude", project: "/tmp", prompt: "go" }, ctx);
    proc.pushLines(`${JSON.stringify({
      type: "control_request",
      request_id: "req-1",
      request: { subtype: "can_use_tool", tool_name: "Bash", input: { command: "ls" } },
    })}\n`);
    await waitFor(() => proc.writes.some((line) => line.includes("control_response")));
    const reply = JSON.parse(proc.writes.find((line) => line.includes("control_response"))!);
    expect(reply).toEqual({ type: "control_response", response: { request_id: "req-1", behavior: "allow" } });
    expect(reply.response.response).toBeUndefined();
    expect(asked).toEqual([{ toolName: "Bash", input: { command: "ls" } }]);
  });

  it("T7.10: images and PDFs by path with --add-dir, other files as text", async () => {
    const calls: string[][] = [];
    const proc = fakeStreamingClaude();
    const ctx = makeRecordingContext({ spawnWorker: async (cmd) => { calls.push(cmd); return proc; } });
    await createAdapter({ permissionPrompts: "off" }).start({
      adapter: "claude",
      project: "/tmp",
      prompt: "Bitte ansehen",
      attachments: [
        { id: "a".repeat(64), name: "scan.pdf", mimeType: "application/pdf", kind: "pdf", bytes: 2048, path: "/data/att/aaa", text: "egal", method: "pdftotext" },
        { id: "b".repeat(64), name: "tabelle.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", kind: "office", bytes: 4096, path: "/data/att/bbb", text: "Artikel;Preis", method: "office" },
      ],
    }, ctx);
    const cmd = calls[0]!;
    const prompt = stdinPrompt(proc.writes[0]!).message.content;
    expect(prompt).toContain("scan.pdf");
    expect(prompt).toContain("Datei: /data/att/aaa]\n(als Datei übergeben)");
    expect(prompt).toContain("Artikel;Preis");
    expect(cmd.join(" ")).toContain("--add-dir /data/att");
  });
});
