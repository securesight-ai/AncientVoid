import type { ComponentChild } from "preact";
import type { ReleaseNotesClient } from "./ports.ts";

export type RenderMarkdown = (props: { text: string; class?: string }) => ComponentChild;

let client: ReleaseNotesClient | null = null;
let renderMarkdownFn: RenderMarkdown | null = null;

export function wireReleaseNotes(next: { api: ReleaseNotesClient; renderMarkdown: RenderMarkdown }): void {
  if (client) throw new Error("release-notes already wired");
  client = next.api;
  renderMarkdownFn = next.renderMarkdown;
}

export function resetReleaseNotes(): void {
  client = null;
  renderMarkdownFn = null;
}

export function releaseNotesApi(): ReleaseNotesClient {
  if (!client) throw new Error("release-notes: API nicht verdrahtet");
  return client;
}

export function releaseNotesMarkdown(props: { text: string; class?: string }): ComponentChild {
  if (!renderMarkdownFn) throw new Error("release-notes: Markdown nicht verdrahtet");
  return renderMarkdownFn(props);
}
