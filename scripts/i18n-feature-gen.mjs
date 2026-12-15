#!/usr/bin/env node
/**
 * EPIC-P112 T112.60 / R6, T112.104: erzeugt je Eigentümer (Feature-Ordner oder
 * `app`) die Datei `apps/pwa/src/features/<f>/i18n.ts` bzw. `apps/pwa/src/app/i18n.ts`
 * aus `scripts/i18n-catalog/features.json`.
 * Eigentümer eines Schlüssels ist sein Namensraum-Präfix (Tabelle OWN_PREFIXES in
 * i18n-ownership.mjs: Abweichungen von der Feature-Id, längster Treffer zuerst);
 * ein Präfix ohne Eigentümer ist ein Fehler (fail loud).
 * Die erzeugte `t<F>(key, params)` ist semantisch gleich zu shared `t`
 * (Plural, Interpolation, Fallback-Kette, Dev-Warn) — beide rufen `translate`.
 * Aufruf: node scripts/i18n-feature-gen.mjs [--check] [eigentümer…]
 * Ohne Eigentümer-Argumente: alle mit Katalog-Einträgen oder vorhandener Datei.
 * Keine Hand-Kopie von Texten — der Katalog ist die einzige Quelle.
 */
import { existsSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CATALOG_DIR, FEATURE_CATALOG, OWN_PREFIXES, PWA_SRC, REPO, fnName, keyTypeName, ownerOfNamespace, pascal, readJson } from "./i18n-ownership.mjs";

const q = (s) => JSON.stringify(s);
const byText = (a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);

/**
 * Eigentümer → sortierte Einträge aus dem Feature-Katalog. Schlüssel, deren
 * Namensraum keinen Eigentümer hat (noch nicht umgeordneter Katalog), werden hier
 * übergangen und von `ownerlessKeys` gemeldet — check:i18n macht das rot.
 * @param {{ entries: Array<{key: string, de: string, en: string}> }} [doc]
 * @returns {Map<string, Array<{key: string, de: string, en: string}>>}
 */
export function ownersInCatalog(doc = readJson(join(REPO, CATALOG_DIR, FEATURE_CATALOG))) {
  const byOwner = new Map();
  for (const e of doc.entries) {
    const owner = ownerOfNamespace(e.key.split(".")[0]);
    if (!owner) continue;
    if (!byOwner.has(owner)) byOwner.set(owner, new Map());
    const m = byOwner.get(owner);
    const seen = m.get(e.key);
    if (seen && (seen.de !== e.de || seen.en !== e.en)) throw new Error(`i18n-feature-gen: doppelter Schlüssel mit abweichendem Text: ${e.key}`);
    m.set(e.key, { key: e.key, de: e.de, en: e.en });
  }
  for (const [owner, m] of byOwner) byOwner.set(owner, [...m.values()].sort(byText));
  return byOwner;
}

/** Schlüssel des Feature-Katalogs ohne Eigentümer (leer nach T112.104). */
export function ownerlessKeys(doc = readJson(join(REPO, CATALOG_DIR, FEATURE_CATALOG))) {
  return doc.entries.map((e) => e.key).filter((k) => !ownerOfNamespace(k.split(".")[0])).sort();
}

/** Relativer Pfad von features/<f>/i18n.ts bzw. app/i18n.ts zur shared-Laufzeit. */
function runtimeSpec(owner) {
  return owner === "app" ? "../shared/i18n/index.ts" : "../../shared/i18n/index.ts";
}

/**
 * Namensräume, deren zur Laufzeit per String gebildete Schlüssel `t<F>Dynamic`
 * akzeptiert: der Eigentümer selbst plus seine eigenen Präfixe (längster Treffer).
 */
function patternsOf(owner) {
  const ns = [owner, ...Object.entries(OWN_PREFIXES).filter(([, o]) => o.owner === owner).map(([p]) => p)];
  return ns.sort().map((p) => `\`${p}.\${string}\``);
}

/** Erzeugter Quelltext eines Eigentümers. */
export function renderFeatureI18n(owner, entries) {
  if (entries.length === 0) throw new Error(`i18n-feature-gen: keine Katalog-Einträge für Eigentümer „${owner}“`);
  const lines = (lang) =>
    entries.map((e) => {
      const k = q(e.key);
      const v = q(e[lang]);
      return v.includes("\\n") || k.length + v.length > 90 ? `  ${k}:\n    ${v},` : `  ${k}: ${v},`;
    });
  const name = pascal(owner);
  const fn = fnName(owner);
  const spec = runtimeSpec(owner);
  const pattern = `${name}I18nPattern`;
  return [
    `/**`,
    ` * Feature-Texte ${name} — generiert (EPIC-P112 T112.60 / R6, T112.104).`,
    ` * Quelle: scripts/i18n-catalog/${FEATURE_CATALOG} — nicht von Hand pflegen.`,
    ` * ${fn}(key): Schlüssel geprüft vom Compiler. ${fn}Dynamic(key): zur Laufzeit gebildete`,
    ` * Schlüssel, nur im Namensraum des Eigentümers. Gemeinsame Texte (common) bleiben bei shared \`t\`.`,
    ` */`,
    `// shared \`t\` gereicht: eine Importzeile für eigene und gemeinsame Texte.`,
    `import { translate, t, type I18nParams } from "${spec}";`,
    `export { t };`,
    ``,
    `const de = {`,
    ...lines("de"),
    `} as const;`,
    ``,
    `const en: Record<keyof typeof de, string> = {`,
    ...lines("en"),
    `};`,
    ``,
    `const catalogs = { de, en };`,
    ``,
    `export type ${keyTypeName(owner)} = keyof typeof de;`,
    `export type ${pattern} = ${patternsOf(owner).join(" | ")};`,
    ``,
    `export function ${fn}(key: ${keyTypeName(owner)}, params?: I18nParams): string {`,
    `  return translate(catalogs, key, params);`,
    `}`,
    ``,
    `export function ${fn}Dynamic(key: ${pattern}, params?: I18nParams): string {`,
    `  return translate(catalogs, key, params);`,
    `}`,
    ``,
  ].join("\n");
}
function pathOf(owner) {
  return join(REPO, PWA_SRC, owner === "app" ? "app" : `features/${owner}`, "i18n.ts");
}

/** Eigentümer-Ordner, die heute eine i18n.ts tragen. */
export function ownersWithI18nFile() {
  const out = new Set();
  const features = join(REPO, PWA_SRC, "features");
  if (existsSync(features)) {
    for (const name of readdirSync(features)) if (existsSync(join(features, name, "i18n.ts"))) out.add(name);
  }
  if (existsSync(pathOf("app"))) out.add("app");
  return out;
}

/**
 * @param {{ owners?: string[], check?: boolean }} [opts]
 * @returns {{ wrote: Array<{owner: string, keys: number, removed?: boolean}>, stale: Array<{owner: string, reason: string}> }}
 */
export function generateFeatureI18n({ owners, check = false } = {}) {
  const byOwner = ownersInCatalog();
  const present = ownersWithI18nFile();
  const targets = owners?.length ? [...new Set(owners)].sort() : [...new Set([...byOwner.keys(), ...present])].sort();
  const wrote = [];
  const stale = [];
  for (const owner of targets) {
    const entries = byOwner.get(owner) ?? [];
    const path = pathOf(owner);
    if (entries.length === 0) {
      if (!present.has(owner)) throw new Error(`i18n-feature-gen: keine Katalog-Einträge für Eigentümer „${owner}“`);
      // Eigentümer ohne eigene Texte (alles gemein): die Datei gehört weg.
      if (check) stale.push({ owner, reason: "Datei ohne Katalog-Einträge" });
      else {
        unlinkSync(path);
        wrote.push({ owner, keys: 0, removed: true });
      }
      continue;
    }
    if (owner !== "app" && !existsSync(join(REPO, PWA_SRC, "features", owner))) throw new Error(`i18n-feature-gen: Feature-Ordner fehlt: ${owner}`);
    const body = renderFeatureI18n(owner, entries);
    if (check) {
      if (!existsSync(path)) stale.push({ owner, reason: "fehlt" });
      else if (readFileSync(path, "utf8") !== body) stale.push({ owner, reason: "weicht vom Generator ab" });
    } else {
      writeFileSync(path, body);
      wrote.push({ owner, keys: entries.length });
    }
  }
  return { wrote, stale };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const check = args.includes("--check");
  const owners = args.filter((a) => a !== "--check" && !a.startsWith("-"));
  const result = generateFeatureI18n({ owners, check });
  if (check) {
    for (const s of result.stale) console.log(`  ${s.owner}: ${s.reason}`);
    if (result.stale.length) {
      console.log(`i18n-feature-gen --check: ROT (${result.stale.length})`);
      process.exit(1);
    }
    console.log(`i18n-feature-gen --check: OK (${owners.length || new Set([...ownersInCatalog().keys(), ...ownersWithI18nFile()]).size} Eigentümer)`);
  } else {
    for (const w of result.wrote) console.log(w.removed ? `  ${w.owner}: ohne Einträge → i18n.ts gelöscht` : `  ${w.owner}: ${w.keys} Schlüssel → ${w.owner === "app" ? "app" : `features/${w.owner}`}/i18n.ts`);
    if (result.wrote.length === 0) console.log("i18n-feature-gen: nichts zu tun");
  }
}
