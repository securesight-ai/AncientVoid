import { describe, expect, it } from "vitest";
import { DEFAULT_BREAKPOINTS, DesignPlan } from "@ancientvoid/contracts";
import { mockupTarget, targetFromHash, SESSION_TARGET_PREFIX, findingsOfScreen, parseFindingKey, readCheckReport, flowTrigger, nextScreen, NOTES_MAX, NOTE_MAX, addNote, notesPrompt, WIDTH_MAX, WIDTH_MIN, activeBreakpoints, applyFontFactor, applyScheme, clampWidth, defaultVariant, fidelitiesOf, fitRow, fitScale, mediaBreakpoints, multiDevices, oriented, screenFile, variantsOf } from "../../src/features/mockups/domain/model.ts";
import { worktreeLabel } from "../../src/features/mockups/presentation/worktree-label.ts";

const plan = DesignPlan.parse({
  schema: 1,
  id: "satz",
  title: "T",
  created: "2026-12-05T10:00:00.000Z",
  brief: { goal: "g" },
  screens: [{ id: "s", title: "S", files: [{ fidelity: "lo", path: "a.lo.html" }, { fidelity: "hi", path: "a.hi.html" }, { fidelity: "lo", variant: "b", path: "b.lo.html" }] }],
});
const screen = plan.screens[0]!;

describe("Entwürfe-Modell (EPIC-P99 T99.4)", () => {
  it("Gerät hoch/quer tauscht Breite und Höhe, auch bei Tablet-quer-Vorgabe", () => {
    const phone = DEFAULT_BREAKPOINTS.find((b) => b.name === "phone")!;
    expect(oriented(phone, false)).toEqual({ name: "phone", width: 390, height: 844 });
    expect(oriented(phone, true)).toEqual({ name: "phone", width: 844, height: 390 });
    const land = DEFAULT_BREAKPOINTS.find((b) => b.name === "tablet-land")!;
    expect(oriented(land, false)).toMatchObject({ width: 820, height: 1180 });
  });

  it("fitScale vergrößert nie und fällt nie unter 10 %", () => {
    expect(fitScale(390, 1000)).toBe(1);
    expect(fitScale(1440, 720)).toBe(0.5);
    expect(fitScale(1440, 10)).toBe(0.1);
    expect(fitScale(390, 0)).toBe(1);
  });

  it("clampWidth hält den Regler im Bereich und behandelt Müll", () => {
    expect(clampWidth(10)).toBe(WIDTH_MIN);
    expect(clampWidth(99999)).toBe(WIDTH_MAX);
    expect(clampWidth(Number.NaN)).toBe(WIDTH_MIN);
    expect(clampWidth(389.6)).toBe(390);
  });

  it("wählt Dateien: gewünschte Fassung, sonst lo, sonst irgendeine", () => {
    expect(screenFile(screen, "a", "hi")?.path).toBe("a.hi.html");
    expect(screenFile(screen, "b", "hi")?.path).toBe("b.lo.html");
    expect(screenFile(screen, "x", "lo")).toBeNull();
    expect(variantsOf(screen)).toEqual(["a", "b"]);
    expect(fidelitiesOf(screen, "a")).toEqual(["hi", "lo"]);
  });

  it("Entscheidung bestimmt die Start-Variante", () => {
    expect(defaultVariant(plan, screen)).toBe("a");
    const decided = DesignPlan.parse({ ...plan, decision: { variants: { s: "b" }, decidedAt: "2026-12-06T10:00:00.000Z" } });
    expect(defaultVariant(decided, decided.screens[0]!)).toBe("b");
  });
});

describe("Nebeneinander, Vergleich, Hell/Dunkel (EPIC-P99 T99.5)", () => {
  it("fitRow: ein Maßstab für alle, nie vergrößert, Lücken eingerechnet", () => {
    expect(fitRow([390, 820, 1440], 10_000)).toBe(1);
    expect(fitRow([400, 400], 412, 12)).toBeCloseTo(0.5, 2);
    expect(fitRow([100], 0)).toBe(1);
    expect(fitRow([5000], 100)).toBe(0.1);
  });

  it("multiDevices: Handy, Tablet, PC (quer) aus den Vorgaben; sonst klein/mittel/groß", () => {
    const d = multiDevices(DEFAULT_BREAKPOINTS);
    expect(d.map((x) => `${x.name}:${x.width}`)).toEqual(["phone:390", "tablet:820", "desktop:1440"]);
    const eigen = multiDevices([{ name: "a", width: 300, height: 600 }, { name: "b", width: 700, height: 900 }, { name: "c", width: 1200, height: 800 }, { name: "d", width: 2000, height: 1000 }]);
    expect(eigen.map((x) => x.name)).toEqual(["a", "b", "d"]);
    expect(multiDevices([])).toEqual([]);
    expect(multiDevices([{ name: "x", width: 500, height: 800 }])).toHaveLength(1);
  });

  it("liest Breitenschwellen und zeigt, welche bei einer Breite gelten", () => {
    const html = "<style>@media (max-width: 600px){a{}} @media (min-width:900px){b{}} @media(max-width:600px){c{}}</style>";
    expect(mediaBreakpoints(html)).toEqual([600, 900]);
    expect(activeBreakpoints(html, 390)).toEqual(["max-width 600"]);
    expect(activeBreakpoints(html, 1000)).toEqual(["min-width 900"]);
    expect(activeBreakpoints(html, 700)).toEqual([]);
  });

  it("applyScheme erzwingt dunkel/hell in den Abfragen und lässt die CSP vorn", () => {
    const html = '<head><meta http-equiv="Content-Security-Policy" content="x"><style>@media (prefers-color-scheme: dark){body{color:#fff}} @media (prefers-color-scheme: light){body{color:#000}}</style></head>';
    const dark = applyScheme(html, "dark");
    expect(dark).toContain("@media (min-width: 0px){body{color:#fff}}");
    expect(dark).toContain("@media (max-width: -1px){body{color:#000}}");
    expect(dark.indexOf("Content-Security-Policy")).toBeLessThan(dark.indexOf("color-scheme"));
    expect(applyScheme(html, "light")).toContain("@media (max-width: -1px){body{color:#fff}}");
    expect(applyScheme(html, "auto")).toBe(html);
  });

  it("applyFontFactor setzt die Basisgröße, 100 % bleibt unverändert", () => {
    expect(applyFontFactor("<head></head>", 100)).toBe("<head></head>");
    expect(applyFontFactor("<head></head>", 125)).toContain("html{font-size:125%}");
  });
});

describe("Anmerkungen (EPIC-P99 T99.6)", () => {
  const n = (text: string) => ({ screenId: "start", screenTitle: "Start", variant: "b", width: 390, text });

  it("leere Anmerkungen werden nicht aufgenommen, lange gekürzt, Obergrenze gilt", () => {
    expect(addNote([], n("   "))).toEqual([]);
    expect(addNote([], n("x".repeat(NOTE_MAX + 50)))[0]!.text).toHaveLength(NOTE_MAX);
    let list: ReturnType<typeof addNote> = [];
    for (let i = 0; i < NOTES_MAX + 5; i++) list = addNote(list, n(`a${i}`));
    expect(list).toHaveLength(NOTES_MAX);
    expect(list.at(-1)!.text).toBe(`a${NOTES_MAX + 4}`);
  });

  it("der Prompt nennt Screen, Variante, Breite und Text — und den Pfad des Satzes", () => {
    const text = notesPrompt("demo", "Demo-Entwurf", [n("Knopf größer"), { ...n("Abstand"), variant: "a", width: 820 }]);
    expect(text).toContain("docs/mockups/demo/");
    expect(text).toContain("1. Start (Screen start, Variante B, 390 px): Knopf größer");
    expect(text).toContain("2. Start (Screen start, Variante A, 820 px): Abstand");
  });
});

describe("Prototyp-Übergänge (EPIC-P99 T99.9a)", () => {
  const proto = DesignPlan.parse({
    schema: 1,
    id: "p",
    title: "P",
    created: "2026-12-05T10:00:00.000Z",
    brief: { goal: "g" },
    interactive: true,
    screens: [{ id: "a", title: "A", files: [{ fidelity: "lo", path: "a.html" }] }, { id: "b", title: "B", files: [{ fidelity: "lo", path: "b.html" }] }],
    flow: [{ from: "a", to: "b", trigger: "weiter" }, { from: "b", to: "gibts-nicht", trigger: "kaputt" }],
  });

  it("folgt nur Kanten aus dem Plan, aus dem aktuellen Screen, zu vorhandenen Screens", () => {
    expect(nextScreen(proto, "a", "weiter")).toBe("b");
    expect(nextScreen(proto, "b", "weiter")).toBeNull();
    expect(nextScreen(proto, "b", "kaputt")).toBeNull();
    expect(nextScreen(proto, "a", "unbekannt")).toBeNull();
    expect(nextScreen(proto, "a", 42)).toBeNull();
    expect(nextScreen(proto, "a", "x".repeat(101))).toBeNull();
  });

  it("flowTrigger nimmt nur die Nachricht von wire.js an", () => {
    expect(flowTrigger({ mockup: "flow", trigger: "weiter" })).toBe("weiter");
    for (const bad of [null, "weiter", { trigger: "x" }, { mockup: "other", trigger: "x" }, { mockup: "flow", trigger: 3 }]) expect(flowTrigger(bad)).toBeNull();
  });
});

describe("Prüfstatus (T99.14)", () => {
  const raw = {
    generatedAt: "2026-12-05T11:00:00.000Z",
    floorFindings: 3,
    render: { requested: true, ran: false, reason: "kein Browser" },
    screens: [
      { key: "start/lo/a", findings: [{ rule: "floor.lang", tier: "floor", title: "Seitensprache fehlt", message: "x" }, { rule: "reflex.lorem", tier: "reflex", title: "Blindtext", message: "y", overridden: { reason: "bewusst" } }, { rule: "finish.z-index", tier: "finish", title: "z", message: "z" }] },
      { key: "detail/lo/b", findings: [{ rule: "floor.contrast", tier: "floor", title: "Kontrast", message: "k", at: "p" }] },
    ],
    review: { floor: 1, reflex: 0, finish: 0, findings: [{ rule: "review.allgemein", tier: "floor", title: "Durchsicht", message: "Aktion fehlt", screen: "start/lo/a" }] },
  };

  it("liest Zahlen, überstimmte Befunde zählen nicht, Render-Lücke bleibt sichtbar", () => {
    const r = readCheckReport(raw)!;
    expect(r.floor).toBe(3);
    expect(r.reflex).toBe(0);
    expect(r.finish).toBe(1);
    expect(r.renderMissing).toBe("kein Browser");
    expect(r.review).toEqual({ floor: 1, reflex: 0, finish: 0 });
  });

  it("Unlesbares ist ungeprüft, nie grün", () => {
    expect(readCheckReport(null)).toBeNull();
    expect(readCheckReport({ generatedAt: 3 })).toBeNull();
    expect(readCheckReport({ generatedAt: "x", screens: "kaputt" })).toBeNull();
  });

  it("Fundstelle springt zu Screen, Auflösung und Variante; Befunde pro Screen mit Floor zuerst", () => {
    expect(parseFindingKey("detail/lo/b")).toEqual({ screen: "detail", fidelity: "lo", variant: "b" });
    expect(parseFindingKey("unsinn")).toBeNull();
    const own = findingsOfScreen(readCheckReport(raw)!, "start");
    expect(own.map((f) => f.rule)).toEqual(["floor.lang", "review.allgemein", "finish.z-index"]);
  });
});

describe("Entwürfe-Quelle: Projekt, Stand, Session", () => {
  it("Pfad fragt project=, Session-Schlüssel fragt session=", () => {
    expect(mockupTarget("/repos/a b")).toBe("project=%2Frepos%2Fa%20b");
    expect(mockupTarget(`${SESSION_TARGET_PREFIX}s-1`)).toBe("session=s-1");
  });

  it("Stand-Beschriftung: Haupt-Checkout mit Branch, Worktree mit Session-Titel, sonst Branch", () => {
    const main = worktreeLabel({ path: "/r/AV", branch: "main", main: true, sets: 8, changed: 0, session: null });
    expect(main).toContain("(main)");
    expect(main).toMatch(/ · 8 /);
    expect(worktreeLabel({ path: "/r/AV/data/worktrees/abc", branch: "docs/x", main: false, sets: 9, changed: 2, session: { title: "Homepage" } })).toMatch(/^Homepage · 2 /);
    expect(worktreeLabel({ path: "/r/AV/data/worktrees/abc", branch: "docs/x", main: false, sets: 8, changed: 1, session: null })).toMatch(/^docs\/x · 1 /);
    expect(worktreeLabel({ path: "/r/AV/data/worktrees/abc", branch: null, main: false, sets: 8, changed: 1, session: null })).toMatch(/^abc · 1 /);
  });

  it("#/entwuerfe?session=<id> wählt die Session vor", () => {
    expect(targetFromHash("#/entwuerfe?session=xyz")).toBe("session:xyz");
    expect(targetFromHash("#/entwuerfe")).toBeNull();
  });
});
