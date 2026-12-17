import { describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Writable } from "node:stream";
import { HubDatabase } from "../../src/composition/db.ts";
import { EventStore } from "../../src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../../src/composition/adapter-registry.ts";
import { ProcessRunner } from "@ancientvoid/workers";
import { createHubApp, redactUrl } from "../../src/composition/app.ts";
import { createSessionManager } from "../../../../apps/hub/test/support/session-manager.ts";
import { TokenService } from "../../src/features/identity/infrastructure/tokens.ts";
import { hubAppDeps } from "../support/hub-app-deps.ts";


describe("no credentials in logs (BUG-0028, AC-P6-2)", () => {
  it("masks token query parameters", () => {
    expect(redactUrl("/api/events/abc/tail?token=s3cr3t")).toBe("/api/events/abc/tail?token=[redacted]");
    expect(redactUrl("/api/stt/stream?ticket=s3cr3t")).toBe("/api/stt/stream?ticket=[redacted]");
    expect(redactUrl("/x?a=1&token=s3cr3t&b=2")).toBe("/x?a=1&token=[redacted]&b=2");
    expect(redactUrl("/api/sessions")).toBe("/api/sessions");
    expect(redactUrl("/x?a=1&b=2#frag")).toBe("/x?a=1&b=2#frag");
  });

  it("masks a percent-encoded key or value the way the query parser reads it (BUG-0402)", () => {
    expect(redactUrl("/api/sessions?%74oken=s3cr3t")).toBe("/api/sessions?%74oken=[redacted]");
    expect(redactUrl("/api/sessions?to%6ben=s3cr3t")).toBe("/api/sessions?to%6ben=[redacted]");
    expect(redactUrl("/api/sessions?%74oken=%73%33cr3t&b=2")).toBe("/api/sessions?%74oken=[redacted]&b=2");
    expect(redactUrl("/api/sessions?access%5Ftoken=s3cr3t&ticket=%73%33cr3t")).toBe("/api/sessions?access%5Ftoken=[redacted]&ticket=[redacted]");
  });

  it("drops the whole query when a credential part cannot be decoded safely", () => {
    expect(redactUrl("/api/sessions?token=s3cr3t%ZZ&b=2")).toBe("/api/sessions");
    expect(redactUrl("/api/sessions?to%6b%ZZen=s3cr3t")).toBe("/api/sessions");
  });

  it("the request log never contains a token from the URL", async () => {
    const dir = await mkdtemp(join(tmpdir(), "ancientvoid-redact-"));
    const lines: string[] = [];
    const logStream = new Writable({
      write(chunk, _enc, cb) {
        lines.push(String(chunk));
        cb();
      },
    });
    const db = new HubDatabase(":memory:");
    const registry = new AdapterRegistry();
    const sessions = createSessionManager({
                                          db: db,
                                          events: new EventStore(dir),
                                          adapters: registry,
                                          workers: new ProcessRunner(),
                                        });
    const tokens = new TokenService(db);
    const token = tokens.issue("phone").token;
    const app = await createHubApp(hubAppDeps({ db,  session: sessions, tokens, registry, auth: { tokens, enforceTailnetIdentity: false }, logStream }));
    try {
      await app.inject({ method: "GET", url: `/api/sessions?token=${token}` });
      await app.inject({ method: "GET", url: `/api/sessions`, headers: { authorization: `Bearer ${token}` } });
      // BUG-0402: the key percent-encoded — the parser decodes it, so the device is authenticated.
      const encodedKey = await app.inject({ method: "GET", url: `/api/sessions?%74oken=${token}` });
      expect(encodedKey.statusCode).toBe(200);
      const encodedValue = await app.inject({ method: "GET", url: `/api/sessions?token=${encodeURIComponent(token)}` });
      expect(encodedValue.statusCode).toBe(200);
      const log = lines.join("");
      expect(log).toContain("/api/sessions?token=[redacted]");
      expect(log).toContain("/api/sessions?%74oken=[redacted]");
      expect(log).not.toContain(encodeURIComponent(token));
      expect(log).not.toContain(token);
    } finally {
      await app.close();
      await sessions.shutdown();
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });
});
