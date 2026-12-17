import { describe, expect, it } from "vitest";
import type { NormalizedEvent, SessionRecord } from "@ancientvoid/contracts";
import { buildHandoverPrompt, HANDOVER_PROMPT_MAX } from "../../../src/features/sessions/domain/handover.ts";
import { SessionHandover, type SessionHandoverDeps } from "../../../src/features/sessions/application/handover-session.ts";

// BUG-0416: der volle Ursprungsauftrag überlebt Übergabe und Kettenübergabe.
const HASH = "a".repeat(64);
const LONG = `Auftrag ${"x".repeat(14_000)} ENDE`;

const prompt = (sessionId: string, text: string, blobRef: string | null = null): NormalizedEvent => ({
  seq: 1, ts: "2026-12-17T10:00:00.000Z", sessionId, type: "user", summary: text.slice(0, 100),
  payload: blobRef ? { truncated: true, bytes: text.length, preview: `{"kind":"session.prompt","text":"${text.slice(0, 40)}` } : { kind: "session.prompt", text }, blobRef,
});
const record = (id: string, handoverFrom: string | null = null) =>
  ({ id, adapter: "dummy", model: null, project: "/repo", workspaceMode: "direct", handoverFrom, title: null }) as unknown as SessionRecord;

function deps(records: SessionRecord[], events: Record<string, NormalizedEvent[]>): SessionHandoverDeps {
  return {
    live: new Map(), list: () => records,
    store: {
      replay: async (id: string) => events[id] ?? [],
      tail: async (id: string) => events[id] ?? [],
      readBlob: async () => Buffer.from(JSON.stringify({ kind: "session.prompt", text: LONG })),
    },
  } as unknown as SessionHandoverDeps;
}

describe("Ursprungsauftrag in der Übergabe (BUG-0416)", () => {
  it("nennt Wurzel-Session und Blob, wenn der Auftrag ausgelagert ist", () => {
    const text = buildHandoverPrompt([], { adapter: "claude", model: null, origin: { sessionId: "root", text: LONG, blobHash: HASH } });
    expect(text).toContain(`Voller Auftrag: GET /api/sessions/root/blobs/${HASH}`);
    expect(text).toContain("Auftrag xxx");
    expect(text.length).toBeLessThanOrEqual(HANDOVER_PROMPT_MAX);
  });

  it("draft liest den ausgelagerten Prompt der eigenen Session", async () => {
    const root = record("root");
    const draft = await new SessionHandover(deps([root], { root: [prompt("root", LONG, `sha256:${HASH}`)] })).draft("root");
    expect(draft.prompt).toContain(`blobs/${HASH}`);
    expect(draft.prompt).toContain("Auftrag xxx");
  });

  it("folgt handoverFrom bis zur Wurzel, statt den Übergabetext als Auftrag zu nehmen", async () => {
    const records = [record("root"), record("mid", "root"), record("leaf", "mid")];
    const events = {
      root: [prompt("root", LONG, `sha256:${HASH}`)],
      mid: [prompt("mid", "Übergabe: …\nUrsprünglicher Auftrag:\nAuftrag xxx…")],
      leaf: [prompt("leaf", "Übergabe: …\nUrsprünglicher Auftrag:\nÜbergabe: …")],
    };
    const draft = await new SessionHandover(deps(records, events)).draft("leaf");
    expect(draft.prompt).toContain("Ursprungs-Session: root");
    expect(draft.prompt).toContain(`/api/sessions/root/blobs/${HASH}`);
    expect(draft.prompt).toMatch(/Ursprünglicher Auftrag:\nAuftrag x+/);
  });

  it("übersteht einen Kreis in handoverFrom", async () => {
    const records = [record("a", "b"), record("b", "a")];
    const draft = await new SessionHandover(deps(records, { a: [prompt("a", "Kurz")] , b: [prompt("b", "Kurz")] })).draft("a");
    expect(draft.prompt).toContain("Ursprünglicher Auftrag:");
  });
});
