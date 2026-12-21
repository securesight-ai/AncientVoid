import { describe, expect, it } from "vitest";
import type { AutomationInfo, SessionRecord } from "@ancientvoid/contracts";
import { sideAutomationsFor } from "../../../src/composition/side-status-automations.ts";
import { sideStatusOf } from "../../../src/features/sessions/presentation/side-status.ts";
import type { SessionsApi } from "../../../src/features/sessions/application/api.ts";

/** EPIC-P100 T100.3 (AC-P100-1…3, 11): Hub-Verdrahtung des Nebenstatus. */
const rec = (id: string, extra: Partial<SessionRecord> = {}) => ({ id, project: "/srv/p", status: "idle", title: null, createdAt: new Date().toISOString(), parentSessionId: null, ...extra }) as unknown as SessionRecord;
const apiWith = (activities: Record<string, object[]>) => ({ openActivities: (id: string) => activities[id] ?? [] }) as unknown as SessionsApi;
const info = (id: string, project: string, extra: Partial<AutomationInfo> & { enabled?: boolean } = {}): AutomationInfo =>
  ({
    definition: { id, label: id, enabled: extra.enabled ?? true, target: { kind: "script", project, actionId: "x" } },
    nextOccurrences: [{ utc: new Date(Date.now() + 60_000).toISOString(), local: "" }],
    lastOccurrence: extra.lastOccurrence ?? null,
  }) as unknown as AutomationInfo;

describe("sideStatusOf", () => {
  it("idle + laufender externer Job: Hauptstatus bleibt, Nebenstatus background (AC-P100-1)", () => {
    const s = rec("s1");
    const api = apiWith({ s1: [{ id: "job:b", kind: "job", source: "external", label: "Build", startedAt: new Date().toISOString() }] });
    expect(sideStatusOf(api, s, undefined, [s]).kinds).toEqual(["background"]);
    expect(s.status).toBe("idle");
  });

  it("Kind-Session in Arbeit = Subagent; fremde Kinder zählen nicht (AC-P100-2)", () => {
    const parent = rec("p");
    const kids = [rec("k1", { parentSessionId: "p", status: "working" }), rec("k2", { parentSessionId: "andere", status: "working" })];
    const s = sideStatusOf(apiWith({}), parent, undefined, [parent, ...kids]);
    expect(s.kinds).toEqual(["subagents"]);
    expect(s.stories.map((x) => x.id)).toEqual(["session:k1"]);
  });

  it("Cron nur mit Bezug: Projekt gleich oder eigener Lauf; deaktivierte Definition plant nichts (AC-P100-3, AC-P100-11)", () => {
    const lookup = sideAutomationsFor(() => [info("im-projekt", "/srv/p"), info("fremd", "/srv/anders"), info("aus", "/srv/p", { enabled: false })]);
    const got = lookup({ id: "s1", project: "/srv/p" });
    expect(got.map((a) => [a.id, a.scope, a.nextRunAt !== null])).toEqual([["im-projekt", "project", true], ["aus", "project", false]]);
    const s = rec("s1");
    expect(sideStatusOf(apiWith({}), s, lookup, [s]).stories.map((x) => x.id)).toEqual(["automation:im-projekt"]);
  });

  it("offener eigener Lauf zeigt Cron als laufend", () => {
    const lookup = sideAutomationsFor(() => [info("lauf", "/x", { lastOccurrence: { utc: "", state: "dispatched", sessionId: "s1" } as never })]);
    const s = rec("s1");
    expect(sideStatusOf(apiWith({}), s, lookup, [s]).stories[0]).toMatchObject({ kind: "cron", running: true });
  });
});
