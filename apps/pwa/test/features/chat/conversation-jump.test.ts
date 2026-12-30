import { describe, expect, it } from "vitest";
import type { ChatEvent } from "../../../src/features/chat/domain/transcript.ts";
import { ev, harness, session } from "./conversation-harness.ts";

describe("chat: Sprung zu einer Nachricht (ADR-0191)", () => {
  it("holt für einen Sprung nur das Stück vor dem geladenen Fenster nach, lückenlos und ohne Doppeltes", async () => {
    const h = harness({ session: session({ lastSeq: 9000 }) });
    const frage = (seq: number) => ev(seq, "user", { text: `Frage ${seq}` });
    // Der Hub gibt höchstens 2000 Ereignisse je Anfrage.
    h.onEvents((afterSeq) => Array.from({ length: Math.min(2000, 9000 - afterSeq) }, (_, i) => frage(afterSeq + i + 1)));
    await h.conversation.openSession("s1");
    await h.conversation.reach(8000);
    expect(h.calls.events).toEqual([{ id: "s1", afterSeq: 7000 }]);
    await h.conversation.reach(4500);
    expect(h.calls.events.map((one) => one.afterSeq)).toEqual([7000, 4300, 6300]);
    expect(h.conversation.state().entries.map((entry) => entry.seq)).toEqual(Array.from({ length: 4700 }, (_, i) => 4301 + i));
  });

  it("mischt beim schnellen Durchklicken die Nachrichten zweier Gespräche nicht", async () => {
    const langsam = Promise.withResolvers<ChatEvent[]>();
    const h = harness();
    h.onEvents((_afterSeq, id) => (id === "erst" ? langsam.promise : [ev(1, "user", { text: "aus dem zweiten" })]));
    const erst = h.conversation.openSession("erst");
    const dann = h.conversation.openSession("dann");
    await dann;
    langsam.resolve([ev(2, "user", { text: "aus dem ersten" })]);
    await erst;
    h.push([]);
    expect(h.conversation.state()).toMatchObject({ sessionId: "dann", loading: false, entries: [{ text: "aus dem zweiten" }] });
  });

  it("meldet das Laden erst als fertig, wenn die neuen Nachrichten dastehen", async () => {
    const h = harness({ eventsBySession: { alt: [ev(1, "user", { text: "alt" })], neu: [ev(1, "user", { text: "neu" })] } });
    await h.conversation.openSession("alt");
    const fertigMit: string[] = [];
    h.conversation.subscribe((state) => { if (state.sessionId === "neu" && !state.loading) fertigMit.push(state.entries.map((entry) => entry.text).join()); });
    await h.conversation.openSession("neu");
    expect(new Set(fertigMit)).toEqual(new Set(["neu"]));
  });

  it("zeigt auch eine sehr lange Frage ganz und nur einmal", async () => {
    const frage = `Hier ist der Brief. ${"Zeile. ".repeat(900)}Ende`;
    const h = harness({ eventsBySession: { s1: [] }, blobs: { lang: `${frage}\n\n[[av-chat-stil:standard]]` } });
    await h.conversation.openSession("s1");
    await h.conversation.send(frage, "standard");
    expect(h.conversation.state().pending).toHaveLength(1);
    h.push([{ ...ev(1, "user", { truncated: true }), summary: "Hier ist der Brief.", blobRef: "sha256:lang" }]);
    await new Promise((ready) => setTimeout(ready, 0));
    expect(h.conversation.state()).toMatchObject({ entries: [{ kind: "question", text: frage }], pending: [] });
  });

  it("holt für den Sprung den Volltext genau dieser Nachricht, bevor es dorthin geht", async () => {
    const lang = (seq: number): ChatEvent => ({ ...ev(seq, "assistant", { truncated: true }), summary: "Anfang…", blobRef: `sha256:b${seq}` });
    const strom = Array.from({ length: 12 }, (_, i) => [ev(i * 2 + 1, "user", { text: `Frage ${i}` }), lang(i * 2 + 2)]).flat();
    const h = harness({ eventsBySession: { s1: strom }, blobs: Object.fromEntries(strom.map((one) => [`b${one.seq}`, `ganzer Text ${one.seq}`])) });
    await h.conversation.openSession("s1");
    await h.conversation.reach(4);
    expect(h.conversation.state().entries.find((entry) => entry.seq === 4)?.text).toBe("ganzer Text 4");
  });
});
