/** EPIC-P104 T104.4 — hubctl player gegen einen Stub-Hub (api.ts liest ENV beim Import, daher Umwege). */

import { createServer, type Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const seen: { method: string; url: string; body: string }[] = [];
let server: Server;
let playerCommand: (args: string[]) => Promise<void>;

async function captureLog(fn: () => Promise<void>): Promise<string> {
  const lines: string[] = [];
  const original = console.log;
  console.log = (...args: unknown[]) => void lines.push(args.join(" "));
  try {
    await fn();
  } finally {
    console.log = original;
  }
  return lines.join("\n");
}

beforeAll(async () => {
  server = createServer((req, res) => {
    let body = "";
    req.on("data", (c: Buffer) => (body += c.toString()));
    req.on("end", () => {
      seen.push({ method: req.method ?? "", url: req.url ?? "", body });
      res.setHeader("content-type", "application/json");
      if (req.url === "/api/player/tabs") {
        res.end(JSON.stringify([{ id: "player", labelKey: "media.tab_player", kind: "bridge", order: 20 }]));
      } else if (req.url === "/api/player" && req.method === "GET") {
        res.end(JSON.stringify({ status: { status: "running", capabilities: ["play"], device: "ok" }, snapshot: null }));
      } else if (req.url === "/api/player/paste" && req.method === "POST") {
        res.end(JSON.stringify({ ok: true, record: { id: "00000000-0000-4000-8000-000000000001", url: JSON.parse(body).url, at: new Date(0).toISOString(), ok: true } }));
      } else {
        res.statusCode = 404;
        res.end(JSON.stringify({ error: "nicht gefunden" }));
      }
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  process.env.ANCIENTVOID_URL = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  ({ playerCommand } = await import("../src/player.ts"));
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  delete process.env.ANCIENTVOID_URL;
});

describe("hubctl player (EPIC-P104 T104.4)", () => {
  it("status und tabs gegen den Stub", async () => {
    const out = await captureLog(() => playerCommand(["tabs"]));
    expect(out).toContain("bridge");
    expect(out).toContain("media.tab_player");
    const status = await captureLog(() => playerCommand(["status"]));
    expect(status).toContain("status=running");
  });

  it("paste sendet die URL an die Route", async () => {
    const url = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";
    const out = await captureLog(() => playerCommand(["paste", url]));
    expect(out).toContain(`ok ${url}`);
    const sent = seen.find((s) => s.url === "/api/player/paste");
    expect(JSON.parse(sent!.body)).toEqual({ url });
  });

  it("unbekannter Unterbefehl nutzt den Usage-Pfad (Exit 2)", async () => {
    let code: number | undefined;
    // usage() ruft process.exit(2) — im Test abgefangen, damit der Lauf nicht stirbt.
    const original = process.exit;
    process.exit = ((c?: number) => {
      code = c;
      throw new Error("exit");
    }) as typeof process.exit;
    try {
      await expect(playerCommand(["davon-mal-drei"])).rejects.toThrow("exit");
    } finally {
      process.exit = original;
    }
    expect(code).toBe(2);
  });
});
