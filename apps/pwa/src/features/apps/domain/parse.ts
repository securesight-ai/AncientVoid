import { DESKTOP_APP_ID } from "@ancientvoid/contracts";
import type { AppEntry, AppsDefect, AppsDefectReason, AppsDocument, AppsLoad, AppsNotice, ObsidianAppEntry } from "./types.ts";
import { APP_TEMPLATES } from "./types.ts";
import { checkAppUrl, hasControlChars } from "./target.ts";
import { obsidianUri } from "./obsidian.ts";

/** EPIC-P115 Regel 2: bei jedem Lesen validieren; defekte Einträge einzeln überspringen und melden. */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Ein Dokument mit hunderten Einträgen ist kein Nutzerstand mehr; die Liste bleibt handlich. */
const MAX_RAW_LENGTH = 200_000;
const KINDS = ["external", "embed", "obsidian", "desktop"] as const;
const FIELDS: Record<AppEntry["kind"], readonly string[]> = {
  external: ["url"],
  embed: ["template", "url"],
  obsidian: ["vault", "root"],
  desktop: ["desktopId"],
};

export type ParseOptions = { icons: readonly string[] };
type ReadEntry = { ok: true; entry: AppEntry; iconReplaced: boolean } | { ok: false; reason: AppsDefectReason };
type EmptyStatus = "invalid" | "unsupported" | "unavailable";

const EMPTY: Record<EmptyStatus, AppsLoad> = {
  invalid: { status: "invalid", entries: [], defects: [], notices: [] },
  unsupported: { status: "unsupported", entries: [], defects: [], notices: [] },
  unavailable: { status: "unavailable", entries: [], defects: [], notices: [] },
};
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** Ein einzelner Eintrag: Form, genau eine Variante, gültiges Ziel. Ein unbekanntes Symbol wird ersetzt, nicht verworfen. */
function readEntry(value: unknown, opts: ParseOptions): ReadEntry {
  if (!isObject(value)) return { ok: false, reason: "field" };
  if (typeof value.id !== "string" || !UUID.test(value.id)) return { ok: false, reason: "id" };
  const name = typeof value.name === "string" ? value.name.trim() : "";
  if (name.length < 1 || name.length > 64) return { ok: false, reason: "name" };
  if (typeof value.visible !== "boolean") return { ok: false, reason: "field" };
  const kind = KINDS.find((candidate) => candidate === value.kind);
  if (!kind) return { ok: false, reason: "kind" };
  // Felder einer anderen Variante dürfen nicht mitkommen: sonst wäre die Variante mehrdeutig.
  // `url` teilen sich external und embed; es zählt nur, was die eigene Variante nicht kennt.
  if (KINDS.some((other) => other !== kind && FIELDS[other].some((field) => field in value && !FIELDS[kind].includes(field)))) {
    return { ok: false, reason: "field" };
  }

  const fallback = opts.icons[0];
  if (typeof value.icon !== "string" || fallback === undefined) return { ok: false, reason: "icon" };
  const iconReplaced = !opts.icons.includes(value.icon);
  const base = { id: value.id, name, icon: iconReplaced ? fallback : value.icon, visible: value.visible };

  if (kind === "obsidian") {
    const vault = typeof value.vault === "string" ? value.vault.trim() : "";
    const root = value.root;
    // Dieselbe Regel wie im URI-Builder: ein Vault, den Obsidian nicht ansprechen kann, ist kein Eintrag.
    if (!obsidianUri({ vault }).ok) return { ok: false, reason: "vault" };
    // Die Wurzel ist ein Ordnerpfad des Hubs (auch Windows mit Backslashes); hier zählt nur, dass er nicht leer ist.
    if (root !== undefined && (typeof root !== "string" || root.length < 1 || root.length > 1024 || hasControlChars(root))) return { ok: false, reason: "root" };
    const entry: ObsidianAppEntry = root === undefined ? { ...base, kind, vault } : { ...base, kind, vault, root };
    return { ok: true, entry, iconReplaced };
  }
  if (kind === "desktop") {
    // EPIC-P125: dieselbe Kennungsregel wie im Hub — nur, was er als Eintrag des Starters akzeptiert.
    if (typeof value.desktopId !== "string" || !DESKTOP_APP_ID.test(value.desktopId)) return { ok: false, reason: "desktop" };
    return { ok: true, entry: { ...base, kind, desktopId: value.desktopId }, iconReplaced };
  }
  const target = checkAppUrl(value.url);
  if (!target.ok) return { ok: false, reason: "url" };
  if (kind === "external") return { ok: true, entry: { ...base, kind, url: target.url.href }, iconReplaced };
  const template = APP_TEMPLATES.find((candidate) => candidate === value.template);
  if (!template) return { ok: false, reason: "template" };
  return { ok: true, entry: { ...base, kind, template, url: target.url.href }, iconReplaced };
}

/** Fehlender Schlüssel ist eine leere Liste. Kaputtes Dokument: `invalid`. Fremde Version: `unsupported`, bleibt unverändert. */
export function parseApps(raw: string | null, opts: ParseOptions): AppsLoad {
  if (raw === null) return { status: "ok", entries: [], defects: [], notices: [] };
  if (raw.length > MAX_RAW_LENGTH) return EMPTY.invalid;
  let root: unknown;
  try {
    root = JSON.parse(raw);
  } catch {
    return EMPTY.invalid;
  }
  if (!isObject(root)) return EMPTY.invalid;
  if (root.version !== 1) return EMPTY.unsupported;
  if (!Array.isArray(root.entries)) return EMPTY.invalid;

  const entries: AppEntry[] = [];
  const defects: AppsDefect[] = [];
  const notices: AppsNotice[] = [];
  const seen = new Set<string>();
  root.entries.forEach((value, index) => {
    const read = readEntry(value, opts);
    if (!read.ok) {
      defects.push({ index, reason: read.reason });
      return;
    }
    // Nach dem ersten gültigen Eintrag mit dieser Kennung überspringen und melden.
    if (seen.has(read.entry.id)) {
      defects.push({ index, reason: "duplicate" });
      return;
    }
    seen.add(read.entry.id);
    if (read.iconReplaced) notices.push({ index, reason: "icon" });
    entries.push(read.entry);
  });
  return { status: "ok", entries, defects, notices };
}

/** `{version:1, entries}`; null, wenn auch nur ein Eintrag die Prüfung nicht besteht. */
export function serializeApps(entries: readonly AppEntry[], opts: ParseOptions): string | null {
  const valid: AppEntry[] = [];
  for (const entry of entries) {
    const read = readEntry(entry, opts);
    if (!read.ok) return null;
    valid.push(read.entry);
  }
  const appsDocument: AppsDocument = { version: 1, entries: valid };
  return JSON.stringify(appsDocument);
}
