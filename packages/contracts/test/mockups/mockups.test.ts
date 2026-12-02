import { describe, expect, it } from "vitest";
import { DEFAULT_BREAKPOINTS, DesignPlan, MockupId, MockupSetSummary, planProblems, unknownPlanFields } from "../../src/index.ts";

const plan = (teil: Record<string, unknown> = {}) => ({
  schema: 1,
  id: "2026-12-05_session-karte",
  title: "Session-Karte",
  created: "2026-12-05T10:00:00.000Z",
  brief: { goal: "Karte neu ordnen" },
  screens: [
    { id: "dashboard", title: "Start", files: [{ fidelity: "lo", path: "screens/dashboard.lo.html" }, { fidelity: "lo", variant: "b", path: "screens/dashboard.b.lo.html" }] },
    { id: "detail", title: "Detail", files: [{ fidelity: "lo", path: "screens/detail.lo.html" }] },
  ],
  ...teil,
});

describe("DesignPlan — Vertrag der Mockup-Werkstatt (EPIC-P99 T99.1)", () => {
  it("füllt Vorgaben: Breiten, Variante a, kein Skript, leere Listen", () => {
    const p = DesignPlan.parse(plan());
    expect(p.breakpoints).toEqual(DEFAULT_BREAKPOINTS);
    expect(p.screens[0]!.files[0]!.variant).toBe("a");
    expect(p.interactive).toBe(false);
    expect(p.flow).toEqual([]);
    expect(p.gates.overrides).toEqual([]);
  });

  it("lehnt andere Schemaversion, fehlendes Ziel und Pfad-Flucht ab", () => {
    expect(DesignPlan.safeParse(plan({ schema: 2 })).success).toBe(false);
    expect(DesignPlan.safeParse(plan({ brief: {} })).success).toBe(false);
    const flucht = plan({ screens: [{ id: "x", title: "X", files: [{ fidelity: "lo", path: "../geheim.html" }] }] });
    expect(DesignPlan.safeParse(flucht).success).toBe(false);
    const keinHtml = plan({ screens: [{ id: "x", title: "X", files: [{ fidelity: "lo", path: "screens/x.svg" }] }] });
    expect(DesignPlan.safeParse(keinHtml).success).toBe(false);
  });

  it("verwirft unbekannte Felder nicht, macht sie aber sichtbar (Regel 6)", () => {
    const raw = plan({ zukunft: { a: 1 } });
    expect(DesignPlan.parse(raw)).toHaveProperty("zukunft");
    expect(unknownPlanFields(raw)).toEqual(["zukunft"]);
    expect(unknownPlanFields(plan())).toEqual([]);
    expect(unknownPlanFields(null)).toEqual([]);
  });

  it("verlangt für jeden Gate-Override eine Begründung", () => {
    expect(DesignPlan.safeParse(plan({ gates: { overrides: [{ rule: "reflex-x" }] } })).success).toBe(false);
    expect(DesignPlan.safeParse(plan({ gates: { overrides: [{ rule: "reflex-x", reason: "Marke verlangt es" }] } })).success).toBe(true);
  });

  it("prüft Verweise: doppelte Screens, Flow auf Unbekanntes, Flow ohne interactive, Entscheidung ohne Variante", () => {
    expect(planProblems(DesignPlan.parse(plan()))).toEqual([]);
    const schlecht = DesignPlan.parse(
      plan({
        flow: [{ from: "dashboard", to: "gibts-nicht", trigger: "weiter" }],
        decision: { variants: { dashboard: "z", fremd: "a" }, decidedAt: "2026-12-06T10:00:00.000Z" },
      }),
    );
    const texte = planProblems(schlecht);
    expect(texte).toContain("flow: unbekannter Screen „gibts-nicht“");
    expect(texte).toContain("flow gesetzt, aber interactive ist false");
    expect(texte).toContain("decision: Screen „dashboard“ hat keine Variante „z“");
    expect(texte).toContain("decision: unbekannter Screen „fremd“");
    const doppelt = DesignPlan.parse(plan({ screens: [plan().screens[0], plan().screens[0]] }));
    expect(planProblems(doppelt)).toContain("Screen-ID doppelt: dashboard");
  });

  it("MockupId ist ein Ordnername ohne Pfadtrenner", () => {
    for (const bad of ["", "A", "a/b", "../x", ".versteckt", "a b"]) expect(MockupId.safeParse(bad).success, bad).toBe(false);
    expect(MockupId.safeParse("2026-12-05_session-karte").success).toBe(true);
  });

  it("MockupSetSummary trägt Fehler sichtbar und bleibt klein (K5)", () => {
    const s = MockupSetSummary.parse({ id: "x", status: "invalid", title: "x", created: null, screens: 0, fidelities: [], variants: 0, decided: false, floorFindings: null, problems: ["Schema: brief.goal fehlt"], unknownFields: [], updatedAt: "2026-12-05T10:00:00.000Z" });
    expect(s.problems).toHaveLength(1);
    expect(Buffer.byteLength(JSON.stringify(s), "utf8")).toBeLessThan(4096);
  });
});
