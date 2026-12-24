import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { VNode } from "preact";
import { SIDE_STATUS_KINDS, type SideStatus, type SideStatusKind, type SideStatusOrigin, type SideStatusStory } from "@ancientvoid/contracts";
import { setLanguageSetting } from "../../src/shared/i18n/index.ts";
// Die Ansicht ohne Zustand: die Karte (`SideMarks`) bringt nur die Uhr dazu, die hier nicht gerendert wird.
import { SideMarksView as OverviewMarks } from "../../src/features/overview/presentation/SideMarks.tsx";
import { SideMarks as SessionMarks } from "../../src/features/session/presentation/SideMarks.tsx";

// Die Texte der Marke sind geprüft: Tests pinnen Deutsch (EPIC-P61).
beforeEach(() => {
  vi.stubGlobal("localStorage", { getItem: () => "de", setItem: () => undefined, removeItem: () => undefined });
  setLanguageSetting("de");
});
afterEach(() => vi.unstubAllGlobals());

/**
 * EPIC-P100 T100.4 (AC-P100-1…3, 6, 9): Marken am Kopf und an der Karte — höchstens drei, je Art ein Wort.
 * EPIC-P123 T123.7 (ADR-0161): Herkunft an der Marke; die Karte trägt Namen mit Laufzeit und beendete Läufe.
 */
const NOW = Date.parse("2026-12-24T12:00:00.000Z");
const since = (ms: number) => new Date(NOW - ms).toISOString();
const story = (kind: SideStatusKind, id: string, origin: SideStatusOrigin = "harness", label = id): SideStatusStory => ({
  kind,
  id,
  label,
  origin,
  since: kind === "cron" ? null : since(90_000),
  next: null,
  running: false,
  unknownKind: null,
});
const side = (stories: SideStatusStory[], ended: SideStatus["ended"] = []): SideStatus => ({
  kinds: SIDE_STATUS_KINDS.filter((k) => stories.some((s) => s.kind === k)),
  stories,
  ended,
});
const ended = (id: string, durationMs: number, code = 0) => ({
  id,
  kind: "background" as const,
  label: id,
  startedAt: since(durationMs),
  endedAt: since(0),
  code,
});

interface Mark {
  /** `data-side` bzw. `data-testid`. */
  key: string;
  origin?: string;
  result?: string;
  text: string;
  title?: string;
}

interface MarkProps {
  children?: unknown;
  "data-side"?: string;
  "data-testid"?: string;
  "data-origin"?: string;
  "data-result"?: string;
  title?: string;
}

const isVNode = (n: unknown): n is VNode<MarkProps> => typeof n === "object" && n !== null && "props" in n;

/** Alle Knoten mit `data-side` oder `data-testid`, ihr Text und ihre Attribute — ohne DOM, direkt aus dem VNode. */
function marks(node: unknown): Mark[] {
  const out: Mark[] = [];
  const text = (n: unknown): string => {
    if (Array.isArray(n)) return n.map(text).join("");
    if (n === null || n === undefined || typeof n === "boolean") return "";
    return isVNode(n) ? text(n.props?.children) : String(n);
  };
  const walk = (n: unknown): void => {
    if (Array.isArray(n)) {
      n.forEach(walk);
      return;
    }
    if (!isVNode(n)) return;
    const { children, "data-side": sideKey, "data-testid": testId, "data-origin": origin, "data-result": result, title } = n.props ?? {};
    const key = sideKey ?? testId;
    if (key) out.push({ key, text: text(n), ...(origin ? { origin } : {}), ...(result ? { result } : {}), ...(title !== undefined ? { title } : {}) });
    walk(children);
  };
  walk(node);
  return out;
}

/** Die Marken (je Art oder beendet) — Behälter und Namenzeile tragen ebenfalls Kennungen. */
const marksOnly = (got: Mark[]) => got.filter((m) => m.key === "ended" || (SIDE_STATUS_KINDS as readonly string[]).includes(m.key));

describe.each([["Übersicht", OverviewMarks], ["Kopf", SessionMarks]] as const)("SideMarks (%s)", (_n, Marks) => {
  const kinds = (s: SideStatus) => marksOnly(marks(Marks({ side: s })));

  it("ohne Nebenstatus oder ohne aktive Art: nichts", () => {
    expect(Marks({ side: undefined })).toBeNull();
    expect(Marks({ side: side([]) })).toBeNull();
  });

  it("eine Marke je Art — nicht je Story; Zahl nur bei mehreren (AC-P100-9)", () => {
    const got = kinds(side([story("background", "a"), story("background", "b"), story("background", "c"), story("cron", "m")]));
    expect(got.map((m) => m.key)).toEqual(["background", "cron"]);
    expect(got[0]!.text).toContain("×3");
    expect(got[1]!.text).not.toContain("×");
  });

  it("alle drei Arten bleiben sichtbar, in Prioritätsfolge (AC-P100-6: je Art ein eigenes Wort)", () => {
    const got = kinds(side([story("cron", "m"), story("subagents", "k"), story("background", "j")]));
    expect(got.map((m) => m.key)).toEqual(["background", "subagents", "cron"]);
    expect(new Set(got.map((m) => m.text)).size).toBe(3);
  });

  it("Herkunft an der Marke: Kürzel und Attribut ohne Farbe lesbar, das Wort im Tooltip (ADR-0161, P43)", () => {
    const agent = kinds(side([story("background", "a", "agent")]))[0]!;
    const harness = kinds(side([story("background", "a")]))[0]!;
    const mixed = kinds(side([story("background", "a", "agent"), story("background", "b")]))[0]!;
    expect([agent.origin, harness.origin, mixed.origin]).toEqual(["agent", "harness", "mixed"]);
    expect([agent.text, harness.text, mixed.text]).toEqual(["Background TaskA", "Background TaskH", "Background Task ×2H·A"]);
    expect(agent.title).toBe("Background Task — Herkunft: Agent (über hubctl activity gemeldet): a");
    expect(harness.title).toBe("Background Task — Herkunft: Harness: a");
    expect(mixed.title).toBe("Background Task ×2 — Herkunft: Harness und Agent: a; b");
  });
});

describe("SideMarks an der Karte (EPIC-P123 T123.7, ADR-0161)", () => {
  type Props = Parameters<typeof OverviewMarks>[0];
  const render = (s: SideStatus | undefined, props: Partial<Omit<Props, "side">> = {}) => marks(OverviewMarks({ side: s, now: NOW, ...props }));
  const byKey = (got: Mark[], key: string) => got.filter((m) => m.key === key);

  it("laufende Arbeit: Zahl an der Marke, Name und Laufzeit in der Zeile; Name = erste Zeile bis 60 Zeichen, der ganze Text im Tooltip (AC-P123-13)", () => {
    const long = `${"b".repeat(70)}\nzweite Zeile: vitest run`;
    const got = render(side([story("background", "build", "agent", long), story("background", "watch", undefined, "Datei-Beobachter")]));
    expect(byKey(got, "background")).toHaveLength(1);
    expect(byKey(got, "background")[0]!.text).toContain("×2");
    const runs = byKey(got, "side-runs");
    expect(runs).toHaveLength(1);
    expect(runs[0]!.text).toBe(`${"b".repeat(59)}… · 1 min · Datei-Beobachter · 1 min`);
    expect(runs[0]!.text).not.toContain("zweite Zeile");
    // Der ganze Text jedes Laufs steht im Tooltip seines Namens.
    expect(byKey(got, "side-run").map((m) => m.title)).toEqual([long, "Datei-Beobachter"]);
  });

  it("mehr als drei Läufe: die übrigen als Zahl, die gezeigten Namen mit ihrem ganzen Text", () => {
    const got = render(side(["a", "b", "c", "d", "e"].map((id) => story("background", id))));
    expect(byKey(got, "side-runs")[0]!.text).toBe("a · 1 min · b · 1 min · c · 1 min · +2 weitere");
    expect(byKey(got, "side-run").map((m) => m.title)).toEqual(["a", "b", "c"]);
  });

  it("ohne laufenden Zug sagt die Gruppe „arbeitet“ vor den Namen; die Karte selbst nicht (der Zustand sagt es)", () => {
    expect(byKey(render(side([story("background", "a")]), { sayWorking: true }), "side-runs")[0]!.text).toBe("arbeitet · a · 1 min");
    expect(byKey(render(side([story("background", "a")])), "side-runs")[0]!.text).toBe("a · 1 min");
  });

  it("nur geplante Cron: Marke ohne Namenzeile (nichts läuft)", () => {
    const got = render(side([story("cron", "m")]));
    expect(byKey(got, "cron")).toHaveLength(1);
    expect(byKey(got, "side-runs")).toHaveLength(0);
  });

  it("beendeter Lauf: je Lauf eine Marke mit Ergebnis und Dauer — auch ohne laufende Art (AC-P123-14)", () => {
    const got = marksOnly(render(side([], [ended("Build", 250_000, 0), ended("Test", 12_000, 1)])));
    expect(got.map((m) => m.key)).toEqual(["ended", "ended"]);
    expect(got.map((m) => m.result)).toEqual(["ok", "failed"]);
    expect(got.map((m) => m.text)).toEqual(["✓ Build · 4 min", "✗ Test · 12 s"]);
    expect(got[0]!.title).toBe("Build — erfolgreich beendet, 4 min");
    expect(got[1]!.title).toBe("Test — fehlgeschlagen, 12 s");
  });

  it("Projekt- und Host-Karte ohne beendete Läufe (showEnded=false); Antwort eines älteren Hub ohne Herkunft und ohne Ende-Liste", () => {
    const s = side([], [ended("Build", 250_000)]);
    expect(render(s, { showEnded: false })).toEqual([]);
    const old = {
      kinds: ["background"],
      stories: [{ kind: "background", id: "alt", label: "alt", since: since(90_000), next: null, running: false, unknownKind: null }],
    } as unknown as SideStatus;
    expect(render(old)).toEqual([
      { key: "side-marks", text: "Background TaskHalt · 1 min" },
      { key: "background", origin: "harness", text: "Background TaskH", title: "Background Task — Herkunft: Harness: alt" },
      { key: "side-runs", text: "alt · 1 min" },
      { key: "side-run", text: "alt · 1 min", title: "alt" },
    ]);
  });
});
