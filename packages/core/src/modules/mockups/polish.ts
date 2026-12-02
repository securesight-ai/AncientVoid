import type { Finding } from "./gates/index.ts";

/** Feste Reihenfolge der Nachbesserung (T99.13): vom Grundmaß zur Bewegung. */
export const POLISH_PASSES = ["spacing", "color", "icons", "text", "type", "layout", "details", "motion"] as const;
export type PolishPass = (typeof POLISH_PASSES)[number];

const BY_RULE: Record<string, PolishPass> = {
  "finish.off-grid-spacing": "spacing",
  "floor.contrast": "color",
  "finish.hardcoded-colors": "color",
  "reflex.slop-gradient": "color",
  "reflex.gradient-text": "color",
  "reflex.emoji-icons": "icons",
  "floor.invented-facts": "text",
  "reflex.lorem": "text",
  "reflex.link-text": "text",
  "reflex.caps-text": "text",
  "reflex.justify": "text",
  "reflex.font-count": "type",
  "reflex.small-text": "type",
  "reflex.tight-leading": "type",
  "finish.weight-variety": "type",
  "floor.fixed-width": "layout",
  "floor.tap-size": "layout",
  "render.overflow": "layout",
  "render.wide": "layout",
  "render.tap-size": "layout",
  "render.overlap": "layout",
  "finish.radius-variety": "layout",
  "finish.shadow-heavy": "details",
  "floor.reduced-motion": "motion",
  "reflex.autoplay": "motion",
  "reflex.hover-only": "motion",
};

export const passOf = (f: Pick<Finding, "rule">): PolishPass => BY_RULE[f.rule] ?? "details";

/** Nächster Pass mit offenen Befunden; `null`, sobald kein Floor mehr offen ist (Abbruchregel). */
export function nextPass(findings: readonly Finding[]): PolishPass | null {
  const open = findings.filter((f) => !f.overridden);
  if (!open.some((f) => f.tier === "floor")) return null;
  const present = new Set(open.map(passOf));
  return POLISH_PASSES.find((p) => present.has(p)) ?? null;
}

/** Was ein Mensch oder Test im Entwurf wiederfinden muss: Überschriften, Links, Felder, Handler, Flow-Auslöser. */
export interface Inventory {
  headings: string[];
  links: string[];
  fields: string[];
  handlers: string[];
  triggers: string[];
}

const norm = (s: string): string => s.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();

export function inventoryOf(html: string): Inventory {
  const headings = [...html.matchAll(/<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>/gi)].map((m) => norm(m[1]!)).filter(Boolean);
  const links = [...html.matchAll(/<a\b[^>]*\bhref\s*=\s*"([^"]*)"[^>]*>/gi)].map((m) => m[1]!);
  const fields = [...html.matchAll(/<(?:input|select|textarea)\b[^>]*?(?:\bname|\bid)\s*=\s*"([^"]+)"/gi)].map((m) => m[1]!);
  const handlers = [...html.matchAll(/\s(on[a-z]+)\s*=/gi)].map((m) => m[1]!.toLowerCase());
  const triggers = [...html.matchAll(/\bdata-flow\s*=\s*"([^"]+)"/gi)].map((m) => m[1]!);
  return { headings, links, fields, handlers, triggers };
}

/** Verluste zwischen Vorher und Nachher (Mehrfachheit zählt). Leer = nichts verloren. */
export function inventoryLoss(before: Inventory, after: Inventory): string[] {
  const out: string[] = [];
  for (const k of ["headings", "links", "fields", "handlers", "triggers"] as const) {
    const left = [...after[k]];
    for (const item of before[k]) {
      const i = left.indexOf(item);
      if (i === -1) out.push(`${k}: „${item.slice(0, 60)}“ fehlt nach der Nachbesserung`);
      else left.splice(i, 1);
    }
  }
  return out;
}
