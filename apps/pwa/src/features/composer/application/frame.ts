import type { ComponentChildren } from "preact";
import type { ComposerAttachment, ComposerClient, ComposerShell, ComposerStores } from "./ports.ts";

let wired: ComposerShell | null = null;
let stores: ComposerStores | null = null;
let httpClientFactory: (() => ComposerClient) | null = null;

export function wireComposerShell(
  shell: ComposerShell,
  createHttpClient: () => ComposerClient,
  nextStores: ComposerStores,
): void {
  if (wired) throw new Error("composer shell already wired");
  wired = shell;
  stores = nextStores;
  httpClientFactory = createHttpClient;
}

export function resetComposerShell(): void {
  wired = null;
  stores = null;
  httpClientFactory = null;
}

export function createComposerClient(): ComposerClient {
  if (!httpClientFactory) throw new Error("composer shell not wired");
  return httpClientFactory();
}

function requireShell(): ComposerShell {
  if (!wired) throw new Error("composer shell not wired");
  return wired;
}

function requireStores(): ComposerStores {
  if (!stores) throw new Error("composer shell not wired");
  return stores;
}

export function composerShell(): ComposerShell {
  return requireShell();
}

export function leseVerlauf(sessionId: string): string[] {
  return requireStores().leseVerlauf(sessionId);
}

export function loadSelectedWorkflow(project: string): string | null {
  return requireStores().loadSelectedWorkflow(project);
}

export function rememberedSkill(
  project: string,
  features: { skills?: boolean; agents?: boolean } | undefined,
): { kind: "skill" | "agent"; name: string } | null {
  return requireStores().rememberedSkill(project, features);
}

export function saveSelectedSkill(
  project: string,
  selection: { kind: "skill" | "agent"; name: string } | null,
): void {
  requireStores().saveSelectedSkill(project, selection);
}

export function saveSelectedWorkflow(project: string, name: string | null): void {
  requireStores().saveSelectedWorkflow(project, name);
}

export function renderAttachmentPicker(props: {
  attachments: ComposerAttachment[];
  onChange: (next: ComposerAttachment[]) => void;
  disabled?: boolean;
  hostId?: string | null;
}): ComponentChildren {
  return requireShell().renderAttachmentPicker(props);
}

export function renderShelfButton(props: { disabled?: boolean }): ComponentChildren {
  return requireShell().renderShelfButton(props);
}
