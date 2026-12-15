import { describe, expect, it } from "vitest";
import { chmodSync } from "node:fs";
import type { AdapterContext } from "@ancientvoid/contracts";
import { makeRecordingContext, waitFor } from "@ancientvoid/adapter-testkit";
import { ProcessRunner } from "@ancientvoid/workers";
import { createAdapter } from "../src/index.ts";
import { agent, context, texts } from "./adapter.support.ts";

chmodSync(agent, 0o755);

describe("acp adapter (T7.2) — Recover, Modellwahl, Wecken", () => {

  it("BUG-0036: recover() plays a loaded history back silently — no second copy of the turn", async () => {
    const turns: string[] = [];
    const ctx = context({ turns });
    const adapter = createAdapter({ command: [agent], label: "fake" });
    const handle = await adapter.start({ adapter: "acp", project: process.cwd(), prompt: "Hallo" }, ctx);
    await waitFor(() => texts(ctx.events, "assistant").length === 1);
    const native = String(ctx.events.find((e) => (e.payload as { kind?: string }).kind === "acp.native_session")?.payload.nativeSessionId);
    await adapter.stop(handle, ctx);

    // hub restart: no surviving worker, the native id is known — the agent
    // re-notifies the loaded conversation (see the stand-in's session/load)
    const ctx2 = context({ turns: [] });
    const recoverCtx = Object.assign(ctx2, { nativeSessionId: native }) as typeof ctx2 & { nativeSessionId: string };
    const recovered = (await adapter.recover?.("restart", 1, recoverCtx)) ?? null;
    expect(recovered).toBeTruthy();
    expect(texts(ctx2.events, "assistant")).toEqual([]);
    expect(ctx2.events.filter((e) => e.type === "tool_use")).toEqual([]);
    expect(ctx2.events.filter((e) => e.type === "thinking")).toEqual([]);
    // after the takeover a new prompt still works normally
    expect(await adapter.steer(recovered!, { kind: "prompt", text: "Weiter" }, ctx2)).toEqual({ ok: true });
    await waitFor(() => texts(ctx2.events, "assistant").length === 1);
    await adapter.stop(recovered!, ctx2);
  });

  it("BUG-0060: recover() without a surviving agent starts none — one agent starts with the first prompt", async () => {
    const runner = new ProcessRunner();
    const spawned: string[][] = [];
    const ctx = makeRecordingContext({
      workdir: process.cwd(),
      nativeSessionId: "acp_alt_1234",
      adoptWorker: async () => null,
      spawnWorker: (cmd, o) => {
        spawned.push(cmd);
        return runner.spawn({ name: "acp-lazy", cwd: process.cwd(), cmd, ...(o?.env ? { env: o.env } : {}) });
      },
      turn: () => {},
    } as Partial<AdapterContext>);
    const adapter = createAdapter({ command: [agent], label: "fake" });

    const handle = await adapter.recover!("lazy", 1, ctx);
    expect(handle).toEqual({ sessionId: "lazy" });
    expect(spawned).toEqual([]); // recovery is instant: no process, no history load
    expect((await adapter.status(handle!)).state).toBe("healthy");
    expect(ctx.events.some((e) => (e.payload as { kind?: string }).kind === "acp.dormant")).toBe(true);

    // two prompts at once wake it once; both are delivered, the old history stays silent
    const [one, two] = await Promise.all([
      adapter.steer(handle!, { kind: "prompt", text: "eins" }, ctx),
      adapter.steer(handle!, { kind: "prompt", text: "zwei" }, ctx),
    ]);
    expect(one.ok && two.ok).toBe(true);
    expect(spawned.length).toBe(1);
    await waitFor(() => texts(ctx.events, "assistant").length >= 2);
    await adapter.stop(handle!, ctx);
  });

  it("BUG-0060: a dormant session can be stopped, and a failed wake says so instead of hanging", async () => {
    const ctx = makeRecordingContext({
      workdir: process.cwd(),
      nativeSessionId: "acp_alt_1234",
      adoptWorker: async () => null,
      spawnWorker: async () => {
        throw new Error("kein Agent");
      },
    } as Partial<AdapterContext>);
    const adapter = createAdapter({ command: ["/nonexistent"], label: "fake" });
    const handle = await adapter.recover!("dormant-fail", 1, ctx);
    const failed = await adapter.steer(handle!, { kind: "prompt", text: "los" }, ctx);
    expect(failed.ok).toBe(false);
    expect(failed.detail).toContain("Agent konnte nicht gestartet werden");
    await adapter.stop(handle!, ctx); // no error
    expect((await adapter.status(handle!)).state).toBe("down");
  });

  it("a stopped run continues in its loaded conversation — args.resumeSessionId, silent replay (BUG-0036)", async () => {
    const turns: string[] = [];
    const ctx = context({ turns });
    const adapter = createAdapter({ command: [agent], label: "fake" });
    // the native id an earlier run left behind; the stand-in replays the
    // old conversation on session/load — none of it may reach the stream
    const handle = await adapter.start({ adapter: "acp", project: process.cwd(), prompt: "Weiter im Kontext", args: { resumeSessionId: "acp_alt_1234" } }, ctx);
    await waitFor(() => turns.includes("idle"));
    const native = ctx.events.find((e) => (e.payload as { kind?: string }).kind === "acp.native_session");
    expect((native?.payload as { nativeSessionId?: string }).nativeSessionId).toBe("acp_alt_1234");
    expect(ctx.events.filter((e) => e.type === "tool_use")).toEqual([]);
    // the loaded conversation's replay must stay out; the turn's own
    // thinking ("Ich überlege kurz.") is welcome
    expect(texts(ctx.events, "thinking").join("")).not.toContain("replayed");
    expect(texts(ctx.events, "assistant")).toEqual(["Antwort auf: Weiter im Kontext · ACP"]);
    await adapter.stop(handle, ctx);
  });

  it("BUG-0126: a native id the agent no longer knows degrades to a fresh context instead of bricking the session", async () => {
    const turns: string[] = [];
    const ctx = context({ turns });
    const adapter = createAdapter({ command: [agent], label: "fake" });
    // maki live 2026-11-11: the store lost the session — session/load
    // answers “Resource not found: not found: <id>”. Without the fix this
    // start() rejected with exactly that error (session.start_failed loop).
    const handle = await adapter.start({ adapter: "acp", project: process.cwd(), prompt: "Weiter im Kontext", args: { resumeSessionId: "acp_lost_9876" } }, ctx);
    await waitFor(() => turns.includes("idle"));
    const lost = ctx.events.find((e) => (e.payload as { kind?: string }).kind === "acp.context_lost");
    expect(lost?.payload).toMatchObject({ kind: "acp.context_lost", lostSessionId: "acp_lost_9876" });
    expect(lost?.summary).toContain("nicht mehr vorhanden");
    // the fresh binding is announced — the hub record follows the new id
    const native = ctx.events.find((e) => (e.payload as { kind?: string }).kind === "acp.native_session");
    expect((native?.payload as { nativeSessionId?: string }).nativeSessionId).not.toBe("acp_lost_9876");
    // the prompt ran in the fresh context — visible answer, no replay
    expect(texts(ctx.events, "assistant")).toEqual(["Antwort auf: Weiter im Kontext · ACP"]);
    expect(texts(ctx.events, "thinking").join("")).not.toContain("replayed");
    await adapter.stop(handle, ctx);
  });

  it("BUG-0126: waking a dormant session whose native id is gone also degrades — first prompt answers", async () => {
    const runner = new ProcessRunner();
    const ctx = makeRecordingContext({
      workdir: process.cwd(),
      nativeSessionId: "acp_lost_dormant",
      adoptWorker: async () => null,
      spawnWorker: (cmd, o) => runner.spawn({ name: "acp-lost", cwd: process.cwd(), cmd, ...(o?.env ? { env: o.env } : {}) }),
      turn: () => {},
    } as Partial<AdapterContext>);
    const adapter = createAdapter({ command: [agent], label: "fake" });
    const handle = await adapter.recover!("dormant-lost", 1, ctx);
    expect(await adapter.steer(handle!, { kind: "prompt", text: "einmal wach werden" }, ctx)).toEqual({ ok: true });
    await waitFor(() => texts(ctx.events, "assistant").length === 1);
    expect(ctx.events.some((e) => (e.payload as { kind?: string }).kind === "acp.context_lost")).toBe(true);
    const native = ctx.events.find((e) => (e.payload as { kind?: string }).kind === "acp.native_session");
    expect((native?.payload as { nativeSessionId?: string }).nativeSessionId).not.toBe("acp_lost_dormant");
    await adapter.stop(handle!, ctx);
  });

  it("BUG-0039: an adoption (importHistory) plays the loaded history into the tail — the hub never had it", async () => {
    const turns: string[] = [];
    const ctx = context({ turns });
    const adapter = createAdapter({ command: [agent], label: "fake" });
    // adopting an observed session: same resumeSessionId as a reopen, plus
    // the manager's importHistory flag — the load replay is the only source
    // of history, so it must reach the stream.
    const handle = await adapter.start({ adapter: "acp", project: process.cwd(), args: { resumeSessionId: "acp_alt_1234", importHistory: true } }, ctx);
    await waitFor(() => texts(ctx.events, "assistant").length >= 1);
    expect(texts(ctx.events, "thinking").join("")).toContain("replayed");
    expect(texts(ctx.events, "assistant").join("")).toContain("Replay der alten Antwort");
    expect(ctx.events.some((e) => e.type === "tool_use")).toBe(true);
    // no prompt went along — nothing is running, the session sits between turns
    expect(turns).toEqual([]);
    await adapter.stop(handle, ctx);
  });

  it("ADR-0041: eine geladene Session bekommt das konfigurierte Modell (maki lief sonst auf einem gesperrten letzten Modell)", async () => {
    const ctx = context({ turns: [] });
    const adapter = createAdapter({ command: [agent], label: "fake", model: "lokal/klein" });
    const handle = await adapter.start({ adapter: "acp", project: process.cwd(), args: { resumeSessionId: "acp_alt_1234", importHistory: true } }, ctx);
    const model = ctx.events.find((e) => (e.payload as { kind?: string }).kind === "acp.model");
    expect(model?.payload).toMatchObject({ model: "lokal/klein", value: '["lokal","klein"]' });
    await adapter.stop(handle, ctx);
  });

  it("ADR-0041: ein beim Laden nicht angebotenes Modell sagt es und lässt die Session am Leben", async () => {
    const ctx = context({ turns: [] });
    const adapter = createAdapter({ command: [agent], label: "fake" });
    const handle = await adapter.start({ adapter: "acp", project: process.cwd(), model: "gibts/nicht", args: { resumeSessionId: "acp_alt_1234" } }, ctx);
    expect(ctx.events.some((e) => (e.payload as { kind?: string }).kind === "acp.model_unavailable")).toBe(true);
    await adapter.stop(handle, ctx);
  });

  it("ADR-0061: maki und omp wechseln das Modell in der laufenden Session — der nächste Zug läuft darauf", async () => {
    for (const preset of ["maki", "omp"] as const) {
      expect(createAdapter({ preset }).capabilities().features).toMatchObject({ modelChoice: "start", modelSwitch: true });
    }
    expect(createAdapter({ preset: "copilot" }).capabilities().features).toMatchObject({ modelChoice: "none", modelSwitch: false });

    const turns: string[] = [];
    const ctx = context({ turns });
    const adapter = createAdapter({ command: [agent], label: "fake" });
    const handle = await adapter.start({ adapter: "acp", project: process.cwd(), prompt: "eins" }, ctx);
    await waitFor(() => turns.filter((t) => t === "idle").length >= 1);
    expect(await adapter.steer(handle, { kind: "configure", model: "lokal/klein" }, ctx)).toEqual({ ok: true });
    expect(ctx.events.find((e) => (e.payload as { kind?: string }).kind === "acp.model")?.payload).toMatchObject({ model: "lokal/klein", value: '["lokal","klein"]' });
    await adapter.steer(handle, { kind: "prompt", text: "zwei" }, ctx);
    await waitFor(() => turns.filter((t) => t === "idle").length >= 2);
    expect(texts(ctx.events, "assistant")[1]).toContain('Modell ["lokal","klein"]');
    await adapter.stop(handle, ctx);
  });

  it("ADR-0061: ein nicht angebotenes Modell beim Wechsel wird abgelehnt — sichtbar, die Session bleibt auf ihrem", async () => {
    const turns: string[] = [];
    const ctx = context({ turns });
    const adapter = createAdapter({ command: [agent], label: "fake" });
    const handle = await adapter.start({ adapter: "acp", project: process.cwd(), prompt: "eins" }, ctx);
    await waitFor(() => turns.includes("idle"));
    const ack = await adapter.steer(handle, { kind: "configure", model: "gibts/nicht" }, ctx);
    expect(ack.ok).toBe(false);
    expect(ack.detail).toContain("gibts/nicht");
    expect(ctx.events.some((e) => (e.payload as { kind?: string }).kind === "acp.model_unavailable")).toBe(true);
    expect((await adapter.steer(handle, { kind: "configure", permissionMode: "auto" }, ctx)).ok).toBe(false);
    await adapter.stop(handle, ctx);
  });

  it("ADR-0061: der Wechsel mitten im Zug wird abgelehnt statt still verschluckt", async () => {
    const turns: string[] = [];
    const ctx = context({ turns });
    const adapter = createAdapter({ command: [agent], label: "fake" });
    const handle = await adapter.start({ adapter: "acp", project: process.cwd(), prompt: "LANGSAM eins" }, ctx);
    const ack = await adapter.steer(handle, { kind: "configure", model: "lokal/klein" }, ctx);
    expect(ack.ok).toBe(false);
    expect(ack.detail).toMatch(/Zug/);
    await adapter.stop(handle, ctx);
  });

  it("ADR-0061: eine geweckte Session läuft auf dem Modell der Session (ctx.model), nicht auf dem Config-Default", async () => {
    const runner = new ProcessRunner();
    const ctx = makeRecordingContext({
      workdir: process.cwd(),
      nativeSessionId: "acp_alt_1234",
      model: "lokal/klein",
      adoptWorker: async () => null,
      spawnWorker: (cmd, o) => runner.spawn({ name: "acp-wake-model", cwd: process.cwd(), cmd, ...(o?.env ? { env: o.env } : {}) }),
      turn: () => {},
    } as Partial<AdapterContext>);
    // Config-Default ist ein anderes Modell — das der Session gewinnt.
    const adapter = createAdapter({ command: [agent], label: "fake", model: "cloud/gross" });
    const handle = await adapter.recover!("wake-model", 1, ctx);
    await adapter.steer(handle!, { kind: "prompt", text: "nach dem Neustart" }, ctx);
    await waitFor(() => texts(ctx.events, "assistant").length >= 1);
    expect(ctx.events.find((e) => (e.payload as { kind?: string }).kind === "acp.model")?.payload).toMatchObject({ model: "lokal/klein" });
    await adapter.stop(handle!, ctx);
  });

  it("a failed prompt becomes a readable provider error (ADR-0015)", async () => {
    const turns: string[] = [];
    const ctx = context({ turns });
    await createAdapter({ command: [agent], label: "fake" }).start({ adapter: "acp", project: process.cwd(), prompt: "FEHLER" }, ctx);
    await waitFor(() => turns.includes("idle"));
    const error = ctx.events.find((e) => (e.payload as { kind?: string }).kind === "provider.error");
    expect(error?.payload).toMatchObject({ provider: "fake", category: "rate_limit" });
  });

  it("a plan shows up in the todo shape the run strip reads", async () => {
    const turns: string[] = [];
    const ctx = context({ turns });
    await createAdapter({ command: [agent] }).start({ adapter: "acp", project: process.cwd(), prompt: "PLAN" }, ctx);
    await waitFor(() => turns.includes("idle"));
    const plan = ctx.events.find((e) => (e.payload as { name?: string }).name === "todowrite");
    expect((plan?.payload as { input: { todos: unknown[] } }).input.todos).toHaveLength(3);
  });
});
