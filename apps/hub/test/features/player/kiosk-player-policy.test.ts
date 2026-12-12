import Fastify from "fastify";
import { describe, expect, it } from "vitest";
import type { TokenServiceApi } from "../../../src/features/identity/application/api.ts";
import { authHook } from "../../../src/shared/session/auth.ts";
import { policyHook } from "../../../src/composition/policy.ts";
import { KIOSK_COMPANION_CAPABILITY, KIOSK_PLAYER_COMMANDS } from "@ancientvoid/contracts";

describe("ADR-0148 kiosk player privilege", () => {
  it("allows only read and bounded transport calls for an opted-in companion", async () => {
    const kiosk = { label: "companion:kiosk", capabilities: [KIOSK_COMPANION_CAPABILITY] };
    const desktop = { label: "companion:desktop", capabilities: [] };
    const tokens = {
      identify: (value: string) => value === "fixture-kiosk" ? kiosk : value === "fixture-desktop" ? desktop : null,
      verify: (value: string) => value === "fixture-kiosk" || value === "fixture-desktop",
      issue: () => { throw new Error("this fixture does not issue tokens"); },
      hasHash: () => false,
      list: () => [],
      revoke: () => 0,
    } satisfies TokenServiceApi;
    const app = Fastify();
    const calls: unknown[] = [];
    app.addHook("preHandler", authHook({ tokens, enforceTailnetIdentity: false }));
    app.addHook("preHandler", policyHook(tokens));
    app.get("/api/player", () => ({ status: "running" }));
    app.post("/api/player/call", (req) => { calls.push(req.body); return { ok: true }; });
    app.post("/api/player/paste", () => ({ ok: true }));
    app.post("/api/approvals/example/decide", () => ({ ok: true }));
    app.post("/api/desktop/companion/call", () => ({ ok: true }));
    const headers = { authorization: "Bearer fixture-kiosk" };
    try {
      expect((await app.inject({ method: "GET", url: "/api/player", headers })).statusCode).toBe(200);
      for (const payload of Object.values(KIOSK_PLAYER_COMMANDS)) {
        expect((await app.inject({ method: "POST", url: "/api/player/call", headers, payload })).statusCode).toBe(200);
      }
      for (const payload of [
        { op: "history.clear" }, { op: "volume.adjust", params: { value: 100 } }, { op: "play", params: { url: "https://example.test/" } },
      ]) expect((await app.inject({ method: "POST", url: "/api/player/call", headers, payload })).statusCode).toBe(403);
      for (const url of ["/api/player/paste", "/api/approvals/example/decide", "/api/desktop/companion/call"]) {
        expect((await app.inject({ method: "POST", url, headers, payload: {} })).statusCode).toBe(403);
      }
      expect((await app.inject({ method: "GET", url: "/api/player?token=fixture-kiosk" })).statusCode).toBe(403);
      expect((await app.inject({ method: "GET", url: "/api/player", headers: { authorization: "Bearer fixture-desktop" } })).statusCode).toBe(403);
      expect(calls).toHaveLength(Object.keys(KIOSK_PLAYER_COMMANDS).length);
    } finally {
      await app.close();
    }
  });
});
