import type { DesignPlan } from "@ancientvoid/contracts";
import { GATE_RULES, type Finding, type GateTier } from "./gates/index.ts";

/**
 * Fresh-Context-Review (T99.12): Eine Reviewer-Session bekommt NUR Plan, Screens und Katalog — nie den
 * Bauverlauf, die Session-Verknüpfung, die Entscheidung oder frühere Prüfberichte. Das hier baut den
 * Auftragstext und liest die Antwort in dasselbe Befundformat wie die statische Prüfung.
 */
export const REVIEW_SCREEN_MAX_CHARS = 20_000;

export interface ReviewInput {
  plan: DesignPlan;
  screens: { key: string; html: string }[];
}

export function buildReviewBrief(input: ReviewInput): string {
  const { plan } = input;
  const view = {
    title: plan.title,
    brief: plan.brief,
    breakpoints: plan.breakpoints,
    interactive: plan.interactive,
    direction: plan.direction ?? null,
    screens: plan.screens.map((s) => ({ id: s.id, title: s.title, job: s.job ?? null, anatomy: s.anatomy, primaryAction: s.primaryAction ?? null })),
  };
  const rules = GATE_RULES.map((r) => `- ${r.id} [${r.tier}] ${r.title}: ${r.why}`).join("\n");
  const shots = input.screens.map((s) => `### ${s.key}\n\`\`\`html\n${s.html.slice(0, REVIEW_SCREEN_MAX_CHARS)}${s.html.length > REVIEW_SCREEN_MAX_CHARS ? "\n<!-- gekürzt -->" : ""}\n\`\`\``).join("\n\n");
  return [
    "Du prüfst Entwürfe (Wireframes/Mockups) mit frischem Blick. Du kennst den Bauverlauf nicht und sollst ihn nicht erraten.",
    "Beurteile nur, was unten steht: Plan, Screens, Regelkatalog. Ändere nichts. Erfinde keine Befunde, um Länge zu zeigen.",
    "",
    "## Plan",
    "```json",
    JSON.stringify(view, null, 2),
    "```",
    "",
    "## Regelkatalog (Floor blockiert, Reflex ist begründet überstimmbar, Finish ist Hinweis)",
    rules,
    "",
    "## Screens",
    shots,
    "",
    "## Antwortformat",
    'Antworte mit genau einem JSON-Array in einem ```json-Block. Jedes Element: {"tier":"floor|reflex|finish","screen":"<Schlüssel>","rule":"<Katalog-Kennung oder leer>","message":"<ein Satz>","at":"<Fundstelle, optional>"}.',
    "Leeres Array, wenn nichts auffällt. Nichts außerhalb des Blocks, das als Befund zählen soll.",
  ].join("\n");
}

const TIERS = new Set<GateTier>(["floor", "reflex", "finish"]);

export interface ParsedReview {
  findings: Finding[];
  /** Elemente, die nicht ins Format passten — sichtbar gezählt, nie still verworfen (Regel 6). */
  rejected: number;
  /** Kein lesbares Array gefunden. */
  unreadable: boolean;
}

export function parseReviewFindings(text: string): ParsedReview {
  const fenced = /```json\s*([\s\S]*?)```/i.exec(text);
  const raw = fenced ? fenced[1]! : /(\[[\s\S]*\])/.exec(text)?.[1];
  let arr: unknown;
  try {
    arr = raw ? JSON.parse(raw) : undefined;
  } catch {
    arr = undefined;
  }
  if (!Array.isArray(arr)) return { findings: [], rejected: 0, unreadable: true };
  const known = new Map(GATE_RULES.map((r) => [r.id, r]));
  const findings: Finding[] = [];
  let rejected = 0;
  for (const e of arr as unknown[]) {
    const o = (e ?? {}) as Record<string, unknown>;
    if (typeof o["message"] !== "string" || !o["message"].trim() || typeof o["tier"] !== "string" || !TIERS.has(o["tier"] as GateTier)) {
      rejected++;
      continue;
    }
    const rule = typeof o["rule"] === "string" && o["rule"] ? o["rule"] : "";
    const cat = known.get(rule);
    const f: Finding = {
      rule: `review.${rule || "allgemein"}`,
      tier: o["tier"] as GateTier,
      title: cat?.title ?? "Befund der frischen Durchsicht",
      message: o["message"].slice(0, 400),
    };
    if (typeof o["at"] === "string" && o["at"]) f.at = o["at"].slice(0, 120);
    if (typeof o["screen"] === "string" && o["screen"]) f.screen = o["screen"].slice(0, 100);
    findings.push(f);
  }
  return { findings, rejected, unreadable: false };
}
