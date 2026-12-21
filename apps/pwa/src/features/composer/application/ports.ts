import type { ComponentChildren } from "preact";
import type { PromptRecommendation, RewriteEngine, SkillArtifact, SkippedEngine } from "@ancientvoid/contracts";
import type { PromptEreignis } from "../domain/prompt-history.ts";

export type ComposerFieldId = "reply" | "new_prompt" | "session_title" | "code_query" | "session_filter";

/** Hub-Anhang, wie die Anhang-Auswahl ihn liefert — Feature-eigene Kopie (kein Feature→Feature-Import). */
export interface ComposerAttachment {
  id: string;
  name: string;
  mimeType: string;
  bytes: number;
  kind: "image" | "pdf" | "office" | "text" | "audio" | "video" | "other";
  createdAt: string;
  extraction: { status: "pending" | "done" | "failed" | "none"; method: string | null; chars: number; error: string | null };
}

export interface ComposerSkillOrAgent {
  kind: "skill" | "agent" | "workflow";
  name: string;
  description: string;
}

export type ComposerSkillArtifact = SkillArtifact;

/** Port: Composer-HTTP (presentation/application, nicht infrastructure/). */
export interface ComposerClient {
  enhancePrompt(
    adapter: string,
    project: string,
    text: string,
  ): Promise<{
    enhanced: string;
    costUsd?: number;
    latencyMs: number;
    engine?: RewriteEngine;
    skipped?: SkippedEngine[];
  }>;
  recommendPrompt(project: string, text: string): Promise<PromptRecommendation | null>;
  saveArtifact(body: {
    project: string;
    kind: PromptRecommendation["kind"];
    name: string;
    description: string;
    draft: string;
  }): Promise<{ path: string }>;
  recordOptimizerFeedback(entry: {
    adapter: string;
    project: string;
    original: string;
    enhanced: string;
    decision: "accepted" | "rejected";
    costUsd?: number;
    latencyMs: number;
    engine?: string;
  }): Promise<{ ok: boolean }>;
  localImageFile(path: string): Promise<File>;
  skills: (project: string) => Promise<{ items: ComposerSkillOrAgent[] }>;
  skillArtifact: (
    project: string,
    kind: PromptRecommendation["kind"],
    name: string,
  ) => Promise<ComposerSkillArtifact>;
  updateArtifact: (body: {
    project: string;
    kind: PromptRecommendation["kind"];
    name: string;
    draft: string;
    baseHash: string;
  }) => Promise<{ path: string; hash: string }>;
  reviseArtifact: (body: {
    project: string;
    kind: PromptRecommendation["kind"];
    name: string;
    prompt: string;
    adapter: string;
  }) => Promise<{
    draft: string;
    baseHash: string;
    engine: RewriteEngine;
    skipped: SkippedEngine[];
    costUsd?: number;
    latencyMs: number;
  }>;
}

export type EnhancePreview = {
  original: string;
  enhanced: string;
  costUsd?: number;
  latencyMs: number;
  engine?: RewriteEngine;
  skipped?: SkippedEngine[];
};

/** Quelle, wie die Ablage sie kennt: Code-Stelle, Review, Test oder CI. */
export interface ComposerSourceRef {
  id: string;
  kind: "code" | "review" | "test" | "forge";
  label: string;
  excerpt: string | null;
  hash: string | null;
}

export interface ComposerShell {
  registerField: (id: ComposerFieldId, field: { get: () => string; set: (v: string) => void }) => () => void;
  touchField: (id: ComposerFieldId) => void;
  registerShortcut: (id: string, handler: (e: KeyboardEvent) => void) => () => void;
  requestAttach: (file: File) => void;
  useSources: (target: string) => ComposerSourceRef[];
  jumpToSource: (source: ComposerSourceRef) => void;
  removeSource: (target: string, id: string) => void;
  sourcesBlock: (sources: ComposerSourceRef[]) => string;
  renderAttachmentPicker: (props: {
    attachments: ComposerAttachment[];
    onChange: (next: ComposerAttachment[]) => void;
    disabled?: boolean;
    hostId?: string | null;
  }) => ComponentChildren;
  renderShelfButton: (props: { disabled?: boolean }) => ComponentChildren;
}

/** Geräte-Stores (localStorage) — Infrastructure, injiziert über Frame. */
export interface ComposerStores {
  leseVerlauf: (sessionId: string) => string[];
  verlaufAuffrischen: (sessionId: string, ereignisse: readonly PromptEreignis[]) => string[];
  verlaufErweitern: (sessionId: string, text: string) => string[];
  loadSelectedWorkflow: (project: string) => string | null;
  rememberedSkill: (
    project: string,
    features: { skills?: boolean; agents?: boolean } | undefined,
  ) => { kind: "skill" | "agent"; name: string } | null;
  saveSelectedSkill: (
    project: string,
    selection: { kind: "skill" | "agent"; name: string } | null,
  ) => void;
  saveSelectedWorkflow: (project: string, name: string | null) => void;
}
