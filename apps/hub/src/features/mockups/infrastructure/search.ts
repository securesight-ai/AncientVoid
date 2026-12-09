import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ComponentQuery, type ComponentDescriptor, type ComponentSearchResult, type ComponentSource, type RankContext, type SourceStatus } from "@ancientvoid/contracts";
import { mockupsDir } from "./store.ts";
import { createLocalSource } from "./local.ts";
import type { FetchLike } from "../application/net.ts";
import { rankComponents } from "../domain/rank.ts";
import { createShadcnRegistrySource } from "../application/shadcn-registry.ts";

/** Zwischenspeicher je Prozess: Fremdausfall liefert die letzte gute Antwort mit Zeitstempel (ADR-0145 Nr. 5). */
const CACHE_TTL_MS = 10 * 60 * 1000;
const cache = new Map<string, { at: number; list: ComponentDescriptor[] }>();
const SOURCE_TIMEOUT_MS = 6000;

/** Registries aus `docs/mockups/components.json` (`{ "registries": { "@ns": "https://…/{name}.json" } }`). */
async function readRegistries(root: string): Promise<Record<string, string>> {
  try {
    const raw = JSON.parse(await readFile(join(mockupsDir(root), "components.json"), "utf8")) as { registries?: Record<string, unknown> };
    const out: Record<string, string> = {};
    for (const [ns, url] of Object.entries(raw.registries ?? {})) if (/^@[a-z0-9][\w-]{0,40}$/i.test(ns) && typeof url === "string" && url.includes("{name}")) out[ns] = url;
    return out;
  } catch {
    return {};
  }
}

export interface SearchOptions {
  fetch?: FetchLike;
  now?: () => number;
  extraSources?: ComponentSource[];
  /** Ersatz für den Zwischenspeicher in Tests. */
  noCache?: boolean;
}

const withTimeout = <T,>(p: Promise<T>, ms: number): Promise<T> => new Promise((res, rej) => {
  const t = setTimeout(() => rej(new Error(`Zeitlimit ${ms} ms`)), ms);
  p.then((v) => { clearTimeout(t); res(v); }, (e) => { clearTimeout(t); rej(e); });
});

export async function searchComponents(root: string, input: { text?: string; framework?: string; limit?: number }, ctx: Partial<RankContext> = {}, opts: SearchOptions = {}): Promise<ComponentSearchResult> {
  const now = opts.now ?? Date.now;
  const query = ComponentQuery.parse({ text: input.text ?? "", ...(input.framework ? { framework: input.framework } : {}), ...(input.limit ? { limit: input.limit } : {}) });
  const sources: ComponentSource[] = [createLocalSource(root)];
  const registries = await readRegistries(root);
  if (Object.keys(registries).length > 0) sources.push(createShadcnRegistrySource({ registries, fetch: opts.fetch ?? (globalThis.fetch as unknown as FetchLike) }));
  sources.push(...(opts.extraSources ?? []));

  const all: ComponentDescriptor[] = [];
  const status: SourceStatus[] = [];
  await Promise.all(
    sources.map(async (s) => {
      const key = `${root}|${s.id}|${query.framework ?? ""}`;
      try {
        const list = await withTimeout(s.search(query), SOURCE_TIMEOUT_MS);
        if (!opts.noCache && s.kind !== "local") cache.set(key, { at: now(), list });
        all.push(...list);
        status.push({ id: s.id, ok: true });
      } catch (e) {
        const hit = opts.noCache ? undefined : cache.get(key);
        const reason = e instanceof Error ? e.message : String(e);
        if (hit && now() - hit.at < CACHE_TTL_MS) {
          all.push(...hit.list);
          status.push({ id: s.id, ok: false, note: `Quelle nicht erreichbar (${reason}) — Stand aus dem Zwischenspeicher`, cachedAt: new Date(hit.at).toISOString() });
        } else status.push({ id: s.id, ok: false, note: `Quelle nicht erreichbar (${reason}) — ohne Treffer, lokale Quelle antwortet` });
      }
    }),
  );
  status.sort((a, b) => a.id.localeCompare(b.id));
  // Konfigurierte Quellen ohne Eintrag sind nicht „leer“, sondern nicht eingerichtet — sichtbar benennen.
  if (Object.keys(registries).length === 0) status.push({ id: "shadcn", ok: false, note: "nicht eingerichtet (docs/mockups/components.json → registries)" });
  return { results: rankComponents(all, query.text, ctx).slice(0, query.limit), sources: status };
}
