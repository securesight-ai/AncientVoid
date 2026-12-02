import { ComponentDescriptor, type ComponentQuery, type ComponentRef, type ComponentSource, type SourceCapabilities } from "@ancientvoid/contracts";
import { fetchJson, type FetchLike } from "./net.ts";

/**
 * Quelle für das offene shadcn-Registry-Format (ADR-0145): schlichtes JSON über HTTP, Namensräume wie in
 * `components.json` (`"@acme": "https://acme.example/r/{name}.json"`). Der Index liegt unter `{name}` = `registry`.
 * Ohne MCP-Client, ohne Sitzungszustand, offline per eingespeistem `fetch` testbar.
 */
export interface RegistryItemRaw {
  name?: unknown;
  title?: unknown;
  description?: unknown;
  type?: unknown;
  dependencies?: unknown;
  registryDependencies?: unknown;
  categories?: unknown;
  files?: unknown;
  meta?: unknown;
  version?: unknown;
  license?: unknown;
}

const str = (v: unknown): string | undefined => (typeof v === "string" && v ? v : undefined);
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

export function toDescriptor(namespace: string, raw: RegistryItemRaw): ComponentDescriptor | null {
  const n = str(raw.name);
  if (!n) return null;
  const meta = (raw.meta ?? {}) as Record<string, unknown>;
  const p = ComponentDescriptor.safeParse({
    ...(raw as object),
    ref: { source: "shadcn", name: `${namespace}/${n}` },
    title: str(raw.title) ?? n,
    description: str(raw.description) ?? "",
    framework: "react",
    dependencies: [...strs(raw.dependencies), ...strs(raw.registryDependencies)],
    tags: [...strs(raw.categories), ...(str(raw.type) ? [String(raw.type).replace(/^registry:/, "")] : [])],
    ...(str(raw.version) ? { version: str(raw.version) } : {}),
    ...(str(raw.license) ?? str(meta["license"]) ? { license: str(raw.license) ?? str(meta["license"]) } : {}),
  });
  return p.success ? p.data : null;
}

export function createShadcnRegistrySource(opts: { registries: Record<string, string>; fetch: FetchLike }): ComponentSource {
  const template = (ns: string): string | undefined => opts.registries[ns];
  const url = (ns: string, name: string): string => template(ns)!.replace("{name}", encodeURIComponent(name));
  const caps: SourceCapabilities = { search: true, describe: true, install: true, offline: false, needsKey: false, note: "shadcn-Registry über HTTP/JSON" };
  return {
    id: "shadcn",
    kind: "registry",
    capabilities: () => caps,
    async search(q: ComponentQuery) {
      const out: ComponentDescriptor[] = [];
      const errors: string[] = [];
      for (const ns of Object.keys(opts.registries)) {
        try {
          const idx = (await fetchJson(opts.fetch, url(ns, "registry"))) as { items?: RegistryItemRaw[] } | RegistryItemRaw[];
          const items = Array.isArray(idx) ? idx : Array.isArray(idx?.items) ? idx.items : [];
          for (const it of items) {
            const d = toDescriptor(ns, it);
            if (d && (!q.framework || d.framework === q.framework)) out.push(d);
          }
        } catch (e) {
          errors.push(`${ns}: ${e instanceof Error ? e.message : String(e)}`);
        }
      }
      // Ausfall aller Namensräume ist ein Fehler der Quelle, kein leeres Ergebnis (sichtbar machen).
      if (out.length === 0 && errors.length > 0 && errors.length === Object.keys(opts.registries).length) throw new Error(errors.join("; "));
      return out;
    },
    async describe(ref: ComponentRef) {
      const m = /^(@[^/]+)\/(.+)$/.exec(ref.name);
      if (!m || !template(m[1]!)) return null;
      return toDescriptor(m[1]!, (await fetchJson(opts.fetch, url(m[1]!, m[2]!))) as RegistryItemRaw);
    },
    async install(ref: ComponentRef) {
      const m = /^(@[^/]+)\/(.+)$/.exec(ref.name);
      if (!m || !template(m[1]!)) throw new Error("unbekannter Namensraum");
      const raw = (await fetchJson(opts.fetch, url(m[1]!, m[2]!))) as RegistryItemRaw;
      const files = Array.isArray(raw.files) ? raw.files : [];
      return { files: files.flatMap((f) => { const o = f as { path?: unknown; content?: unknown }; return typeof o.path === "string" && typeof o.content === "string" ? [{ path: o.path, content: o.content }] : []; }) };
    },
  };
}
