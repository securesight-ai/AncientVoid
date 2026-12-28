import { describe, expect, it } from "vitest";
import { chmodSync } from "node:fs";
import type { AdapterContext, ToolPermissionRequest, WorkerProcess } from "@ancientvoid/contracts";
import { makeRecordingContext, waitFor } from "@ancientvoid/adapter-testkit";
import { ProcessRunner } from "@ancientvoid/workers";
import { ACP_PRESETS, createAdapter, pickModel } from "../src/index.ts";
import { agent, context, texts } from "./adapter.support.ts";

chmodSync(agent, 0o755);



describe("acp adapter (T7.2)", () => {
  it("meldet Start und erfolgreichen Abschluss der nativen OMP-Compaction", async () => {
    const turns: string[] = [];
    const ctx = context({ turns });
    const adapter = createAdapter({ preset: "omp", command: [agent] });
    const handle = await adapter.start({ adapter: "acp", project: process.cwd(), prompt: "OMP_KOMPAKT" }, ctx);
    try {
      await waitFor(() => turns.includes("idle"));
      expect(ctx.events.filter((event) => String(event.payload.kind).startsWith("acp.compaction_")).map((event) => event.payload))
        .toEqual([
          { kind: "acp.compaction_start", reason: "threshold" },
          { kind: "acp.compaction_end", tokensBefore: 170 },
        ]);
    } finally {
      await adapter.stop(handle, ctx);
    }
  });

  it("presets: the opencode preset makes opencode ask (ADR-0018)", () => {
    expect(ACP_PRESETS.copilot.command).toEqual(["copilot", "--acp"]);
    expect(JSON.parse(ACP_PRESETS.opencode.env.OPENCODE_CONFIG_CONTENT).permission).toEqual({ edit: "ask", bash: "ask", webfetch: "ask" });
    expect(ACP_PRESETS.dsh.env.DSH_PERMISSION_MODE).toBe("read-only");
    expect(ACP_PRESETS.maki.command).toEqual(["maki", "acp"]);
    expect(createAdapter({ preset: "maki" }).capabilities().features).toMatchObject({ toolGate: "native", modelChoice: "start" });
    expect(ACP_PRESETS.omp.command).toEqual(["omp", "acp"]);
    expect(createAdapter({ preset: "omp" }).capabilities().features).toMatchObject({ toolGate: "native", modelChoice: "start" });
    expect(createAdapter({ preset: "copilot" }).capabilities().features.modelChoice).toBe("none");
    // ADR-0174: nur wer es ausdrücklich sagt, hat kein Aufgaben-Werkzeug.
    expect(createAdapter({ command: ["freehand", "acp"], planTool: false }).capabilities().features.planReport).toBe(true);
    expect(createAdapter({ command: ["freehand", "acp"] }).capabilities().features).not.toHaveProperty("planReport");
    expect(createAdapter({ preset: "dsh" }).capabilities().features).toMatchObject({ toolGate: "native", followUp: true, interrupt: true, modelChoice: "start" });
    expect(createAdapter({ command: ["x"], permissions: "reject" }).capabilities().features.toolGate).toBe("allowlist");
    expect(() => createAdapter({})).toThrow("preset");
  });

  it("BUG-0101/EPIC-P35: maki/omp/opencode deklarieren natives Hub-Resume (ADR-0041-Beleg, ADR-0044-Opt-in)", () => {
    // start({args:{resumeSessionId}}) ohne Prompt lädt die alte Konversation
    // (session/load) — der belegte Pfad darf „Weitermachen" freischalten.
    expect(createAdapter({ preset: "maki" }).capabilities().resume).toEqual({ argv: ["maki", "--resume", "{sessionId}"], ref: "native", hub: true, auto: true });
    expect(createAdapter({ preset: "omp" }).capabilities().resume).toEqual({ argv: ["omp", "--resume", "{sessionId}"], ref: "native", hub: true, auto: true });
    // EPIC-P35 (07.11.2026): opencode meldet loadSession im Handshake und lädt
    // promptlos — live belegt (Worker-Kill → Weitermachen → Kontext da).
    expect(createAdapter({ preset: "opencode" }).capabilities().resume).toEqual({ argv: ["opencode", "--session", "{sessionId}"], ref: "native", hub: true, auto: true });
    // ein eigener Aufruf zeigt die echte Binary im Anzeige-Template
    expect(createAdapter({ preset: "maki", command: ["maki-nightly", "acp"] }).capabilities().resume).toEqual({ argv: ["maki-nightly", "--resume", "{sessionId}"], ref: "native", hub: true, auto: true });
    // ohne Beleg keine Deklaration — das ist der ehrliche Zustand (ADR-0036)
    expect(createAdapter({ preset: "dsh" }).capabilities().resume).toBeUndefined();
    expect(createAdapter({ preset: "copilot" }).capabilities().resume).toBeUndefined();
    expect(createAdapter({ command: [agent] }).capabilities().resume).toBeUndefined();
  });

  it("a turn: whole messages (not token events), thinking, native id, turn signals, tokens", async () => {
    const turns: string[] = [];
    const ctx = context({ turns });
    const adapter = createAdapter({ command: [agent], label: "fake" });
    const handle = await adapter.start({ adapter: "acp", project: process.cwd(), prompt: "Hallo" }, ctx);
    await waitFor(() => turns.includes("idle"));
    expect(texts(ctx.events, "assistant")).toEqual(["Antwort auf: Hallo · ACP"]);
    expect(texts(ctx.events, "thinking")).toEqual(["Ich überlege kurz."]);
    const native = ctx.events.find((e) => (e.payload as { kind?: string }).kind === "acp.native_session");
    expect((native?.payload as { nativeSessionId?: string }).nativeSessionId).toMatch(/^acp_/);
    const turnEnd = ctx.events.find((e) => (e.payload as { kind?: string }).kind === "acp.turn_end");
    expect(turnEnd?.tokensEst).toBe(42);
    // The prompt's input and output totals remain in the journal for accounting.
    expect((turnEnd?.payload as { usage?: { input?: number; output?: number } }).usage).toMatchObject({ input: 30, output: 12 });
    expect(createAdapter({ command: [agent], contextWindowTokens: 200_000 }).capabilities().contextWindowTokens).toBe(200_000);
    expect(turns).toEqual(["working", "idle"]);
    // follow-up in the same agent process
    expect(await adapter.steer(handle, { kind: "prompt", text: "Nochmal" }, ctx)).toEqual({ ok: true });
    await waitFor(() => texts(ctx.events, "assistant").length === 2);
    await adapter.stop(handle, ctx);
  });

  it("EPIC-P35: endet der Agent zwischen Zügen von selbst, startet der nächste Prompt ihn mit geladener Konversation (dormant, BUG-0060-Weg)", async () => {
    const procs: WorkerProcess[] = [];
    const runner = new ProcessRunner();
    const ctx = makeRecordingContext({
      workdir: process.cwd(),
      spawnWorker: async (cmd: string[], o: { env?: Record<string, string> }) => {
        const proc = await runner.spawn({ name: "acp-test", cwd: process.cwd(), cmd, ...(o?.env ? { env: o.env } : {}) });
        procs.push(proc);
        return proc;
      },
    } as Partial<AdapterContext>);
    const adapter = createAdapter({ command: [agent], label: "fake" });
    const handle = await adapter.start({ adapter: "acp", project: process.cwd(), prompt: "Erste Frage" }, ctx);
    await waitFor(() => ctx.events.some((e) => e.type === "assistant"));
    expect(procs).toHaveLength(1);

    // Der Agent-Prozess endet von selbst zwischen Zügen (live beobachtet bei
    // opencode acp nach dem geladenen Zug, 07.11.2026): die Session bleibt
    // weckbar, das steht als Ereignis im Tail — fail loud, kein stiller Tod.
    await procs[0]!.kill("SIGKILL");
    await waitFor(() => ctx.events.some((e) => (e.payload as { kind?: string }).kind === "acp.dormant_exit"));

    const ack = await adapter.steer(handle, { kind: "prompt", text: "Zweite Frage" }, ctx);
    expect(ack.ok).toBe(true);
    await waitFor(() => texts(ctx.events, "assistant").length === 2);
    // Ein neuer Agent wurde gestartet und die native Konversation geladen.
    expect(procs).toHaveLength(2);
    expect(texts(ctx.events, "assistant")[1]).toContain("Zweite Frage");
    await adapter.stop(handle, ctx);
  });

  it("request_permission goes to the phone; allow picks allow_once — never allow_always", async () => {
    const asked: ToolPermissionRequest[] = [];
    const turns: string[] = [];
    const ctx = context({ answer: "allow", asked, turns });
    const adapter = createAdapter({ command: [agent] });
    await adapter.start({ adapter: "acp", project: process.cwd(), prompt: "Bitte WERKZEUG" }, ctx);
    await waitFor(() => turns.includes("idle"));
    expect(asked[0]).toMatchObject({ toolName: "Shell", input: { command: "echo hallo-acp" } });
    expect(asked[0]!.toolUseId).toMatch(/^call_/);
    expect(texts(ctx.events, "assistant")[0]).toContain("Ausgabe hallo-acp (allow-once)");
    const result = ctx.events.find((e) => e.type === "tool_result");
    expect(result?.payload).toMatchObject({ isError: false, content: "hallo-acp" });
  });

  it("elicitation/create wird zum Fragen-Formular des Handys und die Antwort passt zum Schema (T21.4)", async () => {
    const asked: ToolPermissionRequest[] = [];
    const turns: string[] = [];
    const ctx = makeRecordingContext({
      workdir: process.cwd(),
      spawnWorker: (cmd, o) => new ProcessRunner().spawn({ name: "acp-test", cwd: process.cwd(), cmd, ...(o?.env ? { env: o.env } : {}) }),
      requestToolPermission: async (req: ToolPermissionRequest) => {
        asked.push(req);
        return { behavior: "allow" as const, updatedInput: { ...req.input, answers: { "Wie soll es weitergehen?: Strategie": "x", Strategie: "Gründlich", Teile: "API-Teil, ui, doku", "Sicher?": "Ja", Anzahl: "3,0" } } };
      },
      turn: (state: "working" | "idle") => turns.push(state),
    } as Partial<AdapterContext>);
    await createAdapter({ command: [agent] }).start({ adapter: "acp", project: process.cwd(), prompt: "Bitte FRAGE" }, ctx);
    await waitFor(() => turns.includes("idle"));
    const questions = (asked[0]!.input as { questions: { question: string; options: { label: string }[]; multiSelect: boolean; header?: string }[] }).questions;
    expect(asked[0]!.toolName).toBe("AskUserQuestion");
    expect(questions.map((q) => q.question)).toEqual(["Strategie", "Teile", "Sicher?", "Anzahl"]);
    expect(questions[0]).toMatchObject({ header: "Wie soll es weitergehen?", multiSelect: false });
    expect(questions[0]!.options.map((o) => o.label)).toEqual(["Schnell", "Gründlich"]);
    expect(questions[1]).toMatchObject({ multiSelect: true });
    expect(questions[2]!.options.map((o) => o.label)).toEqual(["Ja", "Nein"]);
    // Anzeige-Namen gehen zurück auf Schema-Werte; ganze Zahl; Mehrfachwahl als Liste
    const reply = texts(ctx.events, "assistant").join("");
    expect(reply).toContain('"action":"accept"');
    expect(reply).toContain('"content":{"strategie":"gruendlich","teile":["ui","doku"],"sicher":true,"anzahl":3}');
  });

  it("elicitation/create ohne Hub-Antwortweg wird abgelehnt statt zu hängen", async () => {
    const turns: string[] = [];
    const ctx = context({ turns });
    await createAdapter({ command: [agent] }).start({ adapter: "acp", project: process.cwd(), prompt: "Bitte FRAGE" }, ctx);
    await waitFor(() => turns.includes("idle"));
    expect(texts(ctx.events, "assistant").join("")).toContain('"action":"decline"');
  });

  it("a permission request with only the call id shows the tool from the earlier update (dsh)", async () => {
    const asked: ToolPermissionRequest[] = [];
    const turns: string[] = [];
    const ctx = context({ answer: "allow", asked, turns });
    await createAdapter({ command: [agent] }).start({ adapter: "acp", project: process.cwd(), prompt: "Bitte WERKZEUG KNAPP" }, ctx);
    await waitFor(() => turns.includes("idle"));
    expect(asked[0]).toMatchObject({ toolName: "Shell", input: { command: "echo hallo-acp" } });
  });

  it("model choice at start: set through the model config option; `provider/model` matches a pair value", async () => {
    const turns: string[] = [];
    const ctx = context({ turns });
    await createAdapter({ command: [agent], label: "fake" }).start({ adapter: "acp", project: process.cwd(), prompt: "Hallo", model: "lokal/klein" }, ctx);
    await waitFor(() => turns.includes("idle"));
    expect(texts(ctx.events, "assistant")[0]).toContain('Modell ["lokal","klein"]');
    expect(ctx.events.find((e) => (e.payload as { kind?: string }).kind === "acp.model")?.summary).toBe("fake · lokal/klein");
    // ADR-0032: models without a known window carry none — never a guess.
    expect((ctx.events.find((e) => (e.payload as { kind?: string }).kind === "acp.model")?.payload as { contextWindowTokens?: number }).contextWindowTokens).toBeUndefined();
    // …and a known model carries its curated window on the announce.
    const turns2: string[] = [];
    const ctx2 = context({ turns: turns2 });
    await createAdapter({ command: [agent], label: "fake" }).start({ adapter: "acp", project: process.cwd(), prompt: "Hallo", model: "lokal/glm-5.3" }, ctx2);
    await waitFor(() => turns2.includes("idle"));
    expect(ctx2.events.find((e) => (e.payload as { kind?: string }).kind === "acp.model")?.payload).toMatchObject({ contextWindowTokens: 1_000_000 });
    // config override wins over the curated table
    const turns3: string[] = [];
    const ctx3 = context({ turns: turns3 });
    await createAdapter({ command: [agent], label: "fake", contextWindows: { glm: 123_456 } }).start({ adapter: "acp", project: process.cwd(), prompt: "Hallo", model: "lokal/glm-5.3" }, ctx3);
    await waitFor(() => turns3.includes("idle"));
    expect(ctx3.events.find((e) => (e.payload as { kind?: string }).kind === "acp.model")?.payload).toMatchObject({ contextWindowTokens: 123_456 });
    // by name, and from the adapter config
    const byName = context({ turns: [] });
    const named = createAdapter({ command: [agent], model: "Groß" });
    const h = await named.start({ adapter: "acp", project: process.cwd() }, byName);
    expect(byName.events.find((e) => (e.payload as { kind?: string }).kind === "acp.model")?.payload).toMatchObject({ value: '["cloud","gross"]' });
    await named.stop(h, byName);
  });

  it("an unknown model fails the start visibly — never another model silently", async () => {
    const ctx = context();
    await expect(createAdapter({ command: [agent], label: "fake" }).start({ adapter: "acp", project: process.cwd(), prompt: "x", model: "gibts/nicht" }, ctx)).rejects.toThrow("gibts/nicht");
  });

  it("pickModel also knows the older `models` block", () => {
    expect(pickModel({ models: { availableModels: [{ modelId: "a/b", name: "AB" }] } }, "AB")).toEqual({ method: "session/set_model", params: { modelId: "a/b" }, value: "a/b" });
    expect(pickModel({}, "x")).toBeNull();
  });

  it("deny, and no hub gate at all, both reject — the tool does not run", async () => {
    for (const ctx of [context({ answer: "deny" }), context()]) {
      const turns: string[] = [];
      (ctx as unknown as { turn: (s: string) => void }).turn = (s) => turns.push(s);
      const adapter = createAdapter({ command: [agent] });
      await adapter.start({ adapter: "acp", project: process.cwd(), prompt: "Bitte WERKZEUG" }, ctx);
      await waitFor(() => turns.includes("idle"));
      expect(texts(ctx.events, "assistant")[0]).toContain("nicht ausgeführt");
      expect(ctx.events.find((e) => e.type === "tool_result")?.payload).toMatchObject({ isError: true });
    }
  });

  it("park cancels the running turn; a queued prompt survives until then, a new one after park starts fresh", async () => {
    const turns: string[] = [];
    const ctx = context({ turns });
    const adapter = createAdapter({ command: [agent] });
    const handle = await adapter.start({ adapter: "acp", project: process.cwd(), prompt: "LANGSAM" }, ctx);
    await waitFor(() => turns.includes("working"));
    // A prompt while busy is queued, not refused — the phone never waits.
    expect(await adapter.steer(handle, { kind: "prompt", text: "dazwischen" }, ctx)).toMatchObject({ ok: true, detail: expect.stringContaining("Warteschlange") });
    expect(ctx.events.find((e) => (e.payload as { kind?: string }).kind === "acp.queued")).toBeTruthy();
    // Park discards the queued message, visibly.
    await adapter.steer(handle, { kind: "park" }, ctx);
    await waitFor(() => turns.includes("idle"));
    expect(ctx.events.find((e) => (e.payload as { kind?: string }).kind === "acp.turn_end")?.payload).toMatchObject({ stopReason: "cancelled" });
    expect(ctx.events.find((e) => (e.payload as { kind?: string }).kind === "acp.queued_dropped")).toBeTruthy();
    // After park the session is idle — a prompt runs as a normal turn.
    expect(await adapter.steer(handle, { kind: "prompt", text: "Hallo" }, ctx)).toEqual({ ok: true });
    await waitFor(() => texts(ctx.events, "assistant").length === 1, 8000);
    expect(texts(ctx.events, "assistant").join("")).toContain("Hallo");
    await adapter.stop(handle, ctx);
  });

  it("a prompt sent while busy is delivered right after the turn ends (FIFO)", async () => {
    const turns: string[] = [];
    const ctx = context({ turns });
    const adapter = createAdapter({ command: [agent] });
    const handle = await adapter.start({ adapter: "acp", project: process.cwd(), prompt: "STREAM" }, ctx);
    await waitFor(() => turns.includes("working"));
    expect(await adapter.steer(handle, { kind: "prompt", text: "Zweite" }, ctx)).toMatchObject({ ok: true });
    expect(await adapter.steer(handle, { kind: "prompt", text: "Dritte" }, ctx)).toMatchObject({ ok: true });
    // The first turn ends; both queued prompts run in order, each as its own turn.
    await waitFor(() => turns.filter((t) => t === "working").length === 3, 15_000);
    await waitFor(() => turns.filter((t) => t === "idle").length === 3, 15_000);
    const replies = texts(ctx.events, "assistant").join("");
    expect(replies).toContain("Antwort auf: STREAM");
    expect(replies).toContain("Zweite");
    expect(replies).toContain("Dritte");
    expect(ctx.events.find((e) => (e.payload as { kind?: string }).kind === "acp.queued_delivered")).toBeTruthy();
    await adapter.stop(handle, ctx);
  });

});
