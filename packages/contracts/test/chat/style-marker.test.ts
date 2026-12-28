import { describe, expect, it } from "vitest";
import { chatStyleMarker, stripChatStyleMarker } from "../../src/chat/style-marker.ts";

describe("chat: Stil-Hinweis (contracts)", () => {
  it("ergänzt einen verständlichen Längenhinweis und entfernt ihn in der Anzeige wieder", () => {
    const prompt = withStyle("Was kostet Laden?", "kurz");
    expect(prompt).toContain("Bitte halte die Antwort kurz");
    expect(prompt).toContain("[[av-chat-stil:kurz]]");
    expect(stripChatStyleMarker(`  ${prompt}  `)).toBe("Was kostet Laden?");
  });

  it("lässt Hinweise mitten im Text stehen", () => {
    const middle = `Der Marker ${chatStyleMarker("kurz")} steht mitten im Text`;
    expect(stripChatStyleMarker(middle)).toBe(middle);
  });

  it("entfernt auch ältere reine Marker am Ende", () => {
    const text = "Text\n\n[[av-chat-stil:kurz]]";
    expect(stripChatStyleMarker(text)).toBe("Text");
  });
});

function withStyle(text: string, style: "kurz" | "standard" | "ausfuehrlich"): string {
  return `${text}

${chatStyleMarker(style)}`;
}
