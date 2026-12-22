import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeApi, frameWith, stubBrowser } from "./hook-frame.ts";

vi.mock("preact/hooks", async () => (await import("../../support/hook-runtime.ts")).hooks);

const { renderHook, settle } = await import("../../support/hook-runtime.ts");
const { useDiffReview } = await import("../../../src/features/session/application/use-diff-review.ts");

const note = (id: string, over: object = {}) => ({ id, text: id, status: "draft", anchorState: "ok", anchor: { path: "a.ts", startLine: 1, endLine: 1 }, ...over });
const device = { readReviewOutbox: () => [], writeReviewOutbox: () => undefined };

function setup(over: Record<string, unknown> = {}) {
  const api = fakeApi({
    sessionReviews: vi.fn(async () => ({ items: [note("n1"), note("n2", { anchorState: "stale" }), note("n3", { status: "done" })], journalSkippedLines: 2 })),
    createReviewNote: vi.fn(async () => ({})),
    updateReviewNote: vi.fn(async () => ({})),
    deleteReviewNote: vi.fn(async () => ({})),
    setReviewNoteStatus: vi.fn(async () => ({})),
    previewReviewFeedback: vi.fn(async () => ({ prompt: "Vorschau" })),
    sessions: vi.fn(async () => [{ id: "s2" }]),
    sendReviewFeedback: vi.fn(async () => ({ ok: true })),
    ...over,
  });
  const view = renderHook(() => useDiffReview("s1", null), frameWith(api, { device }));
  return { api, view };
}

beforeEach(() => stubBrowser(true));

describe("useDiffReview", () => {
  it("lädt die Notizen und trennt die sendbaren (Entwurf, nicht veraltet)", async () => {
    const { view } = setup();
    await settle();
    const r = view.rerender();
    expect(r.notes).toHaveLength(3);
    expect(r.skippedLines).toBe(2);
    expect(r.sendable.map((n) => n.id)).toEqual(["n1"]);
    expect(r.noteCount("a.ts")).toBe(3);
    view.unmount();
  });

  it("zeigt den Fehler beim Laden", async () => {
    const { view } = setup({ sessionReviews: async () => Promise.reject(new Error("kein Journal")) });
    await settle();
    expect(view.rerender().error).toBe("kein Journal");
    view.unmount();
  });

  it("schreibt über die Aktionen und liest danach neu", async () => {
    const { api, view } = setup();
    await settle();
    view.result.setNoteStatus("n1", "done");
    await settle();
    view.result.removeNote("n1");
    await settle();
    expect(api.setReviewNoteStatus).toHaveBeenCalledWith("s1", "n1", "done");
    expect(api.deleteReviewNote).toHaveBeenCalledWith("s1", "n1");
    expect((api.sessionReviews as ReturnType<typeof vi.fn>).mock.calls.length).toBeGreaterThanOrEqual(3);
    view.unmount();
  });

  it("zeigt die Vorschau samt Sitzungen, sendet mit der Operations-ID und schließt", async () => {
    const { api, view } = setup();
    await settle();
    view.rerender().setSelected(new Set(["n1"]));
    await view.rerender().openSend();
    expect(view.rerender()).toMatchObject({ sendOpen: true, sendPreview: "Vorschau" });
    expect(view.result.sessions).toEqual([{ id: "s2" }]);
    view.result.setTargetSessionId("s2");
    await view.rerender().send();
    const body = (api.sendReviewFeedback as ReturnType<typeof vi.fn>).mock.calls[0]![1];
    expect(body).toMatchObject({ noteIds: ["n1"], targetSessionId: "s2" });
    expect(body.operationId).toBeTruthy();
    expect(view.rerender()).toMatchObject({ sendOpen: false, sendBusy: false });
    expect(view.result.selected.size).toBe(0);
    view.unmount();
  });

  it("zeigt den Grund der Ablehnung, behält die Auswahl und sagt bei Netzfehler „unklar“", async () => {
    const { view } = setup({ sendReviewFeedback: async () => ({ ok: false, detail: "Ziel läuft" }) });
    await settle();
    view.rerender().setSelected(new Set(["n1"]));
    await view.rerender().send();
    expect(view.rerender()).toMatchObject({ sendError: "Ziel läuft", sendBusy: false });
    expect(view.result.selected.size).toBe(1);

    const broken = setup({ sendReviewFeedback: async () => Promise.reject(new Error("net")) });
    await settle();
    await broken.view.rerender().send();
    expect(broken.view.rerender().sendError).not.toBeNull();
    expect(broken.view.result.sendError).not.toBe("Ziel läuft");
  });

  it("sendet offline nicht", async () => {
    const { api, view } = setup();
    await settle();
    stubBrowser(false);
    await view.rerender().send();
    expect(api.sendReviewFeedback).not.toHaveBeenCalled();
    expect(view.rerender().sendError).not.toBeNull();
  });

  it("zeigt den Fehler der Vorschau", async () => {
    const { view } = setup({ previewReviewFeedback: async () => Promise.reject(new Error("keine Vorschau")) });
    await settle();
    await view.rerender().openSend();
    expect(view.rerender()).toMatchObject({ sendOpen: true, sendError: "keine Vorschau" });
  });
});
