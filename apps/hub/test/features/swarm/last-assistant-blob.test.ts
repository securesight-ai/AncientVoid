import { describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import type { SessionsService as SessionManager } from "../../../src/features/sessions/application/sessions-service.ts";
import { createSwarmSessionPort } from "../../../src/features/swarm/infrastructure/swarm-session-port.ts";

// Koordinator-Pläne > 4 KiB lagert der EventStore als Blob aus; der Port muss den Volltext liefern,
// sonst endet jeder längere Plan als plan_unreadable (Swarm „AncientVoid-Homepage“, 02.12.).
describe("swarm session port: lastAssistant über Blob-Grenze", () => {
  it("liefert den vollen Text einer ausgelagerten Assistent-Antwort", async () => {
    const dir = await mkdtemp(join(tmpdir(), "av-swarm-blob-"));
    try {
      const store = new EventStore(dir);
      const sid = "s1";
      await store.initSession(sid);
      const plan = "```swarm\n" + JSON.stringify({ tasks: [{ id: "T1", title: "x", prompt: "p".repeat(6000), adapter: "dummy", model: null, dependsOn: [] }] }) + "\n```";
      await store.append(sid, [{ seq: 1, ts: new Date().toISOString(), sessionId: sid, type: "assistant", summary: plan.slice(0, 120), payload: { text: plan }, blobRef: null }]);
      const sessions = {
        get: (id: string) => (id === sid ? { id } : undefined),
        tail: (id: string, after: number, limit?: number) => store.tail(id, after, limit),
        readBlob: (id: string, hash: string) => store.readBlob(id, hash),
      } as unknown as SessionManager;

      const last = await createSwarmSessionPort({ sessions }).lastAssistant(sid);

      expect(last?.text).toBe(plan);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
