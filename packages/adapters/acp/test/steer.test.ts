import { describe, expect, it } from "vitest";
import { chmodSync } from "node:fs";
import { waitFor } from "@ancientvoid/adapter-testkit";
import { createAdapter } from "../src/index.ts";
import { agent, context, texts } from "./adapter.support.ts";

chmodSync(agent, 0o755);
const kinds = (ctx: ReturnType<typeof context>) => ctx.events.map((e) => (e.payload as { kind?: string }).kind);

describe("acp adapter — Lenken im laufenden Zug (ADR-0085)", () => {
  it("sagt midTurnInput nur zu, wenn die Config eine Methode nennt; nur Erweiterungsmethoden sind erlaubt", () => {
    expect(createAdapter({ command: [agent] }).capabilities().midTurnInput).toBeUndefined();
    expect(createAdapter({ command: [agent], steerMethod: "_test/steer" }).capabilities().midTurnInput).toBe(true);
    expect(() => createAdapter({ command: [agent], steerMethod: "session/prompt" })).toThrow();
  });

  it("reicht die Nachricht in den laufenden Zug: ein Zug, eine Antwort, nichts vorgemerkt", async () => {
    const turns: string[] = [];
    const ctx = context({ turns });
    const adapter = createAdapter({ command: [agent], steerMethod: "_test/steer" });
    const handle = await adapter.start({ adapter: "acp", project: process.cwd(), prompt: "LENKBAR" }, ctx);
    await waitFor(() => ctx.frames.length > 0, 5_000);
    expect(await adapter.steer(handle, { kind: "prompt", text: "bitte kürzer" }, ctx)).toMatchObject({ ok: true });
    await waitFor(() => turns.includes("idle"), 8_000);
    expect(turns).toEqual(["working", "idle"]);
    expect(texts(ctx.events, "assistant")).toEqual(["Antwort auf: LENKBAR · ACP · gelenkt: bitte kürzer"]);
    expect(kinds(ctx)).not.toContain("acp.queued");
    await adapter.stop(handle, ctx);
  });

  it("lehnt der Agent ab, geht die Nachricht als nächster Zug — sichtbar und genau einmal", async () => {
    const turns: string[] = [];
    const ctx = context({ turns });
    const adapter = createAdapter({ command: [agent], steerMethod: "_test/steer" });
    const handle = await adapter.start({ adapter: "acp", project: process.cwd(), prompt: "DENKPAUSE" }, ctx);
    await waitFor(() => ctx.frames.length > 0, 5_000);
    expect(await adapter.steer(handle, { kind: "prompt", text: "Hallo" }, ctx)).toMatchObject({ ok: true });
    expect(kinds(ctx)).toContain("acp.steer_refused");
    await waitFor(() => turns.filter((t) => t === "idle").length === 2, 12_000);
    expect(texts(ctx.events, "assistant")).toEqual(["Antwort auf: DENKPAUSE · ACP", "Antwort auf: Hallo · ACP"]);
    await adapter.stop(handle, ctx);
  });
});
