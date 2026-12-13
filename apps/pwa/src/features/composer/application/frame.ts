import type { ComponentChildren } from "preact";
import type { ComposerAttachment, ComposerClient, ComposerShell } from "./ports.ts";

let wired: ComposerShell | null = null;
let httpClientFactory: (() => ComposerClient) | null = null;

export function wireComposerShell(shell: ComposerShell, createHttpClient: () => ComposerClient): void {
  if (wired) throw new Error("composer shell already wired");
  wired = shell;
  httpClientFactory = createHttpClient;
}

export function resetComposerShell(): void {
  wired = null;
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

export function composerShell(): ComposerShell {
  return requireShell();
}

export function renderAttachmentPicker(props: {
  attachments: ComposerAttachment[];
  onChange: (next: ComposerAttachment[]) => void;
  disabled?: boolean;
}): ComponentChildren {
  return requireShell().renderAttachmentPicker(props);
}

export function renderShelfButton(props: { disabled?: boolean }): ComponentChildren {
  return requireShell().renderShelfButton(props);
}
