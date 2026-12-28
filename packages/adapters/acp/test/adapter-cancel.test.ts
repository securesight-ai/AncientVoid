import { describe, expect, it } from "vitest";
import { chmodSync } from "node:fs";
import type { AdapterContext, ToolPermissionRequest } from "@ancientvoid/contracts";
import { makeRecordingContext, waitFor } from "@ancientvoid/adapter-testkit";
import { ProcessRunner } from "@ancientvoid/workers";
import { createAdapter } from "../src/index.ts";
import { agent, context, texts } from "./adapter.support.ts";

chmodSync(agent, 0o755);

describe("acp adapter (T7.2) — Abbruch, Tokens", () => {

  it("BUG-0032: a silent turn is cancelled after stuckTurnMs and the session recovers", async () => {
    const turns: string[] = [];
    const ctx = context({ turns });
    const adapter = createAdapter({ command: [agent], label: "fake", stuckTurnMs: 400 });
    const handle = await adapter.start({ adapter: "acp", project: process.cwd(), prompt: "LANGSAM" }, ctx);
    await waitFor(() => turns.includes("idle"), 8000);
    const error = ctx.events.find((e) => (e.payload as { kind?: string }).kind === "provider.error");
    expect(error?.payload).toMatchObject({ provider: "fake" });
    expect((error?.payload as { detail?: string }).detail).toContain("stumm");
    expect(ctx.events.find((e) => (e.payload as { kind?: string }).kind === "acp.turn_end")?.payload).toMatchObject({ stopReason: "cancelled" });
    expect(await adapter.steer(handle, { kind: "prompt", text: "Hallo" }, ctx)).toEqual({ ok: true });
    await waitFor(() => texts(ctx.events, "assistant").length === 1, 8000);
    await adapter.stop(handle, ctx);
  });

  it("BUG-0032: an agent that ignores session/cancel is force-ended and the session recovers", async () => {
    const turns: string[] = [];
    const ctx = context({ turns });
    const adapter = createAdapter({ command: [agent], stuckTurnMs: 300 });
    const handle = await adapter.start({ adapter: "acp", project: process.cwd(), prompt: "STUMM" }, ctx);
    await waitFor(() => turns.includes("idle"), 8000);
    expect(turns).toEqual(["working", "idle"]);
    expect(ctx.events.find((e) => (e.payload as { kind?: string }).kind === "acp.turn_stuck")).toBeTruthy();
    expect(await adapter.steer(handle, { kind: "prompt", text: "Hallo" }, ctx)).toEqual({ ok: true });
    await waitFor(() => texts(ctx.events, "assistant").length === 1, 8000);
    await adapter.stop(handle, ctx);
  });

  it("BUG-0032: a pending permission request disarms the watchdog — waiting for the phone is not stuck", async () => {
    const turns: string[] = [];
    const runner = new ProcessRunner();
    const asked: ToolPermissionRequest[] = [];
    const ctx = makeRecordingContext({
      workdir: process.cwd(),
      spawnWorker: (cmd, o) => runner.spawn({ name: "acp-test", cwd: process.cwd(), cmd, ...(o?.env ? { env: o.env } : {}) }),
      requestToolPermission: async (req: ToolPermissionRequest) => {
        asked.push(req);
        await new Promise((r) => setTimeout(r, 900));
        return { behavior: "allow" as const, updatedInput: req.input };
      },
      turn: (state: "working" | "idle") => turns.push(state),
    } as Partial<AdapterContext>);
    await createAdapter({ command: [agent], stuckTurnMs: 300 }).start({ adapter: "acp", project: process.cwd(), prompt: "Bitte WERKZEUG" }, ctx);
    await waitFor(() => turns.includes("idle"), 8000);
    expect(asked).toHaveLength(1);
    expect(ctx.events.find((e) => (e.payload as { kind?: string }).kind === "provider.error")).toBeUndefined();
    expect(texts(ctx.events, "assistant")[0]).toContain("Ausgabe hallo-acp");
  });

  it("BUG-0033: buffered chunks go out live while the turn runs, not only at its end", async () => {
    const turns: string[] = [];
    const ctx = context({ turns });
    const adapter = createAdapter({ command: [agent] });
    await adapter.start({ adapter: "acp", project: process.cwd(), prompt: "STREAM" }, ctx);
    // The turn is silent for 5 s after the first chunk; without live frames
    // the first assistant text only appears when the turn ends.
    const live = () => ctx.frames.filter((f) => f.stream === "assistant").map((f) => f.text).join("");
    await waitFor(() => live() === "Antwort au", 3_500);
    // BUG-0496: silence longer than 1.5 s does not cut the message — it is one event at its end.
    await new Promise((r) => setTimeout(r, 2_500));
    expect(turns).not.toContain("idle");
    expect(texts(ctx.events, "assistant")).toEqual([]);
    await waitFor(() => turns.includes("idle"), 8_000);
    expect(texts(ctx.events, "assistant")).toEqual(["Antwort auf: STREAM · ACP"]);
    expect(live()).toBe("Antwort auf: STREAM · ACP");
  });

  it("BUG-0496: ohne Live-Kanal kommt die Antwort weiter in Abschnitten (BUG-0033)", async () => {
    const turns: string[] = [];
    const ctx = context({ turns });
    delete (ctx as Partial<AdapterContext>).stream;
    await createAdapter({ command: [agent] }).start({ adapter: "acp", project: process.cwd(), prompt: "STREAM" }, ctx);
    await waitFor(() => texts(ctx.events, "assistant").length >= 1, 3_500);
    expect(turns).not.toContain("idle");
    await waitFor(() => turns.includes("idle"), 8_000);
    expect(texts(ctx.events, "assistant").join("")).toBe("Antwort auf: STREAM · ACP");
  });

  it("BUG-0492: ein Gedanke läuft live mit und steht danach als ein Ereignis im Verlauf", async () => {
    const turns: string[] = [];
    const ctx = context({ turns });
    await createAdapter({ command: [agent] }).start({ adapter: "acp", project: process.cwd(), prompt: "DENKPAUSE" }, ctx);
    // Während des Denkens: Live-Frames (ADR-0083), aber noch kein Ereignis — auch nicht nach 1,5 s Stille.
    await waitFor(() => ctx.frames.map((f) => f.text).join("").includes("Erst die Regeln,"), 4_000);
    expect(texts(ctx.events, "thinking")).toEqual([]);
    await waitFor(() => turns.includes("idle"), 8_000);
    const gedanke = "Ich überlege kurz. Erst die Regeln, dann der Code.";
    expect(texts(ctx.events, "thinking")).toEqual([gedanke]);
    expect(ctx.frames.filter((f) => f.stream === "thinking").map((f) => f.text).join("")).toBe(gedanke);
    expect(new Set(ctx.frames.filter((f) => f.stream === "thinking").map((f) => f.turnId)).size).toBe(1);
  });

  it("BUG-0492: ohne Live-Kanal kommt der Gedanke weiter in Abschnitten — sonst sähe man bis zum Ende nichts", async () => {
    const turns: string[] = [];
    const ctx = context({ turns });
    delete (ctx as Partial<AdapterContext>).stream;
    await createAdapter({ command: [agent] }).start({ adapter: "acp", project: process.cwd(), prompt: "DENKPAUSE" }, ctx);
    await waitFor(() => texts(ctx.events, "thinking").length >= 1, 3_500);
    expect(turns).not.toContain("idle");
    await waitFor(() => turns.includes("idle"), 8_000);
    expect(texts(ctx.events, "thinking").join("")).toBe("Ich überlege kurz. Erst die Regeln, dann der Code.");
  });

  it("BUG-0293: Updates ohne ausstehenden Prompt flusht die Zug-Abschlussnachricht", async () => {
    const turns: string[] = [];
    const ctx = context({ turns });
    const adapter = createAdapter({ command: [agent] });
    await adapter.start({ adapter: "acp", project: process.cwd(), prompt: "HINTERGRUND" }, ctx);
    // Der erste Zug endet regulär (end_turn → idle). Danach sendet der Agent
    // von sich aus Updates — wie ein Background-Task-Ergebnis in opencode:
    // kein session/prompt steht aus, und der Abschlussnachricht folgt kein
    // Tool-Call mehr. Der Mapper-Puffer braucht einen Trigger (Trailing-Flush).
    await waitFor(() => turns.includes("idle"), 8_000);
    await waitFor(() => texts(ctx.events, "assistant").some((t) => (t ?? "").includes("Hintergrund-Ergebnis")), 4_000);
    // Das Thinking kam live schon mit dem ersten Message-Chunk (Mapper-Flush
    // des Thought-Puffers) — das war im Live-Fund seq 358, der Text fehlte.
    expect(texts(ctx.events, "thinking").join("")).toContain("Hintergrund-Ergebnis da.");
  });

  it("ADR-0032: without totalTokens the turn counts input+output as its tokens", async () => {
    const turns: string[] = [];
    const ctx = context({ turns });
    await createAdapter({ command: [agent], label: "fake" }).start({ adapter: "acp", project: process.cwd(), prompt: "OHNE_TOTAL" }, ctx);
    await waitFor(() => turns.includes("idle"));
    const turnEnd = ctx.events.find((e) => (e.payload as { kind?: string }).kind === "acp.turn_end");
    expect(turnEnd?.tokensEst).toBe(15);
    expect((turnEnd?.payload as { usage?: { input?: number; output?: number } }).usage).toMatchObject({ input: 10, output: 5 });
  });

  it("EPIC-P84: Cache- und Denk-Token, die der Agent getrennt meldet, gehen nicht verloren", async () => {
    const turns: string[] = [];
    const ctx = context({ turns });
    await createAdapter({ command: [agent], label: "fake" }).start({ adapter: "acp", project: process.cwd(), prompt: "MIT_CACHE" }, ctx);
    await waitFor(() => turns.includes("idle"));
    const turnEnd = ctx.events.find((e) => (e.payload as { kind?: string }).kind === "acp.turn_end");
    // Eingabe bleibt der frische Anteil (wie Claude: ohne cacheIncluded), Denken zählt als Ausgabe.
    expect(turnEnd?.payload).toMatchObject({ usage: { input: 30, output: 20 }, cacheInputTokens: 50 });
    expect(turnEnd?.payload).not.toHaveProperty("cacheIncluded");
    expect(turnEnd?.tokensEst).toBe(100);
  });

  it("models(): a listing command feeds the start form's dropdown; derived for `… acp` agents, explicit via modelsCommand", async () => {
    const list = ["zai-coding-plan/glm-5.3", "opencode/claude-fable-5", "opencode/gpt-6-astra", "", "kein modell"];
    const script = `process.stdout.write(${JSON.stringify(list.join("\n"))})`;
    // derived: the trailing "acp" becomes "models" (opencode: `opencode models`)
    const derived = createAdapter({ command: [process.execPath, "-e", script, "acp"] });
    expect((await derived.models?.() ?? []).map((m) => m.id)).toEqual(["zai-coding-plan/glm-5.3", "opencode/claude-fable-5", "opencode/gpt-6-astra"]);
    // no derivation without a trailing "acp" — empty catalog, not an error
    expect(await createAdapter({ command: ["x"] }).models?.()).toEqual([]);
    const explicit = createAdapter({ command: ["x"], modelsCommand: [process.execPath, "-e", script] });
    expect((await explicit.models?.() ?? []).map((m) => m.id)).toEqual(["zai-coding-plan/glm-5.3", "opencode/claude-fable-5", "opencode/gpt-6-astra"]);
    // a failing command throws — the catalog route catches and shows free text
    const failing = createAdapter({ command: ["x"], modelsCommand: [process.execPath, "-e", "process.exit(1)"] });
    await expect(failing.models?.()).rejects.toThrow();
  });


  it("Nutzerwunsch 27.11.2026: das modelsCommand läuft mit env/envFiles — Provider-Keys erreichen auch den Katalog", async () => {
    const script = 'if (process.env.ZAI_API_KEY === "test-key") process.stdout.write("zai/glm-5.3\\n")';
    const adapter = createAdapter({ command: ["x"], env: { ZAI_API_KEY: "test-key" }, modelsCommand: [process.execPath, "-e", script] });
    expect((await adapter.models?.() ?? []).map((m) => m.id)).toEqual(["zai/glm-5.3"]);
    const ohne = createAdapter({ command: ["x"], modelsCommand: [process.execPath, "-e", script] });
    expect(await ohne.models?.()).toEqual([]);
  });
});
