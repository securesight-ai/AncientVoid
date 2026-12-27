import { describe, expect, it } from "vitest";
import { EXTERNAL_ACTIVITY_TTL_MS, deriveSideStatus, SideStatus, SideStatusEndedStory } from "../../src/index.ts";

/** EPIC-P100 T100.2 (AC-P100-1…3, 5, 7, 9, 10, 11): Projektion des Nebenstatus. */
const now = Date.parse("2026-12-21T12:00:00.000Z");
const iso = (ms: number) => new Date(ms).toISOString();
const empty = { activities: [], children: [], automations: [] };

describe("deriveSideStatus", () => {
  it("leer: keine Arten, keine Stories, keine beendeten Läufe", () => {
    expect(deriveSideStatus({ now, ...empty })).toEqual({ kinds: [], stories: [], ended: [] });
  });

  it("laufender externer Job = background (AC-P100-1) — unabhängig vom Hauptstatus", () => {
    const s = deriveSideStatus({ now, ...empty, activities: [{ id: "job:build", kind: "job", source: "external", label: "Build", startedAt: iso(now - 5_000) }] });
    expect(s.kinds).toEqual(["background"]);
    expect(s.stories[0]).toMatchObject({ kind: "background", label: "Build" });
  });

  it("abgelaufener Job (kein Herzschlag) gilt nicht als laufend; ein frischer Herzschlag hält ihn (AC-P100-5, AC-P100-10)", () => {
    const old = { id: "job:x", kind: "job", source: "external", label: "x", startedAt: iso(now - EXTERNAL_ACTIVITY_TTL_MS - 1_000) };
    expect(deriveSideStatus({ now, ...empty, activities: [old] }).kinds).toEqual([]);
    expect(deriveSideStatus({ now, ...empty, activities: [{ ...old, lastSeenAt: iso(now - 1_000) }] }).kinds).toEqual(["background"]);
  });

  it("Subagent über Activity-Art agent und über laufende Kind-Session; beendete Kind-Session verschwindet (AC-P100-2)", () => {
    const running = deriveSideStatus({
      now,
      ...empty,
      activities: [{ id: "agent-1", kind: "agent", source: "provider", label: "Explore", startedAt: iso(now - 1_000) }],
      children: [{ id: "c1", title: "Kind", status: "working", startedAt: iso(now - 2_000) }],
    });
    expect(running.kinds).toEqual(["subagents"]);
    expect(running.stories).toHaveLength(2);
    expect(deriveSideStatus({ now, ...empty, children: [{ id: "c1", title: "Kind", status: "idle", startedAt: iso(now) }] }).kinds).toEqual([]);
  });

  it("Cron: geplant (Zukunft) oder laufend; vergangener Termin ohne Lauf nicht; ohne Bezug nie (AC-P100-3, AC-P100-11)", () => {
    const a = (id: string, nextRunAt: string | null, running: boolean, scope: "session" | "project" | null) => ({ id, name: id, nextRunAt, running, scope });
    const s = deriveSideStatus({
      now,
      ...empty,
      automations: [a("plan", iso(now + 60_000), false, "project"), a("run", null, true, "session"), a("past", iso(now - 1), false, "session"), a("fremd", iso(now + 1), true, null)],
    });
    expect(s.stories.map((x) => x.id).sort()).toEqual(["automation:plan", "automation:run"]);
    expect(s.kinds).toEqual(["cron"]);
  });

  it("Kombination: alle aktiven Arten bleiben, Priorität background > subagents > cron (AC-P100-7)", () => {
    const s = deriveSideStatus({
      now,
      activities: [
        { id: "job:j", kind: "job", source: "external", label: "j", startedAt: iso(now) },
        { id: "a1", kind: "agent", source: "provider", label: "a", startedAt: iso(now) },
      ],
      children: [],
      automations: [{ id: "m", name: "m", nextRunAt: iso(now + 1000), running: false, scope: "project" }],
    });
    expect(s.kinds).toEqual(["background", "subagents", "cron"]);
    expect(s.stories.map((x) => x.kind)).toEqual(["background", "subagents", "cron"]);
    expect(SideStatus.parse(s)).toEqual(s);
  });

  it("Provider-Werkzeuge des Zuges sind kein Nebenlauf; eine unbekannte Art bleibt sichtbar (fail loud)", () => {
    const s = deriveSideStatus({
      now,
      ...empty,
      activities: [
        { id: "tool:Read", kind: "tool", source: "provider", label: "Read", startedAt: iso(now) },
        { id: "z", kind: "zauber", source: "provider", label: "z", startedAt: iso(now) },
      ],
    });
    expect(s.stories).toHaveLength(1);
    expect(s.stories[0]).toMatchObject({ kind: "background", unknownKind: "zauber" });
  });

  /** EPIC-P123 T123.7 / ADR-0161 (AC-P123-13, 14). */
  it("Herkunft an jeder Geschichte: externer Job (hubctl activity) = agent; Adapter, Kind-Session und Automation = harness", () => {
    const s = deriveSideStatus({
      now,
      activities: [
        { id: "job:build", kind: "job", source: "external", label: "Build", startedAt: iso(now) },
        { id: "task:sub", kind: "agent", source: "provider", label: "Explore", startedAt: iso(now) },
      ],
      children: [{ id: "c1", title: "Kind", status: "working", startedAt: iso(now) }],
      automations: [{ id: "m", name: "m", nextRunAt: iso(now + 1000), running: false, scope: "session" }],
    });
    expect(s.stories.map((x) => [x.id, x.origin])).toEqual([
      ["job:build", "agent"],
      ["session:c1", "harness"],
      ["task:sub", "harness"],
      ["automation:m", "harness"],
    ]);
    expect(SideStatus.parse(s)).toEqual(s);
  });

  it("beendete Läufe: nach endedAt absteigend, höchstens fünf, ohne Angabe keine", () => {
    const ended = [1, 2, 3, 4, 5, 6, 7].map((i) => ({
      id: `job:${i}`,
      kind: "background" as const,
      label: `Lauf ${i}`,
      startedAt: iso(now - 10_000 * i),
      endedAt: iso(now - 1000 * i),
      code: i % 2,
    }));
    const s = deriveSideStatus({ now, ...empty, ended });
    expect(s.ended.map((x) => x.id)).toEqual(["job:1", "job:2", "job:3", "job:4", "job:5"]);
    expect(s.ended[0]).toMatchObject({ kind: "background", label: "Lauf 1", code: 1, startedAt: iso(now - 10_000), endedAt: iso(now - 1000) });
    expect(SideStatus.parse(s)).toEqual(s);
    expect(deriveSideStatus({ now, ...empty }).ended).toEqual([]);
  });

  it("Ende-Geschichte: Label höchstens 200 Zeichen, Ergebnis als Zahl, unbekannte Felder abgewiesen", () => {
    const base = { id: "job:a", kind: "background" as const, label: "a", startedAt: iso(now), endedAt: iso(now), code: 0 };
    expect(SideStatusEndedStory.safeParse(base).success).toBe(true);
    expect(SideStatusEndedStory.safeParse({ ...base, label: "x".repeat(201) }).success).toBe(false);
    expect(SideStatusEndedStory.safeParse({ ...base, label: "x".repeat(200) }).success).toBe(true);
    expect(SideStatusEndedStory.safeParse({ ...base, code: "0" }).success).toBe(false);
    expect(SideStatusEndedStory.safeParse({ ...base, origin: "agent" }).success).toBe(false);
    expect(() => SideStatus.parse({ kinds: [], stories: [], ended: [1, 2, 3, 4, 5, 6].map((i) => ({ ...base, id: `job:${i}` })) })).toThrow();
  });

  it("Antwort eines älteren Hub (ohne Herkunft, ohne Ende-Liste): Vorgaben gelten", () => {
    const parsed = SideStatus.parse({
      kinds: ["background"],
      stories: [{ kind: "background", id: "job:b", label: "Build", since: iso(now), next: null, running: false, unknownKind: null }],
    });
    expect(parsed.ended).toEqual([]);
    expect(parsed.stories[0]!.origin).toBe("harness");
  });
});
