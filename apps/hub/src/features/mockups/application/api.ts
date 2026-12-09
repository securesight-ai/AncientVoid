import type { Finding } from "../domain/gates/index.ts";
import type { ComponentSearchResult, DesignPlan, MockupSetSummary, RankContext } from "@ancientvoid/contracts";

/** Fehlerklasse der Mockup-Ablage; die Routen übersetzen sie in 404/409/422. */
type MockupErrorCode = "not_found" | "invalid" | "conflict";

interface MockupDetailView {
  summary: MockupSetSummary;
  /** Nur bei gültigem Plan. */
  plan: DesignPlan | null;
  report: unknown;
}

interface MockupWorktreeView {
  path: string;
  branch: string | null;
  main: boolean;
  sets: number;
  changed: number;
}

interface RenderedMockupView {
  html: string;
  unresolved: string[];
}

/** Prüfbericht, soweit hubctl ihn ausgibt (infrastructure/verify.ts schreibt ihn vollständig). */
interface VerifyReportView {
  floorFindings: number;
  reflexFindings: number;
  finishFindings: number;
  render: { requested: boolean; ran: boolean; reason?: string; widths: number[]; durationMs: number };
  review?: { floor: number; reflex: number; finish: number };
  screens: { key: string; findings: Finding[] }[];
}

/**
 * EPIC-P99 (ADR-0144/0145): was die Routen von der Mockup-Werkstatt brauchen. Implementierung:
 * infrastructure/{store,render,worktrees,search,verify}.ts (Routen und `hubctl mockup`), gebunden in composition/mockups.ts.
 */
export interface MockupsApi {
  /** Liefert Code und Meldung, wenn `err` ein Fehler der Mockup-Ablage ist, sonst null. */
  errorOf(err: unknown): { code: MockupErrorCode; message: string } | null;
  /** Liegt `path` innerhalb der konfigurierten projectRoots (Pfadhilfe aus workspace, gebunden in der Composition)? */
  isProjectPathAllowed(path: string, roots: readonly string[]): Promise<boolean>;
  list(root: string): Promise<MockupSetSummary[]>;
  worktrees(project: string): Promise<MockupWorktreeView[]>;
  read(root: string, id: string): Promise<MockupDetailView>;
  /** Wirft, wenn `rel` keine Einzeldatei unter docs/mockups/ ist. */
  resolveFile(root: string, rel: string): Promise<unknown>;
  render(root: string, rel: string, interactive: boolean): Promise<RenderedMockupView>;
  csp(interactive: boolean): string;
  decide(root: string, id: string, input: { variants: Record<string, string>; reason?: string }): Promise<DesignPlan>;
  /** `docs/mockups/` eines Projekts. */
  dir(root: string): string;
  missingScreenFiles(root: string, id: string, plan: DesignPlan): Promise<string[]>;
  verify(root: string, id: string, opts: { render?: boolean; now?: Date }): Promise<VerifyReportView>;
  reviewBrief(root: string, id: string): Promise<string>;
  mergeReview(root: string, id: string, answer: string, now: Date): Promise<{ report: VerifyReportView; rejected: number; unreadable: boolean }>;
  searchComponents(root: string, input: { text?: string; framework?: string }, ctx: Partial<RankContext>): Promise<ComponentSearchResult>;
}
