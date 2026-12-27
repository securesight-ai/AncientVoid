import { describe, expect, it } from "vitest";
import type { AutomationInfo, SessionRecord } from "@ancientvoid/contracts";
import { sideAutomationsFor } from "../../../src/composition/side-status-automations.ts";
import { sideStatusOf } from "../../../src/features/sessions/presentation/side-status.ts";
import type { SessionsApi } from "../../../src/features/sessions/application/api.ts";

/** EPIC-P100 T100.3 (AC-P100-1…3, 11): Hub-Verdrahtung des Nebenstatus. */
const rec = (id: string, extra: Partial<SessionRecord> = {}) => ({ id, project: "/srv/p", status: "idle", title: null, createdAt: new Date().toISOString(), parentSessionId: null, ...extra }) as unknown as SessionRecord;
const apiWith = (activities: Record<string, object[]>, ended: Record<string, object[]> = {}) =>
  ({ openActivities: (id: string) => activities[id] ?? [], endedActivities: (id: string) => ended[id] ?? [] }) as unknown as SessionsApi;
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

  /** EPIC-P123 T123.7 / ADR-0161 (AC-P123-14): die Ende-Geschichten des Registers reichen bis zur Listenzeile. */
  it("beendete Läufe aus dem Register: neuester zuerst, an Liste und Detail; externe Arbeit trägt die Herkunft agent", () => {
    const at = Date.now();
    const story = (id: string, code: number, endedAt: number) => ({ id, kind: "background" as const, label: id, startedAt: new Date(at - 60_000).toISOString(), endedAt: new Date(endedAt).toISOString(), code });
    const api = apiWith(
      { s1: [{ id: "job:jetzt", kind: "job", source: "external", label: "jetzt", startedAt: new Date(at).toISOString() }] },
      { s1: [story("job:alt", 0, at - 2000), story("job:neu", 1, at - 1000)] },
    );
    const s = sideStatusOf(api, rec("s1"), undefined, []);
    expect(s.ended.map((x) => [x.id, x.code])).toEqual([["job:neu", 1], ["job:alt", 0]]);
    expect(s.stories[0]).toMatchObject({ id: "job:jetzt", origin: "agent" });
  });
});
