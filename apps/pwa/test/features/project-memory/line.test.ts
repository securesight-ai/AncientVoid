import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { h, options, render } from "preact";
import type { ProjectMemoryView } from "@ancientvoid/contracts";
import { setLanguageSetting } from "../../../src/shared/i18n/index.ts";
import { lineFacts } from "../../../src/features/project-memory/domain/line.ts";
import type { ProjectMemoryStore } from "../../../src/features/project-memory/application/ports.ts";
import { MiniNode, miniDocument } from "../../support/mini-dom.ts";

vi.mock("../../../src/shared/ui/overlay-focus.ts", () => ({ useOverlayFocus: () => ({ ref: { current: null } }) }));
(options as { requestAnimationFrame?: (run: () => void) => void }).requestAnimationFrame = (run) => void setTimeout(run, 0);
const { createProjectMemoryFeature } = await import("../../../src/features/project-memory/index.ts");

const settle = async (): Promise<void> => {
  for (let turn = 0; turn < 30; turn++) await new Promise((resolve) => setTimeout(resolve, 0));
};
const byTestId = (root: MiniNode, id: string): MiniNode[] => root.all((n: MiniNode) => n.attributes["data-testid"] === id);

const view = (over: Partial<ProjectMemoryView> = {}): ProjectMemoryView => ({
  project: "/p",
  readAt: "2026-12-29T12:00:00.000Z",
  status: { path: "PROGRESS.md", inRepo: true, at: "2026-12-28T12:00:00.000Z", text: "# Stand", truncated: false },
  experiments: { path: "sim", inRepo: true, items: [{ id: "P0001", title: "Abbruch", status: "open", at: "2026-12-29T10:00:00.000Z", attempts: 2, checked: 1 }] },
  decisions: { path: "docs/adr", inRepo: true, items: [{ id: "0001", title: "Start", status: "accepted", at: "2026-12-27T10:00:00.000Z" }] },
  skills: { names: ["messen"] },
  counts: { decisions: 1, checked: 1 },
  newestAt: "2026-12-29T10:00:00.000Z",
  gaps: [{ kind: "status_stale" }],
  ...over,
});

describe("Zeile auf der Projektkarte: nur bei Neuem, nur drei Zahlen (EPIC-P132 T132.5)", () => {
  it("erscheint nur, wenn seit dem letzten Hinschauen etwas Neues dazukam und sie nicht aus ist", () => {
    expect(lineFacts(view(), null, false)).toEqual({ decisions: 1, checked: 1, statusAt: "2026-12-28T12:00:00.000Z", stale: true });
    expect(lineFacts(view(), "2026-12-29T09:00:00.000Z", false)).not.toBeNull();
    expect(lineFacts(view(), "2026-12-29T10:00:00.000Z", false)).toBeNull();
    expect(lineFacts(view(), null, true)).toBeNull();
    expect(lineFacts(view({ newestAt: null }), null, false)).toBeNull();
    expect(lineFacts(view({ gaps: [] }), null, false)?.stale).toBe(false);
  });
});

describe("AC-P132-6: Zeile und Seite im Browser", () => {
  let seen: Record<string, string>;
  let off: boolean;
  const store: ProjectMemoryStore = {
    seen: (project) => seen[project] ?? null,
    markSeen: (project, at) => void (seen[project] = at),
    off: () => off,
    setOff: (next) => void (off = next),
  };
  const mount = async (data: ProjectMemoryView): Promise<MiniNode> => {
    const feature = createProjectMemoryFeature({ api: { read: async () => data }, store });
    const root = new MiniNode("div");
    render(h(feature.Provider, {}, h(feature.ProjectMemoryLine, { project: "/p" })), root as never);
    await settle();
    return root;
  };

  beforeEach(() => {
    seen = {};
    off = false;
    const storage = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => void storage.set(key, value), removeItem: (key: string) => void storage.delete(key) });
    setLanguageSetting("de");
    vi.stubGlobal("document", miniDocument());
    vi.stubGlobal("window", { addEventListener: () => undefined, removeEventListener: () => undefined });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("zeigt Neues als eine Zeile ohne offene Punkte; antippen öffnet die Seite und merkt sich das Gesehene", async () => {
    const root = await mount(view());
    const [line] = byTestId(root, "project-memory-line");
    expect(line?.textContent).toContain("1 Entscheidung ");
    expect(line?.textContent).toContain("1 geprüft");
    expect(line?.textContent).not.toMatch(/offen|läuft/);
    line?.fire("click");
    await settle();
    expect(byTestId(root, "project-memory-page")).toHaveLength(1);
    expect(root.textContent).toContain("Was wurde geprüft");
    expect(seen["/p"]).toBe("2026-12-29T10:00:00.000Z");
    expect(byTestId(root, "project-memory-line")).toHaveLength(0);
  });

  it("ohne Neues fehlt die Zeile ersatzlos", async () => {
    seen["/p"] = "2026-12-29T10:00:00.000Z";
    expect((await mount(view())).textContent).toBe("");
  });

  it("ausgeschaltet: keine Zeile, kein Rest", async () => {
    off = true;
    const root = await mount(view());
    expect(root.textContent).toBe("");
    expect(root.all(() => true)).toHaveLength(0);
  });
});
