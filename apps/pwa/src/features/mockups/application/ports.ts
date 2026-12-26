/** Port-Typen für mockups (T112.93). */
import type { ComponentSearchResult, DesignPlan, MockupSetSummary, MockupWorktree } from "@ancientvoid/contracts";

export interface MockupsApiPort {
  projects(): Promise<{ projects: { name: string; path: string }[] }>;
  mockupWorktrees(project: string): Promise<{ worktrees: MockupWorktree[] }>;
  mockups(target: string): Promise<{ data: { sets: MockupSetSummary[] }; cachedAt: string | null }>;
  mockup(id: string, target: string): Promise<{ data: { summary: MockupSetSummary; plan: DesignPlan | null; report: unknown }; cachedAt: string | null }>;
  mockupRender(id: string, target: string, path: string): Promise<{ html: string; unresolved: number; cachedAt: string | null }>;
  mockupComponents(target: string, text: string): Promise<ComponentSearchResult>;
  mockupDecide(id: string, target: string, body: { variants: Record<string, string>; reason?: string }): Promise<unknown>;
}

/** Anmerkungen an die verknüpfte Session schicken (geschützter Steuerweg der App). */
export type SendPrompt = (sessionId: string, text: string) => Promise<{ ok?: boolean; detail?: string }>;

/** Gemerkte Projektwahl und Zwischenablage. */
export interface MockupsDevicePort {
  loadProject(): string | null;
  saveProject(project: string | null): void;
  /** Wahr: liegt im System-Clipboard. */
  copy(text: string): Promise<boolean>;
}
