#!/usr/bin/env node
/**
 * EPIC-P61: generiert die Katalogdateien der PWA aus scripts/i18n-catalog/*.json
 * (Sortierung nach Schlüssel; Texte byte-identisch zum Katalog).
 * EPIC-P112 T112.60 / R6 und T112.104: shared trägt nur noch die gemeinsamen Texte —
 * common.json plus notifications.json (Hub-Vertrag) → de/common.ts, en/common.ts und
 * das Aggregat de.ts/en.ts (Typquelle von I18nKey). Feature-Texte erzeugt
 * i18n-feature-gen.mjs je Eigentümer nach features/<f>/i18n.ts bzw. app/i18n.ts.
 * Dateien unter shared/i18n außerhalb der erlaubten Menge (N14) werden entfernt.
 * Aufruf: node scripts/i18n-catalog-gen.mjs [--check]
 */
import { existsSync, readdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { COMMON_CATALOGS, CATALOG_DIR, REPO, SHARED_I18N, SHARED_I18N_KEEP, catalogEntries, readJson } from "./i18n-ownership.mjs";
import { generateFeatureI18n } from "./i18n-feature-gen.mjs";

const I18N = join(REPO, SHARED_I18N);
const q = (s) => JSON.stringify(s);
const byText = (a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);

/** Gemeinsame Einträge aus common.json + notifications.json, sortiert, eindeutig. */
export function commonEntries() {
  const out = new Map();
  for (const name of COMMON_CATALOGS) {
    for (const e of catalogEntries(readJson(join(REPO, CATALOG_DIR, name)))) {
      const seen = out.get(e.key);
      if (seen && (seen.de !== e.de || seen.en !== e.en)) throw new Error(`i18n-catalog-gen: doppelter Schlüssel mit abweichendem Text: ${e.key}`);
      out.set(e.key, { key: e.key, de: e.de, en: e.en });
    }
  }
  return [...out.values()].sort(byText);
}

const line = (lang) => (e) => {
  const k = q(e.key);
  const v = q(e[lang]);
  return v.includes("\\n") || k.length + v.length > 90 ? `  ${k}:\n    ${v},` : `  ${k}: ${v},`;
};

/** Erzeugte Sektion de/common.ts bzw. en/common.ts. */
export function renderCommon(lang, entries = commonEntries()) {
  const head = [
    `// EPIC-P61 (ADR-0101): Katalog-Sektion "common" ${lang === "de" ? "Deutsch" : "Englisch"} — generiert aus`,
    `// scripts/i18n-catalog/{${COMMON_CATALOGS.map((n) => n.replace(".json", "")).join(",")}}.json.`,
    `// Gemeinsame Texte und Hub-Vertrag (EPIC-P112 T112.104); Feature-Texte liegen in features/<f>/i18n.ts.`,
  ];
  if (lang === "en") head.push(`// Typgeprüft gegen de —Keys dieses Bereichs; tsc gleicht Vollständige ab.`);
  return [...head, `export const ${lang} = {`, ...entries.map(line(lang)), "} as const;", ""].join("\n");
}

const GLOSSARY = [
  "// Glossar (EPIC-P61 T61.11): festgelegte Terminologie — de -> en.",
  "// Session->session, Hub->hub, Harness->harness, Adapter->adapter, Provider->provider,",
  "// Freigabe->approval, Flotte->fleet, Zug->turn, Übergabe->hand over (Nomen: handover),",
  "// Auftrag->command (Kommandozeile/Command Bar) bzw. prompt (was an den Agenten geht),",
  "// Ablage->shelf, Frage->question, Antwort->answer/reply, Gerät->device, Host->host,",
  "// Fenster->window, Karte->card, Leiste->bar, Taste (Tastatur)->key, Entwurf->draft,",
  "// Vorlage->template, Pflicht->required. Neue Schlüssel aus den Katalogen folgen dem Glossar.",
];

/** Erzeugtes Aggregat de.ts bzw. en.ts (Typquelle von I18nKey). */
export function renderAggregate(lang) {
  if (lang === "de") {
    return [
      "// EPIC-P61 (ADR-0101): Katalog Deutsch — Quelle der Wahrheit für die Schlüssel der",
      "// gemeinsamen Texte (bereichspräfigiert). Bereichs-Dateien in de/ werden hier",
      "// aggregiert; en/<bereich>.ts ist gegen diesen Katalog typgeprüft (Lücken = tsc-Fehler).",
      "// EPIC-P112 T112.104: Feature-Texte liegen in features/<f>/i18n.ts, nicht mehr hier.",
      'import { de as common } from "./de/common.ts";',
      "",
      "export const de = {",
      "  ...common,",
      "} as const;",
      "",
    ].join("\n");
  }
  return [
    "// EPIC-P61 (ADR-0101): Katalog Englisch — typgeprüft gegen de.ts; fehlt ein",
    "// Key, ist das ein tsc-Fehler. Bereichs-Dateien in en/ werden hier aggregiert.",
    ...GLOSSARY,
    'import type { de } from "./de.ts";',
    'import { en as common } from "./en/common.ts";',
    "",
    "export const en: Record<keyof typeof de, string> = {",
    "  ...common,",
    "};",
    "",
  ].join("\n");
}

/** Dateien unter shared/i18n, die nicht bleiben dürfen (N14). */
export function staleSharedFiles() {
  const out = [];
  const walk = (dir) => {
    if (!existsSync(dir)) return;
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) {
        walk(p);
        continue;
      }
      const rel = p.slice(I18N.length + 1).split("\\").join("/");
      if (/\.(ts|tsx)$/.test(name) && !SHARED_I18N_KEEP.includes(rel)) out.push(rel);
    }
  };
  walk(I18N);
  return out.sort();
}

/**
 * @param {{ check?: boolean }} [opts]
 * @returns {{ wrote: string[], removed: string[], stale: string[] }}
 */
export function generateSharedI18n({ check = false } = {}) {
  const entries = commonEntries();
  const wanted = {
    "de/common.ts": renderCommon("de", entries),
    "en/common.ts": renderCommon("en", entries),
    "de.ts": renderAggregate("de"),
    "en.ts": renderAggregate("en"),
  };
  const wrote = [];
  const removed = [];
  const stale = [];
  for (const [rel, body] of Object.entries(wanted)) {
    const path = join(I18N, rel);
    if (check) {
      if (!existsSync(path) || readFileSync(path, "utf8") !== body) stale.push(rel);
    } else if (!existsSync(path) || readFileSync(path, "utf8") !== body) {
      writeFileSync(path, body);
      wrote.push(rel);
    }
  }
  for (const rel of staleSharedFiles()) {
    if (check) stale.push(rel);
    else {
      unlinkSync(join(I18N, rel));
      removed.push(rel);
    }
  }
  return { wrote, removed, stale };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const check = process.argv.includes("--check");
  const shared = generateSharedI18n({ check });
  const feature = generateFeatureI18n({ check });
  if (check) {
    for (const s of [...shared.stale, ...feature.stale.map((x) => `${x.owner}: ${x.reason}`)]) console.log(`  ${s}`);
    if (shared.stale.length || feature.stale.length) {
      console.log(`i18n-catalog-gen --check: ROT (${shared.stale.length + feature.stale.length})`);
      process.exit(1);
    }
    console.log("i18n-catalog-gen --check: OK");
  } else {
    console.log(`  common: ${commonEntries().length} Schlüssel`);
    for (const w of shared.wrote) console.log(`  shared/i18n/${w} geschrieben`);
    for (const r of shared.removed) console.log(`  shared/i18n/${r} entfernt (N14)`);
    for (const w of feature.wrote) console.log(`  feature/${w.owner}: ${w.keys} Schlüssel → i18n.ts`);
  }
}
