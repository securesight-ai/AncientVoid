import { afterEach, describe, expect, it, vi } from "vitest";
import type { SttEngineStatus } from "@ancientvoid/contracts";

vi.mock("preact/hooks", async () => (await import("../../support/hook-runtime.ts")).hooks);

const { renderHook, settle } = await import("../../support/hook-runtime.ts");
const { offerWanted, percentOf, sizeInGb } = await import("../../../src/features/chat/domain/engine-offer.ts");
const { useChatEngine, OFFER_POLL_MS } = await import("../../../src/features/chat/application/use-chat-engine.ts");
const { tChat } = await import("../../../src/features/chat/i18n.ts");

function status(over: Partial<SttEngineStatus> = {}): SttEngineStatus {
  return {
    state: "missing", engine: "Cohere Transcribe 2", small: false,
    totalBytes: 2_400_000_000, doneBytes: 0, problem: null, other: null, ...over,
  };
}

function counter(start = 0) {
  let uses = start;
  return { reads: () => uses, bumps: () => (uses += 1), set: (value: number) => (uses = value) };
}

describe("Hinweis auf die eigene Spracherkennung (ADR-0195)", () => {
  afterEach(() => vi.useRealTimers());
  it("fragt beim ersten Mal und danach jedes zehnte Mal — sonst nie", () => {
    expect(offerWanted(1, "missing")).toBe(true);
    expect(offerWanted(2, "missing")).toBe(false);
    expect(offerWanted(10, "missing")).toBe(true);
    expect(offerWanted(30, "missing")).toBe(true);
    expect(offerWanted(11, "missing")).toBe(false);
    expect(offerWanted(0, "missing")).toBe(false);
  });

  it("fragt nie, wenn die Erkennung schon da ist oder der Rechner sie nicht kann", () => {
    for (const state of ["ready", "installing", "unsupported"] as const) {
      expect(offerWanted(1, state)).toBe(false);
      expect(offerWanted(10, state)).toBe(false);
    }
    expect(offerWanted(1, null)).toBe(false);
    // Ein abgelehnter Stand wird nicht noch einmal für dieselbe Anzahl gezeigt.
    expect(offerWanted(10, "missing", 10)).toBe(false);
  });

  it("zeigt Fortschritt und Größe so, wie jemand denkt", () => {
    expect(percentOf(600_000_000, 2_400_000_000)).toBe(25);
    expect(percentOf(0, 2_400_000_000)).toBe(0);
    expect(percentOf(5_000_000_000, 2_400_000_000)).toBe(100);
    expect(percentOf(1, 0)).toBe(0);
    expect(sizeInGb(2_400_000_000)).toBe("2.2");
  });

  function open(engine: { status: ReturnType<typeof vi.fn>; install: ReturnType<typeof vi.fn> }, count: ReturnType<typeof counter>) {
    const view = renderHook(() => useChatEngine(engine, count), {});
    return view;
  }

  it("zeigt nichts, bevor jemand gesprochen hat, und danach den Grund mit Knopf", async () => {
    const engine = { status: vi.fn(async () => status()), install: vi.fn(async () => status({ state: "installing", doneBytes: 100 })), cancel: vi.fn(async () => undefined) };
    const count = counter();
    const view = open(engine, count);
    await settle();
    expect(view.result.note).toBe(null);
    expect(engine.status).not.toHaveBeenCalled();
    view.result.spoken();
    await settle();
    view.rerender();
    expect(engine.status).toHaveBeenCalledTimes(1);
    expect(view.result.note?.text).toContain("Cohere Transcribe 2");
    expect(view.result.note?.action).toBeTruthy();
  });

  it("fragt beim zweiten Sprechen nicht noch einmal", async () => {
    const engine = { status: vi.fn(async () => status()), install: vi.fn(async () => status({ state: "installing", doneBytes: 1 })), cancel: vi.fn(async () => undefined) };
    const count = counter();
    const view = open(engine, count);
    view.result.spoken();
    await settle();
    view.result.spoken();
    await settle();
    view.rerender();
    expect(engine.status).toHaveBeenCalledTimes(1);
  });

  it("zeigt den Fortschritt des Einrichtens und verschwindet, sobald sie bereit ist", async () => {
    vi.useFakeTimers();
    const count = counter();
    const engine = {
      status: vi.fn(async () => status()),
      install: vi.fn(async () => status({ state: "installing", doneBytes: 600_000_000 })),
      cancel: vi.fn(async () => undefined),
    };
    const view = open(engine, count);
    view.result.spoken();
    await vi.advanceTimersByTimeAsync(0);
    view.result.install();
    await vi.advanceTimersByTimeAsync(0);
    view.rerender();
    expect(view.result.note?.text).toContain("25%");
    expect(view.result.note?.action).toBe(null);
    engine.status.mockResolvedValue(status({ state: "ready" }));
    await vi.advanceTimersByTimeAsync(OFFER_POLL_MS);
    view.rerender();
    expect(view.result.note).toBe(null);
  });

  it("Nach „Nicht jetzt“ kommt der nächste Hinweis erst beim zehnten Mal", async () => {
    const count = counter();
    const engine = { status: vi.fn(async () => status()), install: vi.fn(async () => status({ state: "installing", doneBytes: 1 })), cancel: vi.fn(async () => undefined) };
    const view = open(engine, count);
    view.result.spoken();
    await settle();
    view.result.dismiss();
    await settle();
    view.rerender();
    expect(view.result.note).toBe(null);
    for (let n = 2; n <= 9; n += 1) {
      view.result.spoken();
      await settle();
    }
    view.rerender();
    expect(engine.status).toHaveBeenCalledTimes(1);
    view.result.spoken();
    await settle();
    view.rerender();
    expect(engine.status).toHaveBeenCalledTimes(2);
    expect(view.result.note?.action).toBeTruthy();
  });


  it("Nach „Nicht jetzt“ während des Einrichtens hört das Einrichten auf", async () => {
    const count = counter();
    const engine = {
      status: vi.fn(async () => status()),
      install: vi.fn(async () => status({ state: "installing", doneBytes: 600_000_000 })),
      cancel: vi.fn(async () => undefined),
    };
    const view = open(engine, count);
    view.result.spoken();
    await settle();
    view.result.install();
    await settle();
    view.rerender();
    expect(view.result.note?.text).toContain("25%");
    view.result.dismiss();
    await settle();
    view.rerender();
    expect(engine.cancel).toHaveBeenCalledTimes(1);
    expect(view.result.note).toBe(null);
  });

  it("sagt ehrlich, wenn das Einrichten nicht durchkommt, statt still zu verschwinden", async () => {
    const count = counter();
    const engine = { status: vi.fn(async () => status()), install: vi.fn(async () => null), cancel: vi.fn(async () => undefined) };
    const view = open(engine, count);
    view.result.spoken();
    await settle();
    view.result.install();
    await settle();
    view.rerender();
    expect(view.result.note?.text).toBe(tChat("chat.engine_failed"));
    expect(view.result.note?.action).toBeTruthy();
  });

  it("ein Hub ohne eigene Erkennung fragt nie", async () => {
    const count = counter();
    const engine = { status: vi.fn(async () => null), install: vi.fn(async () => null), cancel: vi.fn(async () => undefined) };
    const view = open(engine, count);
    view.result.spoken();
    await settle();
    view.rerender();
    expect(view.result.note).toBe(null);
  });
});
