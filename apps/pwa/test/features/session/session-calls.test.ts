import { describe, expect, it, vi } from "vitest";
import type { ArtifactRef } from "@ancientvoid/contracts";
import type { SessionAwareApi } from "../../../src/features/session/application/ports.ts";
import { queueActions } from "../../../src/features/session/application/use-queue.ts";
import { reviewActions } from "../../../src/features/session/application/use-review-actions.ts";
import { artifactCalls } from "../../../src/features/session/application/use-artifact-calls.ts";

const fake = (calls: Record<string, unknown>) => calls as Partial<SessionAwareApi> as SessionAwareApi;

describe("Sitzungs-Aufrufe der application/ (N25)", () => {
  it("queueActions bindet die Sitzung an jeden Aufruf", async () => {
    const api = fake({ sessionQueue: vi.fn(async () => []), removeQueued: vi.fn(async () => ({})), sendQueuedNow: vi.fn(async () => ({})), editQueued: vi.fn(async () => ({})) });
    const q = queueActions(api, "s1");
    await q.list();
    await q.remove("a");
    await q.sendNow("b");
    await q.edit("c", { move: "front" });
    expect(api.sessionQueue).toHaveBeenCalledWith("s1");
    expect(api.removeQueued).toHaveBeenCalledWith("s1", "a");
    expect(api.sendQueuedNow).toHaveBeenCalledWith("s1", "b");
    expect(api.editQueued).toHaveBeenCalledWith("s1", "c", { move: "front" });
  });

  it("reviewActions holt Vorschau und Sitzungen zusammen", async () => {
    const api = fake({ previewReviewFeedback: vi.fn(async () => ({ prompt: "p", needsAttachment: false })), sessions: vi.fn(async () => []) });
    const [preview, list] = await reviewActions(api, "s1").previewSend(["n1"]);
    expect(preview.prompt).toBe("p");
    expect(list).toEqual([]);
    expect(api.previewReviewFeedback).toHaveBeenCalledWith("s1", ["n1"]);
  });

  it("artifactCalls: Anhang vor Code-Datei, Miniatur nur wenn verlangt", async () => {
    const api = fake({
      attachment: vi.fn(async () => ({ bytes: 5 })),
      attachmentUrl: vi.fn(async () => "blob:a"),
      codeMeta: vi.fn(async () => ({ bytes: 9 })),
      codeRawUrl: vi.fn(async () => "raw:x"),
      toolImageBlobUrl: vi.fn(async () => "blob:t"),
    });
    const c = artifactCalls(api);
    const withAtt = { path: "p", name: "n", attachmentId: "a1" } as ArtifactRef;
    const plain = { path: "p", name: "n" } as ArtifactRef;
    expect(await c.load("t", withAtt, true)).toEqual({ status: "ok", url: "blob:a", bytes: 5 });
    expect(await c.load("t", withAtt, false)).toEqual({ status: "ok", url: undefined, bytes: 5 });
    expect(await c.load("t", plain, true)).toEqual({ status: "ok", url: "blob:t" });
    expect(await c.load("t", plain, false)).toEqual({ status: "ok", bytes: 9 });
    expect(await c.downloadUrl("t", withAtt)).toBe("blob:a");
    expect(await c.downloadUrl("t", plain)).toBe("raw:x");
    expect(api.codeRawUrl).toHaveBeenCalledWith("t", "p", "");
  });
});
