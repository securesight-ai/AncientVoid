// ADR-0174: der Arbeitsplan im Kopf — nur gemeldete Aufgaben, der laufende Schritt ist ausgezeichnet.
import { describe, expect, it, vi } from "vitest";
vi.stubGlobal("localStorage", { getItem: (k: string) => (k === "ancientvoid.language" ? "de" : null), setItem: () => {}, removeItem: () => {} });
import { HeadPlan, type HeadPlanTask } from "../../../src/features/session/presentation/HeadBar.tsx";

type Node = { type?: unknown; props?: Record<string, unknown> };
/** Führt Komponenten aus und sammelt DOM-Knoten und Texte in Lesereihenfolge. */
function flatten(node: unknown): (Node | string)[] {
  if (typeof node === "string" || typeof node === "number") return [String(node)];
  if (Array.isArray(node)) return node.flatMap(flatten);
  if (!node || typeof node !== "object") return [];
  const { type, props } = node as Node;
  return typeof type === "function" ? flatten((type as (p: unknown) => unknown)(props)) : [node as Node, ...flatten(props?.children)];
}
const text = (node: unknown): string => flatten(node).filter((n) => typeof n === "string").join("|");
const items = (node: unknown): string[] => flatten(node).filter((n): n is Node => typeof n !== "string" && n.type === "li").map((li) => `${String(li.props?.class)}:${text(li)}`);
const task = (id: string, status: string, description?: string): HeadPlanTask => ({ id, title: `Schritt ${id}`, status, description });

describe("HeadPlan", () => {
  it("Erledigtes steht zusammengefasst, darunter was läuft und was kommt, in der Reihenfolge des Plans", () => {
    const view = HeadPlan({ tasks: [task("1", "completed"), task("2", "completed"), task("3", "in_progress"), task("4", "pending")] });
    expect(text(view)).toContain("2 erledigt");
    expect(items(view)).toEqual([":Schritt 1", ":Schritt 2", "is-now:Schritt 3", "is-next:Schritt 4"]);
  });

  it("Gestrichenes zählt nicht als offen; Beschreibung und Zwischenstand gehen nicht verloren", () => {
    const view = HeadPlan({ tasks: [task("1", "completed"), task("2", "cancelled"), task("3", "in_progress", "Genauer")], note: "Zwischenstand 12:00 · halb" });
    expect(items(view)).toEqual([":Schritt 1", "is-dropped:Schritt 2", "is-now:Schritt 3|Genauer"]);
    expect(text(view)).toContain("Zwischenstand 12:00 · halb");
  });

  it("ohne Erledigtes gibt es keine leere Zusammenfassung", () => {
    expect(text(HeadPlan({ tasks: [task("1", "pending")] }))).not.toContain("erledigt");
  });
});
