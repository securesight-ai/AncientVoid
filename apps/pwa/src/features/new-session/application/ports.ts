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
      effortChoice?: boolean;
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
  /** ADR-0158: Effort-Stufen, die dieses Modell kennt (schwächste zuerst); fehlt = keine wählbar. */
  efforts?: readonly string[];
  /** ADR-0158: Standard des Anbieters — nur Anzeige. */
  defaultEffort?: string;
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
  /** Hauptbranch (z. B. „main“), null ohne Git; `originMainAvailable` = Tracking-Ref vorhanden. */
  mainBranch: string | null;
  originMainAvailable: boolean;
}

export interface CreateSessionBody {
  adapter?: string;
  project: string;
  loop?: LoopSpec;
  prompt?: string;
  model?: string;
  args?: { skill?: string; agent?: string; permissionMode?: string; effort?: string };
  workspaceMode?: "worktree" | "direct";
  worktreeBase?: "origin-main" | "local-head";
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
  /** Erfolgsform des Hub (`harness.routes.ts`); ein Fehler kommt als Status mit `{ error }`. */
  addCustomModel(body: { id: string; label?: string; adapters: string[] }): Promise<{ ok: true; model: CustomModel }>;
  removeCustomModel(id: string): Promise<{ ok: true }>;
  addPiProvider(adapterId: string, body: PiProviderBody): Promise<{ created: boolean }>;
}

/** Port: Ausführungsrechner wählen (null = dieser Hub). */
export interface NewSessionApiPort {
  forHost(hostId: string | null): NewSessionClient;
}

export interface NewSessionLast {
  pick?: { model: string; effort: string };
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

/** Quelle, wie die Ablage der Sitzung sie kennt (EPIC-P112 T112.146) — das Formular reicht sie beim Absenden zurueck. */
export interface NewSessionSource {
  id: string;
  kind: "code" | "review" | "test" | "forge";
  label: string;
  excerpt: string | null;
  hash: string | null;
  view?: "forge";
}

/** Anhang, wie ihn der Composer führt — Feature-eigene Kopie; das Formular liest nur die Kennung. */
export interface NewSessionAttachment {
  id: string;
  name: string;
  mimeType: string;
  bytes: number;
  kind: "image" | "pdf" | "office" | "text" | "audio" | "video" | "other";
  createdAt: string;
  extraction: { status: "pending" | "done" | "failed" | "none"; method: string | null; chars: number; error: string | null };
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

/** Skill oder Agent, wie die Skill-Wahl ihn liest. */
interface NewSessionSkillOrAgent {
  kind: "skill" | "agent" | "workflow";
  name: string;
  description: string;
}

/** Der Ausschnitt des Composer-Clients, den die Skill-Wahl braucht — Feature-eigene Kopie. */
interface NewSessionSkillClient {
  skills(project: string): Promise<{ items: NewSessionSkillOrAgent[] }>;
}

/** Ein Loop-Stand oder eine Änderung darauf — auch als Funktion auf den aktuellen Stand (BUG-0337). */
type LoopSpecPatch = LoopSpec | null | ((prev: LoopSpec | null) => LoopSpec | null);

/** Was das Formular der Loop-Wahl mitgibt; den Client ergänzt die Wahl je Host selbst. */
interface NewSessionLoopPickerProps {
  hostId: string | null;
  value: LoopSpec | null;
  confirmed: boolean;
  onChange: (next: LoopSpecPatch, info: LoopInfo | null) => void;
  onConfirmed: (yes: boolean) => void;
  onboard: OnboardDraft;
  onOnboard: (next: OnboardDraft) => void;
  reload?: number;
  initial?: LoopSpec | null;
  project?: string;
  modelChoice?: (adapterId: string) => boolean;
}

export interface OnboardDraft {
  values: Record<string, string>;
  secret: string;
}

/** T112.67: Composer und Loop-Wahl ohne Feature→Feature-Import — jeweils genau die Eigenschaften, die das Formular setzt. */
export interface NewSessionKit {
  Composer: (props: {
    value: string;
    onChange: (v: string) => void;
    fieldId: "new_prompt";
    placeholder: string;
    adapter: string;
    project: string;
    adapterEnhance: boolean | undefined;
    commands: NewSessionAdapter["capabilities"]["commands"];
    commandScope: "start";
    onUseRecommendation: (item: NewSessionSelectedSkill) => void;
    attachments: NewSessionAttachment[];
    onAttachmentsChange: (next: NewSessionAttachment[]) => void;
    hostId: string | null;
    sourceTarget: string;
    onSubmit?: (() => void) | undefined;
  }) => ComponentChildren;
  SkillPicker: (props: {
    project: string;
    supported: boolean;
    selection: NewSessionSelectedSkill | null;
    onChange: (s: NewSessionSelectedSkill | null) => void;
    api: NewSessionSkillClient;
  }) => ComponentChildren;
  LoopPicker: (props: NewSessionLoopPickerProps) => ComponentChildren;
  /** Stellt Teilbäumen den API-Kontext des gewählten Hosts bereit. */
  EvoStart: (props: { hostId: string | null; model: string }) => ComponentChildren;
  HostScope: (props: { hostId: string | null; children?: ComponentChildren }) => ComponentChildren;
  createHttpClient(): NewSessionSkillClient;
  loadSelectedWorkflow(project: string): string | null;
  rememberedSkill(project: string, features: { skills?: boolean; agents?: boolean } | undefined): NewSessionSelectedSkill | null;
  applyLoopSpec(current: LoopSpec | null, next: LoopSpecPatch): LoopSpec | null;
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
