import { afterEach, describe, expect, it, vi } from "vitest";
import { createPasteTarget } from "../../../src/features/stt/infrastructure/paste-target.ts";

/** BUG-0478: So viel DOM, wie der Einfügeweg braucht — kein Feld, nichts Fokussiertes. */
function stubDom() {
  vi.stubGlobal("HTMLElement", class {});
  vi.stubGlobal("HTMLInputElement", class {});
  vi.stubGlobal("HTMLTextAreaElement", class {});
  vi.stubGlobal("document", { contains: () => false, activeElement: null, addEventListener: () => undefined, removeEventListener: () => undefined });
}

afterEach(() => vi.unstubAllGlobals());

describe("createPasteTarget (BUG-0478)", () => {
  it("nur der Port schreibt ins System-Clipboard: wahr heißt „nur Zwischenablage“, falsch heißt nirgends; der Text ist getrimmt", async () => {
    stubDom();
    const push = vi.fn();
    const copyText = vi.fn(async () => true);
    expect(await createPasteTarget({ push }, copyText).pasteTranscript("  hallo  ")).toBe("clipboard-only");
    expect(copyText).toHaveBeenCalledWith("hallo");
    expect(push).toHaveBeenCalledWith("hallo", "diktat");
    expect(await createPasteTarget({ push: vi.fn() }, vi.fn(async () => false)).pasteTranscript("hallo")).toBe("nowhere");
  });

  it("lehnt der Port ab, bleibt es bei nirgends — ohne unbehandelte Ablehnung, auch beim Ersetzen", async () => {
    stubDom();
    const target = createPasteTarget({ push: vi.fn() }, async () => { throw new Error("NotAllowedError"); });
    expect(await target.pasteTranscript("hallo")).toBe("nowhere");
    expect(await target.replaceOrPasteTranscript("alt", "neu")).toEqual({ mode: "append", where: "nowhere" });
  });
});
