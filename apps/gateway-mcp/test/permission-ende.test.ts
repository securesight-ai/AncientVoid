import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const BRIDGE = fileURLToPath(new URL("../src/permission-main.ts", import.meta.url));

/** Ein Port, an dem sicher niemand lauscht — so sieht ein gestoppter Hub aus. */
function deadPort(): Promise<number> {
  return new Promise((resolve) => {
    const server = createServer();
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as { port: number };
      server.close(() => resolve(port));
    });
  });
}

describe("Freigabe-Brücke endet mit ihrem Client (P0020)", () => {
  it("eine offene Anfrage hält den Prozess nicht am Leben, wenn claude weg ist", async () => {
    const env = { ...process.env, ANCIENTVOID_HUB_URL: `http://127.0.0.1:${await deadPort()}`, ANCIENTVOID_BRIDGE_TOKEN: "t", ANCIENTVOID_SESSION_ID: "s" };
    const bridge = spawn(process.execPath, [BRIDGE], { env, stdio: ["pipe", "pipe", "inherit"] });
    const exited = new Promise<number | null>((resolve) => bridge.once("exit", (code) => resolve(code)));
    const send = (message: object) => bridge.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`);
    try {
      const ready = new Promise((resolve) => bridge.stdout.once("data", resolve));
      send({ id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "0" } } });
      await ready;
      send({ method: "notifications/initialized" });
      send({ id: 2, method: "tools/call", params: { name: "permission", arguments: { tool_name: "Bash", input: {} } } });
      bridge.stdin.end();

      const spaet = new Promise<string>((resolve) => setTimeout(() => resolve("läuft noch"), 5_000).unref());
      expect(await Promise.race([exited, spaet])).toBe(0);
    } finally {
      bridge.kill("SIGKILL");
    }
  }, 20_000);
});
