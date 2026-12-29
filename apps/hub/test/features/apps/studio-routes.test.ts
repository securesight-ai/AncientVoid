import Fastify from "fastify";
import { Readable } from "node:stream";
import type { IncomingMessage } from "node:http";
import { describe, expect, it } from "vitest";
import { registerStudioRoutes } from "../../../src/features/apps/presentation/studio.routes.ts";

/**
 * AncientStudio-Brücke: der Hub reicht acht lesende und vierzehn schreibende Pfade an den
 * Panel-Socket weiter — nur wenn `ANCIENTVOID_STUDIO=1`. Getestet wird die Route mit einer
 * aufgezeichneten Gegenstelle (kein Socket, kein Panel).
 */
type Call = { method: string; path: string; body: string | undefined };

function fakePanel(status: (method: string, path: string) => number, chunk = "{\"ok\":true}") {
  const calls: Call[] = [];
  const send = async (method: "GET" | "POST", path: string, body?: string): Promise<IncomingMessage> => {
    calls.push({ method, path, body });
    const stream = Object.assign(Readable.from([Buffer.from(chunk)]), { statusCode: status(method, path) });
    return stream as unknown as IncomingMessage;
  };
  return { calls, send };
}

async function app(send: ReturnType<typeof fakePanel>["send"], enabled: boolean) {
  const instance = Fastify();
  registerStudioRoutes(instance, send, enabled);
  await instance.ready();
  return instance;
}

describe("apps/studio: Brücke zum Panel (AncientStudio)", () => {
  it("ohne Schalter meldet `installed` aus und jeder Aufruf ist 404 — nichts erreicht das Panel", async () => {
    const panel = fakePanel(() => 200);
    const instance = await app(panel.send, false);
    const installed = await instance.inject({ method: "GET", url: "/api/apps/studio/installed" });
    expect(installed.statusCode).toBe(200);
    expect(installed.json()).toEqual({ enabled: false });
    expect(installed.headers["cache-control"]).toBe("no-store");
    expect((await instance.inject({ method: "GET", url: "/api/apps/studio/stand" })).statusCode).toBe(404);
    expect((await instance.inject({ method: "POST", url: "/api/apps/studio/start" })).statusCode).toBe(404);
    expect(panel.calls).toEqual([]);
    await instance.close();
  });

  it("Lesen reicht den Pfad ohne doppelten Schrägstrich weiter und trägt Kopf und MIME der Route", async () => {
    const panel = fakePanel(() => 200);
    const instance = await app(panel.send, true);
    const stand = await instance.inject({ method: "GET", url: "/api/apps/studio/stand" });
    expect(stand.statusCode).toBe(200);
    expect(stand.headers["content-type"]).toContain("application/json");
    expect(stand.headers["cache-control"]).toBe("private, no-store");
    expect(stand.headers["x-content-type-options"]).toBe("nosniff");
    expect(stand.body).toBe("{\"ok\":true}");
    expect(panel.calls).toEqual([{ method: "GET", path: "/stand", body: undefined }]);
    await instance.close();
  });

  it("jeder lesende Pfad hat seinen MIME-Typ; Video bleibt Video", async () => {
    const panel = fakePanel(() => 200);
    const instance = await app(panel.send, true);
    const mime = async (path: string) =>
      (await instance.inject({ method: "GET", url: `/api/apps/studio/${path}` })).headers["content-type"] ?? "";
    expect(await mime("filme")).toContain("application/json");
    expect(await mime("film")).toContain("video/mp4");
    expect(await mime("szene")).toContain("video/mp4");
    expect(await mime("animatic")).toContain("video/mp4");
    expect(await mime("motiv")).toContain("image/png");
    expect(await mime("poster")).toContain("image/jpeg");
    expect(await mime("projekt")).toContain("application/json");
    await instance.close();
  });

  it("Kennungen werden vor dem Weiterreichen geprüft: falsche Form ist 404 ohne Aufruf", async () => {
    const panel = fakePanel(() => 200);
    const instance = await app(panel.send, true);
    for (const path of ["schnitt/0", "schnitt/12abc", "schnitt/1234567890"]) {
      expect((await instance.inject({ method: "GET", url: `/api/apps/studio/${path}` })).statusCode, path).toBe(404);
    }
    for (const path of ["clip/Kein-Clip", "clip/zu-kurz", "artikel/" + "x".repeat(81) + "-0123456789abcdef"]) {
      expect((await instance.inject({ method: "GET", url: `/api/apps/studio/${path}` })).statusCode, path).toBe(404);
    }
    expect(panel.calls).toEqual([]);
    const clip = await instance.inject({
      method: "GET",
      url: "/api/apps/studio/clip/mein-clip-0123456789abcdef",
    });
    expect(clip.statusCode).toBe(200);
    expect(clip.headers["content-type"]).toContain("video/mp4");
    const artikel = await instance.inject({
      method: "GET",
      url: "/api/apps/studio/artikel/notiz-abcdef0123456789",
    });
    expect(artikel.headers["content-type"]).toContain("text/plain;charset=utf-8");
    const schnitt = await instance.inject({ method: "GET", url: "/api/apps/studio/schnitt/42" });
    expect(schnitt.statusCode).toBe(200);
    expect(panel.calls.map((c) => c.path)).toEqual([
      "/clip/mein-clip-0123456789abcdef",
      "/artikel/notiz-abcdef0123456789",
      "/schnitt/42",
    ]);
    await instance.close();
  });

  it("ein abgelehntes Panel reicht seine 4xx durch, alles andere wird 502 — der Body kommt nie durch", async () => {
    const panel = fakePanel((_method, path) => (path === "/montage" ? 422 : path === "/stand" ? 500 : 200));
    const instance = await app(panel.send, true);
    const klareAblehnung = await instance.inject({
      method: "POST",
      url: "/api/apps/studio/montage",
      payload: { rev: 1 },
    });
    expect(klareAblehnung.statusCode).toBe(422);
    expect(klareAblehnung.body).toBe("");
    expect((await instance.inject({ method: "GET", url: "/api/apps/studio/stand" })).statusCode).toBe(502);
    await instance.close();
  });

  it("ist das Panel nicht erreichbar, antwortet die Brücke 503 mit Grund statt mit einem Absturz", async () => {
    const instance = await app(async () => {
      throw new Error("connect ENOENT /run/user/1000/ancientstudio-panel/panel.sock");
    }, true);
    const res = await instance.inject({ method: "GET", url: "/api/apps/studio/filme" });
    expect(res.statusCode).toBe(503);
    expect(res.json()).toEqual({ error: "Studio offline" });
    await instance.close();
  });

  it("Schreiben ohne Körper geht als leerer POST, mit Körper als JSON-Text; zu groß und falsche Form kommen nicht durch", async () => {
    const panel = fakePanel(() => 202);
    const instance = await app(panel.send, true);
    const status = await instance.inject({ method: "POST", url: "/api/apps/studio/status" });
    expect(status.statusCode).toBe(202);
    expect(status.headers["content-type"]).toContain("text/plain");
    const projekt = await instance.inject({
      method: "POST",
      url: "/api/apps/studio/projekt",
      payload: { name: "Kurzfilm" },
    });
    expect(projekt.statusCode).toBe(202);
    expect(projekt.headers["content-type"]).toContain("application/json");
    expect(panel.calls).toEqual([
      { method: "POST", path: "/status", body: undefined },
      { method: "POST", path: "/projekt", body: "{\"name\":\"Kurzfilm\"}" },
    ]);
    expect(
      (
        await instance.inject({
          method: "POST",
          url: "/api/apps/studio/version",
          headers: { "content-type": "application/json" },
          payload: JSON.stringify("nur text"),
        })
      ).statusCode,
    ).toBe(400);
    expect(
      (
        await instance.inject({
          method: "POST",
          url: "/api/apps/studio/bild",
          payload: { text: "x".repeat(25_000) },
        })
      ).statusCode,
    ).toBe(413);
    expect(panel.calls).toHaveLength(2);
    await instance.close();
  });

  it("mit Schalter meldet `installed` eingeschaltet", async () => {
    const panel = fakePanel(() => 200);
    const instance = await app(panel.send, true);
    expect((await instance.inject({ method: "GET", url: "/api/apps/studio/installed" })).json()).toEqual({
      enabled: true,
    });
    await instance.close();
  });
});
