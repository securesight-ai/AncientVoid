/** P112 T112.126 — Frame des Moduls release-notes: injizierte Ports. Die Instanz entsteht in `createReleaseNotesFeature` und
 * erreicht die Komponenten über den Context der Präsentation (je App-Instanz, kein Modulzustand). */
import type { ComponentChild } from "preact";
import type { ReleaseNotesClient } from "./ports.ts";
export type RenderMarkdown = (props: { text: string; class?: string }) => ComponentChild;
export type ReleaseNotesFrame = { api: ReleaseNotesClient; renderMarkdown: RenderMarkdown };
