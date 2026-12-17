import { createApprovalService } from "../src/features/approvals/index.ts";
import { describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { HubDatabase } from "../src/composition/db.ts";
import { EventStore } from "../src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../src/composition/adapter-registry.ts";
import { ProcessRunner } from "@ancientvoid/workers";
import { createAdapter as createDummy } from "@ancientvoid/adapter-dummy";
import { createHubApp } from "../src/composition/app.ts";
import { createSessionManager } from "./support/session-manager.ts";
import { wireIdentity, wireWebAuthn } from "../src/composition/identity.ts";
import { hubAppDeps } from "./support/hub-app-deps.ts";

describe("hub server — approval queue, real end-to-end (T2.4/T2.6, ADR-0007)", () => {
  async function buildApp() {
    const dir = await mkdtemp(join(tmpdir(), "ancientvoid-srv-approvals-"));
    const db = new HubDatabase(":memory:");
    const store = new EventStore(dir);
    const registry = new AdapterRegistry();
    registry.register("dummy", createDummy, {});
    const approvals = createApprovalService(db, 60_000);
    const sessions = createSessionManager({
                                          db: db,
                                          events: store,
                                          adapters: registry,
                                          workers: new ProcessRunner(),
                                          approvals: approvals,
                                        });
    const tokens = wireIdentity(db).tokens;
    const app = await createHubApp(hubAppDeps({ session: sessions,
      db, tokens,
      registry,
      auth: { tokens, enforceTailnetIdentity: false },
      approvals,
    }));
    return { app, tokens, approvals, cleanup: () => rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }) };
  }

  it("a steer(prompt) is parked as a pending write-class approval instead of reaching the adapter immediately", async () => {
    const { app, tokens, cleanup } = await buildApp();
    try {
      const deviceToken = tokens.issue("reviewer-phone").token;
      const created = await app.inject({
        method: "POST",
        url: "/api/sessions",
        headers: { authorization: `Bearer ${deviceToken}` },
        payload: { adapter: "dummy", project: "/tmp" },
      });
      const { id: sessionId } = created.json() as { id: string };

      const steer = await app.inject({
        method: "POST",
        url: `/api/sessions/${sessionId}/steer`,
        headers: { authorization: `Bearer ${deviceToken}` },
        payload: { kind: "prompt", text: "refactor the auth flow" },
      });
      expect(steer.statusCode).toBe(422); // ack.ok === false, same as any other rejected steer
      expect((steer.json() as { detail?: string }).detail).toMatch(/pending approval/);

      const list = await app.inject({
        method: "GET",
        url: "/api/approvals?status=pending",
        headers: { authorization: `Bearer ${deviceToken}` },
      });
      const pending = list.json() as { id: string; class: string; action: string; sessionId: string }[];
      expect(pending).toHaveLength(1);
      expect(pending[0]!.class).toBe("write");
      expect(pending[0]!.action).toBe("steer.prompt");
      expect(pending[0]!.sessionId).toBe(sessionId);

      // Not yet applied — the adapter never saw the prompt.
      const eventsBefore = await app.inject({
        method: "GET",
        url: `/api/sessions/${sessionId}/events`,
        headers: { authorization: `Bearer ${deviceToken}` },
      });
      expect(JSON.stringify(eventsBefore.json())).not.toContain("refactor the auth flow");
    } finally {
      await app.close().catch(() => undefined);
      await cleanup();
    }
  });

  it("approving the pending request really forwards the prompt to the adapter, signed by the approving device", async () => {
    const { app, tokens, cleanup } = await buildApp();
    try {
      const creatorToken = tokens.issue("reviewer-phone").token;
      const approverToken = tokens.issue("second-device").token;
      const created = await app.inject({
        method: "POST",
        url: "/api/sessions",
        headers: { authorization: `Bearer ${creatorToken}` },
        payload: { adapter: "dummy", project: "/tmp" },
      });
      const { id: sessionId } = created.json() as { id: string };
      await app.inject({
        method: "POST",
        url: `/api/sessions/${sessionId}/steer`,
        headers: { authorization: `Bearer ${creatorToken}` },
        payload: { kind: "prompt", text: "refactor the auth flow" },
      });
      const pendingList = (
        await app.inject({
          method: "GET",
          url: "/api/approvals?status=pending",
          headers: { authorization: `Bearer ${creatorToken}` },
        })
      ).json() as { id: string }[];
      const approvalId = pendingList[0]!.id;

      const decide = await app.inject({
        method: "POST",
        url: `/api/approvals/${approvalId}/decide`,
        headers: { authorization: `Bearer ${approverToken}` },
        payload: { decision: "approve" },
      });
      expect(decide.statusCode).toBe(200);
      const decided = decide.json() as { status: string; decidedByLabel: string; signature: string | null };
      expect(decided.status).toBe("approved");
      expect(decided.decidedByLabel).toBe("second-device"); // real device attribution, not the creator
      expect(decided.signature).not.toBeNull();

      // Real proof the adapter actually received it now (dummy emits a
      // "user" event echoing the steered text — see adapter-dummy/src/index.ts).
      let sawIt = false;
      for (let i = 0; i < 40 && !sawIt; i++) {
        const events = await app.inject({
          method: "GET",
          url: `/api/sessions/${sessionId}/events`,
          headers: { authorization: `Bearer ${creatorToken}` },
        });
        sawIt = JSON.stringify(events.json()).includes("refactor the auth flow");
        if (!sawIt) await new Promise((r) => setTimeout(r, 25));
      }
      expect(sawIt).toBe(true);
    } finally {
      await app.close().catch(() => undefined);
      await cleanup();
    }
  });

  it("rejecting the pending request never forwards the prompt", async () => {
    const { app, tokens, cleanup } = await buildApp();
    try {
      const deviceToken = tokens.issue("reviewer-phone").token;
      const created = await app.inject({
        method: "POST",
        url: "/api/sessions",
        headers: { authorization: `Bearer ${deviceToken}` },
        payload: { adapter: "dummy", project: "/tmp" },
      });
      const { id: sessionId } = created.json() as { id: string };
      await app.inject({
        method: "POST",
        url: `/api/sessions/${sessionId}/steer`,
        headers: { authorization: `Bearer ${deviceToken}` },
        payload: { kind: "prompt", text: "delete everything" },
      });
      const approvalId = (
        (
          await app.inject({
            method: "GET",
            url: "/api/approvals?status=pending",
            headers: { authorization: `Bearer ${deviceToken}` },
          })
        ).json() as { id: string }[]
      )[0]!.id;

      const decide = await app.inject({
        method: "POST",
        url: `/api/approvals/${approvalId}/decide`,
        headers: { authorization: `Bearer ${deviceToken}` },
        payload: { decision: "reject", reason: "not now" },
      });
      expect((decide.json() as { status: string }).status).toBe("rejected");

      await new Promise((r) => setTimeout(r, 100));
      const events = await app.inject({
        method: "GET",
        url: `/api/sessions/${sessionId}/events`,
        headers: { authorization: `Bearer ${deviceToken}` },
      });
      expect(JSON.stringify(events.json())).not.toContain("delete everything");

      // T2.8: the rejection itself is a real audit event on the SESSION's
      // own tail, not only a row in the separate approvals table — a
      // reviewer reading just this session's history must be able to see
      // that a prompt was requested and denied, and by whom.
      const decided = (events.json() as { payload: { kind?: string; status?: string; actor?: string } }[]).find(
        (e) => e.payload.kind === "session.approval_decided",
      );
      expect(decided).toBeDefined();
      expect(decided!.payload.status).toBe("rejected");
      expect(decided!.payload.actor).toBe("reviewer-phone");
    } finally {
      await app.close().catch(() => undefined);
      await cleanup();
    }
  });

  it("AC-P2-5-adjacent: a destructive approval is refused with 422 through the real route, never silently approved", async () => {
    const { app, tokens, approvals, cleanup } = await buildApp();
    try {
      const deviceToken = tokens.issue("reviewer-phone").token;
      const req = approvals.create("some-session", "destructive", "force-push", "force-push origin main");
      const decide = await app.inject({
        method: "POST",
        url: `/api/approvals/${req.id}/decide`,
        headers: { authorization: `Bearer ${deviceToken}` },
        payload: { decision: "approve", reason: "CI is broken" },
      });
      expect(decide.statusCode).toBe(422);
      expect(JSON.stringify(decide.json())).toMatch(/WebAuthn/);
    } finally {
      await app.close().catch(() => undefined);
      await cleanup();
    }
  });
});

describe("hub server — WebAuthn routes (T2.5)", () => {
  // Real cryptographic ceremonies (attestation/assertion) need an actual
  // browser + authenticator — verified live with Playwright's CDP virtual
  // authenticator against a real running hub (see EPIC-P2's T2.5 evidence),
  // not fabricated here. These tests cover the parts that don't require a
  // real ceremony: option-generation shape, and refusing to proceed
  // without a registered credential.
  async function buildApp() {
    const dir = await mkdtemp(join(tmpdir(), "ancientvoid-srv-webauthn-"));
    const db = new HubDatabase(":memory:");
    const store = new EventStore(dir);
    const registry = new AdapterRegistry();
    registry.register("dummy", createDummy, {});
    const approvals = createApprovalService(db, 60_000);
    const sessions = createSessionManager({ db: db, events: store, adapters: registry, workers: new ProcessRunner() });
    const tokens = wireIdentity(db).tokens;
    const webauthnStore = wireIdentity(db).webauthn;
    const app = await createHubApp(hubAppDeps({ session: sessions,
      db, tokens,
      registry,
      auth: { tokens, enforceTailnetIdentity: false },
      approvals,
      webauthn: wireWebAuthn(webauthnStore, { rpId: "localhost", rpName: "AncientVoid test", origin: "http://localhost" }, []),
    }));
    return { app, tokens, cleanup: () => rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }) };
  }

  it("register/options returns a real PublicKeyCredentialCreationOptionsJSON shape", async () => {
    const { app, tokens, cleanup } = await buildApp();
    try {
      const deviceToken = tokens.issue("phone-a").token;
      const res = await app.inject({
        method: "POST",
        url: "/api/webauthn/register/options",
        headers: { authorization: `Bearer ${deviceToken}` },
      });
      expect(res.statusCode).toBe(200);
      const body = res.json() as { rp: { id: string; name: string }; user: { name: string }; challenge: string };
      expect(body.rp.id).toBe("localhost");
      expect(body.user.name).toBe("phone-a");
      expect(typeof body.challenge).toBe("string");
      expect(body.challenge.length).toBeGreaterThan(10);
    } finally {
      await app.close().catch(() => undefined);
      await cleanup();
    }
  });

  it("assert-options refuses with a named reason when no passkey is registered for this device yet", async () => {
    const { app, tokens, cleanup } = await buildApp();
    try {
      const deviceToken = tokens.issue("phone-b").token;
      const created = await app.inject({
        method: "POST",
        url: "/api/sessions",
        headers: { authorization: `Bearer ${deviceToken}` },
        payload: { adapter: "dummy", project: "/tmp" },
      });
      const { id: sessionId } = created.json() as { id: string };
      const res = await app.inject({
        method: "POST",
        url: `/api/approvals/does-not-matter/webauthn/assert-options`,
        headers: { authorization: `Bearer ${deviceToken}` },
      });
      expect(res.statusCode).toBe(422);
      expect(JSON.stringify(res.json())).toMatch(/no passkey registered/);
      void sessionId;
    } finally {
      await app.close().catch(() => undefined);
      await cleanup();
    }
  });

  it("status reflects whether the caller's own device has a registered credential", async () => {
    const { app, tokens, cleanup } = await buildApp();
    try {
      const deviceToken = tokens.issue("phone-c").token;
      const res = await app.inject({
        method: "GET",
        url: "/api/webauthn/status",
        headers: { authorization: `Bearer ${deviceToken}` },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ registered: false });
    } finally {
      await app.close().catch(() => undefined);
      await cleanup();
    }
  });
});
