import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { h, options, render } from "preact";
import { REVIEW_OFFER } from "@ancientvoid/contracts";
import { setLanguageSetting } from "../../../src/shared/i18n/index.ts";
import { FollowUpChips, lastAssistantFollowUps } from "../../../src/features/session/presentation/FollowUpChips.tsx";
import type { NormalizedEvent } from "../../../src/shared/session/ws.ts";
import { MiniNode, miniDocument } from "../../support/mini-dom.ts";

(options as { requestAnimationFrame?: (run: () => void) => void }).requestAnimationFrame = (run) => void setTimeout(run, 0);
const settle = async (): Promise<void> => {
  for (let turn = 0; turn < 10; turn++) await new Promise((resolve) => setTimeout(resolve, 0));
};
function ev(type: string, payload: Record<string, unknown>): NormalizedEvent {
  return { seq: 1, ts: "2026-12-30T00:00:00Z", sessionId: "s", type, summary: "", payload, blobRef: null };
}
const offer = `Fertig.\n\nFolgefragen: ${REVIEW_OFFER.de} | Soll ich den PR öffnen?`;

describe("Folgefragen der Profi-Ansicht (ADR-0193)", () => {
  it("nimmt die Folgefragen der letzten Antwort; nach einer neuen Nachricht keine", () => {
    expect(lastAssistantFollowUps([ev("user", { text: "bau" }), ev("assistant", { text: offer })])).toEqual([REVIEW_OFFER.de, "Soll ich den PR öffnen?"]);
    expect(lastAssistantFollowUps([ev("assistant", { text: offer }), ev("user", { text: "weiter" })])).toEqual([]);
    expect(lastAssistantFollowUps([ev("assistant", { text: "Fertig, ohne Vorschläge." })])).toEqual([]);
  });
});

describe("Knöpfe mit Countdown", () => {
  beforeEach(() => {
    const storage = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => void storage.set(key, value), removeItem: (key: string) => void storage.delete(key) });
    setLanguageSetting("de");
    vi.stubGlobal("document", miniDocument());
  });
  afterEach(() => vi.unstubAllGlobals());

  const mount = async (reviewDue: string | null, picked: string[]): Promise<MiniNode> => {
    const root = new MiniNode("div");
    render(h(FollowUpChips, { suggestions: [REVIEW_OFFER.de, "Soll ich den PR öffnen?"], reviewDue, disabled: false, onPick: (text: string) => void picked.push(text) }), root as never);
    await settle();
    return root;
  };
  const countdowns = (root: MiniNode) => root.all((n: MiniNode) => n.attributes["data-testid"] === "review-countdown");

  it("nur das Review-Angebot zeigt die Restzeit des Hubs; ein Tipp schickt den Vorschlag", async () => {
    const picked: string[] = [];
    const root = await mount(new Date(Date.now() + 272_000).toISOString(), picked);
    const shown = countdowns(root);
    expect(shown).toHaveLength(1);
    expect(shown[0]?.textContent).toMatch(/läuft in 4:3[12] von selbst/);
    const pr = root.all((n: MiniNode) => n.localName === "button").find((n) => n.textContent.includes("PR öffnen"));
    pr?.fire("click");
    expect(picked).toEqual(["Soll ich den PR öffnen?"]);
  });

  it("ohne laufenden Timer stehen die Knöpfe ohne Restzeit da", async () => {
    expect(countdowns(await mount(null, []))).toHaveLength(0);
  });
});
