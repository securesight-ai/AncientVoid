import { beforeEach, describe, expect, it, vi } from "vitest";
import { createSessionAwareApi } from "../../../src/features/session/infrastructure/session-api.ts";
import type { Http } from "../../../src/shared/session/http.ts";
import { fake, fakeApi, stubBrowser } from "./hook-frame.ts";

vi.mock("preact/hooks", async () => (await import("../../support/hook-runtime.ts")).hooks);

const { renderHook, settle } = await import("../../support/hook-runtime.ts");
const { useEvoWarm } = await import("../../../src/features/session/application/use-evo-warm.ts");
const { useEventBlobText } = await import("../../../src/features/session/application/event-blobs.ts");
const { useArtifactCard, loadArtifact, artifactDownloadUrl } = await import("../../../src/features/session/application/use-artifact-card.ts");
const { useArtifactLightbox } = await import("../../../src/features/session/application/use-artifact-lightbox.ts");

beforeEach(() => stubBrowser(true));

const stream = (...rows: object[]) => new Response(rows.map((r) => `${JSON.stringify(r)}\n`).join(""));

describe("useEvoWarm", () => {
  it("meldet „nicht lokal“, wenn der Hub keinen Strom liefert", async () => {
    const view = renderHook(() => useEvoWarm(fake({ warmEvo: async () => null }), "av-evo/qwen"));
    await settle();
    expect(view.rerender().remote).toBe(true);
    view.unmount();
  });

  it("zeigt die laufende Phase und die Schätzung und endet bei ready", async () => {
    const warmEvo = vi.fn(async (_model: string, _signal: AbortSignal) =>
      stream({ line: "Prüfe Grafikspeicher und laufende Modelle" }, { seconds: 25 }, { line: "Lädt das Modell" }, { line: "Probelauf" }, { ready: true }));
    const view = renderHook(() => useEvoWarm(fake({ warmEvo }), "av-evo/qwen"));
    await settle();
    await settle();
    const r = view.rerender();
    expect(warmEvo.mock.calls[0]![0]).toBe("qwen");
    expect(r).toMatchObject({ ready: true, line: "Probelauf", seconds: 25, error: "" });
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

  it("zeigt nach einem Fehler die alte Phase nicht mehr (BUG-0506)", async () => {
    const warmEvo = vi.fn(async () => stream({ line: "Warte auf die Speicherprüfung" }, { error: "kein Speicher" }));
    const view = renderHook(() => useEvoWarm(fake({ warmEvo }), "av-evo/qwen"));
    await settle();
    await settle();
    expect(view.rerender()).toMatchObject({ error: "kein Speicher", line: "" });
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
    const view = renderHook(() => useArtifactCard(api, artifact({ name: "a.zip", family: null }), "t", "s1", onOpen, vi.fn()));
    await view.result.open();
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ name: "a.zip" }), null);
    expect(api.toolImageBlobUrl).not.toHaveBeenCalled();
  });

  it("lädt das Bild beim Öffnen und meldet Fehler als Text", async () => {
    const onOpen = vi.fn();
    const ok = renderHook(() => useArtifactCard(fakeApi({ toolImageBlobUrl: async () => "blob:x" }), artifact(), "t", "s1", onOpen, vi.fn()));
    await ok.result.open();
    expect(onOpen).toHaveBeenCalledWith(expect.anything(), "blob:x");
    expect(ok.rerender().stand).toEqual({ status: "ok", url: "blob:x" });

    const gone = renderHook(() => useArtifactCard(fakeApi({ toolImageBlobUrl: async () => Promise.reject(new Error("404 not found")) }), artifact(), "t", "s1", onOpen, vi.fn()));
    await gone.result.open();
    const r = gone.rerender();
    expect(r.stand.status).toBe("missing");
    expect(r.fehler).not.toBe("");
  });

  it("sichert die Datei und zeigt den Grund einer Ablehnung", async () => {
    const saved = renderHook(() => useArtifactCard(fakeApi({ saveSessionArtifact: async () => ({ ok: true, attachmentId: "att1" }) }), artifact(), "t", "s1", vi.fn(), vi.fn()));
    await saved.result.save();
    expect(saved.rerender()).toMatchObject({ gesichert: "att1", sichern: "", fehler: "" });
    const refused = renderHook(() => useArtifactCard(fakeApi({ saveSessionArtifact: async () => ({ ok: false, detail: "zu groß" }) }), artifact(), "t", "s1", vi.fn(), vi.fn()));
    await refused.result.save();
    expect(refused.rerender()).toMatchObject({ gesichert: null, fehler: "zu groß" });
  });
});

describe("BUG-0463: eine Karte lädt einmal und gibt ihre Bilder frei", () => {
  const ref = (over: object = {}) => fake<Parameters<typeof loadArtifact>[2]>({ path: "out/a.png", name: "a.png", family: "image", ...over });
  /** Die Laufzeit hat kein DOM: das Element der Karte steht hier von Hand, sonst lädt sie nie. */
  const mounted = <T extends { root: { current: unknown } }>(card: T): T => {
    card.root.current ??= {};
    return card;
  };

  it("mehrfaches Zeichnen mit gleichen Daten löst genau eine Abfrage aus", async () => {
    const api = vi.fn(async () => ({ bytes: 9 }));
    const sessionApiFor = createSessionAwareApi(fake<Http>({ api: api as unknown as Http["api"] }));
    const view = renderHook(() => mounted(useArtifactCard(sessionApiFor("peer"), ref({ path: "a.html", name: "a.html", family: "html" }), "t", "s1", vi.fn(), vi.fn())));
    for (let i = 0; i < 5; i++) {
      await settle();
      view.rerender();
    }
    expect(api).toHaveBeenCalledTimes(1);
    expect(view.result.stand).toEqual({ status: "ok", bytes: 9 });
    view.unmount();
  });

  it("je Host derselbe Client, verschiedene Hosts getrennt", () => {
    const sessionApiFor = createSessionAwareApi(fake<Http>({}));
    expect(sessionApiFor("peer")).toBe(sessionApiFor("peer"));
    expect(sessionApiFor(null)).toBe(sessionApiFor());
    expect(sessionApiFor("peer")).not.toBe(sessionApiFor(null));
    expect(sessionApiFor("peer")).not.toBe(sessionApiFor("peer-2"));
  });

  it("gibt die alte URL beim Wechsel, die gezeigte beim Aushängen und eine zu späte sofort frei", async () => {
    let n = 0;
    const api = fakeApi({ toolImageBlobUrl: async () => `blob:${++n}` });
    const release = vi.fn();
    let path = "a.png";
    const view = renderHook(() => mounted(useArtifactCard(api, ref({ path }), "t", "s1", vi.fn(), release)));
    await settle();
    expect(release).not.toHaveBeenCalled();
    path = "b.png";
    view.rerender();
    await settle();
    expect(release.mock.calls).toEqual([["blob:1"]]);
    path = "c.png";
    view.rerender();
    view.unmount();
    expect(release.mock.calls).toEqual([["blob:1"], ["blob:2"]]);
    await settle();
    expect(release.mock.calls).toEqual([["blob:1"], ["blob:2"], ["blob:3"]]);
  });

  it("die offene Großansicht behält ihre URL bis zum Schließen", () => {
    const revoke = vi.spyOn(URL, "revokeObjectURL").mockReturnValue(undefined);
    const box = renderHook(() => useArtifactLightbox());
    box.result.show(ref(), "blob:1");
    box.rerender().release("blob:1");
    box.result.release("blob:2");
    expect(revoke.mock.calls).toEqual([["blob:2"]]);
    box.result.close();
    expect(revoke.mock.calls).toEqual([["blob:2"], ["blob:1"]]);
    expect(box.rerender().shown).toBeNull();
    // Noch in der Karte gezeigt: Schließen allein gibt nichts frei.
    box.result.show(ref(), "blob:3");
    box.result.close();
    expect(revoke).toHaveBeenCalledTimes(2);
    revoke.mockRestore();
  });
});
