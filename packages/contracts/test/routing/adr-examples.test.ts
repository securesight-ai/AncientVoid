import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseRoutingPolicy, routeTask, RoutingEnvironment, RoutingTask, SwarmTaskPlan } from "../../src/index.ts";

/**
 * ADR-0159: Die Beispiele im ADR sind ausgeführt. Jeder benannte `json`-Block dieser Datei ist gültiger
 * Vertrag, und `routeTask` liefert zu den dokumentierten Eingaben genau die dokumentierte Entscheidung.
 * So kann die Doku nicht still vom Code abweichen. Verglichen wird die Struktur — die Sätze der Gründe
 * sind Text für Menschen und dürfen sich ändern; ein Satz muss es aber geben.
 */
const ADR = resolve(dirname(fileURLToPath(import.meta.url)), "../../../../docs/adr/0159-modellwahl-nach-regeln-entscheidungsfunktion-fuer-aufgaben.md");

function block(name: string): unknown {
  const treffer = [...readFileSync(ADR, "utf8").matchAll(/```json ([a-z-]+)\n([\s\S]*?)\n```/g)].filter((m) => m[1] === name);
  expect(treffer, `Block „${name}“ im ADR`).toHaveLength(1);
  return JSON.parse(treffer[0]![2]!);
}

/** Die Umgebung aus den Blöcken des ADR: Policy, Rahmen und die Verfügbarkeit aus dem Block `name`. */
function umgebung(name: string): RoutingEnvironment {
  return RoutingEnvironment.parse({ policy: parseRoutingPolicy(block("policy")), allowlist: block("allowlist"), availability: block(name) });
}

/** Entfernt die Sätze der Gründe — verglichen wird Code und Struktur, nicht der Wortlaut. */
function ohneSaetze(wert: unknown): unknown {
  if (Array.isArray(wert)) return wert.map(ohneSaetze);
  if (typeof wert !== "object" || wert === null) return wert;
  const out: Record<string, unknown> = {};
  for (const [schluessel, teil] of Object.entries(wert)) {
    if (schluessel === "text") {
      expect(teil, "Grund ohne Satz").toBeTypeOf("string");
      expect((teil as string).length, "Länge des Grund-Satzes").toBeGreaterThan(0);
      expect((teil as string).length, "Länge des Grund-Satzes").toBeLessThanOrEqual(200);
      continue;
    }
    out[schluessel] = ohneSaetze(teil);
  }
  return out;
}

describe("ADR-0159: die Beispiele sind ausgeführt", () => {
  it("Alt: der Plan von heute legt Adapter und Modell fest — und ist weiterhin ein gültiger SwarmTaskPlan", () => {
    expect(SwarmTaskPlan.safeParse(block("alt")).success).toBe(true);
  });

  it("Policy, Rahmen und Aufgaben: die Blöcke sind gültiger Vertrag", () => {
    expect(() => umgebung("availability")).not.toThrow();
    expect(() => umgebung("blocked-availability")).not.toThrow();
    expect(RoutingTask.safeParse(block("task")).success).toBe(true);
    expect(RoutingTask.safeParse(block("blocked-task")).success).toBe(true);
  });

  it("Neu: routeTask liefert die dokumentierte Entscheidung", () => {
    expect(ohneSaetze(routeTask(block("task") as RoutingTask, umgebung("availability")))).toEqual(ohneSaetze(block("decision")));
  });

  it("blocked: die dokumentierte Sperre mit ihrem Grund, ohne Rückfall", () => {
    const entscheidung = routeTask(block("blocked-task") as RoutingTask, umgebung("blocked-availability"));
    expect(ohneSaetze(entscheidung)).toEqual(ohneSaetze(block("blocked-decision")));
    expect(entscheidung.outcome).toBe("blocked");
    expect(entscheidung).not.toHaveProperty("adapter");
  });
});
