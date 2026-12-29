import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { h, render } from "preact";
import type { SideStatus } from "@ancientvoid/contracts";
import { miniDocument, MiniNode } from "../../support/mini-dom.ts";
import { setLanguageSetting } from "../../../src/shared/i18n/index.ts";
import { OverviewFrameContext } from "../../../src/features/overview/application/frame-context.ts";
import type { OverviewFrame, OverviewHost, OverviewProject, OverviewSession } from "../../../src/features/overview/application/ports.ts";
import { ProjectsView } from "../../../src/features/overview/presentation/ProjectsView.tsx";
import { HostsView } from "../../../src/features/overview/presentation/HostsView.tsx";

/** EPIC-P123 T123.7 (AC-P123-13): Projekt- und Host-Karte tragen die Marke ihrer Sessions mit „arbeitet“, Zahl, Name und Laufzeit. */

// Die Ansichten nutzen den Frame nur im Klick und für Skill-Vorschläge; für das Zeichnen genügt eine leere Bindung.
const frame = { openFilesRoot: () => undefined, renderSkillSuggestions: () => null, renderProjectMemory: () => null } as unknown as OverviewFrame;

const session = (id: string, extra: Partial<OverviewSession> = {}): OverviewSession => ({
  id,
  adapter: "codex",
  project: "/p/alpha",
  status: "idle",
  createdAt: "2026-12-24T11:00:00.000Z",
  model: null,
  lastSeq: 1,
  costUsd: 0,
  updatedAt: "2026-12-24T11:00:00.000Z",
  tokensEst: 0,
  ...extra,
});

const running = (names: string[]): SideStatus => ({
  kinds: ["background"],
  stories: names.map((label, i) => ({ kind: "background", id: `job:${i}`, label, origin: "agent", since: new Date(Date.now() - 90_000).toISOString(), next: null, running: false, unknownKind: null })),
  ended: [],
});

let root: MiniNode;
beforeEach(() => {
  vi.stubGlobal("document", Object.assign(miniDocument(), { documentElement: { dataset: {} } }));
  vi.stubGlobal("localStorage", { getItem: () => "de", setItem: () => undefined, removeItem: () => undefined });
  setLanguageSetting("de"); // Tests pinnen die Sprache (EPIC-P61)
  root = new MiniNode("div");
});
afterEach(() => {
  render(null, root as never);
  vi.unstubAllGlobals();
});

const attr = (n: MiniNode, name: string) => n.attributes[name];
const draw = (view: ReturnType<typeof h>) => {
  render(h(OverviewFrameContext.Provider, { value: frame }, view), root as never);
  const card = (cls: string) => root.all((n) => (attr(n, "class") ?? "").split(" ").includes(cls));
  const marksOf = (scope: MiniNode) => ({
    present: scope.all((n) => attr(n, "data-testid") === "side-marks").length,
    origin: scope.all((n) => attr(n, "data-side") === "background").map((n) => [n.textContent, attr(n, "data-origin")]),
    runs: scope.all((n) => attr(n, "data-testid") === "side-runs").map((n) => n.textContent),
    ended: scope.all((n) => attr(n, "data-side") === "ended").map((n) => n.textContent),
  });
  return { card, marksOf };
};

describe("ProjectsView", () => {
  it("die Karte eines Projekts mit Hintergrundläufen sagt „arbeitet“ mit Zahl, Name und Laufzeit; ein Projekt ohne bleibt ohne Marke", () => {
    const projects: OverviewProject[] = [{ path: "/p/alpha", name: "alpha", branch: null }, { path: "/p/beta", name: "beta", branch: null }];
    const sessions = [
      session("s1", { status: "working", sideStatus: running(["Build läuft", "Datei-Beobachter"]) }),
      session("s2", { project: "/p/beta" }),
      session("alt", { project: "/p/alpha", archived: true, sideStatus: running(["Archiviert"]) }),
    ];
    const { card, marksOf } = draw(h(ProjectsView, { projects, warning: "", sessions }));
    const [alpha, beta] = card("project-card");
    expect(marksOf(alpha!)).toEqual({ present: 1, origin: [["Background Task ×2A", "agent"]], runs: ["arbeitet · Build läuft · 1 min · Datei-Beobachter · 1 min"], ended: [] });
    expect(marksOf(beta!)).toEqual({ present: 0, origin: [], runs: [], ended: [] });
  });

  it("Projekte zeigen keine beendeten Läufe — das Ergebnis gehört an die Karte der Session", () => {
    const projects: OverviewProject[] = [{ path: "/p/alpha", name: "alpha", branch: null }];
    const endedOnly: SideStatus = { kinds: [], stories: [], ended: [{ id: "job:x", kind: "background", label: "Build", startedAt: new Date(Date.now() - 250_000).toISOString(), endedAt: new Date().toISOString(), code: 1 }] };
    const { card, marksOf } = draw(h(ProjectsView, { projects, warning: "", sessions: [session("s1", { sideStatus: endedOnly })] }));
    expect(marksOf(card("project-card")[0]!)).toEqual({ present: 0, origin: [], runs: [], ended: [] });
  });
});

describe("HostsView", () => {
  it("die Karte des Hosts mit arbeitenden Sessions trägt die Marke; ein anderer Host nicht", () => {
    const hosts: OverviewHost[] = [
      { hostId: "local", label: "hier", self: true, state: "reachable", lastSyncAt: null, detail: null, sessions: 1 },
      { hostId: "remote", label: "dort", self: false, state: "reachable", lastSyncAt: null, detail: null, sessions: 1 },
    ];
    const sessions = [session("s1", { status: "working", sideStatus: running(["Gate"]) }), session("s2", { project: "/p/beta", hostId: "remote" })];
    const { card, marksOf } = draw(h(HostsView, { hosts, sessions, onPick: () => undefined }));
    const [local, remote] = card("host-card");
    expect(marksOf(local!)).toEqual({ present: 1, origin: [["Background TaskA", "agent"]], runs: ["arbeitet · Gate · 1 min"], ended: [] });
    expect(marksOf(remote!)).toEqual({ present: 0, origin: [], runs: [], ended: [] });
  });
});
