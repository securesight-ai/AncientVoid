import { describe, expect, it, vi } from "vitest";
import type { ApprovalRequest } from "@ancientvoid/contracts";

vi.mock("preact/hooks", async () => (await import("../../support/hook-runtime.ts")).hooks);

const { renderHook, settle } = await import("../../support/hook-runtime.ts");
const { useChatApprovals } = await import("../../../src/features/chat/application/use-chat-approvals.ts");
import type { ChatConversation } from "../../../src/features/chat/application/conversation.ts";

const approval = (overrides: Partial<ApprovalRequest> = {}): ApprovalRequest => ({
  id: "a1",
  sessionId: "s1",
  class: "write",
  action: "tool.bash",
  summary: "Ein Befehl möchte laufen",
  createdAt: "2026-12-27T10:00:00Z",
  timeoutAt: "2026-12-27T10:05:00Z",
  status: "pending",
  reasonRequired: false,
  reason: null,
  decidedAt: null,
  decidedByLabel: null,
  signature: null,
  ...overrides,
});

function fakeConversation(calls: { ids: string[] }, response: () => Promise<ApprovalRequest[]>): ChatConversation {
  return { approvals: (id: string) => { calls.ids.push(id); return response(); } } as unknown as ChatConversation;
}

describe("chat: Freigaben (Ablauf)", () => {
  it("fragt nur bei wartender Freigabe und lädt bei jedem Ereignisstoß nach", async () => {
    const calls = { ids: [] as string[] };
    let items = [approval()];
    const conv = fakeConversation(calls, async () => items);
    const view = renderHook(() => useChatApprovals(conv, "s1", false, 0));
    await settle();
    expect(calls.ids).toEqual([]);
    expect(view.result.items).toEqual([]);

    // wartend → laden; neuer changeSeq → noch einmal
    const waiting = renderHook(() => useChatApprovals(conv, "s1", true, 0));
    await settle();
    waiting.rerender();
    expect(calls.ids).toEqual(["s1"]);
    expect(waiting.result.items.map((one) => one.id)).toEqual(["a1"]);

    // Ein Fehlschlag erfindet nicht „nichts offen“: die Karte bleibt stehen.
    const broken = fakeConversation(calls, async () => { throw new Error("Hub weg"); });
    const kept = renderHook(() => useChatApprovals(broken, "s1", true, 0));
    await settle();
    kept.rerender();
    expect(kept.result.items).toEqual([]);
    waiting.unmount();
    kept.unmount();
  });

  it("verwirft eine späte Antwort, wenn die Freigabe nicht mehr wartet", async () => {
    let waiting = true;
    let resolve!: (rows: ApprovalRequest[]) => void;
    const pending = new Promise<ApprovalRequest[]>((done) => { resolve = done; });
    const conv = fakeConversation({ ids: [] }, () => pending);
    const view = renderHook(() => useChatApprovals(conv, "s1", waiting, 0));
    waiting = false;
    view.rerender();
    resolve([approval()]);
    await settle();
    view.rerender();
    expect(view.result.items).toEqual([]);
    view.unmount();
  });

  it("nimmt eine nach Entscheidung erneut geladene Liste ohne Status-Pending an", async () => {
    let items = [approval()];
    const conv = fakeConversation({ ids: [] }, async () => items);
    const view = renderHook(() => useChatApprovals(conv, "s1", true, 0));
    await settle();
    view.rerender();
    expect(view.result.items.length).toBe(1);
    items = [];
    view.result.reload();
    await settle();
    view.rerender();
    expect(view.result.items).toEqual([]);
    view.unmount();
  });
});
