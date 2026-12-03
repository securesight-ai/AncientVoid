import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ComponentDescriptor, type ComponentQuery, type ComponentRef, type ComponentSource, type SourceCapabilities } from "@ancientvoid/contracts";
import { mockupsDir } from "../store.ts";

/**
 * Lokale Quelle (ADR-0145): die Bausteine des Entwurfs-Kits (`_kit/wire.css`, Kopfzeile „Bausteine: …“) und optional
 * eigene Einträge aus `docs/mockups/components.json` (`{ "components": [ComponentDescriptor…] }`). Arbeitet ohne Netz.
 */
export function createLocalSource(root: string): ComponentSource {
  async function load(): Promise<ComponentDescriptor[]> {
    const out: ComponentDescriptor[] = [];
    try {
      const css = await readFile(join(mockupsDir(root), "_kit", "wire.css"), "utf8");
      const line = /Bausteine:\s*([^\n*]+)/.exec(css)?.[1] ?? "";
      for (const m of line.matchAll(/\.([a-z][\w-]*)/g)) {
        out.push(ComponentDescriptor.parse({ ref: { source: "local", name: m[1]! }, title: m[1]!.replace(/^wf-/, ""), description: `Baustein des Entwurfs-Kits (.${m[1]})`, framework: "html", tags: ["kit", "wireframe"], license: "projekteigen" }));
      }
    } catch {
      /* Kit fehlt: nur eigene Einträge */
    }
    try {
      const extra = JSON.parse(await readFile(join(mockupsDir(root), "components.json"), "utf8")) as { components?: unknown };
      for (const c of Array.isArray(extra.components) ? extra.components : []) {
        const p = ComponentDescriptor.safeParse({ ...(c as object), ref: { ...((c as { ref?: object }).ref ?? {}), source: "local" } });
        if (p.success) out.push(p.data);
      }
    } catch {
      /* keine eigene Liste */
    }
    return out;
  }
  return {
    id: "local",
    kind: "local",
    capabilities: (): SourceCapabilities => ({ search: true, describe: true, install: false, offline: true, needsKey: false, note: "Kit-Bausteine und components.json" }),
    async search(q: ComponentQuery) {
      return (await load()).filter((c) => !q.framework || !c.framework || c.framework === q.framework);
    },
    async describe(ref: ComponentRef) {
      return (await load()).find((c) => c.ref.name === ref.name) ?? null;
    },
  };
}
