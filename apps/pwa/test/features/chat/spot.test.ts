import { describe, expect, it, vi } from "vitest";
import { SNIPPET_MARK_CLOSE as ZU, SNIPPET_MARK_OPEN as AUF } from "@ancientvoid/contracts";

vi.mock("preact/hooks", async () => (await import("../../support/hook-runtime.ts")).hooks);

import { entryAt, foundWords, snippetPieces } from "../../../src/features/chat/domain/spot.ts";
import type { ChatConversation } from "../../../src/features/chat/application/conversation.ts";
import type { ChatEntry } from "../../../src/features/chat/domain/transcript.ts";

const { renderHook, settle } = await import("../../support/hook-runtime.ts");
const { useChatJump } = await import("../../../src/features/chat/application/use-chat-jump.ts");

const frage = (seq: number): ChatEntry => ({ kind: "question", seq, ts: "", text: "?", attachments: [] });
const antwort = (seq: number, endSeq: number): ChatEntry => ({ kind: "answer", seq, endSeq, ts: "", text: "!", suggestions: [], blobRef: null, files: [] });

describe("Fundstelle", () => {
  it("trennt Fundwörter vom Text und nennt jedes einmal", () => {
    const snippet = `Die ${AUF}Rosen${ZU} und ${AUF}Rosen${ZU} am ${AUF}Zaun${ZU}`;
    expect(snippetPieces(snippet).filter((piece) => piece.hit).map((piece) => piece.text)).toEqual(["Rosen", "Rosen", "Zaun"]);
    expect(snippetPieces(snippet).map((piece) => piece.text).join("")).toBe("Die Rosen und Rosen am Zaun");
    expect(foundWords(snippet)).toEqual(["Rosen", "Zaun"]);
    expect(snippetPieces("ohne Fund")).toEqual([{ text: "ohne Fund", hit: false }]);
  });

  it("findet den Eintrag auch mitten in einer gefügten Antwort und nach einer verborgenen Ansage", () => {
    const entries = [frage(2), antwort(5, 9), frage(20)];
    expect(entryAt(entries, 7)?.seq).toBe(5);
    expect(entryAt(entries, 12)?.seq).toBe(20);
    expect(entryAt(entries, 99)?.seq).toBe(20);
    expect(entryAt([], 1)).toBeNull();
  });
});

describe("Sprung vom Treffer zur Nachricht", () => {
  function aufbau() {
    const state = { sessionId: "alt", loading: false, entries: [frage(1)] };
    const reach = vi.fn(async () => undefined);
    const at = { sessionId: "alt", seq: null as number | null };
    const view = renderHook(() => useChatJump({ state: () => state, reach } as unknown as ChatConversation, at.sessionId, at.seq));
    return { state, reach, at, view };
  }

  it("wartet, bis das andere Gespräch wirklich dasteht", async () => {
    const { state, reach, at, view } = aufbau();
    view.result.aim({ sessionId: "neu", seq: 7, words: ["Rosen"] });
    at.sessionId = "neu"; at.seq = 7;
    view.rerender();
    state.sessionId = "neu"; state.loading = true;
    view.rerender();
    await settle();
    expect(reach).not.toHaveBeenCalled();
    state.loading = false;
    view.rerender();
    await settle();
    expect(reach).toHaveBeenCalledWith(7);
    expect(view.rerender().spot).toEqual({ seq: 7, words: ["Rosen"] });
  });

  it("springt bei einem zweiten Tipp auf denselben Treffer noch einmal hin", async () => {
    const { at, view } = aufbau();
    at.seq = 1;
    view.rerender();
    await settle();
    const erst = view.rerender().spot;
    view.result.aim({ sessionId: "alt", seq: 1, words: [] });
    view.rerender();
    await settle();
    expect(view.rerender().spot).not.toBe(erst);
  });

  it("zeigt das Nächstliegende, wenn der ältere Teil nicht zu holen ist", async () => {
    const { reach, at, view } = aufbau();
    reach.mockRejectedValue(new Error("Netz weg"));
    at.seq = 1;
    view.rerender();
    await settle();
    expect(view.rerender().spot?.seq).toBe(1);
  });
});
