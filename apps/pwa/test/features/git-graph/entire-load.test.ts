import { describe, expect, it, vi } from "vitest";
import type { EntireTimeline, EntireTrails } from "@ancientvoid/contracts";
import { loadCheckpoint } from "../../../src/features/git-graph/application/entire.ts";
import { ENTIRE_PARALLEL, loadEntire, type EntireView } from "../../../src/features/git-graph/application/entire.ts";
import { createGitGraphApiFor } from "../../../src/features/git-graph/infrastructure/api.ts";
import { appHttp } from "../../../src/shared/session/http.ts";

const hubApi = createGitGraphApiFor(appHttp)(null);
import { tGitGraph } from "../../../src/features/git-graph/i18n.ts";

/** EPIC-P91 T91.11 / AC-P91-8: Laden neben dem Graphen — nie werfen, immer einen Stand nennen. */
const report = (trails: number): EntireTrails => ({
  ok: true,
  repo: "gh/acme/app",
  truncated: false,
  fetchedAt: "2026-11-29T10:00:00Z",
  trails: Array.from({ length: trails }, (_, i) => ({ id: `t${i}`, number: i + 1, title: "T", intent: "", status: "open", changes: [{ number: 1, branch: `b${i}`, status: "open" }] })),
});
const timeline: EntireTimeline = { ok: true, entries: [], incomplete: false, truncated: false, fetchedAt: "x" };
const collect = () => {
  const views: EntireView[] = [];
  return { views, emit: (view: EntireView) => void views.push(view), last: () => views.at(-1)! };
};

describe("loadEntire", () => {
  it("AC-P91-8: „nicht verbunden“ kommt mit dem Satz des Hubs, ohne Timeline-Abfrage", async () => {
    const entireTimeline = vi.fn();
    const out = collect();
    await loadEntire({ entireTrails: async () => ({ ok: false, reason: "not_logged_in", message: "Entire nicht verbunden: nicht angemeldet." }), entireTimeline }, "session=1", out.emit, () => true);
    expect(out.views).toEqual([{ status: "unavailable", message: "Entire nicht verbunden: nicht angemeldet." }]);
    expect(entireTimeline).not.toHaveBeenCalled();
  });

  it("AC-P91-8: ein Netz- oder Hubfehler wird ein benannter Zustand", async () => {
    const out = collect();
    await expect(loadEntire({ entireTrails: async () => Promise.reject(new Error("offline")), entireTimeline: vi.fn() }, "session=1", out.emit, () => true)).resolves.toBeUndefined();
    expect(out.last()).toEqual({ status: "unavailable", message: `${tGitGraph("git-graph.entire_not_connected")}: offline` });
  });

  it("lädt je Branch die Timeline, höchstens drei gleichzeitig; ein Fehlschlag bleibt am Band", async () => {
    let running = 0;
    let peak = 0;
    const out = collect();
    await loadEntire(
      {
        entireTrails: async () => report(7),
        entireTimeline: async (_target, trail) => {
          peak = Math.max(peak, ++running);
          await new Promise((resolve) => setTimeout(resolve, 5));
          running -= 1;
          if (trail === 2) return { ok: false, reason: "timeout", message: "keine Antwort" };
          if (trail === 3) throw new Error("kaputt");
          return timeline;
        },
      },
      "session=1",
      out.emit,
      () => true,
    );
    expect(peak).toBe(ENTIRE_PARALLEL);
    // Die Trails stehen schon da, bevor die erste Timeline antwortet.
    const first = out.views[0]!;
    expect(first.status === "ready" && [...first.timelines.values()].every((l) => l.state === "loading")).toBe(true);
    const last = out.last();
    if (last.status !== "ready") throw new Error("nicht ready");
    expect([...last.timelines].map(([key, load]) => `${key}=${load.state}`)).toEqual(["1:b0=ready", "2:b1=failed", "3:b2=failed", "4:b3=ready", "5:b4=ready", "6:b5=ready", "7:b6=ready"]);
    expect(last.timelines.get("2:b1")).toEqual({ state: "failed", message: "keine Antwort" });
  });

  it("nach einem Zielwechsel wird nichts mehr gemeldet oder nachgefragt", async () => {
    let alive = true;
    const out = collect();
    const entireTimeline = vi.fn(async () => {
      alive = false;
      return timeline;
    });
    await loadEntire({ entireTrails: async () => report(9), entireTimeline }, "session=1", out.emit, () => alive);
    expect(entireTimeline).toHaveBeenCalledTimes(1);
    expect(out.views).toHaveLength(1);
  });
});

describe("loadCheckpoint", () => {
  const entireCheckpoint = vi.fn(async () => ({ ok: false as const, reason: "not_found" as const, message: "Bei Entire nicht gefunden." }));

  it("fragt eine ID in falscher Form und ein fremdes Flotten-Ziel gar nicht ab", async () => {
    expect(await loadCheckpoint({ entireCheckpoint }, "session=1", "--help", false)).toEqual({ status: "unavailable", message: tGitGraph("git-graph.checkpoint_unqueryable") });
    expect(await loadCheckpoint({ entireCheckpoint }, "session=1", "a3b2c4d5e6f7", true)).toEqual({ status: "unavailable", message: tGitGraph("git-graph.entire_remote") });
    expect(entireCheckpoint).not.toHaveBeenCalled();
  });

  it("zeigt die Meldung von Entire, auch wenn die Abfrage wirft", async () => {
    expect(await loadCheckpoint({ entireCheckpoint }, "session=1", "a3b2c4d5e6f7", false)).toEqual({ status: "unavailable", message: "Bei Entire nicht gefunden." });
    expect(await loadCheckpoint({ entireCheckpoint: async () => Promise.reject(new Error("501")) }, "session=1", "a3b2c4d5e6f7", false)).toEqual({ status: "unavailable", message: `${tGitGraph("git-graph.entire_not_connected")}: 501` });
  });
});

describe("Hub-Aufrufe", () => {
  it("sind reine Lesezugriffe mit Zeitlimit und kodierten Werten", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response("{}", { status: 200 });
    });
    vi.stubGlobal("document", { dispatchEvent: () => true });
    vi.stubGlobal("localStorage", { getItem: () => "token", setItem: () => undefined, removeItem: () => undefined });
    try {
      await hubApi.entireTrails("session=s1");
      await hubApi.entireTimeline("session=s1", 7, "ralph/a&b");
      await hubApi.entireCheckpoint("session=s1", "a3b2c4d5e6f7");
    } finally {
      vi.unstubAllGlobals();
    }
    expect(calls.map((c) => c.url)).toEqual(["/api/entire/trails?session=s1", "/api/entire/timeline?session=s1&trail=7&branch=ralph%2Fa%26b", "/api/entire/checkpoints/a3b2c4d5e6f7?session=s1"]);
    for (const { init } of calls) {
      expect(init.method ?? "GET").toBe("GET");
      expect(init.body).toBeUndefined();
      expect(init.signal).toBeInstanceOf(AbortSignal);
    }
  });
});
