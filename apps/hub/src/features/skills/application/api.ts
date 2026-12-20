/**
 * EPIC-P106 T106.25 — öffentliche Form des Features `skills` (ADR-0146).
 *
 * Verbraucher außerhalb der Composition importieren nur diese Typen: Features dürfen einander
 * nicht importieren (D1), und `index.ts`/`infrastructure/` eines Features sind App-Verkabelung
 * (D2). Die Verfahren stecken in `domain/` (rein) und `infrastructure/` (Dateisystem); die
 * Infrastructure importiert ihre Typen von hier (Schichtenregel: application -> infra ist verboten,
 * infra -> application ist erlaubt).
 */
import type { PromptRecommendation, SkillOrAgent, SkillSuggestionsView } from "@ancientvoid/contracts";

/** EPIC-P68: one skill, agent or workflow file with its content hash. */
export interface ProjectArtifact {
  /** Relative to the root it was read from. */
  path: string;
  content: string;
  /** sha256 of `content` — the token an update has to present. */
  hash: string;
}

/** Die aufgerollte extends-Kette eines Skills — der Prompt-Block kommt aus der Infrastructure. */
export interface ResolvedSkillChain {
  /** Ancestor first, selected skill last. */
  names: string[];
  /** Prompt text. Events keep the names only — this body must stay out of them. */
  block: string;
  /** Liegt nur unter `.agents/skills` — Claude lädt ihn nicht selbst. */
  agentsOnly?: boolean;
}

/** Die API des Features — eine Form für die Routen, composition und die presentation-Ports. */
export interface SkillsApi {
  scanProjectSkills(projectPath: string, options?: { baseRoot?: string }): Promise<SkillOrAgent[]>;
  ensureBaseSkills(rootDir: string): Promise<void>;
  /** Die konfigurierte Wurzel zu einem Projekt; legt dabei ihre Basis-Skills an (BUG-0021). */
  catalogRootFor(projectPath: string): Promise<string | undefined>;
  /**
   * Katalog für ein Projekt: konfigurierte Projekt-Wurzel suchen, deren Basis-Skills anlegen,
   * dann scannen. War Handarbeit in `route-context.ts` (BUG-0021: ohne Katalog lief eine Sitzung
   * mit kürzerer extends-Kette) — hier liegt sie jetzt als Verfahren des Features.
   */
  skillsFor(projectPath: string): Promise<SkillOrAgent[]>;
  recommendForPrompt(text: string, items: readonly SkillOrAgent[]): PromptRecommendation | null;
  readProjectArtifact(root: string, kind: SkillOrAgent["kind"], name: string): Promise<ProjectArtifact | null>;
  writeProjectArtifact(projectPath: string, item: { kind: SkillOrAgent["kind"]; name: string; draft: string }): Promise<{ path: string }>;
  updateProjectArtifact(
    projectPath: string,
    item: { kind: SkillOrAgent["kind"]; name: string; draft: string },
    baseHash: string,
  ): Promise<{ path: string; hash: string }>;
  resolveSkillChain(projectPath: string, skillName: string): Promise<ResolvedSkillChain | null>;
  withSkillChain(prompt: string, block: string): string;
  /** EPIC-P114 T114.8: Vorschläge je Projekt, aus den Journalen berechnet; abgelehnte fehlen. */
  suggestionsFor(projectPath: string): Promise<SkillSuggestionsView>;
  /** Merkt die Ablehnung dauerhaft (K7); false = dieser Hub hat keinen Einstellungsspeicher. */
  dismissSuggestion(projectPath: string, id: string): Promise<{ dismissed: boolean }>;
}
