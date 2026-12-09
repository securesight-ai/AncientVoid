import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ComponentDescriptor, ComponentSearchResult, type ComponentSource } from "@ancientvoid/contracts";
import { assertRegistryUrl, type FetchLike } from "../../../src/features/mockups/application/net.ts";
import { createShadcnRegistrySource } from "../../../src/features/mockups/application/shadcn-registry.ts";
import { createLocalSource } from "../../../src/features/mockups/infrastructure/local.ts";
import { rankComponents } from "../../../src/features/mockups/domain/rank.ts";
import { searchComponents } from "../../../src/features/mockups/infrastructure/search.ts";

let root: string;
const dir = (...p: string[]) => join(root, "docs", "mockups", ...p);

const INDEX = { items: [{ name: "button", type: "registry:ui", title: "Button", description: "Schaltfläche mit Varianten", dependencies: ["@radix-ui/react-slot"], categories: ["form"] }, { name: "card", type: "registry:ui", description: "Karte" }] };
const BUTTON = { name: "button", type: "registry:ui", title: "Button", description: "Schaltfläche", files: [{ path: "ui/button.tsx", content: "export const Button = () => null;" }], meta: { license: "MIT" } };

const okFetch: FetchLike = async (url) => {
  const body = url.endsWith("/registry.json") ? INDEX : url.endsWith("/button.json") ? BUTTON : null;
  return body ? { ok: true, status: 200, text: async () => JSON.stringify(body) } : { ok: false, status: 404, text: async () => "" };
};
const brokenFetch: FetchLike = async () => {
  throw new Error("Netz weg");
};

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "av-components-"));
  await mkdir(dir("_kit"), { recursive: true });
  await writeFile(dir("_kit", "wire.css"), "/* Bausteine: .wf-page .wf-card .wf-btn */\nbody{}");
});
afterEach(() => rm(root, { recursive: true, force: true }));

/** Contract-Suite: gilt für jede Quelle (ADR-0145). */
function componentSourceContract(name: string, make: () => ComponentSource | Promise<ComponentSource>, sample: string) {
  describe(`ComponentSource-Vertrag: ${name}`, () => {
    it("capabilities() ist ehrlich: install nur mit install()", async () => {
      const s = await make();
      const c = s.capabilities();
      expect(typeof c.search).toBe("boolean");
      expect(c.install).toBe(typeof s.install === "function");
      expect(["local", "registry", "mcp", "cli"]).toContain(s.kind);
    });
    it("search liefert gültige Descriptoren der eigenen Quelle", async () => {
      const s = await make();
      const list = await s.search({ text: "", limit: 20 });
      expect(list.length).toBeGreaterThan(0);
      for (const d of list) {
        expect(ComponentDescriptor.safeParse(d).success).toBe(true);
        expect(d.ref.source).toBe(s.id);
      }
    });
    it("describe findet einen Treffer und gibt für Unbekanntes null", async () => {
      const s = await make();
      expect((await s.describe({ source: s.id, name: sample }))?.ref.name).toBe(sample);
      expect(await s.describe({ source: s.id, name: "@nix/gibts-nicht" })).toBeNull();
    });
  });
}

componentSourceContract("local", () => createLocalSource(root), "wf-card");
componentSourceContract("shadcn-registry", () => createShadcnRegistrySource({ registries: { "@acme": "https://acme.example/r/{name}.json" }, fetch: okFetch }), "@acme/button");

describe("shadcn-registry", () => {
  const src = () => createShadcnRegistrySource({ registries: { "@acme": "https://acme.example/r/{name}.json" }, fetch: okFetch });

  it("übersetzt Einträge: Namensraum, Lizenz, Abhängigkeiten, Framework", async () => {
    const d = await src().describe({ source: "shadcn", name: "@acme/button" });
    expect(d).toMatchObject({ ref: { source: "shadcn", name: "@acme/button" }, framework: "react", license: "MIT" });
    const idx = await src().search({ text: "", limit: 20 });
    expect(idx.find((x) => x.ref.name === "@acme/button")?.dependencies).toEqual(["@radix-ui/react-slot"]);
    expect(idx.find((x) => x.ref.name === "@acme/card")?.license).toBeUndefined();
  });

  it("install liefert Dateien, schreibt aber nichts", async () => {
    const r = await src().install!({ source: "shadcn", name: "@acme/button" });
    expect(r.files[0]).toEqual({ path: "ui/button.tsx", content: "export const Button = () => null;" });
  });

  it("Ausfall aller Namensräume ist ein Fehler der Quelle, kein leeres Ergebnis", async () => {
    const s = createShadcnRegistrySource({ registries: { "@acme": "https://acme.example/r/{name}.json" }, fetch: brokenFetch });
    await expect(s.search({ text: "", limit: 5 })).rejects.toThrow(/Netz weg/);
  });
});

describe("Netz-Schutz", () => {
  it.each(["http://acme.example/r.json", "https://localhost/r", "https://127.0.0.1/r", "https://10.0.0.5/r", "https://192.168.1.2/r", "https://169.254.169.254/x", "https://[::1]/r", "https://u:p@acme.example/r", "ftp://x.example", "kein url"])("lehnt %s ab", (u) => {
    expect(() => assertRegistryUrl(u)).toThrow();
  });
  it("erlaubt öffentliches https", () => {
    expect(assertRegistryUrl("https://ui.shadcn.com/r/button.json").hostname).toBe("ui.shadcn.com");
  });
});

describe("Ranking", () => {
  const mk = (source: string, name: string, extra: object = {}) => ComponentDescriptor.parse({ ref: { source, name }, ...extra });
  it("Name vor Beschreibung; bei Gleichstand entscheiden Framework, gewählte Komponente, sonst der Name", () => {
    const byName = [mk("shadcn", "@a/card", { description: "enthält button" }), mk("shadcn", "@a/button")];
    expect(rankComponents(byName, "button").map((c) => c.ref.name)).toEqual(["@a/button", "@a/card"]);
    const tie = [mk("shadcn", "@a/zeta", { description: "button", framework: "react" }), mk("local", "alpha", { description: "button", framework: "html" })];
    expect(rankComponents(tie, "button").map((c) => c.ref.name)).toEqual(["alpha", "@a/zeta"]);
    expect(rankComponents(tie, "button", { framework: "react" })[0]?.ref.name).toBe("@a/zeta");
    expect(rankComponents(tie, "button", { chosen: ["shadcn:@a/zeta"] })[0]?.ref.name).toBe("@a/zeta");
    expect(rankComponents(tie, "gibtsnicht")).toEqual([]);
    expect(rankComponents(tie, "").length).toBe(2);
  });
});

describe("searchComponents (AC-P99-11b)", () => {
  beforeEach(() => writeFile(dir("components.json"), JSON.stringify({ registries: { "@acme": "https://acme.example/r/{name}.json" } })));

  it("beide Quellen antworten, Ergebnis ist gerankt, Quellen sind benannt", async () => {
    const r = await searchComponents(root, { text: "card" }, {}, { fetch: okFetch, noCache: true });
    expect(ComponentSearchResult.safeParse(r).success).toBe(true);
    expect(r.results.map((c) => c.ref.name).sort()).toEqual(["@acme/card", "wf-card"]);
    expect(r.sources.map((s) => [s.id, s.ok])).toEqual([["local", true], ["shadcn", true]]);
  });

  it("Registry fällt aus: lokale Treffer bleiben, Hinweis mit Grund ist sichtbar", async () => {
    const r = await searchComponents(root, { text: "card" }, {}, { fetch: brokenFetch, noCache: true });
    expect(r.results.map((c) => c.ref.name)).toEqual(["wf-card"]);
    const shadcn = r.sources.find((s) => s.id === "shadcn")!;
    expect(shadcn.ok).toBe(false);
    expect(shadcn.note).toMatch(/Netz weg/);
    expect(r.sources.find((s) => s.id === "local")?.ok).toBe(true);
  });

  it("zweiter Versuch nach Ausfall liefert den Zwischenspeicher mit Zeitstempel", async () => {
    const t = Date.parse("2026-12-05T10:00:00Z");
    const first = await searchComponents(root, { text: "button" }, {}, { fetch: okFetch, now: () => t });
    expect(first.results.some((c) => c.ref.name === "@acme/button")).toBe(true);
    const second = await searchComponents(root, { text: "button" }, {}, { fetch: brokenFetch, now: () => t + 60_000 });
    expect(second.results.some((c) => c.ref.name === "@acme/button")).toBe(true);
    expect(second.sources.find((s) => s.id === "shadcn")).toMatchObject({ ok: false, cachedAt: "2026-12-05T10:00:00.000Z" });
    const stale = await searchComponents(root, { text: "button" }, {}, { fetch: brokenFetch, now: () => t + 11 * 60_000 });
    expect(stale.results.some((c) => c.ref.name === "@acme/button")).toBe(false);
  });

  it("ohne components.json: nur lokal, shadcn als „nicht eingerichtet“ benannt", async () => {
    await rm(dir("components.json"));
    const r = await searchComponents(root, { text: "" }, {}, { fetch: brokenFetch, noCache: true });
    expect(r.sources.find((s) => s.id === "shadcn")?.note).toMatch(/nicht eingerichtet/);
    expect(r.results.length).toBeGreaterThan(0);
  });

  it("ungültiger Namensraum oder Adresse ohne {name} wird ignoriert", async () => {
    await writeFile(dir("components.json"), JSON.stringify({ registries: { "@ok": "https://a.example/{name}.json", "kaputt": "https://x.example/{name}", "@ohne": "https://a.example/fest.json" } }));
    const r = await searchComponents(root, { text: "" }, {}, { fetch: okFetch, noCache: true });
    expect(r.sources.find((s) => s.id === "shadcn")?.id).toBe("shadcn");
  });
});
