/** Port-Typen für new-session (T112.92) — kein shared/api-Import. */
import type { LoopInfo, LoopSpec } from "@ancientvoid/contracts";
import type { ComponentChildren } from "preact";

export interface NewSessionAdapter {
  id: string;
  enhance?: boolean;
  capabilities: {
    commands?: readonly { name: string; description: string; scope: "start" | "steer" | "both" }[];
    features?: {
      modelChoice?: string;
      permissionModes?: readonly string[];
      toolGate?: string;
      followUp?: boolean;
      skills?: boolean;
      agents?: boolean;
    };
  };
}

export interface NewSessionHost {
  hostId: string;
  self: boolean;
  state: string;
}

export interface CreatedSession {
  id: string;
  hostId?: string;
}

export interface NewSessionProject {
  path: string;
  name: string;
  branch: string | null;
  /** BUG-0388: fehlt bei älteren Hubs. */
  isWorktree?: boolean;
  worktreeOf?: string | null;
}

export interface NewSessionModel {
  id: string;
  label?: string;
}

export interface CustomModel {
  id: string;
  label?: string;
  adapters: string[];
}

export interface PiProviderBody {
  name: string;
  baseUrl: string;
  api: "openai-completions" | "anthropic-messages" | "google-generative-ai";
  apiKey?: string;
  models: { id: string; name?: string; contextWindow?: number; reasoning?: boolean }[];
  replace?: boolean;
}

export interface WorkspacePreview {
  checkoutId: string;
  isGit: boolean;
  worktreePossible: boolean;
  branch: string | null;
  head: string | null;
  dirty: string[];
  dirtyTruncated: boolean;
  heldBy: string | null;
  holders?: string[];
}

export interface CreateSessionBody {
  adapter?: string;
  project: string;
  loop?: LoopSpec;
  prompt?: string;
  model?: string;
  args?: { skill?: string; agent?: string; permissionMode?: string };
  workspaceMode?: "worktree" | "direct";
  confirmDirty?: boolean;
  confirmSharedFolder?: boolean;
  attachmentIds?: string[];
}

export interface NewSessionClient {
  adapters(): Promise<NewSessionAdapter[]>;
  projects(): Promise<{ projects: NewSessionProject[]; warnings?: string[]; rootsConfigured?: boolean; roots?: string[] }>;
  createProject(name: string): Promise<{ ok: boolean; created: boolean; project: NewSessionProject }>;
  adapterModels(id: string): Promise<{ models: NewSessionModel[] | null; defaultModel: string | null; customIds?: string[]; catalogError?: string }>;
  onboardLoop(id: string, body: { options: Record<string, string>; secret?: string }): Promise<{ ok: boolean; detail?: string; options: Record<string, string>; ready?: boolean }>;
  factoryStart(body: { project: string; goal?: string; adapter?: string; model?: string }): Promise<{ driver: CreatedSession }>;
  createSession(body: CreateSessionBody): Promise<CreatedSession>;
  workspacePreview(project: string): Promise<WorkspacePreview>;
  customModels(): Promise<{ items: CustomModel[] }>;
  addCustomModel(body: { id: string; label?: string; adapters: string[] }): Promise<unknown>;
  removeCustomModel(id: string): Promise<unknown>;
  addPiProvider(adapterId: string, body: PiProviderBody): Promise<{ created: boolean }>;
}

/** Port: Ausführungsrechner wählen (null = dieser Hub). */
export interface NewSessionApiPort {
  forHost(hostId: string | null): NewSessionClient;
}

export interface NewSessionLast {
  host?: string | null;
  adapter?: string;
  project?: string;
  loop?: LoopSpec | null;
}

export interface NewSessionDraftPort {
  readLast(): NewSessionLast;
  writeLast(last: NewSessionLast): void;
  readPrompt(): string;
  writePrompt(prompt: string): void;
}

export interface NewSessionSource {
  id: string;
}

/** Anhang, wie ihn der Composer führt — das Formular liest nur die Kennung. */
export interface NewSessionAttachment {
  id: string;
}

/** Übergaben von außen (Medien, Share-Ziel) und die Quellenchips. */
export interface NewSessionIntakePort {
  takeHandOver(target: string): NewSessionAttachment[];
  takeShareInbox(): string | null;
  sourcesOf(target: string): NewSessionSource[];
  consumeSources(target: string, submitted: NewSessionSource[]): void;
  sourcesBlock(sources: NewSessionSource[]): string;
}

export type NewSessionSelectedSkill = { kind: "skill" | "agent"; name: string };

export interface OnboardDraft {
  values: Record<string, string>;
  secret: string;
}

/** T112.67: Composer und Loop-Wahl ohne Feature→Feature-Import. */
export interface NewSessionKit {
  Composer: (props: Record<string, unknown>) => ComponentChildren;
  SkillPicker: (props: Record<string, unknown>) => ComponentChildren;
  LoopPicker: (props: Record<string, unknown>) => ComponentChildren;
  /** Stellt Teilbäumen den API-Kontext des gewählten Hosts bereit. */
  EvoStart: (props: { hostId: string | null; model: string }) => ComponentChildren;
  HostScope: (props: { hostId: string | null; children?: ComponentChildren }) => ComponentChildren;
  createHttpClient(): unknown;
  loadSelectedWorkflow(project: string): string | null;
  rememberedSkill(project: string, features: { skills?: boolean; agents?: boolean } | undefined): NewSessionSelectedSkill | null;
  applyLoopSpec(current: LoopSpec | null, next: unknown): LoopSpec | null;
  isOnboarding(info: LoopInfo | null, spec: LoopSpec | null): boolean;
  loopBlocker(info: LoopInfo | null, spec: LoopSpec | null, confirmed: boolean, onboard: OnboardDraft): string | null;
}

export interface NewSessionHubStatus {
  hosts: NewSessionHost[];
  adapters: NewSessionAdapter[];
}

export interface NewSessionShell {
  getHubStatus(): NewSessionHubStatus;
  subscribeHubStatus(fn: () => void): () => void;
  dashboardHash(): string;
  sessionHash(sessionId: string, hostId?: string): string;
}
