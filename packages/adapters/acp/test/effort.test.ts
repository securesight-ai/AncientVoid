import { chmodSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { AdapterContext, WorkerProcess } from "@ancientvoid/contracts";
import { makeRecordingContext, waitFor } from "@ancientvoid/adapter-testkit";
import { ProcessRunner } from "@ancientvoid/workers";
import { catalogFromOutput } from "../src/catalog.ts";
import { pickEffort } from "../src/config.ts";
import { createAdapter } from "../src/index.ts";
import { agent, context, texts } from "./adapter.support.ts";

chmodSync(agent, 0o755);
const catalog = [{ id: "lokal/klein", efforts: ["none", "low", "high"], defaultEffort: "high" }];
const config = { command: [agent], label: "fake", effortChoice: true, modelsCommand: [process.execPath, "-e", `process.stdout.write(${JSON.stringify(JSON.stringify(catalog))})`] };

/** ADR-0158, Nachtrag 30.12.2026: die Denkstufe eines ACP-Agenten (FreeHand, dsh) über die Standard-Option `thought_level`. */
describe("acp adapter: Denkstufe", () => {
  it("der Katalog nennt Stufen je Modell; Zeilen wie bisher gehen weiter", () => {
    expect(catalogFromOutput(JSON.stringify([{ id: "qwen3.8", label: "Qwen", efforts: ["none", "low"], defaultEffort: "low" }, { id: "ohne", efforts: [] }]))).toEqual([
      { id: "qwen3.8", label: "Qwen", efforts: ["none", "low"], defaultEffort: "low" },
      { id: "ohne" },
    ]);
    expect(catalogFromOutput("Models:\na/b\nc/d-1\n")).toEqual([{ id: "a/b" }, { id: "c/d-1" }]);
  });

  it("setzt nur, was der Agent anbietet", () => {
    const configOptions = [{ id: "reasoning_effort", category: "thought_level", options: [{ value: "low" }] }];
    expect(pickEffort({ configOptions }, "low")).toEqual({ configId: "reasoning_effort", value: "low" });
    expect(pickEffort({ configOptions }, "max")).toBeNull();
    expect(pickEffort({}, "low")).toBeNull();
  });

  it("gilt ab dem Start, wechselt im Gespräch und geht mit null auf den Standard des Modells", async () => {
    const turns: string[] = [];
    const ctx = Object.assign(context({ turns }), { model: "lokal/klein" });
    const adapter = createAdapter(config);
    expect(adapter.capabilities().features.effortChoice).toBe(true);
    const handle = await adapter.start({ adapter: "acp", project: process.cwd(), prompt: "Hallo", args: { effort: "low" } }, ctx);
    const answers = () => texts(ctx.events, "assistant");
    await waitFor(() => answers().length === 1);
    expect(answers()[0]).toContain("Stufe low");
    expect(await adapter.steer(handle, { kind: "configure", effort: "none" }, ctx)).toEqual({ ok: true });
    await adapter.steer(handle, { kind: "prompt", text: "Weiter" }, ctx);
    await waitFor(() => answers().length === 2);
    expect(answers()[1]).toContain("Stufe none");
    expect(await adapter.steer(handle, { kind: "configure", effort: null }, ctx)).toEqual({ ok: true });
    await adapter.steer(handle, { kind: "prompt", text: "Und?" }, ctx);
    await waitFor(() => answers().length === 3);
    expect(answers()[2]).toContain("Stufe high");
    expect(await adapter.steer(handle, { kind: "configure", effort: "xhigh" }, ctx)).toMatchObject({ ok: false });
    await adapter.stop(handle, ctx);
  });

  it("eine schlafende Session bekommt ihre Stufe beim Wecken wieder", async () => {
    const adapter = createAdapter(config);
    const ctx = Object.assign(context({ turns: [] }), { nativeSessionId: "acp_alt", effort: "low" });
    const handle = (await adapter.recover!("restart", 1, ctx))!;
    expect(await adapter.steer(handle, { kind: "configure", effort: "low" }, ctx)).toMatchObject({ ok: true });
    await adapter.steer(handle, { kind: "prompt", text: "Weiter" }, ctx);
    await waitFor(() => texts(ctx.events, "assistant").length === 1);
    expect(texts(ctx.events, "assistant")[0]).toContain("Stufe low");
    await adapter.stop(handle, ctx);
  });

  describe("nach einem Hub-Neustart (sim/P0081)", () => {
    /** Ein Agent läuft mit einem Zug Vorgeschichte; ein frischer Adapter übernimmt ihn, wie der Hub nach dem Neustart. */
    async function adopted(o: { alt?: boolean; model?: string } = {}) {
      const runner = new ProcessRunner();
      const spawned: WorkerProcess[] = [];
      const spawn = (env: Record<string, string>) => async (cmd: string[]) => {
        const proc = await runner.spawn({ name: "acp-neustart", cwd: process.cwd(), cmd, env });
        spawned.push(proc);
        return proc;
      };
      const before = makeRecordingContext({ workdir: process.cwd(), spawnWorker: spawn(o.alt ? { ACP_AGENT_ALT: "1" } : {}), turn: () => {} } as Partial<AdapterContext>);
      await createAdapter(config).start({ adapter: "acp", project: process.cwd(), prompt: "Hallo" }, before);
      await waitFor(() => texts(before.events, "assistant").length === 1);
      const nativeSessionId = String(before.events.find((e) => e.payload.kind === "acp.native_session")?.payload.nativeSessionId);
      const ctx = makeRecordingContext({ workdir: process.cwd(), nativeSessionId, adoptWorker: async () => spawned[0]!, spawnWorker: spawn({}), turn: () => {}, ...(o.model ? { model: o.model } : {}) } as Partial<AdapterContext>);
      const adapter = createAdapter(config);
      const handle = (await adapter.recover!("restart", 1, ctx))!;
      const ask = async (text: string) => {
        const n = texts(ctx.events, "assistant").length;
        await adapter.steer(handle, { kind: "prompt", text }, ctx);
        await waitFor(() => texts(ctx.events, "assistant").length > n);
        return texts(ctx.events, "assistant").at(-1);
      };
      return { adapter, ctx, handle, spawned, ask };
    }

    it("der übernommene Agent nennt sein Angebot neu: die Stufe wechselt im selben Prozess, die alte Unterhaltung erscheint nicht doppelt", async () => {
      const { adapter, ctx, handle, spawned, ask } = await adopted();
      expect(await adapter.steer(handle, { kind: "configure", effort: "none" }, ctx)).toEqual({ ok: true });
      expect(texts(ctx.events, "assistant")).toEqual([]);
      expect(ctx.events.filter((e) => e.type === "tool_use" || e.payload.kind === "acp.effort_unavailable")).toEqual([]);
      expect(await ask("Weiter")).toContain("Stufe none");
      expect(spawned).toHaveLength(1);
      await adapter.stop(handle, ctx);
    });

    it("ein Agent von vor dem Update startet frisch in derselben Unterhaltung und nimmt die Stufe an", async () => {
      const { adapter, ctx, handle, spawned, ask } = await adopted({ alt: true });
      expect(await adapter.steer(handle, { kind: "configure", effort: "low" }, ctx)).toEqual({ ok: true });
      expect(spawned).toHaveLength(2);
      expect((await spawned[0]!.exited()).code).not.toBeUndefined();
      expect(ctx.events.some((e) => e.payload.kind === "acp.context_lost" || e.payload.kind === "acp.dormant_exit")).toBe(false);
      expect(await ask("Weiter")).toContain("Stufe low");
      expect((await adapter.status(handle)).state).toBe("healthy");
      await adapter.stop(handle, ctx);
    });

    it("eine Stufe, die der Agent wirklich nicht hat, wird abgelehnt, ohne ihn neu zu starten", async () => {
      const { adapter, ctx, handle, spawned } = await adopted();
      expect(await adapter.steer(handle, { kind: "configure", effort: "xhigh" }, ctx)).toMatchObject({ ok: false, detail: expect.stringContaining("xhigh") });
      expect(spawned).toHaveLength(1);
      await adapter.stop(handle, ctx);
    });

    it("im laufenden Zug wird nichts neu geladen: die Ablehnung sagt, wann es geht", async () => {
      const { adapter, ctx, handle, spawned } = await adopted();
      await adapter.steer(handle, { kind: "prompt", text: "LANGSAM" }, ctx);
      expect(await adapter.steer(handle, { kind: "configure", effort: "none" }, ctx)).toMatchObject({ ok: false, detail: expect.stringContaining("nach dem laufenden Zug") });
      expect(spawned).toHaveLength(1);
      await adapter.stop(handle, ctx);
    });

    it("das Modell der Sitzung überlebt das Neuladen, und auch der Modellwechsel geht wieder", async () => {
      const { adapter, ctx, handle, ask } = await adopted({ model: "lokal/klein" });
      expect(await adapter.steer(handle, { kind: "configure", effort: "low" }, ctx)).toEqual({ ok: true });
      expect(await ask("Weiter")).toContain('Modell ["lokal","klein"]');
      const second = await adopted();
      expect(await second.adapter.steer(second.handle, { kind: "configure", model: "lokal/glm-5.3" }, second.ctx)).toEqual({ ok: true });
      expect(await second.ask("Weiter")).toContain('Modell ["lokal","glm-5.3"]');
      await adapter.stop(handle, ctx);
      await second.adapter.stop(second.handle, second.ctx);
    });
  });

  it("ohne die Zusage in der Config bleibt alles aus", async () => {
    const adapter = createAdapter({ command: [agent], label: "fake" });
    expect(adapter.capabilities().features.effortChoice).toBeUndefined();
    const ctx = context({ turns: [] });
    const handle = await adapter.start({ adapter: "acp", project: process.cwd() }, ctx);
    expect(await adapter.steer(handle, { kind: "configure", effort: "low" }, ctx)).toMatchObject({ ok: false });
    await adapter.stop(handle, ctx);
  });
});
