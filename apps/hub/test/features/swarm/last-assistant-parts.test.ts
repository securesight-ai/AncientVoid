import { describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import type { SessionsService as SessionManager } from "../../../src/features/sessions/application/sessions-service.ts";
import { createSwarmSessionPort } from "../../../src/features/swarm/infrastructure/swarm-session-port.ts";

// BUG-0471: Der ACP-Adapter meldet eine Antwort in Abschnitten (alle 1,5 s, BUG-0033). Der Plan des
// Koordinators ist die Nachricht aus allen; aus Abschnitten gelesen bliebe er halb und endete als plan_unreadable.
describe("swarm session port: lastAssistant aus Abschnitten", () => {
  it("liefert die letzte Antwort als eine Nachricht, wenn sie in Abschnitten kam", async () => {
    const dir = await mkdtemp(join(tmpdir(), "av-swarm-abschnitte-"));
    try {
      const store = new EventStore(dir);
      const sid = "s1";
      await store.initSession(sid);
      const abschnitte = ['```swarm\n{"tasks":[{"id":"T1","title":"x"', ',"prompt":"p","adapter":"dummy","model":null,"dependsOn":[]}]}', "\n```"];
      for (const [i, text] of abschnitte.entries()) {
        await store.append(sid, [{ seq: i + 1, ts: new Date().toISOString(), sessionId: sid, type: "assistant", summary: text.slice(0, 120), payload: { text }, blobRef: null }]);
      }
      const sessions = {
        get: (id: string) => (id === sid ? { id } : undefined),
        tail: (id: string, after: number, limit?: number) => store.tail(id, after, limit),
        readBlob: (id: string, hash: string) => store.readBlob(id, hash),
      } as unknown as SessionManager;

      const last = await createSwarmSessionPort({ sessions }).lastAssistant(sid);

      expect(last?.text).toBe(abschnitte.join(""));
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
