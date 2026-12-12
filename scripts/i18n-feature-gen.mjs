#!/usr/bin/env node
/**
 * EPIC-P112 T112.60 / R6: erzeugt `apps/pwa/src/features/<f>/i18n.ts` aus
 * `scripts/i18n-catalog/features.json` (Schlüssel-Präfix = Feature-Id).
 * Aufruf: node scripts/i18n-feature-gen.mjs [--check] [feature…]
 * Ohne Feature-Args: alle Features, die bereits eine i18n.ts haben (Pilot: vault).
 * Keine Hand-Kopie von Texten — Katalog ist SSOT.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = dirname(dirname(fileURLToPath(import.meta.url)));
const CATALOG = join(REPO, "scripts", "i18n-catalog", "features.json");
const FEATURES_ROOT = join(REPO, "apps", "pwa", "src", "features");

/** Katalog-Präfix → Feature-Ordner (nur Abweichungen). */
const PREFIX_TO_FEATURE = {
  "new-session": "new-session",
  newsession: "new-session",
  "release-notes": "release-notes",
  "git-graph": "git-graph",
};

const q = (s) => JSON.stringify(s);

function pascal(feature) {
  return feature
    .split(/[-_]/)
    .filter(Boolean)
    .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
    .join("");
}

function entriesForFeature(doc, feature) {
  const prefixes = new Set([feature]);
  for (const [prefix, folder] of Object.entries(PREFIX_TO_FEATURE)) {
    if (folder === feature) prefixes.add(prefix);
  }
  return doc.entries.filter((e) => {
    const p = e.key.split(".")[0];
    return prefixes.has(p);
  });
}

export function renderFeatureI18n(feature, entries) {
  const byKey = new Map();
  for (const e of entries) {
    if (!byKey.has(e.key)) byKey.set(e.key, e);
  }
  const keys = [...byKey.keys()].sort();
  if (keys.length === 0) {
    throw new Error(`i18n-feature-gen: keine Katalog-Einträge für Feature „${feature}“`);
  }
  const typeName = `${pascal(feature)}I18nKey`;
  const fnName = feature === "vault" ? "tv" : `t${pascal(feature)}`;
  const deLines = keys.map((k) => {
    const de = byKey.get(k).de;
    if (de.includes("\n") || de.length > 80) {
      return `  ${q(k)}:\n    ${q(de)},`;
    }
    return `  ${q(k)}: ${q(de)},`;
  });
  const enLines = keys.map((k) => {
    const en = byKey.get(k).en;
    if (en.includes("\n") || en.length > 80) {
      return `  ${q(k)}:\n    ${q(en)},`;
    }
    return `  ${q(k)}: ${q(en)},`;
  });
  return [
    `/**`,
    ` * Feature-Texte ${pascal(feature)} — generiert (EPIC-P112 T112.60 / R6).`,
    ` * Quelle: scripts/i18n-catalog/features.json — nicht von Hand pflegen.`,
    ` */`,
    `import { resolveLanguage, type LanguageCode } from "../../shared/i18n/index.ts";`,
    ``,
    `const de = {`,
    ...deLines,
    `} as const;`,
    ``,
    `const en: Record<keyof typeof de, string> = {`,
    ...enLines,
    `};`,
    ``,
    `const catalogs: Record<LanguageCode, Record<keyof typeof de, string>> = { de, en };`,
    ``,
    `export type ${typeName} = keyof typeof de;`,
    ``,
    `export function ${fnName}(key: ${typeName}): string {`,
    `  const code = resolveLanguage();`,
    `  const chain: LanguageCode[] = code === "en" ? ["en", "de"] : [code, "en", "de"];`,
    `  for (const c of chain) {`,
    `    const v = catalogs[c][key];`,
    `    if (v !== undefined) return v;`,
    `  }`,
    `  return key;`,
    `}`,
    ``,
  ].join("\n");
}

function listFeaturesWithI18n() {
  if (!existsSync(FEATURES_ROOT)) return [];
  return readdirSync(FEATURES_ROOT, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(join(FEATURES_ROOT, d.name, "i18n.ts")))
    .map((d) => d.name)
    .sort();
}

export function generateFeatureI18n({ features, check = false } = {}) {
  const doc = JSON.parse(readFileSync(CATALOG, "utf8"));
  const targets = features?.length ? features : listFeaturesWithI18n();
  if (targets.length === 0) {
    return { wrote: [], stale: [], message: "keine Feature-i18n.ts vorhanden" };
  }
  const wrote = [];
  const stale = [];
  for (const feature of targets) {
    const dir = join(FEATURES_ROOT, feature);
    if (!existsSync(dir)) {
      throw new Error(`i18n-feature-gen: Feature-Ordner fehlt: ${feature}`);
    }
    const entries = entriesForFeature(doc, feature);
    const body = renderFeatureI18n(feature, entries);
    const path = join(dir, "i18n.ts");
    if (check) {
      if (!existsSync(path)) {
        stale.push({ feature, reason: "fehlt" });
        continue;
      }
      const current = readFileSync(path, "utf8");
      if (current !== body) stale.push({ feature, reason: "weicht vom Generator ab" });
    } else {
      mkdirSync(dir, { recursive: true });
      writeFileSync(path, body);
      wrote.push({ feature, keys: entriesForFeature(doc, feature).length });
    }
  }
  return { wrote, stale };
}

function main() {
  const args = process.argv.slice(2);
  const check = args.includes("--check");
  const features = args.filter((a) => a !== "--check" && !a.startsWith("-"));
  const result = generateFeatureI18n({ features, check });
  if (check) {
    for (const s of result.stale) {
      console.log(`  ${s.feature}: ${s.reason}`);
    }
    if (result.stale.length) {
      console.log(`i18n-feature-gen --check: ROT (${result.stale.length})`);
      process.exit(1);
    }
    console.log(`i18n-feature-gen --check: OK (${listFeaturesWithI18n().length} Feature-Dateien)`);
    return;
  }
  for (const w of result.wrote) {
    console.log(`  ${w.feature}: ${w.keys} Schlüssel → features/${w.feature}/i18n.ts`);
  }
  if (result.message) console.log(result.message);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
