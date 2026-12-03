import type { GateOverride } from "@ancientvoid/contracts";
import type { Scan } from "./scan.ts";

/** Floor blockiert, Reflex ist mit Begründung überstimmbar, Finish ist informativ. */
export type GateTier = "floor" | "reflex" | "finish";

export interface Hit {
  message: string;
  /** Kurze Fundstelle aus dem HTML. */
  at?: string;
}

export interface GateRule {
  /** Stabile Kennung, z. B. `floor.lang`. Nie umbenennen (Overrides verweisen darauf). */
  id: string;
  tier: GateTier;
  title: string;
  /** Warum die Regel gilt — eigenformuliert. */
  why: string;
  /** Beispiel, das die Regel auslöst, und eines, das sie nicht auslöst. Ohne `<!doctype` wird es in eine Grundseite gesetzt. */
  bad: string;
  good: string;
  check: (s: Scan) => Hit[];
}

export interface Finding {
  rule: string;
  tier: GateTier;
  title: string;
  message: string;
  at?: string;
  screen?: string;
  /** Gesetzt, wenn ein Reflex-Befund mit Begründung überstimmt wurde. */
  overridden?: { reason: string };
}

export type { GateOverride };
