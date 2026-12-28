import { describe, expect, it } from "vitest";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AutomationSchedule } from "@ancientvoid/contracts";
import { AutomationService, defaultAutomationsIo } from "../../../src/features/automations/index.ts";

/**
 * AC-P128-6: Die zwei Termine, die der Editor vor dem Speichern zeigt, sind genau die zwei, die der Scheduler
 * startet — auch über beide Umstellungen in Europe/Berlin. Die Uhr läuft im Minutentakt durch das ganze Fenster.
 */
const MINUTE = 60_000;

async function setup(startUtc: string) {
  const clock = { now: Date.parse(startUtc) };
  const starts: string[] = [];
  const service = new AutomationService({
    root: await mkdtemp(join(tmpdir(), "av-preview-")),
    hostId: "host-a",
    now: () => clock.now,
    io: defaultAutomationsIo(),
    prechecker: { run: async () => "ok" },
    launcher: { launch: async () => { starts.push(new Date(Math.floor(clock.now / MINUTE) * MINUTE).toISOString()); return { ok: false, reason: "quota" }; } },
  });
  const add = (schedule: AutomationSchedule, enabled: boolean) => {
    const definition = service.create({ id: "a1", label: "Nachtlauf", generation: 1, enabled: false, hostId: "host-a", schedule,
      target: { kind: "session", harness: "dummy", workdir: "worktree", project: "/srv/repo", promptBlobSha256: defaultAutomationsIo().sha256Hex("Auftrag") }, createdAtUtc: startUtc }, "Auftrag");
    if (enabled) service.setEnabled("a1", true, definition.generation);
  };
  const runUntil = async (endUtc: string) => { for (const end = Date.parse(endUtc); clock.now < end; clock.now += MINUTE) await service.tick(); };
  return { service, starts, add, runUntil };
}

const daily = (localTime: string): AutomationSchedule => ({ kind: "preset", preset: "daily", localTime, timezone: "Europe/Berlin" });

describe("Termin-Vorschau vor dem Speichern (AC-P128-6)", () => {
  it.each([
    ["Frühjahr, Uhrzeit gibt es nicht", daily("02:30"), "2026-03-28T00:00:30.000Z", "2026-03-30T01:00:00.000Z", ["2026-03-28T01:30:00.000Z", "2026-03-30T00:30:00.000Z"]],
    ["Frühjahr, feste Ortszeit", daily("08:00"), "2026-03-28T00:00:30.000Z", "2026-03-29T07:00:00.000Z", ["2026-03-28T07:00:00.000Z", "2026-03-29T06:00:00.000Z"]],
    ["Herbst, Uhrzeit gibt es zweimal", daily("02:30"), "2026-10-24T12:00:30.000Z", "2026-10-26T02:00:00.000Z", ["2026-10-25T00:30:00.000Z", "2026-10-26T01:30:00.000Z"]],
    ["Herbst, feste Ortszeit", daily("08:00"), "2026-10-24T00:00:30.000Z", "2026-10-25T08:00:00.000Z", ["2026-10-24T06:00:00.000Z", "2026-10-25T07:00:00.000Z"]],
  ])("%s: Vorschau und Starts stimmen überein", async (_name, schedule, from, to, expected) => {
    const h = await setup(from);
    const preview = h.service.preview(schedule).occurrences.map((o) => o.utc);
    expect(preview).toEqual(expected);
    h.add(schedule, true);
    await h.runUntil(to);
    expect(h.starts).toEqual(preview);
  }, 30_000);

  it("startet eine pausierte Automation nie", async () => {
    const h = await setup("2026-03-28T06:58:30.000Z");
    h.add(daily("08:00"), false);
    await h.runUntil("2026-03-28T07:05:00.000Z");
    expect(h.starts).toEqual([]);
  });

  it("nennt für ein unmögliches Datum keinen Termin", async () => {
    const h = await setup("2026-01-01T00:00:00.000Z");
    expect(h.service.preview({ kind: "cron", cron: "0 0 30 2 *", timezone: "Europe/Berlin" }).occurrences).toEqual([]);
  });

  it("liefert die letzten sieben Läufe, ältester zuerst", async () => {
    const h = await setup("2026-01-05T00:00:30.000Z");
    h.add({ kind: "cron", cron: "*/5 * * * *", timezone: "UTC" }, true);
    await h.runUntil("2026-01-05T00:50:00.000Z");
    const recent = h.service.list()[0]!.recent!;
    expect(recent).toHaveLength(7);
    expect(recent.map((r) => r.utc)).toEqual([...recent.map((r) => r.utc)].sort());
    expect(recent.at(-1)).toMatchObject({ utc: "2026-01-05T00:45:00.000Z", state: "skipped", reason: "quota" });
  });
});
