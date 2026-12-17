import { describe, expect, it } from "vitest";
import type { EmittedEvent, SessionSpec } from "@ancientvoid/contracts";
import { IsolatedReviewEvent, classifyArgv } from "@ancientvoid/contracts";
import { makeRecordingContext, waitFor, type RecordingContext } from "@ancientvoid/adapter-testkit";
import { createAdapter } from "../src/index.ts";
import { RESULT_LINE, fakeStreamingClaude, stdinPrompt } from "./adapter.support.ts";

/**
 * EPIC-P117 T117.10 — das isolierte Review im Claude-Adapter (ADR-0155 §3 „Isolation“). Die Form ist
 * am Live-CLI gemessen (Claude Code 2.1.351, 17.12.2026): `claude -p <prompt> --output-format
 * stream-json --verbose --tools "" --setting-sources "" --strict-mcp-config --permission-mode dontAsk
 * --disable-slash-commands --no-session-persistence` — der Prompt als Argument, der Prozess endet mit
 * dem Zug. Hier am Prozess-Stub: was der Adapter startet, und dass die Bestätigung aus der Init-Zeile
 * des Laufs kommt — nicht aus dem Argv, das er selbst gebaut hat.
 */
const ID = "9f0c3d2e-6b1a-4c7e-8f0d-1a2b3c4d5e6f";
const PROMPT = "Zweite Meinung: ist diese Antwort richtig?";
const SPEC: SessionSpec = { adapter: "claude", project: "/leer", prompt: PROMPT, args: { secondOpinion: { requestId: ID, sourceSessionId: "quelle" } } };
const GEMESSEN = ["-p", PROMPT, "--output-format", "stream-json", "--verbose", "--include-partial-messages", "--tools", "", "--setting-sources", "", "--strict-mcp-config", "--permission-mode", "dontAsk", "--disable-slash-commands", "--no-session-persistence"];
const INIT = { type: "system", subtype: "init", session_id: "d154ee1b-a065-42dc-b523-c5810f077d2d", cwd: "/leer", tools: [] as unknown[], mcp_servers: [] as unknown[], model: "claude-sonnet-5-5", permissionMode: "dontAsk", claude_code_version: "2.1.351", plugins: [{ name: "cc-plugin-agents-md", path: "builtin", source: "cc-plugin-agents-md@builtin" }] };

/** Startet den Stub und hält fest, was der Adapter ihm übergibt. */
function gestartet(config?: Record<string, unknown>) {
  const proc = fakeStreamingClaude();
  const options: unknown[] = [];
  const spawned: string[][] = [];
  const ctx = makeRecordingContext({
    permissionBridge: async () => ({ mcpConfigPath: "/bruecke/mcp.json", toolName: "av" }),
    spawnWorker: async (cmd, opts) => {
      spawned.push(cmd);
      options.push(opts);
      return proc;
    },
  });
  return { proc, options, spawned, ctx, adapter: createAdapter(config) };
}

function bestaetigungen(ctx: RecordingContext): Array<Record<string, unknown>> {
  return ctx.events.filter((event) => event.payload.kind === "claude.isolated_review").map((event) => event.payload);
}

const zeile = (value: Record<string, unknown>) => `${JSON.stringify(value)}\n`;

describe("Isoliertes Review im Claude-Adapter (ADR-0155 §3, EPIC-P117 T117.10)", () => {
  it("capabilities: meldet isolatedReview — auch wenn die Registrierung sonst Werkzeuge freigibt", () => {
    expect(createAdapter().capabilities().features.isolatedReview).toBe(true);
    expect(createAdapter({ extraArgs: ["--dangerously-skip-permissions"], permissionPrompts: "off" }).capabilities().features.isolatedReview).toBe(true);
  });

  it("start mit args.secondOpinion: genau die gemessene Form, einmalig — ohne Freigabe-Brücke, ohne --add-dir, ohne extraArgs, nichts auf stdin", async () => {
    const { proc, options, spawned, ctx, adapter } = gestartet({ extraArgs: ["--dangerously-skip-permissions", "--add-dir", "/quelle"] });
    const handle = await adapter.start(SPEC, ctx);
    expect(spawned[0]).toEqual(["claude", ...GEMESSEN]);
    expect(options[0]).toEqual({ stdin: "pipe" });
    expect(proc.writes).toEqual([]);
    expect(handle.sessionId).toBe("test-session");
    // Vor der Init-Zeile gibt es nichts zu bestätigen.
    expect(bestaetigungen(ctx)).toEqual([]);
    proc.pushLines(zeile(INIT));
    await waitFor(() => bestaetigungen(ctx).length === 1);
    expect(bestaetigungen(ctx)).toEqual([{ kind: "claude.isolated_review", requestId: ID, confirmed: true }]);
    expect(IsolatedReviewEvent.parse(bestaetigungen(ctx)[0])).toEqual({ kind: "claude.isolated_review", requestId: ID, confirmed: true });
    // Die native ID eines nicht fortsetzbaren Laufs wird nicht als Fortsetzung bekannt gegeben.
    expect(ctx.events.some((event) => event.payload.kind === "claude.native_session")).toBe(false);
  });

  it("ohne Modell bleibt --model weg; mit Modell steht es vor den gemessenen Schaltern", async () => {
    const ohne = gestartet({ ...SPEC, args: SPEC.args });
    await ohne.adapter.start({ ...SPEC, args: SPEC.args }, ohne.ctx);
    expect(ohne.spawned[0]).not.toContain("--model");
    const mit = gestartet({ ...SPEC, model: "opus", args: SPEC.args });
    await mit.adapter.start({ ...SPEC, model: "opus", args: SPEC.args }, mit.ctx);
    const cmd = mit.spawned[0]!;
    expect(cmd.slice(cmd.indexOf("--model"), cmd.indexOf("--model") + 2)).toEqual(["--model", "opus"]);
    expect(cmd.slice(cmd.indexOf("--tools"))).toEqual(GEMESSEN.slice(GEMESSEN.indexOf("--tools")));
  });

  it.each([
    { name: "Werkzeuge", init: { ...INIT, tools: ["Read", "Write"] }, vorher: [], erwartet: { confirmed: false, reason: "tools_present", tools: 2 } },
    { name: "MCP-Server", init: { ...INIT, mcp_servers: [{ name: "koeder" }] }, vorher: [], erwartet: { confirmed: false, reason: "mcp_present", mcpServers: 1 } },
    { name: "ein Hook vor der Init-Zeile", init: INIT, vorher: [{ type: "system", subtype: "hook_started", hook_name: "SessionStart" }], erwartet: { confirmed: false, reason: "hook_ran" } },
    { name: "ein Plugin von der Platte", init: { ...INIT, plugins: [...INIT.plugins, { name: "x", path: "/plugins/x" }] }, vorher: [], erwartet: { confirmed: false, reason: "plugin_installed" } },
    { name: "kein dontAsk", init: { ...INIT, permissionMode: "default" }, vorher: [], erwartet: { confirmed: false, reason: "permission_mode" } },
    { name: "eine Init-Zeile ohne Werkzeugliste", init: { ...INIT, tools: undefined }, vorher: [], erwartet: { confirmed: false, reason: "tools_present" } },
    { name: "eine Init-Zeile ohne Pluginliste", init: { ...INIT, plugins: undefined }, vorher: [], erwartet: { confirmed: false, reason: "plugin_installed" } },
  ])("ohne Bestätigung in der Init-Zeile ($name): verneint, mit Grund", async ({ init, vorher, erwartet }) => {
    const { proc, ctx, adapter } = gestartet();
    await adapter.start(SPEC, ctx);
    proc.pushLines(vorher.map(zeile).join("") + zeile(init));
    await waitFor(() => bestaetigungen(ctx).length === 1);
    expect(bestaetigungen(ctx)).toEqual([{ kind: "claude.isolated_review", requestId: ID, ...erwartet }]);
    expect(IsolatedReviewEvent.safeParse(bestaetigungen(ctx)[0]).success).toBe(true);
  });

  it("ein Hook nach der Bestätigung widerruft sie", async () => {
    const { proc, ctx, adapter } = gestartet();
    await adapter.start(SPEC, ctx);
    proc.pushLines(zeile(INIT));
    await waitFor(() => bestaetigungen(ctx).length === 1);
    proc.pushLines(zeile({ type: "system", subtype: "hook_started", hook_name: "Stop", hook_event: "Stop" }));
    await waitFor(() => bestaetigungen(ctx).length === 2);
    expect(bestaetigungen(ctx).map((event) => [event.confirmed, event.reason])).toEqual([[true, undefined], [false, "hook_ran"]]);
  });

  it("das Zugende meldet der Lauf selbst — der Prozess endet mit dem Zug, ohne Fehlerereignis", async () => {
    const { proc, ctx, adapter } = gestartet();
    const handle = await adapter.start(SPEC, ctx);
    const zuege: string[] = [];
    (ctx as { turn?: (state: "working" | "idle") => void }).turn = (state) => zuege.push(state);
    proc.pushLines(zeile(INIT) + zeile({ type: "assistant", message: { id: "m1", role: "assistant", content: [{ type: "text", text: "Zweitmeinung" }] }, session_id: INIT.session_id }) + RESULT_LINE);
    await waitFor(() => zuege.includes("idle"));
    expect(zuege).toEqual(["idle"]);
    proc.exitWith(0);
    await proc.exited();
    expect(ctx.events.filter((event) => event.type === "error")).toEqual([]);
    expect((await adapter.status(handle)).state).toBe("healthy");
  });

  it("nach dem Auftrag nimmt die Session nichts mehr an: Prompt, Resume und configure abgelehnt, Stopp frei", async () => {
    const { proc, spawned, ctx, adapter } = gestartet();
    const handle = await adapter.start(SPEC, ctx);
    for (const input of [{ kind: "prompt" as const, text: "Noch einmal" }, { kind: "resume" as const }, { kind: "configure" as const, permissionMode: "bypassPermissions" }]) {
      const ack = await adapter.steer(handle, input, ctx);
      expect(ack.ok, input.kind).toBe(false);
      expect(ack.detail, input.kind).toMatch(/isolierte Zweitmeinung/);
    }
    expect(proc.writes).toEqual([]);
    expect(spawned).toHaveLength(1);
    expect((await adapter.steer(handle, { kind: "stop" }, ctx)).ok).toBe(true);
  });

  it("ein verstümmeltes args.secondOpinion startet nichts", async () => {
    for (const kaputt of [{ requestId: "x" }, { requestId: ID }, { requestId: ID, sourceSessionId: "q", workdir: "/quelle" }, "zweitmeinung"]) {
      const { spawned, ctx, adapter } = gestartet();
      await expect(adapter.start({ ...SPEC, args: { secondOpinion: kaputt } }, ctx), JSON.stringify(kaputt)).rejects.toThrow();
      expect(spawned).toEqual([]);
    }
  });

  it("mit Modellwahl am Start: das Modell der Session, nicht das der Registrierung", async () => {
    const { spawned, ctx, adapter } = gestartet({ extraArgs: ["--model", "haiku"] });
    await adapter.start({ ...SPEC, model: "opus" }, ctx);
    expect(spawned[0]).toContain("opus");
    expect(spawned[0]).not.toContain("haiku");
  });

  it("eine .cmd-CLI würde den Prompt in eine Shell-Zeile setzen — dort ist die Form nicht belegt, der Start wird abgelehnt", async () => {
    // `classifyArgv` ist rein; nur die Plattform-Zuordnung hängt an der echten Umgebung.
    const platform = Object.getOwnPropertyDescriptor(process, "platform")!;
    Object.defineProperty(process, "platform", { value: "win32" });
    try {
      const { spawned, ctx, adapter } = gestartet({ command: "claude.cmd" });
      await expect(adapter.start(SPEC, ctx)).rejects.toThrow(/nicht belegt/);
      expect(spawned).toEqual([]);
    } finally {
      Object.defineProperty(process, "platform", platform);
    }
    expect(classifyArgv("claude.cmd", [], "linux").shell).toBeUndefined();
  });

  it("ein gewöhnlicher Start bleibt, wie er war: Streaming-Eingabe über stdin, keine der Isolations-Schalter", async () => {
    const { proc, spawned, ctx, adapter } = gestartet();
    await adapter.start({ adapter: "claude", project: "/projekt", prompt: PROMPT }, ctx);
    const cmd = spawned[0]!;
    expect(cmd).toContain("--input-format");
    expect(cmd).not.toContain("--tools");
    expect(cmd).not.toContain("--no-session-persistence");
    expect(cmd[0]).toBe("claude");
    expect(cmd.slice(1)).toContain("--input-format");
    expect(stdinPrompt(proc.writes[0]!).message.content).toBe(PROMPT);
    proc.pushLines(zeile(INIT));
    await waitFor(() => ctx.events.some((event) => event.payload.subtype === "init"));
    expect(bestaetigungen(ctx)).toEqual([]);
  });

  it("jedes emittierte Ereignis ist vertragsfähig und klein (K5)", async () => {
    const { proc, ctx, adapter } = gestartet();
    await adapter.start(SPEC, ctx);
    proc.pushLines(zeile(INIT) + RESULT_LINE);
    await waitFor(() => ctx.events.some((event) => event.payload.kind === "claude.result"));
    const ereignisse: EmittedEvent[] = ctx.events;
    for (const event of ereignisse) {
      expect(JSON.stringify(event.payload).length).toBeLessThanOrEqual(4096);
      expect(event.summary.length).toBeLessThanOrEqual(200);
    }
  });
});
