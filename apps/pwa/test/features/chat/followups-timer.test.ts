import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { h, options, render } from "preact";
import { REVIEW_OFFER } from "@ancientvoid/contracts";
import { setLanguageSetting } from "../../../src/shared/i18n/index.ts";
import { ChatFollowUps } from "../../../src/features/chat/presentation/ChatFollowUps.tsx";
import { MiniNode, miniDocument } from "../../support/mini-dom.ts";

(options as { requestAnimationFrame?: (run: () => void) => void }).requestAnimationFrame = (run) => void setTimeout(run, 0);
const settle = async (): Promise<void> => {
  for (let turn = 0; turn < 10; turn++) await new Promise((resolve) => setTimeout(resolve, 0));
};

describe("Chat: Review-Knopf mit Restzeit (ADR-0194)", () => {
  beforeEach(() => {
    const storage = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => void storage.set(key, value), removeItem: (key: string) => void storage.delete(key) });
    setLanguageSetting("de");
    vi.stubGlobal("document", miniDocument());
  });
  afterEach(() => vi.unstubAllGlobals());

  it("zeigt die Restzeit nur am Angebot und nur, solange der Hub einen Timer meldet", async () => {
    const root = new MiniNode("div");
    const props = { vorschlaege: [REVIEW_OFFER.de, "Noch ein Beispiel?"], zusatz: [], onFollowUp: () => undefined };
    render(h(ChatFollowUps, { ...props, reviewDue: new Date(Date.now() + 61_000).toISOString() }), root as never);
    await settle();
    const timers = root.all((n: MiniNode) => n.attributes["data-testid"] === "review-countdown");
    expect(timers).toHaveLength(1);
    expect(timers[0]?.textContent).toMatch(/läuft in 1:0[01] von selbst/);
    render(h(ChatFollowUps, { ...props, reviewDue: null }), root as never);
    await settle();
    expect(root.all((n: MiniNode) => n.attributes["data-testid"] === "review-countdown")).toHaveLength(0);
  });

  it("ohne Vorschlag des Modells und des Hubs steht dort nichts — kein fester Ersatz", async () => {
    const root = new MiniNode("div");
    render(h(ChatFollowUps, { vorschlaege: [], zusatz: [], onFollowUp: () => undefined }), root as never);
    await settle();
    expect(root.textContent).toBe("");
    render(h(ChatFollowUps, { vorschlaege: [], zusatz: ["Und am Wochenende?"], onFollowUp: () => undefined }), root as never);
    await settle();
    expect(root.textContent).toContain("Und am Wochenende?");
  });
});
