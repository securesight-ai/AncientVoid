import { chmodSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { waitFor } from "@ancientvoid/adapter-testkit";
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

  it("ohne die Zusage in der Config bleibt alles aus", async () => {
    const adapter = createAdapter({ command: [agent], label: "fake" });
    expect(adapter.capabilities().features.effortChoice).toBeUndefined();
    const ctx = context({ turns: [] });
    const handle = await adapter.start({ adapter: "acp", project: process.cwd() }, ctx);
    expect(await adapter.steer(handle, { kind: "configure", effort: "low" }, ctx)).toMatchObject({ ok: false });
    await adapter.stop(handle, ctx);
  });
});
