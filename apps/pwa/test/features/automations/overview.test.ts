import { describe, expect, it } from "vitest";
import type { AutomationInfo, AutomationSchedule } from "@ancientvoid/contracts";
import { canRepeat, groupAutomations, needsAttention, runTone } from "../../../src/features/automations/domain/overview.ts";
import { occurrenceText, scheduleText } from "../../../src/features/automations/application/schedule-text.ts";

type Last = NonNullable<AutomationInfo["lastOccurrence"]>;
const DAILY: AutomationSchedule = { kind: "preset", preset: "daily", localTime: "08:00", timezone: "Europe/Berlin" };
function info(label: string, over: { enabled?: boolean; next?: string; last?: Partial<Last>; schedule?: AutomationSchedule } = {}): AutomationInfo {
  return {
    definition: { id: label, label, generation: 1, enabled: over.enabled ?? true, hostId: "h", schedule: over.schedule ?? DAILY, target: { kind: "swarm", templateId: "t" }, precheckDeadlineMs: 60_000, grant: { maxParallel: 1, missedGraceMs: 0 }, createdAtUtc: "2026-01-01T00:00:00.000Z" },
    nextOccurrences: over.next ? [{ utc: over.next, local: over.next }] : [],
    lastOccurrence: over.last ? { utc: "2026-01-01T00:00:00.000Z", state: "settled", ...over.last } : null,
  };
}

describe("Automationen nach Dringlichkeit (Entwurf A)", () => {
  it("stellt Fehler nach oben, ordnet den Zeitplan nach Termin und trennt Pausiertes", () => {
    const groups = groupAutomations([
      info("spät", { next: "2026-01-03T00:00:00.000Z", last: { outcome: "succeeded" } }),
      info("pausiert mit altem Fehler", { enabled: false, last: { outcome: "failed" } }),
      info("früh", { next: "2026-01-02T00:00:00.000Z" }),
      info("rot", { next: "2026-01-05T00:00:00.000Z", last: { outcome: "timeout" } }),
      info("unklar", { enabled: false, last: { state: "unknown", utc: "2026-01-02T00:00:00.000Z" } }),
    ]);
    const labels = (list: AutomationInfo[]) => list.map((i) => i.definition.label);
    expect(labels(groups.attention)).toEqual(["unklar", "rot"]);
    expect(labels(groups.scheduled)).toEqual(["früh", "spät"]);
    expect(labels(groups.paused)).toEqual(["pausiert mit altem Fehler"]);
  });

  it("ruft nicht wegen einer Zeitumstellung oder eines noch laufenden Vorgängers", () => {
    for (const reason of ["dst_invalid", "overlap"] as const) expect(needsAttention(info("x", { last: { state: "skipped", reason } })), reason).toBe(false);
    for (const reason of ["auth", "quota", "missed", "precheck_exit"] as const) expect(needsAttention(info("x", { last: { state: "skipped", reason } })), reason).toBe(true);
  });

  it("zeigt einen laufenden Start weder als Erfolg noch als Fehler", () => {
    expect(runTone({ state: "dispatched" })).toBe("open");
    expect(runTone({ state: "settled", outcome: "succeeded" })).toBe("ok");
    expect(runTone({ state: "settled", outcome: "cancelled" })).toBe("skip");
  });

  it("bietet Wiederholen nur nach einem beendeten Lauf ohne Erfolg an", () => {
    expect(canRepeat({ state: "settled", outcome: "failed" })).toBe(true);
    expect(canRepeat({ state: "skipped" })).toBe(true);
    for (const run of [{ state: "settled", outcome: "succeeded" }, { state: "dispatched" }, { state: "unknown" }] as const) expect(canRepeat(run)).toBe(false);
  });
});

/** Ohne Browser gilt die englische Sprache; die Zone kommt trotzdem aus dem Plan. */
describe("Termine in der Zone des Plans", () => {
  it("rechnet mit Sommer- und Winterzeit der Zone", () => {
    expect(occurrenceText("2026-03-28T07:00:00.000Z", "Europe/Berlin")).toContain("08:00 AM GMT+1");
    expect(occurrenceText("2026-03-29T06:00:00.000Z", "Europe/Berlin")).toContain("08:00 AM GMT+2");
    expect(occurrenceText("2026-03-28T07:00:00.000Z", "UTC")).toContain("07:00 AM UTC");
  });

  it("nennt Wochentage beim Namen", () => {
    expect(scheduleText(info("x", { schedule: { kind: "preset", preset: "weekly", weekdays: [1, 5], localTime: "09:00", timezone: "Europe/Berlin" } }))).toBe("weekly Mon, Fri 09:00 (Europe/Berlin)");
  });
});
