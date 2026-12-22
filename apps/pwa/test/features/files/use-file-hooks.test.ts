import { describe, expect, it, vi } from "vitest";

vi.mock("preact/hooks", async () => (await import("../../support/hook-runtime.ts")).hooks);
const downloadFile = vi.fn();
vi.mock("../../../src/features/files/application/use-file-loaders.ts", () => ({ downloadFile }));

const { renderHook, settle } = await import("../../support/hook-runtime.ts");
const { useDownload } = await import("../../../src/features/files/application/use-download.ts");
const { useYamlTree } = await import("../../../src/features/files/application/use-yaml-tree.ts");
const { useFileProjects } = await import("../../../src/features/files/application/use-file-projects.ts");
const { useTreeIdentity } = await import("../../../src/features/files/application/use-tree-identity.ts");
const { useDetachTree } = await import("../../../src/features/files/application/use-detach-tree.ts");

describe("useDownload", () => {
  it("sperrt während des Abrufs und gibt auch nach einem Fehler frei", async () => {
    let fail = false;
    let release!: () => void;
    downloadFile.mockImplementation(() => new Promise<void>((res, rej) => (release = () => (fail ? rej(new Error("x")) : res()))));
    const view = renderHook(() => useDownload({} as never, "t", {} as never, "n"));
    const pending = view.result.download().catch(() => {});
    view.rerender();
    expect(view.result.busy).toBe(true);
    fail = true;
    release();
    await pending;
    view.rerender();
    expect(view.result.busy).toBe(false);
  });
});

describe("useYamlTree", () => {
  it("lädt, liefert den Baum und meldet Syntaxfehler", async () => {
    const ok = renderHook(() => useYamlTree("a: 1"));
    expect(ok.result).toBeNull();
    // Das Laden von js-yaml braucht beim ersten Mal länger als ein Tick.
    await vi.waitFor(() => (ok.rerender(), expect(ok.result).toHaveProperty("node")));
    const bad = renderHook(() => useYamlTree("a: [1"));
    await vi.waitFor(() => (bad.rerender(), expect(bad.result).toHaveProperty("error")));
    ok.unmount();
    bad.unmount();
  });

  it("setzt nach dem Aushängen nichts mehr", async () => {
    const view = renderHook(() => useYamlTree("a: 1"));
    view.unmount();
    await settle();
    view.rerender();
    expect(view.result).toBeNull();
  });
});

describe("useFileProjects", () => {
  const apiFor = (id: string | null) => ({
    projects: vi.fn(async () => ({ projects: [{ name: id ?? "lokal", path: `/${id ?? "lokal"}` }] })),
  });

  it("lädt lokale und erreichbare Fleet-Projekte, nur wenn offen", async () => {
    const frame = {
      apiFor,
      getHubStatus: () => ({ hosts: [{ hostId: "remote:h1", state: "reachable", label: "Box" }, { hostId: "remote:h2", state: "down" }] }),
    };
    const closed = renderHook(() => useFileProjects(false, "x"), frame);
    await settle();
    closed.rerender();
    expect(closed.result).toEqual([]);
    const open = renderHook(() => useFileProjects(true, "x"), frame);
    await settle();
    open.rerender();
    expect(open.result.map((p) => p.name)).toContain("lokal");
    expect(open.result).toHaveLength(2);
    expect(open.result.find((p) => p.hostId)?.hostLabel).toBe("Box");
    open.unmount();
  });
});

describe("useTreeIdentity", () => {
  it("lädt die Identität, setzt bei Fehler und ohne Root null", async () => {
    const codeTree = vi.fn(async () => ({ identity: { root: "/r", kind: "project" } }));
    const frame = { apiFor: () => ({ codeTree }) };
    const root = { kind: "project", path: "/r", label: "r" } as never;
    const view = renderHook(() => useTreeIdentity(root, "p:/r"), frame);
    await settle();
    view.rerender();
    expect(view.result).toEqual({ root: "/r", kind: "project" });
    const failing = renderHook(() => useTreeIdentity(root, "p:/r"), { apiFor: () => ({ codeTree: async () => { throw new Error("x"); } }) });
    await settle();
    failing.rerender();
    expect(failing.result).toBeNull();
    const none = renderHook(() => useTreeIdentity(null, ""), frame);
    expect(none.result).toBeNull();
    view.unmount();
  });
});

describe("useDetachTree", () => {
  it("meldet blockierte Fenster und löst sonst die Leiste", async () => {
    const onDetached = vi.fn();
    const openPopout = vi.fn().mockResolvedValueOnce("blocked").mockResolvedValueOnce("opened");
    const view = renderHook(() => useDetachTree(onDetached), { openPopout });
    await view.result.detachTree();
    view.rerender();
    expect(view.result.popoutBlocked).toBe(true);
    expect(onDetached).not.toHaveBeenCalled();
    await view.result.detachTree({ left: 1, top: 2 });
    view.rerender();
    expect(view.result.popoutBlocked).toBe(false);
    expect(onDetached).toHaveBeenCalledTimes(1);
    view.unmount();
  });
});
