import { beforeEach, describe, expect, it, vi } from "vitest";
import { fake, fakeApi, stubBrowser } from "./hook-frame.ts";

vi.mock("preact/hooks", async () => (await import("../../support/hook-runtime.ts")).hooks);

const { renderHook, settle } = await import("../../support/hook-runtime.ts");
const { useEvoWarm } = await import("../../../src/features/session/application/use-evo-warm.ts");
const { useEventBlobText } = await import("../../../src/features/session/application/event-blobs.ts");
const { useArtifactCard, loadArtifact, artifactDownloadUrl } = await import("../../../src/features/session/application/use-artifact-card.ts");

beforeEach(() => stubBrowser(true));

const stream = (...rows: object[]) => new Response(rows.map((r) => `${JSON.stringify(r)}\n`).join(""));

describe("useEvoWarm", () => {
  it("meldet „nicht lokal“, wenn der Hub keinen Strom liefert", async () => {
    const view = renderHook(() => useEvoWarm(fake({ warmEvo: async () => null }), "av-evo/qwen"));
    await settle();
    expect(view.rerender().remote).toBe(true);
    view.unmount();
  });

  it("sammelt die letzten fünf Zeilen und endet bei ready", async () => {
    const warmEvo = vi.fn(async () => stream(...[1, 2, 3, 4, 5, 6].map((n) => ({ line: `z${n}` })), { ready: true }));
    const view = renderHook(() => useEvoWarm(fake({ warmEvo }), "av-evo/qwen"));
    await settle();
    await settle();
    const r = view.rerender();
    expect(warmEvo.mock.calls[0]![0]).toBe("qwen");
    expect(r.ready).toBe(true);
    expect(r.lines).toEqual(["z2", "z3", "z4", "z5", "z6"]);
    expect(r.error).toBe("");
    view.unmount();
  });

  it("zeigt den Fehler des Stroms und startet mit retry() neu", async () => {
    const warmEvo = vi.fn().mockResolvedValueOnce(stream({ error: "kein Speicher" })).mockResolvedValueOnce(stream({ ready: true }));
    const view = renderHook(() => useEvoWarm(fake({ warmEvo }), "av-evo/qwen"));
    await settle();
    await settle();
    expect(view.rerender().error).toBe("kein Speicher");
    view.result.retry();
    view.rerender();
    await settle();
    await settle();
    expect(view.rerender()).toMatchObject({ ready: true, error: "" });
    expect(warmEvo).toHaveBeenCalledTimes(2);
    view.unmount();
  });

  it("bricht den Aufruf beim Unmount ab", async () => {
    let signal: AbortSignal | undefined;
    const warmEvo = vi.fn((_m: string, s: AbortSignal) => {
      signal = s;
      return new Promise<Response | null>(() => undefined);
    });
    const view = renderHook(() => useEvoWarm(fake({ warmEvo }), "av-evo/qwen"));
    await settle();
    expect(signal?.aborted).toBe(false);
    view.unmount();
    expect(signal?.aborted).toBe(true);
  });
});

describe("useEventBlobText", () => {
  const event = (over: object = {}) => fake<Parameters<typeof useEventBlobText>[0]>({ sessionId: "s1", blobRef: "b1", summary: "kurz", payload: {}, ...over });

  it("bleibt leer ohne Blob und lädt sonst den Text", async () => {
    const eventBlob = vi.fn(async () => "voller Text");
    const none = renderHook(() => useEventBlobText(event({ blobRef: null }), { eventBlob }));
    await settle();
    expect(none.rerender()).toBeNull();
    const view = renderHook(() => useEventBlobText(event(), { eventBlob }));
    await settle();
    expect(view.rerender()).toBe("voller Text");
  });

  it("nimmt bei ausgelagerter Nutzlast den Text aus dem Blob", async () => {
    const eventBlob = vi.fn(async () => JSON.stringify({ output: "aus dem Blob" }));
    const view = renderHook(() => useEventBlobText(event({ blobRef: "b2", payload: { truncated: true } }), { eventBlob }));
    await settle();
    expect(view.rerender()).toBe("aus dem Blob");
  });

  it("zeigt einen Fehlertext und verwirft eine späte Antwort nach dem Unmount", async () => {
    const view = renderHook(() => useEventBlobText(event({ blobRef: "b3" }), { eventBlob: async () => Promise.reject(new Error("x")) }));
    await settle();
    expect(view.rerender()).not.toBeNull();
    let release!: (s: string) => void;
    const late = renderHook(() => useEventBlobText(event({ blobRef: "b4" }), { eventBlob: () => new Promise<string>((r) => (release = r)) }));
    late.unmount();
    release("zu spät");
    await settle();
    expect(late.rerender()).toBeNull();
  });
});

describe("Ergebnis-Karte laden", () => {
  it("loadArtifact: Anhang vor Code-Datei, Miniatur nur wenn verlangt", async () => {
    const api = fakeApi({
      attachment: vi.fn(async () => ({ bytes: 5 })),
      attachmentUrl: vi.fn(async () => "blob:a"),
      codeMeta: vi.fn(async () => ({ bytes: 9 })),
      codeRawUrl: vi.fn(async () => "raw:x"),
      toolImageBlobUrl: vi.fn(async () => "blob:t"),
    });
    const withAtt = fake<Parameters<typeof loadArtifact>[2]>({ path: "p", name: "n", attachmentId: "a1" });
    const plain = fake<Parameters<typeof loadArtifact>[2]>({ path: "p", name: "n" });
    expect(await loadArtifact(api, "t", withAtt, true)).toEqual({ status: "ok", url: "blob:a", bytes: 5 });
    expect(await loadArtifact(api, "t", withAtt, false)).toEqual({ status: "ok", url: undefined, bytes: 5 });
    expect(await loadArtifact(api, "t", plain, true)).toEqual({ status: "ok", url: "blob:t" });
    expect(await loadArtifact(api, "t", plain, false)).toEqual({ status: "ok", bytes: 9 });
    expect(await artifactDownloadUrl(api, "t", withAtt)).toBe("blob:a");
    expect(await artifactDownloadUrl(api, "t", plain)).toBe("raw:x");
    expect(api.codeRawUrl).toHaveBeenCalledWith("t", "p", "");
  });
});

describe("useArtifactCard", () => {
  const artifact = (over: object = {}) => fake<Parameters<typeof loadArtifact>[2]>({ path: "out/a.png", name: "a.png", family: "image", ...over });

  it("öffnet eine Datei ohne Miniatur sofort, ohne Bytes zu laden", async () => {
    const onOpen = vi.fn();
    const api = fakeApi({ toolImageBlobUrl: vi.fn() });
    const view = renderHook(() => useArtifactCard(api, artifact({ name: "a.zip", family: null }), "t", "s1", onOpen));
    await view.result.open();
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ name: "a.zip" }), null);
    expect(api.toolImageBlobUrl).not.toHaveBeenCalled();
  });

  it("lädt das Bild beim Öffnen und meldet Fehler als Text", async () => {
    const onOpen = vi.fn();
    const ok = renderHook(() => useArtifactCard(fakeApi({ toolImageBlobUrl: async () => "blob:x" }), artifact(), "t", "s1", onOpen));
    await ok.result.open();
    expect(onOpen).toHaveBeenCalledWith(expect.anything(), "blob:x");
    expect(ok.rerender().stand).toEqual({ status: "ok", url: "blob:x" });

    const gone = renderHook(() => useArtifactCard(fakeApi({ toolImageBlobUrl: async () => Promise.reject(new Error("404 not found")) }), artifact(), "t", "s1", onOpen));
    await gone.result.open();
    const r = gone.rerender();
    expect(r.stand.status).toBe("missing");
    expect(r.fehler).not.toBe("");
  });

  it("sichert die Datei und zeigt den Grund einer Ablehnung", async () => {
    const saved = renderHook(() => useArtifactCard(fakeApi({ saveSessionArtifact: async () => ({ ok: true, attachmentId: "att1" }) }), artifact(), "t", "s1", vi.fn()));
    await saved.result.save();
    expect(saved.rerender()).toMatchObject({ gesichert: "att1", sichern: "", fehler: "" });
    const refused = renderHook(() => useArtifactCard(fakeApi({ saveSessionArtifact: async () => ({ ok: false, detail: "zu groß" }) }), artifact(), "t", "s1", vi.fn()));
    await refused.result.save();
    expect(refused.rerender()).toMatchObject({ gesichert: null, fehler: "zu groß" });
  });
});
