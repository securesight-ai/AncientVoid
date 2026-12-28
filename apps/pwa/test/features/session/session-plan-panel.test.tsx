// ADR-0174: der Arbeitsplan in der Session — nur gemeldete Zahlen, der laufende Schritt ist ausgezeichnet.
import { describe, expect, it, vi } from "vitest";
vi.stubGlobal("localStorage", { getItem: (k: string) => (k === "ancientvoid.language" ? "de" : null), setItem: () => {}, removeItem: () => {} });
import type { SessionCheckpoint, SessionPlan, SessionTask } from "@ancientvoid/contracts";
import { SessionPlanPanel } from "../../../src/features/session/presentation/SessionPlanPanel.tsx";

type Node = { type?: unknown; props?: Record<string, unknown> };
/** Führt Komponenten und Fragmente aus und sammelt DOM-Knoten und Texte in Lesereihenfolge. */
function flatten(node: unknown): (Node | string)[] {
  if (typeof node === "string" || typeof node === "number") return [String(node)];
  if (Array.isArray(node)) return node.flatMap(flatten);
  if (!node || typeof node !== "object") return [];
  const { type, props } = node as Node;
  return typeof type === "function" ? flatten((type as (p: unknown) => unknown)(props)) : [node as Node, ...flatten(props?.children)];
}
const collect = (node: unknown): Node[] => flatten(node).filter((n) => typeof n !== "string");
const text = (node: unknown): string => flatten(node).filter((n) => typeof n === "string").join("");

const task = (id: string, status: SessionTask["status"], description?: string): SessionTask => ({ id, title: `Schritt ${id}`, status, order: 0, createdAt: 0, updatedAt: 0, ...(description ? { description } : {}) });
const plan = (...tasks: SessionTask[]): SessionPlan => ({ sessionId: "s", tasks, createdAt: 0, updatedAt: 0, seq: 1 });
const panel = (p: SessionPlan | null, open: boolean, checkpoint: SessionCheckpoint | null = null) => SessionPlanPanel({ plan: p, checkpoint, progress: null, open, onToggle: () => undefined });

describe("SessionPlanPanel", () => {
  it("ohne Plan, mit geleertem oder ganz gestrichenem Plan steht nichts da", () => {
    expect(panel(null, true)).toBeNull();
    expect(panel(plan(), true)).toBeNull();
    expect(panel(plan(task("1", "cancelled")), true)).toBeNull();
  });

  it("zugeklappt: Zähler, Prozent und der laufende Schritt; mehrere laufende werden gezählt", () => {
    const view = panel(plan(task("1", "completed"), task("2", "in_progress"), task("3", "in_progress"), task("4", "pending")), false);
    expect(text(view)).toContain("1/4 Aufgaben · 25 %");
    expect(text(view)).toContain("▶ Schritt 2 +1 weitere");
    expect(collect(view).some((n) => n.type === "ol")).toBe(false);
    expect(collect(view).find((n) => n.type === "button")!.props).toMatchObject({ "aria-expanded": false });
  });

  it("aufgeklappt: alle Zahlen, jeder laufende Schritt ist der aktuelle, Beschreibungen klappen einzeln auf", () => {
    const nodes = collect(panel(plan(task("1", "completed"), task("2", "in_progress", "Genauer"), task("3", "in_progress"), task("4", "pending"), task("5", "cancelled")), true));
    const items = nodes.filter((n) => n.type === "li");
    expect(items.map((n) => n.props!.class)).toEqual(["todo-completed", "todo-in_progress", "todo-in_progress", "todo-pending", "todo-cancelled"]);
    expect(items.map((n) => n.props!["aria-current"])).toEqual([undefined, "step", "step", undefined, undefined]);
    expect(nodes.filter((n) => n.props?.role === "img").map((n) => n.props!["aria-label"])).toEqual(["Erledigt", "In Arbeit", "In Arbeit", "Offen", "Gestrichen"]);
    expect(nodes.filter((n) => n.type === "details")).toHaveLength(1);
    const shown = text(panel(plan(task("1", "completed"), task("2", "in_progress"), task("3", "in_progress"), task("4", "pending"), task("5", "cancelled")), true, { reason: "milestone", note: "Login fertig", tasks: null, at: 0, seq: 2 }));
    expect(shown).toContain("4 Aufgaben · 1 erledigt · 2 in Arbeit · 1 offen · Stand");
    expect(shown).toContain("Login fertig");
  });
});
