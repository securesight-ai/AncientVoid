import { afterEach, describe, expect, it, vi } from "vitest";
import type * as TmuxIo from "../src/tmux-io.ts";

/** sim/P0017: wie oft der Runner tmux startet. tmux selbst ist hier eine Attrappe. */
const { calls, tmux } = vi.hoisted(() => {
  const calls: string[] = [];
  const tmux = { panes: "", sessions: "", hold: undefined as Promise<void> | undefined };
  return { calls, tmux };
});

vi.mock("../src/tmux-io.ts", async (original) => ({
  ...(await original<typeof TmuxIo>()),
  execTmux: vi.fn(async (args: string[]) => {
    calls.push(args[0]!);
    const stdout = args[0] === "list-panes" ? tmux.panes : tmux.sessions;
    await tmux.hold;
    return { code: 0, stdout, stderr: "" };
  }),
}));

const { watchPaneDead } = await import("../src/tmux-panes.ts");
const { TmuxRunner } = await import("../src/tmux.ts");

describe("Überwachung der Panes", () => {
  afterEach(() => {
    vi.useRealTimers();
    calls.length = 0;
    tmux.hold = undefined;
  });

  it("fragt tmux je Takt einmal für alle Worker und meldet jede tote Pane einmal", async () => {
    vi.useFakeTimers();
    tmux.panes = "%1 0\n%2 0\n%3 0\n";
    const dead: string[] = [];
    for (const id of ["%1", "%2", "%3"]) watchPaneDead(id, () => dead.push(id));

    await vi.advanceTimersByTimeAsync(600);
    expect(calls).toEqual(["list-panes", "list-panes", "list-panes"]);
    expect(dead).toEqual([]);

    tmux.panes = "%1 1\n%3 0\n"; // %1 beendet, %2 verschwunden
    await vi.advanceTimersByTimeAsync(400);
    expect(dead).toEqual(["%1", "%2"]);

    tmux.panes = "";
    await vi.advanceTimersByTimeAsync(200);
    expect(dead).toEqual(["%1", "%2", "%3"]);
    calls.length = 0;
    await vi.advanceTimersByTimeAsync(600);
    expect(calls).toEqual([]); // niemand wartet mehr: der Takt steht
  });

  it("hält eine Pane, die während der Abfrage dazukommt, nicht für tot", async () => {
    vi.useFakeTimers();
    tmux.panes = "%1 0\n";
    const dead: string[] = [];
    watchPaneDead("%1", () => dead.push("%1"));
    let release!: () => void;
    tmux.hold = new Promise<void>((resolve) => (release = resolve));
    await vi.advanceTimersByTimeAsync(200);

    watchPaneDead("%9", () => dead.push("%9")); // diese Antwort kennt %9 noch nicht
    tmux.panes = "%1 0\n%9 0\n";
    release();
    tmux.hold = undefined;
    await vi.advanceTimersByTimeAsync(200);
    expect(dead).toEqual([]);

    tmux.panes = "";
    await vi.advanceTimersByTimeAsync(200);
    expect(dead).toEqual(["%1", "%9"]);
  });

  it("teilt gleichzeitige list()-Aufrufe und fragt danach neu", async () => {
    const runner = new TmuxRunner("/nicht-benutzt");
    tmux.sessions = "";
    await Promise.all([runner.list(), runner.list(), runner.list()]);
    expect(calls).toEqual(["list-sessions"]);
    await runner.list();
    expect(calls).toEqual(["list-sessions", "list-sessions"]);
  });
});
