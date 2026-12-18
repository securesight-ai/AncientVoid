import { describe, expect, it } from "vitest";
import { createHttp } from "../../src/shared/session/http.ts";

type Sent = { path: string; auth: string | undefined };

function instance(token: () => string, answer: unknown) {
  const sent: Sent[] = [];
  const http = createHttp({
    token,
    send: async (path, init) => {
      sent.push({ path, auth: init.headers.authorization });
      return new Response(JSON.stringify(answer), { status: 200 });
    },
  });
  return { http, sent };
}

describe("createHttp (T112.127: ein Zugang je App-Instanz)", () => {
  it("zwei Instanzen tragen je ihr eigenes Token und teilen nichts", async () => {
    const a = instance(() => "token-a", { who: "a" });
    const b = instance(() => "token-b", { who: "b" });
    expect(await a.http.api("/api/x")).toEqual({ who: "a" });
    expect(await b.http.api("/api/x")).toEqual({ who: "b" });
    expect(a.sent).toEqual([{ path: "/api/x", auth: "Bearer token-a" }]);
    expect(b.sent).toEqual([{ path: "/api/x", auth: "Bearer token-b" }]);
  });

  it("liest das Token bei jedem Aufruf neu (Kontowechsel greift sofort)", async () => {
    let token = "alt";
    const { http, sent } = instance(() => token, {});
    await http.api("/api/y");
    token = "neu";
    await http.api("/api/y");
    expect(sent.map((s) => s.auth)).toEqual(["Bearer alt", "Bearer neu"]);
  });

  it("Fehlerantwort wird zum Fehler mit Status und Code", async () => {
    const http = createHttp({
      token: () => "t",
      send: async () => new Response(JSON.stringify({ code: "x", error: "kaputt" }), { status: 403 }),
    });
    await expect(http.api("/api/z")).rejects.toMatchObject({ status: 403, code: "x" });
  });

  it("eine Ablehnung des Hubs trägt ihren Satz und ihren Code am Fehler — message vor detail (EPIC-P117 T117.12)", async () => {
    const http = createHttp({
      token: () => "t",
      send: async (path) =>
        new Response(
          JSON.stringify(path === "/satz" ? { error: "consent_stale", message: "Die Freigabe ist veraltet." } : { error: "x", detail: "Alt" }),
          { status: 409 },
        ),
    });
    await expect(http.api("/satz")).rejects.toMatchObject({ status: 409, error: "consent_stale", detail: "Die Freigabe ist veraltet." });
    await expect(http.api("/detail")).rejects.toMatchObject({ status: 409, error: "x", detail: "Alt" });
  });

  it("204 liefert undefined, stamped liefert den Zeitstempel", async () => {
    const http = createHttp({
      token: () => "t",
      send: async (path) =>
        path === "/leer"
          ? new Response(null, { status: 204 })
          : new Response("1", { status: 200, headers: { "X-AncientVoid-Cached-At": "2026-12-18" } }),
    });
    expect(await http.api("/leer")).toBeUndefined();
    expect(await http.stamped("/zahl")).toEqual({ data: 1, cachedAt: "2026-12-18" });
  });
});
