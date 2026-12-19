/** P112 T112.126 — Frame des Moduls knowledge: injizierte Ports. Die Instanz entsteht in `createKnowledgeFeature` und
 * erreicht die Komponenten über den Context der Präsentation (je App-Instanz, kein Modulzustand). */
import type { KnowledgeCache, KnowledgeClient, KnowledgeShell } from "./ports.ts";
export type KnowledgeFrame = { api: KnowledgeClient; cache: KnowledgeCache; shell: KnowledgeShell };
