import { describe, expect, it, vi } from "vitest";
import { createApprovalsHttpClient } from "../../../src/features/approvals/infrastructure/api.ts";
import { passkeyStateFrom } from "../../../src/features/approvals/application/use-passkey.ts";

describe("destruktive Freigabe ohne Passkey (BUG-0483)", () => {
  it("was die Status-Anfrage über den Passkey dieses Geräts aussagt", () => {
    expect(passkeyStateFrom({ registered: true })).toBe("registered");
    expect(passkeyStateFrom({ registered: false })).toBe("none");
    // 501: Hub ohne WebAuthn · 403: Adresse ohne Zugangsweg — hier kann kein Passkey entstehen
    expect(passkeyStateFrom({ status: 501 })).toBe("unavailable");
    expect(passkeyStateFrom({ status: 403 })).toBe("unavailable");
    expect(passkeyStateFrom({ status: 0 })).toBeNull();
    expect(passkeyStateFrom({})).toBeNull();
  });

  it("die ausdrückliche Freigabe trägt die Markierung; Ablehnen, Status und Registrierung gehen ihre Wege", async () => {
    const calls: { path: string; init?: RequestInit }[] = [];
    const api = vi.fn(async (path: string, init?: RequestInit) => {
      calls.push({ path, init });
      return { id: "a1", status: "approved" };
    });
    const client = createApprovalsHttpClient({ api } as never, () => undefined);
    await client.decideApproval("a1", "approve", "weil", undefined, { withoutPasskey: true });
    await client.decideApproval("a1", "reject");
    await client.webauthnStatus();
    await client.webauthnRegisterOptions();
    await client.webauthnRegisterVerify({ id: "att" });
    expect(calls.map((c) => [c.path, c.init?.method ?? "GET", c.init?.body])).toEqual([
      ["/api/approvals/a1/decide", "POST", JSON.stringify({ decision: "approve", reason: "weil", withoutPasskey: true })],
      ["/api/approvals/a1/decide", "POST", JSON.stringify({ decision: "reject" })],
      ["/api/webauthn/status", "GET", undefined],
      ["/api/webauthn/register/options", "POST", "{}"],
      ["/api/webauthn/register/verify", "POST", JSON.stringify({ id: "att" })],
    ]);
  });
});
