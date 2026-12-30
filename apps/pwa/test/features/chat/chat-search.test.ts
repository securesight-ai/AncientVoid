import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ConversationHit, ConversationMeaningResponse, ConversationSearchResponse } from "@ancientvoid/contracts";
import { createChatSearch, NO_SEARCH, type ChatSearchState } from "../../../src/features/chat/application/chat-search.ts";
import type { ChatSearchPort } from "../../../src/features/chat/application/ports.ts";

const JETZT = new Date(2026, 11, 30, 15, 20);

const hit = (sessionId: string, sure = true): ConversationHit => ({ sessionId, title: sessionId, archived: false, updatedAt: "2026-12-29T10:00:00Z", sure, count: 1, spots: [] });
const found = (results: ConversationHit[], more: Partial<ConversationSearchResponse> = {}): ConversationSearchResponse => ({ query: "", corrected: [], results, meaning: false, ...more });

function aufbau(antworten: { words?: (q: string, from: Date | null) => Promise<ConversationSearchResponse>; meaning?: () => Promise<ConversationMeaningResponse> } = {}) {
  const words = vi.fn<ChatSearchPort["words"]>((asked) => (antworten.words ?? (async () => found([])))(asked.q, asked.from));
  const meaning = vi.fn<ChatSearchPort["meaning"]>(() => (antworten.meaning ?? (async () => ({ status: "ready", results: [] })))());
  let state: ChatSearchState = NO_SEARCH;
  const search = createChatSearch({ port: { words, meaning }, project: () => "/srv/chat", now: () => JETZT, publish: (next) => { state = next; } });
  return { search, words, meaning, state: () => state };
}

describe("Suche im Verlauf", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("wartet beim Tippen kurz und fragt nur nach dem letzten Stand", async () => {
    const { search, words, state } = aufbau({ words: async () => found([hit("a"), hit("b", false)]) });
    search.type("Ke");
    search.type("Kerze");
    expect(state()).toMatchObject({ text: "Kerze", phase: "searching" });
    await vi.advanceTimersByTimeAsync(300);
    expect(words).toHaveBeenCalledTimes(1);
    expect(words.mock.calls[0]![0]).toEqual({ project: "/srv/chat", q: "Kerze", from: null, to: null });
    expect(state()).toMatchObject({ phase: "ready", answered: true, sure: [{ sessionId: "a" }], maybe: [{ sessionId: "b" }], meaning: "none" });
  });

  it("fragt bei einem einzelnen Buchstaben und bei leerem Feld nicht", async () => {
    const { search, words, state } = aufbau();
    search.type("H");
    search.type("  ");
    await vi.advanceTimersByTimeAsync(300);
    expect(words).not.toHaveBeenCalled();
    expect(state()).toEqual({ ...NO_SEARCH, text: "  " });
  });

  it("behält die alten Treffer, bis die neuen da sind, und verwirft eine überholte Antwort", async () => {
    const langsam = Promise.withResolvers<ConversationSearchResponse>();
    const { search, words, state } = aufbau({ words: (q) => (q === "Kerze" ? Promise.resolve(found([hit("kerze")])) : q === "Kerzen" ? langsam.promise : Promise.resolve(found([hit("wachs")]))) });
    search.type("Kerze");
    await vi.advanceTimersByTimeAsync(300);
    search.type("Kerzen");
    await vi.advanceTimersByTimeAsync(300);
    expect(state()).toMatchObject({ phase: "searching", sure: [{ sessionId: "kerze" }] });
    search.type("Kerzenwachs");
    expect(words.mock.calls[1]![1].aborted).toBe(true);
    await vi.advanceTimersByTimeAsync(300);
    langsam.resolve(found([hit("überholt")]));
    await vi.advanceTimersByTimeAsync(0);
    expect(state()).toMatchObject({ phase: "ready", sure: [{ sessionId: "wachs" }] });
  });

  it("schickt eine Zeitangabe als Zeitraum mit und sucht nur den Rest", async () => {
    const { search, words, state } = aufbau({ words: async () => found([hit("a")]) });
    search.type("gestern Kerze");
    await vi.advanceTimersByTimeAsync(300);
    expect(words.mock.calls[0]![0]).toEqual({ project: "/srv/chat", q: "Kerze", from: new Date(2026, 11, 29), to: new Date(2026, 11, 30) });
    expect(state().period?.phrase).toBe("gestern");
    search.dropPeriod();
    await vi.advanceTimersByTimeAsync(300);
    expect(state()).toMatchObject({ text: "Kerze", period: null });
    expect(words.mock.calls[1]![0]).toMatchObject({ q: "Kerze", from: null });
  });

  it("sucht im ganzen Verlauf weiter, wenn im Zeitraum nichts ist, und sagt es", async () => {
    const { search, state } = aufbau({ words: async (_q, from) => found(from ? [] : [hit("letzte-woche")]) });
    search.type("gestern Kerze");
    await vi.advanceTimersByTimeAsync(300);
    expect(state()).toMatchObject({ phase: "ready", widened: true, sure: [{ sessionId: "letzte-woche" }] });
  });

  it("ein Tag ohne Gespräche bleibt leer, statt alles zu zeigen", async () => {
    const { search, words, state } = aufbau();
    search.type("gestern");
    await vi.advanceTimersByTimeAsync(300);
    expect(words).toHaveBeenCalledTimes(1);
    expect(state()).toMatchObject({ phase: "ready", widened: false, sure: [], maybe: [] });
  });

  it("sucht von selbst nach dem Sinn, wenn die Wörter nicht reichen, und zeigt nichts doppelt", async () => {
    const { search, meaning, state } = aufbau({
      words: async () => found([hit("vielleicht", false)], { meaning: true }),
      meaning: async () => ({ status: "ready", results: [hit("gemeint", false), hit("vielleicht", false)] }),
    });
    search.type("das mit dem Tier");
    await vi.advanceTimersByTimeAsync(300);
    expect(meaning).not.toHaveBeenCalled();
    expect(state().meaning).toBe("searching");
    await vi.advanceTimersByTimeAsync(1000);
    expect(meaning).toHaveBeenCalledTimes(1);
    expect(state()).toMatchObject({ meaning: "done", maybe: [{ sessionId: "gemeint" }, { sessionId: "vielleicht" }] });
  });

  it("bietet die Suche nach dem Sinn neben klaren Treffern nur an", async () => {
    const { search, meaning, state } = aufbau({ words: async () => found([hit("a")], { meaning: true }), meaning: async () => ({ status: "ready", results: [hit("a", false), hit("b", false)] }) });
    search.type("Kerze");
    await vi.advanceTimersByTimeAsync(3000);
    expect(meaning).not.toHaveBeenCalled();
    expect(state().meaning).toBe("offered");
    search.askMeaning();
    await vi.advanceTimersByTimeAsync(0);
    expect(state()).toMatchObject({ meaning: "done", sure: [{ sessionId: "a" }], maybe: [{ sessionId: "b" }] });
  });

  it("wer weitertippt, bricht die Suche nach dem Sinn ab", async () => {
    const offen = Promise.withResolvers<ConversationMeaningResponse>();
    const { search, meaning, state } = aufbau({ words: async (q) => found(q === "Tier" ? [] : [hit("a")], { meaning: q === "Tier" }), meaning: () => offen.promise });
    search.type("Tier");
    await vi.advanceTimersByTimeAsync(1500);
    expect(meaning).toHaveBeenCalledTimes(1);
    search.type("Tiere");
    expect(meaning.mock.calls[0]![1].aborted).toBe(true);
    await vi.advanceTimersByTimeAsync(300);
    offen.resolve({ status: "ready", results: [hit("zu-spät")] });
    await vi.advanceTimersByTimeAsync(0);
    expect(state()).toMatchObject({ sure: [{ sessionId: "a" }], maybe: [], meaning: "none" });
  });

  it.each([["silent"], ["unavailable"]] as const)("sagt ehrlich, wenn die Suche nach dem Sinn nicht antwortet (%s)", async (status) => {
    const { search, state } = aufbau({ words: async () => found([], { meaning: true }), meaning: async () => ({ status, results: [] }) });
    search.type("Tier");
    await vi.advanceTimersByTimeAsync(1500);
    expect(state().meaning).toBe("silent");
  });

  it("nennt einen Ausfall und versucht es auf Wunsch noch einmal", async () => {
    let weg = true;
    const { search, state } = aufbau({ words: async () => { if (weg) throw new Error("Netz weg"); return found([hit("a")]); } });
    search.type("Kerze");
    await vi.advanceTimersByTimeAsync(300);
    expect(state()).toMatchObject({ phase: "failed", sure: [] });
    weg = false;
    search.now();
    await vi.advanceTimersByTimeAsync(0);
    expect(state()).toMatchObject({ phase: "ready", sure: [{ sessionId: "a" }] });
  });

  it("die Eingabetaste sucht sofort, aber nicht doppelt", async () => {
    const { search, words } = aufbau({ words: async () => found([hit("a")]) });
    search.type("Kerze");
    search.now();
    await vi.advanceTimersByTimeAsync(0);
    expect(words).toHaveBeenCalledTimes(1);
    search.now();
    await vi.advanceTimersByTimeAsync(300);
    expect(words).toHaveBeenCalledTimes(1);
  });

  it("nach dem Leeren steht nichts mehr da und es läuft nichts nach", async () => {
    const { search, words, state } = aufbau({ words: async () => found([hit("a")]) });
    search.type("Kerze");
    search.type("");
    await vi.advanceTimersByTimeAsync(300);
    expect(words).not.toHaveBeenCalled();
    expect(state()).toEqual(NO_SEARCH);
  });
});
