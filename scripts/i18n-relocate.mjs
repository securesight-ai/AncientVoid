#!/usr/bin/env node
/**
 * EPIC-P112 T112.104 (R6): ordnet den Text-Katalog nach der Eigentümer-Regel um
 * (Regel und Ausnahmen: i18n-ownership.mjs). Quelle sind die Laufzeit-Texte
 * (shared/i18n/de|en/*.ts, de.ts, en.ts, Feature-i18n) plus die vorhandenen Katalog-Dateien
 * (match/only/params bleiben erhalten). Je Schlüssel entscheidet assignKey: common, Eigentümer
 * (evtl. umbenannt) oder tot.
 *
 * Schreibt scripts/i18n-catalog/{common,features}.json neu (notifications.json bleibt) und
 * scripts/i18n-catalog/rename.json (alter → neuer Schlüssel) für den Codemod.
 * Aufruf: node scripts/i18n-relocate.mjs [--check] [--report datei.json]
 * Reihenfolge der Umstellung: relocate → i18n-feature-gen → i18n-codemod → i18n-catalog-gen.
 * Idempotent: ein zweiter Lauf auf dem umgestellten Stand ändert nichts.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  CATALOG_DIR,
  COMMON_CATALOGS,
  FEATURE_CATALOG,
  REPO,
  assignKey,
  catalogEntries,
  formatCatalog,
  jsonIndent,
  readJson,
  readRuntimeTexts,
  resolveCollisions,
  scanUsage,
  usageByKey,
} from "./i18n-ownership.mjs";

export const RENAME_FILE = "rename.json";

/** @returns {{ common: object[], features: object[], rename: Record<string,string>, dead: string[], collisions: object[], missing: string[], plan: Map<string, object> }} */
export function relocate(repo = REPO) {
  const runtime = readRuntimeTexts(repo);
  const prior = new Map();
  for (const name of [...COMMON_CATALOGS, FEATURE_CATALOG]) {
    const file = join(repo, CATALOG_DIR, name);
    if (existsSync(file)) for (const e of catalogEntries(readJson(file))) if (!prior.has(e.key)) prior.set(e.key, e);
  }
  const keys = new Set([...runtime.keys(), ...prior.keys()]);
  const { files } = scanUsage({ repo });
  const usage = usageByKey(files, keys);
  const plan = new Map();
  for (const key of [...keys].sort()) plan.set(key, assignKey(key, usage, repo));
  const collisions = resolveCollisions(plan);

  const common = [];
  const features = [];
  const rename = {};
  const dead = [];
  const missing = [];
  for (const [key, p] of plan) {
    if (p.target === "dead") {
      dead.push(key);
      continue;
    }
    const old = prior.get(key);
    const rt = runtime.get(key);
    const de = rt?.de ?? old?.de;
    const en = rt?.en ?? old?.en;
    if (typeof de !== "string" || typeof en !== "string") {
      missing.push(key);
      continue;
    }
    const entry = { ...(old ?? {}), key: p.newKey, de, en };
    if (p.newKey !== key) rename[key] = p.newKey;
    (p.target === "common" ? common : features).push(entry);
  }
  return { common, features, rename, dead, collisions, missing, plan };
}

/** Katalogdatei-Inhalte (Text) je Datei; notifications.json bleibt unberührt. */
export function render(result, repo = REPO) {
  const notif = new Set(catalogEntries(readJson(join(repo, CATALOG_DIR, "notifications.json"))).map((e) => e.key));
  const dir = join(repo, CATALOG_DIR);
  const indent = (name) => jsonIndent(readFileSync(join(dir, name), "utf8"));
  return {
    "common.json": formatCatalog({ area: "common", entries: result.common.filter((e) => !notif.has(e.key)) }, indent("common.json")),
    "features.json": formatCatalog({ area: "features", entries: result.features }, indent("features.json")),
    "rename.json": `${JSON.stringify(Object.fromEntries(Object.entries(result.rename).sort()), null, 2)}\n`,
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const check = args.includes("--check");
  const result = relocate();
  if (result.missing.length) {
    console.error(`i18n-relocate: ${result.missing.length} Schlüssel ohne de/en: ${result.missing.slice(0, 10).join(", ")}`);
    process.exit(2);
  }
  const out = render(result);
  let drift = 0;
  for (const [name, text] of Object.entries(out)) {
    const file = join(REPO, CATALOG_DIR, name);
    const same = existsSync(file) && readFileSync(file, "utf8") === text;
    if (!same) drift += 1;
    if (!check && !same) writeFileSync(file, text);
  }
  console.log(`i18n-relocate: common ${result.common.length}, features ${result.features.length}, umbenannt ${Object.keys(result.rename).length}, tot ${result.dead.length}, Kollisionen ${result.collisions.length}`);
  const at = args.indexOf("--report");
  if (at >= 0 && args[at + 1]) {
    const rows = [...result.plan.values()].map((p) => ({ key: p.key, newKey: p.newKey, target: p.target, reason: p.reason }));
    writeFileSync(args[at + 1], `${JSON.stringify({ dead: result.dead, collisions: result.collisions, rows }, null, 1)}\n`);
  }
  if (check && drift) process.exit(1);
}
