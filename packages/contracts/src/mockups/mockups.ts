import { z } from "zod";
import { ArtifactPath } from "../attachments/artifact.ts";

/**
 * EPIC-P99 (ADR-0144): Mockup-Werkstatt. Ein Entwurfs-Satz liegt als Ordner im Projekt
 * (`docs/mockups/<id>/`), Git ist die Quelle der Wahrheit (K7). Der Vertrag beschreibt nur
 * `design-plan.json` und die Listen-Antwort des Hubs — die Screens bleiben HTML-Dateien.
 */
export const MOCKUP_SCHEMA_VERSION = 1;
export const MOCKUPS_ROOT = "docs/mockups";

/** Kennung des Satzes = Ordnername, kleingeschrieben, ohne Pfadtrenner. */
export const MockupId = z.string().regex(/^[a-z0-9][a-z0-9._-]{0,99}$/, "Kennung: a–z, 0–9, . _ -");
export type MockupId = z.infer<typeof MockupId>;

export const MockupFidelity = z.enum(["lo", "hi"]);
export type MockupFidelity = z.infer<typeof MockupFidelity>;

export const Breakpoint = z.object({
  name: z.string().min(1).max(40),
  width: z.number().int().min(240).max(3840),
  height: z.number().int().min(240).max(3840),
  /** Schriftgröße-Faktor des Geräts (Systemschrift), 1 = Standard. */
  fontScale: z.number().min(0.5).max(3).default(1),
});
export type Breakpoint = z.infer<typeof Breakpoint>;

/** Vorgabe, wenn ein Plan keine eigenen Breiten nennt (Handy, Tablet hoch/quer, PC). */
export const DEFAULT_BREAKPOINTS: readonly Breakpoint[] = [
  { name: "phone-small", width: 360, height: 740, fontScale: 1 },
  { name: "phone", width: 390, height: 844, fontScale: 1 },
  { name: "tablet", width: 820, height: 1180, fontScale: 1 },
  { name: "tablet-land", width: 1180, height: 820, fontScale: 1 },
  { name: "desktop", width: 1440, height: 900, fontScale: 1 },
];

export const MockupBrief = z.object({
  goal: z.string().min(1).max(2000),
  audience: z.string().max(1000).optional(),
  job: z.string().max(1000).optional(),
  constraints: z.array(z.string().max(500)).max(30).default([]),
});
export type MockupBrief = z.infer<typeof MockupBrief>;

/** Eine Datei eines Screens: Fassung (`lo`/`hi`) × Variante („a“, „b“, …). */
export const ScreenFile = z.object({
  fidelity: MockupFidelity,
  variant: z.string().regex(/^[a-z0-9-]{1,20}$/).default("a"),
  /** Relativ zum Satz-Ordner, `/`-getrennt, endet auf `.html`. */
  path: ArtifactPath.refine((p) => p.endsWith(".html"), "Screen-Dateien sind .html"),
});
export type ScreenFile = z.infer<typeof ScreenFile>;

export const MockupScreen = z.object({
  id: z.string().regex(/^[a-z0-9-]{1,40}$/),
  title: z.string().min(1).max(200),
  /** Aufgabe des Screens („eine Buchungsseite bucht“) — Quelle der Anatomie. */
  job: z.string().max(500).optional(),
  /** Sektionen in Reihenfolge. */
  anatomy: z.array(z.string().max(200)).max(40).default([]),
  primaryAction: z.string().max(200).optional(),
  files: z.array(ScreenFile).min(1).max(40),
});
export type MockupScreen = z.infer<typeof MockupScreen>;

/** Klickbarer Prototyp (T99.9a): Auslöser im Screen `from` führt zum Screen `to`. */
export const FlowEdge = z.object({
  from: z.string(),
  to: z.string(),
  /** Kennung des Auslösers im Entwurf (`data-flow="…"`). */
  trigger: z.string().min(1).max(100),
});
export type FlowEdge = z.infer<typeof FlowEdge>;

export const GateOverride = z.object({
  rule: z.string().min(1).max(100),
  /** Pflicht: ohne Begründung wird kein Reflex-Befund überstimmt. */
  reason: z.string().min(1).max(500),
  screen: z.string().optional(),
});
export type GateOverride = z.infer<typeof GateOverride>;

export const MockupDecision = z.object({
  /** Screen-ID → gewählte Variante. */
  variants: z.record(z.string(), z.string()),
  decidedAt: z.string().datetime(),
  reason: z.string().max(1000).optional(),
});
export type MockupDecision = z.infer<typeof MockupDecision>;

/** Komponente aus einer Quelle (T99.15) — in v1 meist leer. */
export const PlanComponent = z.object({
  source: z.string().min(1).max(100),
  name: z.string().min(1).max(200),
  version: z.string().max(100).optional(),
});
export type PlanComponent = z.infer<typeof PlanComponent>;

/**
 * `design-plan.json`. Absichtlich lose (`looseObject`): Felder späterer Schemaversionen gehen nicht
 * verloren, `unknownPlanFields` macht sie sichtbar (AGENTS.md Regel 6).
 */
export const DesignPlan = z.looseObject({
  schema: z.literal(MOCKUP_SCHEMA_VERSION),
  id: MockupId,
  title: z.string().min(1).max(200),
  created: z.string().datetime(),
  brief: MockupBrief,
  breakpoints: z.array(Breakpoint).min(1).max(12).default([...DEFAULT_BREAKPOINTS]),
  screens: z.array(MockupScreen).min(1).max(60),
  /** Klickbarer Prototyp erlaubt Skripte in der Sandbox (ADR-0144 §Sicherheit). */
  interactive: z.boolean().default(false),
  flow: z.array(FlowEdge).max(300).default([]),
  direction: z.object({ ref: z.string().max(200).optional(), tokens: z.record(z.string(), z.string()).default({}) }).optional(),
  gates: z.object({ overrides: z.array(GateOverride).max(200).default([]) }).default({ overrides: [] }),
  decision: MockupDecision.optional(),
  components: z.array(PlanComponent).max(200).default([]),
  /** Verknüpfte Session, in der der Entwurf entsteht (Anmerkungen gehen dorthin). */
  session: z.string().max(100).optional(),
});
export type DesignPlan = z.infer<typeof DesignPlan>;

const KNOWN_PLAN_KEYS: ReadonlySet<string> = new Set(Object.keys(DesignPlan.shape));

/** Schlüssel auf oberster Ebene, die diese Version nicht kennt — sichtbar, nie still verworfen. */
export function unknownPlanFields(raw: unknown): string[] {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return [];
  return Object.keys(raw).filter((k) => !KNOWN_PLAN_KEYS.has(k)).sort();
}

/** Referenzen im Plan müssen stimmen: Flow und Entscheidung zeigen nur auf vorhandene Screens/Varianten. */
export function planProblems(plan: DesignPlan): string[] {
  const out: string[] = [];
  const ids = new Set<string>();
  for (const s of plan.screens) {
    if (ids.has(s.id)) out.push(`Screen-ID doppelt: ${s.id}`);
    ids.add(s.id);
  }
  for (const e of plan.flow) {
    if (!ids.has(e.from)) out.push(`flow: unbekannter Screen „${e.from}“`);
    if (!ids.has(e.to)) out.push(`flow: unbekannter Screen „${e.to}“`);
  }
  if (plan.flow.length > 0 && !plan.interactive) out.push("flow gesetzt, aber interactive ist false");
  for (const [screenId, variant] of Object.entries(plan.decision?.variants ?? {})) {
    const screen = plan.screens.find((s) => s.id === screenId);
    if (!screen) out.push(`decision: unbekannter Screen „${screenId}“`);
    else if (!screen.files.some((f) => f.variant === variant)) out.push(`decision: Screen „${screenId}“ hat keine Variante „${variant}“`);
  }
  return out;
}

/** Zustand eines Satzes in der Liste. `invalid` trägt den Fehler sichtbar (AC-P99-1). */
export const MockupSetStatus = z.enum(["ok", "invalid", "single"]);
export type MockupSetStatus = z.infer<typeof MockupSetStatus>;

export const MockupSetSummary = z.object({
  id: z.string().min(1).max(200),
  /** `single` = Einzeldatei ohne Plan (Bestand unter docs/mockups/). */
  status: MockupSetStatus,
  title: z.string().max(200),
  created: z.string().nullable(),
  screens: z.number().int().nonnegative(),
  fidelities: z.array(MockupFidelity),
  variants: z.number().int().nonnegative(),
  decided: z.boolean(),
  /** Floor-Befunde des letzten Prüfberichts; null = nie geprüft. */
  floorFindings: z.number().int().nonnegative().nullable(),
  /** Fehlertexte bei `invalid`, sonst leer. */
  problems: z.array(z.string().max(500)).max(20),
  unknownFields: z.array(z.string()).max(50),
  /** Änderungszeit der jüngsten Datei, ISO. */
  updatedAt: z.string().datetime(),
});
export type MockupSetSummary = z.infer<typeof MockupSetSummary>;

/** Ein Stand eines Projekts — Haupt-Checkout oder Git-Worktree — mit Entwürfen; Auswahl ohne Merge. */
export const MockupWorktree = z.object({
  path: z.string().min(1),
  /** Kurzname des Branches; null bei losgelöstem HEAD. */
  branch: z.string().nullable(),
  main: z.boolean(),
  /** Anzahl der Einträge unter docs/mockups/. */
  sets: z.number().int().nonnegative(),
  /** Sätze, die im Haupt-Checkout fehlen oder anders sind (Haupt-Checkout: 0). */
  changed: z.number().int().nonnegative(),
  /** Session, der dieser Worktree gehört (Hub-Worktrees), sonst null. */
  session: z.object({ id: z.string(), title: z.string().nullable() }).nullable(),
});
export type MockupWorktree = z.infer<typeof MockupWorktree>;
