import { describe, expect, it } from "vitest";
import { ATTENTION_MS, pushSeen } from "../../src/app/push-presence.ts";

/** sim/P0083: Wann ein Fenster sagen darf, der Mensch habe die Nachricht gesehen. Im Zweifel nein. */
describe("pushSeen — sieht der Mensch diese Nachricht gerade?", () => {
  const now = 1_000_000;
  const at = (hash: string, over: { visible?: boolean; touchedAt?: number } = {}) => ({ hash, visible: true, touchedAt: now - 1000, ...over });

  it("im Chat nur die offene Unterhaltung", () => {
    expect(pushSeen("s1", at("#/chat/s1"), now)).toBe(true);
    expect(pushSeen("s1", at("#/chat/s1/seq/12"), now)).toBe(true);
    expect(pushSeen("s1", at("#/chat/s2"), now)).toBe(false);
    expect(pushSeen("s1", at("#/chat"), now)).toBe(false);
    expect(pushSeen("", at("#/chat"), now)).toBe(false);
  });

  it("liegt das Handy seit einer Minute unberührt da, zählt das nicht als gesehen", () => {
    expect(pushSeen("s1", at("#/chat/s1", { touchedAt: now - ATTENTION_MS + 1 }), now)).toBe(true);
    expect(pushSeen("s1", at("#/chat/s1", { touchedAt: now - ATTENTION_MS }), now)).toBe(false);
  });

  it("die klassische Ansicht zeigt Glocke und Hinweis selbst, solange sie sichtbar ist (BUG-0223)", () => {
    expect(pushSeen("s1", at("#/"), now)).toBe(true);
    expect(pushSeen("s1", at("#/sessions/anders", { touchedAt: 0 }), now)).toBe(true);
    expect(pushSeen("s1", at("#/", { visible: false }), now)).toBe(false);
  });

  it("ein verdecktes Fenster hat nie etwas gesehen", () => {
    expect(pushSeen("s1", at("#/chat/s1", { visible: false }), now)).toBe(false);
  });
});
