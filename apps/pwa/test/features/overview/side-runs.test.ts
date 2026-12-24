import { describe, expect, it } from "vitest";
import type { SideStatus, SideStatusKind, SideStatusOrigin, SideStatusStory } from "@ancientvoid/contracts";
import { mergeSide, originOf, runName, runSpan } from "../../../src/features/overview/domain/side-runs.ts";

/** EPIC-P123 T123.7 (AC-P123-13, 14): Namen, Laufzeiten, Herkunft und Zusammenfassung mehrerer Sessions — reine Regeln der Karten. */
const now = Date.parse("2026-12-24T12:00:00.000Z");
const story = (kind: SideStatusKind, id: string, origin: SideStatusOrigin = "harness", label = id): SideStatusStory => ({
  kind,
  id,
  label,
  origin,
  since: kind === "cron" ? null : new Date(now - 90_000).toISOString(),
  next: null,
  running: false,
  unknownKind: null,
});
const ended = (id: string, endedAt: number, code = 0) => ({ id, kind: "background" as const, label: id, startedAt: new Date(endedAt - 60_000).toISOString(), endedAt: new Date(endedAt).toISOString(), code });

describe("runName — Name eines Laufs lesbar", () => {
  it("erste Zeile, höchstens 60 Zeichen (mit „…“)", () => {
    expect(runName("Build läuft")).toBe("Build läuft");
    expect(runName("Build läuft\nnpm run build && vitest")).toBe("Build läuft");
    expect(runName("  eingerückt  ")).toBe("eingerückt");
    expect(runName("")).toBe("");
    expect(runName("a".repeat(59))).toBe("a".repeat(59));
    expect(runName("a".repeat(60))).toBe("a".repeat(60));
    expect(runName("a".repeat(120))).toBe(`${"a".repeat(59)}…`);
    expect(runName("a".repeat(120))).toHaveLength(60);
  });
});

describe("runSpan — Laufzeit als Zahl mit Einheit", () => {
  it("Sekunden, Minuten, Stunden, Tage; nie negativ", () => {
    expect(runSpan(4_200)).toEqual({ n: 4, unit: "seconds" });
    expect(runSpan(5 * 60_000)).toEqual({ n: 5, unit: "minutes" });
    expect(runSpan(3 * 3_600_000 + 59_000)).toEqual({ n: 3, unit: "hours" });
    expect(runSpan(2 * 86_400_000)).toEqual({ n: 2, unit: "days" });
    expect(runSpan(-5)).toEqual({ n: 0, unit: "seconds" });
    expect(runSpan(Number.NaN)).toEqual({ n: 0, unit: "seconds" });
  });
});

describe("originOf — Herkunft an der Marke", () => {
  it("einheitlich die Herkunft der Stories; beides dabei = gemischt", () => {
    expect(originOf([story("background", "a", "agent"), story("background", "b", "agent")])).toBe("agent");
    expect(originOf([story("background", "a"), story("background", "b")])).toBe("harness");
    expect(originOf([story("background", "a", "agent"), story("background", "b")])).toBe("mixed");
  });
});

describe("mergeSide — Nebenstatus mehrerer Sessions (Projekt-, Host-Karte)", () => {
  it("Arten mit der Zahl aller Stories, Namen in Reihenfolge, beendete Läufe neuester zuerst und höchstens fünf", () => {
    const a: SideStatus = { kinds: ["background"], stories: [story("background", "a1", "agent")], ended: [ended("alt", now - 9000)] };
    const b: SideStatus = {
      kinds: ["background", "cron"],
      stories: [story("background", "b1"), story("cron", "m")],
      ended: [ended("neu", now - 1000), ended("b1", now - 2000), ended("b2", now - 3000), ended("b3", now - 4000), ended("b4", now - 5000)],
    };
    const got = mergeSide([a, b, undefined])!;
    expect(got.kinds).toEqual(["background", "cron"]);
    expect(got.stories.map((s) => s.id)).toEqual(["a1", "b1", "m"]);
    expect(got.ended.map((e) => e.id)).toEqual(["neu", "b1", "b2", "b3", "b4"]); // „alt" ist der sechste
    expect(got.ended[0]).toBe(b.ended[0]);
  });

  it("nichts da: kein Nebenstatus", () => {
    expect(mergeSide([])).toBeUndefined();
    expect(mergeSide([undefined, undefined])).toBeUndefined();
    expect(mergeSide([{ kinds: [], stories: [], ended: [] }])).toBeUndefined();
  });
});
