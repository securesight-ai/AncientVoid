import { describe, expect, it } from "vitest";
import type { SideStatus } from "@ancientvoid/contracts";
import { SideMarks as OverviewMarks } from "../../src/features/overview/presentation/SideMarks.tsx";
import { SideMarks as SessionMarks } from "../../src/features/session/presentation/SideMarks.tsx";

/** EPIC-P100 T100.4 (AC-P100-1…3, 6, 9): Marken am Kopf und an der Karte — höchstens drei, je Art ein Wort. */
const story = (kind: "background" | "subagents" | "cron", id: string) => ({ kind, id, label: id, since: null, next: null, running: false, unknownKind: null });
const side = (stories: ReturnType<typeof story>[]): SideStatus => ({ kinds: (["background", "subagents", "cron"] as const).filter((k) => stories.some((s) => s.kind === k)), stories });

function marks(node: unknown): { kind: string; text: string }[] {
  const out: { kind: string; text: string }[] = [];
  const walk = (n: unknown): void => {
    if (!n || typeof n !== "object") return;
    const v = n as { props?: { children?: unknown; "data-side"?: string; class?: string } };
    if (v.props?.["data-side"]) {
      const label = JSON.stringify(v.props.children);
      out.push({ kind: v.props["data-side"], text: label });
    }
    const c = v.props?.children;
    if (Array.isArray(c)) c.forEach(walk);
    else walk(c);
  };
  walk(node);
  return out;
}

describe.each([["Übersicht", OverviewMarks], ["Kopf", SessionMarks]] as const)("SideMarks (%s)", (_n, Marks) => {
  it("ohne Nebenstatus oder ohne aktive Art: nichts", () => {
    expect(Marks({ side: undefined })).toBeNull();
    expect(Marks({ side: side([]) })).toBeNull();
  });

  it("eine Marke je Art — nicht je Story; Zahl nur bei mehreren (AC-P100-9)", () => {
    const got = marks(Marks({ side: side([story("background", "a"), story("background", "b"), story("background", "c"), story("cron", "m")]) }));
    expect(got.map((m) => m.kind)).toEqual(["background", "cron"]);
    expect(got[0]!.text).toContain("×3");
    expect(got[1]!.text).not.toContain("×");
  });

  it("alle drei Arten bleiben sichtbar, in Prioritätsfolge (AC-P100-6: je Art ein eigenes Wort)", () => {
    const got = marks(Marks({ side: side([story("cron", "m"), story("subagents", "k"), story("background", "j")]) }));
    expect(got.map((m) => m.kind)).toEqual(["background", "subagents", "cron"]);
    expect(new Set(got.map((m) => m.text)).size).toBe(3);
  });
});
