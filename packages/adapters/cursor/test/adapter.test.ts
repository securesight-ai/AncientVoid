import { describe, expect, it } from "vitest";
import { chmodSync } from "node:fs";
import type { AdapterContext, EmittedEvent } from "@ancientvoid/contracts";
import { makeRecordingContext, waitFor } from "@ancientvoid/adapter-testkit";
import { ProcessRunner } from "@ancientvoid/workers";
import { createAdapter } from "../src/index.ts";
import { standIn } from "../../../../e2e/support/stand-in.ts";

const agent = standIn("cursor-agent");
chmodSync(agent, 0o755);

function context(turns?: string[]) {
  const runner = new ProcessRunner();
  return makeRecordingContext({
    spawnWorker: (cmd, o) => runner.spawn({ name: "cursor-test", cwd: process.cwd(), cmd, ...(o?.env ? { env: o.env } : {}) }),
    ...(turns ? { turn: (state: "working" | "idle") => turns.push(state) } : {}),
  } as Partial<AdapterContext>);
}

const kind = (events: EmittedEvent[], k: string) => events.find((e) => (e.payload as { kind?: string }).kind === k);
const texts = (events: EmittedEvent[]) => events.filter((e) => e.type === "assistant").map((e) => (e.payload as { text?: string }).text);

describe("cursor adapter", () => {
  it("capabilities: hub-Resume freigeschaltet (Weitermachen)", () => {
    const caps = createAdapter({ command: [agent].join(" ") }).capabilities();
    expect(caps.resume).toMatchObject({ ref: "native", hub: true });
    expect(caps.resume?.argv).toContain("{sessionId}");
  });

  it("headless: ein Zug ohne Menschen in Standardform, ohne die extraArgs der Registrierung (ADR-0140, live 01.12.2026)", () => {
    expect(createAdapter({ command: "cursor-agent", extraArgs: ["--eigene", "1"] }).capabilities().headless).toEqual({
      argv: ["cursor-agent", "-p", "--output-format", "text", "--trust", "--force", "--", "{prompt}"],
      model: ["--model", "{model}"],
    });
    expect(createAdapter({ mode: "plan" }).capabilities().headless?.argv).toEqual(["cursor-agent", "-p", "--output-format", "text", "--trust", "--force", "--mode", "plan", "--", "{prompt}"]);
  });

  it("promptloses Resume bleibt idle — kein Worker, nächster Prompt resumed", async () => {
    const ctx = context();
    const adapter = createAdapter({ command: [agent].join(" ") });
    const handle = await adapter.start(
      { adapter: "cursor", project: process.cwd(), args: { resumeSessionId: "chat_idle_1" } },
      ctx,
    );
    expect(handle).toEqual({ sessionId: ctx.sessionId });
    expect(ctx.events.some((e) => (e.payload as { kind?: string }).kind === "cursor.result")).toBe(false);
    expect(await adapter.steer(handle, { kind: "prompt", text: "Weiter" }, ctx)).toEqual({ ok: true });
    await waitFor(() => texts(ctx.events).length === 1);
    expect(texts(ctx.events)[0]).toContain("(fortgesetzt)");
    await adapter.stop(handle, ctx);
  });

  it("ein Zug: stream-json wird gemappt, native chatId landet im Resume-Pfad", async () => {
    const turns: string[] = [];
    const ctx = context(turns);
    const adapter = createAdapter({ command: [agent].join(" "), mode: "ask" });
    // command ist ein String — der Adapter ruft spawnWorker(cmd) mit Array
    const handle = await adapter.start({ adapter: "cursor", project: process.cwd(), prompt: "Hallo" }, ctx);
    await waitFor(() => ctx.events.some((e) => (e.payload as { kind?: string }).kind === "cursor.result"));
    expect(texts(ctx.events)[0]).toContain("Antwort auf: Hallo · cursor");
    const meta = kind(ctx.events, "cursor.native_session");
    expect((meta?.payload as { nativeSessionId?: string }).nativeSessionId).toMatch(/^chat_/);
    expect(ctx.events.find((e) => (e.payload as { kind?: string }).kind === "cursor.result")?.tokensEst).toBe(1542);
    // Follow-up resumed die native chatId
    expect(await adapter.steer(handle, { kind: "prompt", text: "Nochmal" }, ctx)).toEqual({ ok: true });
    await waitFor(() => texts(ctx.events).length === 2);
    expect(texts(ctx.events)[1]).toContain("(fortgesetzt)");
    await adapter.stop(handle, ctx);
  });

  it("ein fehlschlagender Zug bleibt lesbar (ADR-0015) und der Prozess-Exit ist sichtbar", async () => {
    const ctx = context();
    await createAdapter({ command: [agent].join(" ") }).start({ adapter: "cursor", project: process.cwd(), prompt: "FEHLER" }, ctx);
    await waitFor(() => ctx.events.some((e) => (e.payload as { kind?: string }).kind === "cursor.result"));
    expect(kind(ctx.events, "cursor.result")?.payload).toMatchObject({ isError: true });
    await waitFor(() => ctx.events.some((e) => e.summary.includes("exited with code 1")));
  });

  it("ohne Modell läuft der Konto-Default auf out-of-usage — der Adapter setzt --model auto", async () => {
    const ctx = context();
    await createAdapter({ command: [agent].join(" ") }).start({ adapter: "cursor", project: process.cwd(), prompt: "Hallo" }, ctx);
    await waitFor(() => ctx.events.some((e) => (e.payload as { kind?: string }).kind === "cursor.model"));
    expect(kind(ctx.events, "cursor.model")?.payload).toMatchObject({ model: "auto" });
  });

  it("out-of-usage wird als Kontingent-Fehler sichtbar, nicht als Rauschen (BUG-0149)", async () => {
    const ctx = context();
    await createAdapter({ command: [agent].join(" ") }).start(
      { adapter: "cursor", project: process.cwd(), prompt: "LIMIT" },
      ctx,
    );
    await waitFor(() => ctx.events.some((e) => (e.payload as { kind?: string }).kind === "provider.error"));
    expect(kind(ctx.events, "provider.error")?.payload).toMatchObject({ category: "quota", provider: "cursor" });
    expect(kind(ctx.events, "provider.error")?.summary).toContain("Kontingent");
    expect(ctx.events.some((e) => (e.payload as { kind?: string }).kind === "cursor.noise")).toBe(false);
  });

  it("models() listet den Katalog des CLIs auf (id - Label, live-Format)", async () => {
    const adapter = createAdapter({ command: [agent].join(" ") });
    const models = (await adapter.models?.()) ?? [];
    expect(models.map((m) => m.id)).toEqual(["auto", "claude-sonnet-5", "gpt-5.3-codex"]);
    expect(models[0]).toMatchObject({ label: "Auto (default)" });
  });

  it("meldet den Anmeldefehler auf stderr vor der ersten nativen Session", async () => {
    const ctx = context();
    await createAdapter({ command: agent }).start({ adapter: "cursor", project: process.cwd(), prompt: "CURSOR_ANMELDUNG" }, ctx);
    await waitFor(() => ctx.events.some((event) => event.summary.includes("exited with code 1")));
    expect(kind(ctx.events, "provider.error")?.payload).toMatchObject({ provider: "cursor", category: "auth" });
    expect(kind(ctx.events, "cursor.native_session")).toBeUndefined();
  });
});
