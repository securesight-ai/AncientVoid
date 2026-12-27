import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("preact/hooks", async () => (await import("../../support/hook-runtime.ts")).hooks);

const { renderHook, settle } = await import("../../support/hook-runtime.ts");
const { useClipboardShelf } = await import("../../../src/features/clipboard/application/use-clipboard-shelf.ts");
const { useShelfThumb } = await import("../../../src/features/clipboard/application/use-shelf-thumb.ts");

const textEntry = { id: "e1", kind: "text", text: "hallo", origin: "copy", at: "2026-01-01T00:00:00Z", uses: 0 };

function frame(over: { pasteResult?: string; images?: Record<string, unknown>; recordings?: unknown[]; copyOk?: boolean } = {}) {
  const listeners: Record<string, () => void> = {};
  const offs = { open: vi.fn(), shelf: vi.fn(), replay: vi.fn(), ingest: vi.fn(), install: vi.fn() };
  let entries = [textEntry];
  const f = {
    shelf: {
      visibleShelf: () => entries,
      subscribeOpenShelf: (fn: () => void) => ((listeners.open = fn), offs.open),
      subscribeShelf: (fn: () => void) => ((listeners.shelf = fn), offs.shelf),
      useShelf: vi.fn(),
      dropShelf: vi.fn((id: string) => { entries = entries.filter((e) => e.id !== id); }),
      clearShelf: vi.fn(() => { entries = []; }),
    },
    ingest: {
      ingestEnabled: () => true,
      installClipboardIngest: () => offs.install,
      subscribeIngest: () => offs.ingest,
      erlaubnisLage: vi.fn(async () => "verweigert"),
      setIngestEnabled: vi.fn(),
    },
    replay: {
      listRecordings: vi.fn(async () => over.recordings ?? []),
      subscribeReplay: (fn: () => void) => ((listeners.replay = fn), offs.replay),
    },
    paste: { pasteTranscript: vi.fn(async () => over.pasteResult ?? "field") },
    images: { getImage: vi.fn(), dropImage: vi.fn(async () => {}), ...over.images },
    copy: { copyImageIntoSystem: vi.fn(async () => true), copyTextIntoSystem: vi.fn(async () => over.copyOk ?? true) },
    recognize: { reRecognize: vi.fn(async () => ({ note: "erkannt" })), discardReplay: vi.fn(async () => {}) },
    attach: { requestAttach: vi.fn() },
  };
  return { f, listeners, offs };
}

afterEach(() => vi.unstubAllGlobals());

describe("useClipboardShelf", () => {
  it("öffnet auf Anfrage, lädt Sprachnachrichten und die Erlaubnislage", async () => {
    vi.stubGlobal("window", globalThis);
    const { f, listeners } = frame({ recordings: [{ id: "r1" }] });
    const view = renderHook(() => useClipboardShelf(), f);
    await settle();
    view.rerender();
    expect(view.result.open).toBe(false);
    expect(view.result.aufnahmen).toEqual([{ id: "r1" }]);
    listeners.open!();
    view.rerender();
    await settle();
    view.rerender();
    expect(view.result.open).toBe(true);
    expect(view.result.lage).toBe("verweigert");
    view.unmount();
  });

  it("räumt beim Aushängen alle Abos auf", async () => {
    vi.stubGlobal("window", globalThis);
    const { f, offs } = frame();
    const view = renderHook(() => useClipboardShelf(), f);
    view.unmount();
    for (const off of Object.values(offs)) expect(off).toHaveBeenCalled();
  });

  it("Einfügen ohne Feld holt den Text in die Zwischenablage zurück; mit Feld schließt das Blatt", async () => {
    vi.stubGlobal("window", globalThis);
    const none = frame({ pasteResult: "nowhere" });
    const v1 = renderHook(() => useClipboardShelf(), none.f);
    await v1.result.insert(textEntry as never);
    v1.rerender();
    // Der eine Weg ins System-Clipboard (BUG-0478), nicht ein eigener Aufruf der Ablage.
    expect(none.f.copy.copyTextIntoSystem).toHaveBeenCalledWith("hallo");
    expect(v1.result.note).toBe("kein Feld fokussiert — in die Zwischenablage geholt");
    const field = frame();
    const v2 = renderHook(() => useClipboardShelf(), field.f);
    await v2.result.insert(textEntry as never);
    v2.rerender();
    expect(v2.result.open).toBe(false);
    v1.unmount();
    v2.unmount();
  });

  it("meldet eine verweigerte Zwischenablage mit dem Wort des Wegs", async () => {
    vi.stubGlobal("window", globalThis);
    const direkt = frame({ copyOk: false });
    const view = renderHook(() => useClipboardShelf(), direkt.f);
    expect(await view.result.copyBack(textEntry as never)).toBe(false);
    view.rerender();
    expect(view.result.note).toBe("Zwischenablage nicht erreichbar — Text hier ablesen");
    // Ohne fokussiertes Feld fehlt beides.
    const ohneFeld = frame({ pasteResult: "nowhere", copyOk: false });
    const v2 = renderHook(() => useClipboardShelf(), ohneFeld.f);
    await v2.result.insert(textEntry as never);
    v2.rerender();
    expect(v2.result.note).toBe("weder Feld noch Zwischenablage — Text hier ablesen");
    view.unmount();
    v2.unmount();
  });

  it("Bild-Stufe ohne Bild wird entfernt; Anhängen reicht eine Datei weiter", async () => {
    vi.stubGlobal("window", globalThis);
    const bildEntry = { ...textEntry, id: "b1", kind: "bild", asset: "a1" };
    const missing = frame();
    missing.f.images.getImage.mockResolvedValue(undefined);
    const v1 = renderHook(() => useClipboardShelf(), missing.f);
    await v1.result.anhaengen(bildEntry as never);
    expect(missing.f.shelf.dropShelf).toHaveBeenCalledWith("b1");
    expect(missing.f.images.dropImage).toHaveBeenCalledWith("a1");
    const there = frame();
    there.f.images.getImage.mockResolvedValue({ blob: new Blob(["x"]), mime: "image/png", at: 0 });
    const v2 = renderHook(() => useClipboardShelf(), there.f);
    await v2.result.anhaengen(bildEntry as never);
    expect(there.f.attach.requestAttach).toHaveBeenCalledTimes(1);
    expect(there.f.shelf.useShelf).toHaveBeenCalledWith("b1");
    v1.unmount();
    v2.unmount();
  });

  it("Alles löschen braucht zwei Tipper; die Sicherung fällt nach 4 s", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("window", globalThis);
    const { f } = frame();
    const view = renderHook(() => useClipboardShelf(), f);
    view.result.clearAll();
    view.rerender();
    expect(view.result.armed).toBe(true);
    expect(f.shelf.clearShelf).not.toHaveBeenCalled();
    vi.advanceTimersByTime(4000);
    view.rerender();
    expect(view.result.armed).toBe(false);
    view.result.clearAll();
    view.rerender();
    view.result.clearAll();
    view.rerender();
    expect(f.shelf.clearShelf).toHaveBeenCalledTimes(1);
    expect(view.result.note).toBe("Ablage geleert");
    view.unmount();
    vi.useRealTimers();
  });

  it("neu erkennen setzt busy und danach wieder zurück", async () => {
    vi.stubGlobal("window", globalThis);
    const { f } = frame();
    const view = renderHook(() => useClipboardShelf(), f);
    await view.result.voiceNeu({ id: "r1" } as never);
    view.rerender();
    expect(view.result.note).toBe("erkannt");
    expect(view.result.voiceBusy).toBe(false);
    await view.result.voiceWeg({ id: "r1" } as never);
    expect(f.recognize.discardReplay).toHaveBeenCalled();
    view.unmount();
  });
});

describe("useShelfThumb", () => {
  it("liefert eine Objekt-URL und gibt sie beim Aushängen zurück", async () => {
    const create = vi.fn(() => "blob:1");
    const revoke = vi.fn();
    vi.stubGlobal("URL", { createObjectURL: create, revokeObjectURL: revoke });
    const { f } = frame();
    f.images.getImage.mockResolvedValue({ blob: new Blob(["x"]) });
    const view = renderHook(() => useShelfThumb({ asset: "a1" } as never), f);
    await settle();
    view.rerender();
    expect(view.result).toBe("blob:1");
    view.unmount();
    expect(revoke).toHaveBeenCalledWith("blob:1");
  });

  it("legt nach dem Aushängen keine URL mehr an", async () => {
    const create = vi.fn(() => "blob:2");
    vi.stubGlobal("URL", { createObjectURL: create, revokeObjectURL: vi.fn() });
    const { f } = frame();
    f.images.getImage.mockResolvedValue({ blob: new Blob(["x"]) });
    const view = renderHook(() => useShelfThumb({ asset: "a1" } as never), f);
    view.unmount();
    await settle();
    expect(create).not.toHaveBeenCalled();
  });
});
