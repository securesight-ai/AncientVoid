import { describe, expect, it } from "vitest";
import type { EmittedStreamFrame } from "@ancientvoid/contracts";
import { liveIsSettled, liveWithFrames, NO_LIVE } from "../../../src/features/chat/domain/live-text.ts";
import type { ChatEntry } from "../../../src/features/chat/domain/transcript.ts";

const frame = (over: Partial<EmittedStreamFrame>): EmittedStreamFrame => ({
  turnId: "t1",
  stream: "assistant",
  seq: 0,
  text: "Hallo",
  final: false,
  ...over,
});

const frage = (seq: number): ChatEntry => ({ kind: "question", seq, ts: "2026-12-28T10:00:00Z", text: `Frage ${seq}`, attachments: [] });
const antwort = (seq: number, text: string, blobRef: string | null = null): ChatEntry => ({
  kind: "answer", seq, endSeq: seq, ts: "2026-12-28T10:00:05Z", text, blobRef,
});

describe("chat: die wachsende Antwort (domain)", () => {
  it("sammelt Teiltexte des Antwortstroms und lässt Denk-Teiltexte weg", () => {
    let live = NO_LIVE;
    live = liveWithFrames(live, [frame({ text: "Sonnenlicht " }), frame({ seq: 1, text: "ist weiß" })]);
    expect(live.text).toBe("Sonnenlicht ist weiß");
    expect(live.turnId).toBe("t1");
    live = liveWithFrames(live, [frame({ stream: "thinking", text: "Überlegung" })]);
    expect(live.text).toBe("Sonnenlicht ist weiß");
  });

  it("fängt bei einer neuen Rahmenfolge neu an und hält den Text nach dem letzten Rahmen", () => {
    let live = liveWithFrames(NO_LIVE, [frame({ text: "Anfang" })]);
    live = liveWithFrames(live, [frame({ turnId: "t2", text: "Neuer Block" })]);
    expect(live.text).toBe("Neuer Block");
    live = liveWithFrames(live, [frame({ turnId: "t2", seq: 1, text: " – Ende", final: true })]);
    expect(live.text).toBe("Neuer Block – Ende");
    expect(live.turnId).toBe("");
  });

  it("übergeben wird erst, wenn die Antwort zu dieser Frage da ist", () => {
    const live = liveWithFrames(NO_LIVE, [frame({ text: "Ein langer Antworttext" })]);
    // Die vorige Antwort steht vor der Frage: die Blase bleibt, sonst verschwände sie mitten im Satz.
    expect(liveIsSettled(live, [frage(1), antwort(2, "früher"), frage(3)])).toBe(false);
    // Ausgelagerte Antwort: im Ereignis steht nur der Anfang, der Volltext fehlt noch.
    expect(liveIsSettled(live, [frage(3), antwort(9, "Ein langer …", "sha256:abc")])).toBe(false);
    // Volltext da: die Blase gibt ab.
    expect(liveIsSettled(live, [frage(3), antwort(9, "Ein langer Antworttext")])).toBe(true);
    expect(liveIsSettled(NO_LIVE, [frage(3), antwort(9, "text")])).toBe(false);
  });
});
