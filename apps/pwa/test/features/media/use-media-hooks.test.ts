import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("preact/hooks", async () => (await import("../../support/hook-runtime.ts")).hooks);

const { renderHook, settle } = await import("../../support/hook-runtime.ts");
const { useMediaTabs } = await import("../../../src/features/media/application/use-media-tabs.ts");
const { usePasteHistory } = await import("../../../src/features/media/application/use-paste-history.ts");
const { useMiniPlayer } = await import("../../../src/features/media/application/use-mini-player.ts");
const { usePlayerState } = await import("../../../src/features/media/application/use-player-state.ts");
const { usePlaySource } = await import("../../../src/features/media/application/use-play-source.ts");
const { useFrameUrl } = await import("../../../src/features/media/application/use-frame-url.ts");
const { useHandOver } = await import("../../../src/features/media/application/use-hand-over.ts");
const { useMediaAnalyse } = await import("../../../src/features/media/application/use-media-analyse.ts");

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const running = { status: { status: "running", capabilities: ["queue.list", "toggle"], device: "ok" }, snapshot: null };

function player(over: Record<string, unknown> = {}) {
  const off = vi.fn();
  let listener: () => void = () => {};
  return {
    off,
    emit: () => listener(),
    player: {
      tabs: vi.fn(async () => [{ id: "player", order: 1 }]),
      status: vi.fn(async () => running),
      call: vi.fn(async () => ({ ok: true, result: { tracks: [{ title: "A" }] } })),
      playSource: vi.fn(async () => ({ ok: true })),
      paste: vi.fn(async () => ({ ok: true, record: { id: "p1", url: "u", ok: true, at: "" } })),
      pastes: vi.fn(async () => [{ id: "p0" }]),
      onEvents: (fn: () => void) => ((listener = fn), off),
      ...over,
    },
  };
}

describe("useMediaTabs", () => {
  it("lädt die Registry; bei Fehler leer", async () => {
    const ok = renderHook(() => useMediaTabs(), player());
    await settle();
    ok.rerender();
    expect(ok.result).toHaveLength(1);
    const bad = renderHook(() => useMediaTabs(), player({ tabs: async () => { throw new Error("x"); } }));
    await settle();
    bad.rerender();
    expect(bad.result).toEqual([]);
  });
});

describe("usePasteHistory", () => {
  it("lädt den Verlauf, stellt neue Einträge voran und leert die Eingabe", async () => {
    const p = player();
    const view = renderHook(() => usePasteHistory(), p);
    await settle();
    view.rerender();
    expect(view.result.records).toEqual([{ id: "p0" }]);
    view.result.setUrl(" http://x ");
    view.rerender();
    await view.result.submit();
    view.rerender();
    expect(p.player.paste).toHaveBeenCalledWith("http://x");
    expect(view.result.records.map((r) => r.id)).toEqual(["p1", "p0"]);
    expect(view.result.url).toBe("");
    expect(view.result.busy).toBe(false);
  });

  it("meldet Fehler und behält die Eingabe", async () => {
    const p = player({ paste: async () => { throw new Error("kaputt"); } });
    const view = renderHook(() => usePasteHistory(), p);
    view.result.setUrl("http://x");
    view.rerender();
    await view.result.submit();
    view.rerender();
    expect(view.result.error).toBe("kaputt");
    expect(view.result.url).toBe("http://x");
  });
});

describe("useMiniPlayer", () => {
  it("pollt alle 5 s, folgt Ereignissen und räumt beim Aushängen auf", async () => {
    vi.useFakeTimers();
    const p = player();
    const view = renderHook(() => useMiniPlayer(), p);
    await vi.advanceTimersByTimeAsync(0);
    expect(p.player.status).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(5000);
    expect(p.player.status).toHaveBeenCalledTimes(2);
    p.emit();
    expect(p.player.status).toHaveBeenCalledTimes(3);
    view.rerender();
    expect(view.result.view).toEqual(running);
    view.unmount();
    expect(p.off).toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(p.player.status).toHaveBeenCalledTimes(3);
  });

  it("Befehle gehen an den Player und laden den Stand neu", async () => {
    const p = player();
    const view = renderHook(() => useMiniPlayer(), p);
    await settle();
    view.result.adjustVolume(5);
    await settle();
    expect(p.player.call).toHaveBeenCalledWith("volume.adjust", { value: 5 });
    view.result.toggle();
    expect(p.player.call).toHaveBeenCalledWith("toggle", undefined);
    view.unmount();
  });
});

describe("usePlayerState", () => {
  it("lädt Status und Queue, meldet Lesefehler und Befehlsfehler", async () => {
    const p = player();
    const view = renderHook(() => usePlayerState(), p);
    await settle();
    view.rerender();
    expect(view.result.view).toEqual(running);
    expect(view.result.queue).toEqual([{ title: "A" }]);
    expect(view.result.readError).toBe("");
    p.player.call.mockRejectedValueOnce(new Error("nein"));
    view.result.call("play");
    await settle();
    view.rerender();
    expect(view.result.error).toBe("Error: nein");
    view.unmount();
    const bad = renderHook(() => usePlayerState(), player({ status: async () => { throw new Error("tot"); } }));
    await settle();
    bad.rerender();
    expect(bad.result.readError).toBe("Error: tot");
    bad.unmount();
  });

  it("lässt nur einen Statuslauf gleichzeitig zu", async () => {
    let release!: (v: unknown) => void;
    const p = player({ status: vi.fn(() => new Promise((r) => (release = r))) });
    const view = renderHook(() => usePlayerState(), p);
    p.emit();
    p.emit();
    expect(p.player.status).toHaveBeenCalledTimes(1);
    release({ status: { status: "running", capabilities: [], device: "ok" }, snapshot: null });
    await settle();
    view.unmount();
  });
});

describe("usePlaySource", () => {
  it("spielt, sperrt währenddessen und meldet Fehler; gesperrt tut nichts", async () => {
    const p = player({ playSource: vi.fn(async () => { throw new Error("aus"); }) });
    const view = renderHook(() => usePlaySource(false), p);
    await view.result.play({ query: "x" });
    view.rerender();
    expect(view.result.error).toBe("aus");
    expect(view.result.busy).toBe(false);
    const off = player();
    const blocked = renderHook(() => usePlaySource(true), off);
    await blocked.result.play({ query: "x" });
    expect(off.player.playSource).not.toHaveBeenCalled();
  });
});

describe("useFrameUrl", () => {
  it("liefert die URL und gibt sie beim Aushängen frei", async () => {
    const revoke = vi.fn();
    vi.stubGlobal("URL", { revokeObjectURL: revoke });
    const view = renderHook(() => useFrameUrl("j", "f.png"), { media: { frameUrl: async () => "blob:1" } });
    await settle();
    view.rerender();
    expect(view.result).toBe("blob:1");
    view.unmount();
    expect(revoke).toHaveBeenCalledWith("blob:1");
  });

  it("bleibt null, wenn das Bild fehlt", async () => {
    const view = renderHook(() => useFrameUrl("j", "f"), { media: { frameUrl: async () => { throw new Error("x"); } } });
    await settle();
    view.rerender();
    expect(view.result).toBeNull();
  });
});

describe("useHandOver", () => {
  it("holt den Anhang, übergibt ihn und wechselt die Ansicht; ohne Anhang nichts", async () => {
    const location = { hash: "" };
    vi.stubGlobal("location", location);
    const handOver = vi.fn();
    const frame = { media: { attachment: vi.fn(async () => ({ id: "a" })) }, handOver };
    const view = renderHook(() => useHandOver("att"), frame);
    await view.result("new");
    expect(handOver).toHaveBeenCalledWith("new", { id: "a" });
    expect(location.hash).not.toBe("");
    const none = renderHook(() => useHandOver(null), frame);
    await none.result("new");
    expect(handOver).toHaveBeenCalledTimes(1);
  });
});

describe("useMediaAnalyse", () => {
  const job = { id: "j1", status: "done" };
  function frame(over: Record<string, unknown> = {}) {
    return {
      media: {
        info: vi.fn(async () => ({ gemini: false })),
        jobs: vi.fn(async () => [job]),
        result: vi.fn(async () => ({ jobId: "j1" })),
        create: vi.fn(async () => ({ id: "j2", status: "queued" })),
        upload: vi.fn(async () => ({ id: "j3", status: "queued" })),
        cancel: vi.fn(async () => ({ id: "j1", status: "cancelled" })),
        remove: vi.fn(async () => ({ ok: true })),
        ...over,
      },
    };
  }
  const mount = async (f: ReturnType<typeof frame>) => {
    vi.stubGlobal("sessionStorage", { getItem: () => "j1", setItem: vi.fn() });
    const view = renderHook(() => useMediaAnalyse(), f);
    for (let i = 0; i < 3; i++) {
      await settle();
      view.rerender();
    }
    return view;
  };

  it("lädt Fähigkeiten, Aufträge und das Ergebnis des gewählten Auftrags", async () => {
    const view = await mount(frame());
    expect(view.result.info).toEqual({ gemini: false });
    expect(view.result.jobs).toEqual([job]);
    expect(view.result.result).toEqual({ jobId: "j1" });
    view.unmount();
  });

  it("meldet, wenn das Ergebnis nicht lädt", async () => {
    const view = await mount(frame({ result: async () => { throw new Error("nix"); } }));
    expect(view.result.resultError).toBe("nix");
    view.unmount();
  });

  it("startet einen Link, wählt den neuen Auftrag und leert die Eingabe; Fehler bleiben stehen", async () => {
    const f = frame();
    const view = await mount(f);
    view.result.setUrl(" http://v ");
    view.rerender();
    await view.result.submitUrl();
    view.rerender();
    expect(f.media.create).toHaveBeenCalledWith({ url: "http://v", allowCloud: false, language: "auto" });
    expect(view.result.selected).toBe("j2");
    expect(view.result.url).toBe("");
    const bad = await mount(frame({ create: async () => { throw new Error("nein"); } }));
    bad.result.setUrl("x");
    bad.rerender();
    await bad.result.submitUrl();
    bad.rerender();
    expect(bad.result.error).toBe("nein");
    expect(bad.result.busy).toBe(false);
    view.unmount();
    bad.unmount();
  });

  it("lädt eine Datei hoch und ruft onDone auch bei Fehler", async () => {
    const view = await mount(frame({ upload: async () => { throw new Error("zu groß"); } }));
    const onDone = vi.fn();
    await view.result.pickFile({ 0: new File(["x"], "a.mp4") } as unknown as FileList, onDone);
    view.rerender();
    expect(view.result.error).toBe("zu groß");
    expect(onDone).toHaveBeenCalledTimes(1);
    await view.result.pickFile(null, onDone);
    expect(onDone).toHaveBeenCalledTimes(1);
    view.unmount();
  });

  it("bricht ab und löscht", async () => {
    const view = await mount(frame());
    view.result.cancel("j1");
    await settle();
    view.rerender();
    expect(view.result.jobs[0]).toEqual({ id: "j1", status: "cancelled" });
    view.result.remove("j1");
    await settle();
    view.rerender();
    expect(view.result.jobs).toEqual([]);
    expect(view.result.selected).toBeNull();
    view.unmount();
  });
});
