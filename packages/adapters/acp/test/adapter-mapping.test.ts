import { describe, expect, it } from "vitest";
import { waitFor } from "@ancientvoid/adapter-testkit";
import { createAdapter } from "../src/index.ts";
import { JsonRpcConnection as AcpConnection } from "@ancientvoid/adapter-jsonrpc";
import { UpdateMapper } from "../src/normalize.ts";
import { agent, context, texts } from "./adapter.support.ts";

describe("ACP JSON-RPC and update mapping", () => {
  it("answers the agent's requests, ignores log noise, reports stray results", async () => {
    const written: string[] = [];
    const stray: unknown[] = [];
    const noise: string[] = [];
    const conn = new AcpConnection((l) => written.push(l), {
      onNotification: () => undefined,
      onRequest: async (method) => ({ echoed: method }),
      onStrayResult: (r) => stray.push(r),
      onNoise: (l) => noise.push(l),
    });
    conn.feed('{"jsonrpc":"2.0","id":7,"method":"session/request_permission","params":{}}\r\nnpm warn something\n{"jsonrpc":"2.0","id":99,"result":{"stopReason":"end_turn"}}\n');
    await new Promise((r) => setTimeout(r, 0));
    expect(JSON.parse(written[0]!)).toEqual({ jsonrpc: "2.0", id: 7, result: { echoed: "session/request_permission" } });
    expect(noise).toEqual(["npm warn something"]);
    expect(stray).toEqual([{ stopReason: "end_turn" }]);
  });

  it("a completed call that ends in a non-zero exit code is an error (dsh)", () => {
    const mapper = new UpdateMapper("x");
    const text = (t: string) => [{ type: "content" as const, content: { type: "text" as const, text: t } }];
    const [failed] = mapper.map({ sessionUpdate: "tool_call_update", toolCallId: "a", status: "completed", content: text("[stderr]\ncat: x: No such file\n[exit code: 1]") });
    const [ok] = mapper.map({ sessionUpdate: "tool_call_update", toolCallId: "b", status: "completed", content: text("fine\n[exit code: 0]") });
    expect(failed?.payload).toMatchObject({ isError: true });
    expect(ok?.payload).toMatchObject({ isError: false });
  });

  it("an unknown update kind is reported once, not dropped", () => {
    const mapper = new UpdateMapper("x");
    expect(mapper.map({ sessionUpdate: "hologram" })).toHaveLength(1);
    expect(mapper.map({ sessionUpdate: "hologram" })).toHaveLength(0);
  });
});

describe("acp attachments (T7.10)", () => {
  it("an image becomes an image block when the agent takes images", async () => {
    const turns: string[] = [];
    const ctx = context({ turns });
    const { mkdtempSync, writeFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const { tmpdir } = await import("node:os");
    const dir = mkdtempSync(join(tmpdir(), "acp-att-"));
    writeFileSync(join(dir, "img"), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    await createAdapter({ command: [agent] }).start(
      { adapter: "acp", project: process.cwd(), prompt: "Schau", attachments: [{ id: "c".repeat(64), name: "bild.png", mimeType: "image/png", kind: "image", bytes: 4, path: join(dir, "img"), text: null, method: null }] },
      ctx,
    );
    await waitFor(() => turns.includes("idle"));
    expect(texts(ctx.events, "assistant")[0]).toContain("[image]");
    expect(texts(ctx.events, "assistant")[0]).toContain("(als Datei übergeben)");
  });
  it("dsh preset: models() lists every provider/model over ACP instead of the removed `--profile models`", async () => {
    // `command` replaces dsh's command line, the preset still selects the ACP catalog path.
    const adapter = createAdapter({ preset: "dsh", command: [agent] });
    const models = await adapter.models!();
    expect(models.map((m) => m.id)).toEqual(expect.arrayContaining(["cloud/gross", "lokal/glm-5.3"]));
  });
  it("maki preset: `maki models` prints nothing, so models() asks the ACP session for the catalog", async () => {
    const adapter = createAdapter({ preset: "maki", command: [agent] });
    const models = await adapter.models!();
    expect(models.map((m) => m.id)).toEqual(expect.arrayContaining(["cloud/gross", "lokal/glm-5.3"]));
  });
  it("BUG-0059: dsh does not claim image input (it reads attachments as OCR text), other presets keep it", () => {
    expect(createAdapter({ preset: "dsh" }).capabilities().features.images).toBe(false);
    expect(createAdapter({ preset: "dsh" }).capabilities().features.files).toBe(true);
    expect(createAdapter({ preset: "opencode" }).capabilities().features.images).toBe(true);
  });
});
