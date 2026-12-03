import { z } from "zod";

/**
 * EPIC-P99 T99.15 (ADR-0145): Komponentenquellen für Entwürfe — ein schmaler Vertrag, Quellen und Transporte
 * (lokal, Registry über HTTP/JSON, später MCP) stehen dahinter. Unbekannte Felder bleiben erhalten
 * (`looseObject`), nie still verworfen (AGENTS.md Regel 6).
 */

export const ComponentRef = z.object({
  /** Kennung der Quelle, z. B. `local` oder `shadcn`. */
  source: z.string().regex(/^[a-z0-9-]{1,30}$/),
  /** Name in der Quelle, bei Registries mit Namensraum: `@acme/button`. */
  name: z.string().min(1).max(200),
});
export type ComponentRef = z.infer<typeof ComponentRef>;

export const ComponentDescriptor = z.looseObject({
  ref: ComponentRef,
  title: z.string().max(200).default(""),
  description: z.string().max(1000).default(""),
  version: z.string().max(100).optional(),
  /** `html`, `react`, `vue` … — was die Quelle liefert; leer, wenn unbekannt. */
  framework: z.string().max(40).optional(),
  dependencies: z.array(z.string().max(200)).max(100).default([]),
  /** SPDX oder Freitext; fehlt sie, ist das sichtbar (kein Raten). */
  license: z.string().max(100).optional(),
  /** Vorschau-Verweis (https-URL oder Pfad im Projekt) — nur Anzeige, der Hub lädt ihn nicht. */
  preview: z.string().max(500).optional(),
  tags: z.array(z.string().max(40)).max(30).default([]),
});
export type ComponentDescriptor = z.infer<typeof ComponentDescriptor>;

export const SourceCapabilities = z.object({
  search: z.boolean(),
  describe: z.boolean(),
  /** Liefert die Quelle Dateien zum Übernehmen? Ehrlichkeitsklausel: nur `true`, wenn `install` echt geht. */
  install: z.boolean(),
  /** Arbeitet ohne Netz. */
  offline: z.boolean(),
  /** Braucht einen Schlüssel (nie im Plan, nur über den Vermittler). */
  needsKey: z.boolean().default(false),
  note: z.string().max(300).optional(),
});
export type SourceCapabilities = z.infer<typeof SourceCapabilities>;

export const ComponentQuery = z.object({
  text: z.string().max(200).default(""),
  framework: z.string().max(40).optional(),
  limit: z.number().int().min(1).max(50).default(20),
});
export type ComponentQuery = z.infer<typeof ComponentQuery>;

/** Plan-Kontext für das Ranking: liegt über den Quellen, nicht in ihnen. */
export const RankContext = z.object({
  framework: z.string().max(40).optional(),
  /** Bereits im Plan gewählte Komponenten (`quelle:name`) — werden bevorzugt (Konsistenz). */
  chosen: z.array(z.string().max(250)).max(200).default([]),
  /** Stichwörter aus Richtung/Briefing. */
  keywords: z.array(z.string().max(40)).max(40).default([]),
});
export type RankContext = z.infer<typeof RankContext>;

export const SourceStatus = z.object({
  id: z.string(),
  ok: z.boolean(),
  /** Warum eine Quelle nichts lieferte (Ausfall, Timeout, nicht konfiguriert) — sichtbar für den Menschen. */
  note: z.string().max(300).optional(),
  /** Gesetzt, wenn die Antwort aus dem Zwischenspeicher stammt. */
  cachedAt: z.string().datetime().optional(),
});
export type SourceStatus = z.infer<typeof SourceStatus>;

export const ComponentSearchResult = z.object({
  results: z.array(ComponentDescriptor),
  sources: z.array(SourceStatus),
});
export type ComponentSearchResult = z.infer<typeof ComponentSearchResult>;

/**
 * Die Quelle selbst. `install` ist optional und nur zu erwarten, wenn `capabilities().install` wahr ist.
 * Eine Quelle importiert nur `@ancientvoid/contracts` — keine Hub-Interna (AGENTS.md Regel 2).
 */
export interface ComponentSource {
  readonly id: string;
  readonly kind: "local" | "registry" | "mcp" | "cli";
  capabilities(): SourceCapabilities;
  search(query: ComponentQuery): Promise<ComponentDescriptor[]>;
  describe(ref: ComponentRef): Promise<ComponentDescriptor | null>;
  install?(ref: ComponentRef): Promise<{ files: { path: string; content: string }[] }>;
}
