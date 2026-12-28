import { afterEach, beforeEach, describe, expect, it } from "vitest";
import Fastify, { type FastifyInstance } from "fastify";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { gunzipSync } from "node:zlib";
import { registerCompression } from "../src/composition/app-compression.ts";
import { registerStatic } from "../src/composition/app-static.ts";

const BIG = "const wert = 1;\n".repeat(2000);

describe("Auslieferung: gepackt und mit richtiger Haltbarkeit", () => {
  let dir: string;
  let app: FastifyInstance;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "av-static-"));
    await mkdir(join(dir, "assets"));
    await writeFile(join(dir, "assets", "index-MMpoXEoe.js"), BIG);
    await writeFile(join(dir, "assets", "artwork-tempel.webp"), Buffer.alloc(5000));
    await writeFile(join(dir, "index.html"), "<html></html>");
    await writeFile(join(dir, "sw.js"), BIG);
    app = Fastify();
    registerCompression(app);
    app.get("/api/gross", async () => ({ text: BIG }));
    app.get("/api/klein", async () => ({ ok: true }));
    app.get("/api/strom", async (_req, reply) => reply.type("text/event-stream").send(Readable.from(["data: ", BIG])));
    await registerStatic(app, { pwaDir: dir } as Parameters<typeof registerStatic>[1]);
  });
  afterEach(async () => {
    await app.close();
    await rm(dir, { recursive: true, force: true });
  });
  const get = (url: string, headers: Record<string, string> = { "accept-encoding": "gzip, br" }) => app.inject({ method: "GET", url, headers });

  it("packt Bundle und große Projektionen, der Inhalt bleibt gleich", async () => {
    const js = await get("/assets/index-MMpoXEoe.js");
    expect(js.headers["content-encoding"]).toBe("gzip");
    expect(js.rawPayload.length).toBeLessThan(BIG.length / 10);
    expect(gunzipSync(js.rawPayload).toString()).toBe(BIG);
    const json = await get("/api/gross");
    expect(json.headers["content-encoding"]).toBe("gzip");
    expect(JSON.parse(gunzipSync(json.rawPayload).toString())).toEqual({ text: BIG });
  });

  it("lässt in Ruhe, was nicht gepackt werden darf oder nichts spart", async () => {
    expect((await get("/api/gross", {})).json()).toEqual({ text: BIG });
    expect((await get("/api/gross", { "accept-encoding": "gzip;q=0" })).headers["content-encoding"]).toBeUndefined();
    for (const url of ["/api/klein", "/api/strom", "/assets/artwork-tempel.webp"]) expect((await get(url)).headers["content-encoding"]).toBeUndefined();
    const part = await get("/assets/index-MMpoXEoe.js", { "accept-encoding": "gzip", range: "bytes=0-9" });
    expect(part.statusCode).toBe(206);
    expect(part.payload).toBe(BIG.slice(0, 10));
  });

  it("eine fehlende Datei eines älteren Builds ist 404, keine App-Seite (sim/P0036)", async () => {
    const gone = await get("/assets/TerminalPage-ALTERHAS.js");
    expect(gone.statusCode).toBe(404);
    expect(gone.headers["content-type"]).not.toContain("text/html");
    // Adressen der App selbst bekommen weiter die Seite.
    const route = await get("/terminal");
    expect(route.statusCode).toBe(200);
    expect(route.headers["content-type"]).toContain("text/html");
  });

  it("nur Dateien mit Inhalts-Hash gelten als unveränderlich", async () => {
    expect((await get("/assets/index-MMpoXEoe.js")).headers["cache-control"]).toContain("immutable");
    for (const url of ["/", "/sw.js", "/assets/artwork-tempel.webp"]) expect((await get(url)).headers["cache-control"]).toBe("public, max-age=0");
  });
});
