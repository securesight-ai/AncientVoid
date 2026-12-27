import { describe, expect, it } from "vitest";
import { chatStyleMarker, stripChatStyleMarker } from "../../src/chat/style-marker.ts";

describe("chat: Stil-Marker (contracts)", () => {
  it("entfernt nur den Marker am Ende und trimmt die Anzeige", () => {
    expect(chatStyleMarker("ausfuehrlich")).toBe("[[av-chat-stil:ausfuehrlich]]");
    expect(stripChatStyleMarker("  Was kostet Laden?  \n\n[[av-chat-stil:kurz]]")).toBe("Was kostet Laden?");
    expect(stripChatStyleMarker("Der Marker [[av-chat-stil:kurz]] steht mitten im Text")).toBe("Der Marker [[av-chat-stil:kurz]] steht mitten im Text");
    expect(stripChatStyleMarker("Ohne Marker  ")).toBe("Ohne Marker");
  });

  it("lässt unbekannte oder doppelte Marker stehen", () => {
    expect(stripChatStyleMarker("Text [[av-chat-stil:sehr-lang]]")).toBe("Text [[av-chat-stil:sehr-lang]]");
    expect(stripChatStyleMarker("Text [[av-chat-stil:kurz]] [[av-chat-stil:kurz]]")).toBe("Text [[av-chat-stil:kurz]]");
  });
});
