/** EPIC-P115 — Geräteliste der Apps. Ein Eintrag trägt genau eine Variante (Regel 1 des Epics). */
export const APP_TEMPLATES = ["excalidraw"] as const;
type AppTemplate = (typeof APP_TEMPLATES)[number];

type AppBase = { id: string; name: string; icon: string; visible: boolean };
export type ExternalAppEntry = AppBase & { kind: "external"; url: string };
export type EmbedAppEntry = AppBase & { kind: "embed"; template: AppTemplate; url: string };
/** `root`: Wurzel des AncientVoid-Vault, der diesem Obsidian-Vault entspricht. Fehlt sie, öffnet nur der Menüeintrag den Vault. */
export type ObsidianAppEntry = AppBase & { kind: "obsidian"; vault: string; root?: string };
export type AppEntry = ExternalAppEntry | EmbedAppEntry | ObsidianAppEntry;

export type AppsDocument = { version: 1; entries: AppEntry[] };

export type AppsDefectReason = "id" | "name" | "icon" | "kind" | "field" | "url" | "template" | "vault" | "root" | "duplicate";
export type AppsDefect = { index: number; reason: AppsDefectReason };
export type AppsNotice = { index: number; reason: "icon" };

export type AppsLoad =
  | { status: "ok"; entries: AppEntry[]; defects: AppsDefect[]; notices: AppsNotice[] }
  | { status: "invalid" | "unsupported" | "unavailable"; entries: []; defects: []; notices: [] };

export type AppsSaveFailure = "invalid" | "unsupported" | "unavailable" | "write";
export type AppsSaveResult = { ok: true } | { ok: false; reason: AppsSaveFailure };

/** EPIC-P115 T115.4: Ausgang des Öffnens im eigenen Fenster. `focused`: es war schon offen und kommt nach vorn. */
export type AppWindowResult = "opened" | "focused" | "blocked";
