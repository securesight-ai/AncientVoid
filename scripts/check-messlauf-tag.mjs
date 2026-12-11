#!/usr/bin/env node
/**
 * EPIC-P112 T112.8 — Gate für `Messung=K…` auf Aufgabenzeilen.
 * Erwartet unter docs/messlauf/ eine Datei `YYYY-MM-DD-*.md` mit heutigem UTC-Datum,
 * deren Text die genannten K-Nummern trägt.
 *
 * Aufruf: node scripts/check-messlauf-tag.mjs --keys K7,K8 [--date YYYY-MM-DD] [--root DIR]
 */
import { existsSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = dirname(dirname(fileURLToPath(import.meta.url)));
const NAME = "check:messlauf-tag";

function parseArgs(argv) {
  let keys = "";
  let date = new Date().toISOString().slice(0, 10);
  let root = REPO;
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--keys" && argv[i + 1]) keys = argv[++i];
    else if (argv[i] === "--date" && argv[i + 1]) date = argv[++i];
    else if (argv[i] === "--root" && argv[i + 1]) root = argv[++i];
  }
  return { keys, date, root };
}

export function findMesslaufForKeys(root, date, keys) {
  const dir = join(root, "docs/messlauf");
  if (!existsSync(dir)) return { ok: false, detail: `docs/messlauf fehlt` };
  const want = keys.split(",").map((k) => k.trim()).filter(Boolean);
  if (want.length === 0) return { ok: false, detail: "keine K-Nummern" };
  const prefix = `${date}-`;
  const files = readdirSync(dir).filter((f) => f.startsWith(prefix) && f.endsWith(".md"));
  if (files.length === 0) {
    return { ok: false, detail: `keine Messlauf-Datei mit Datum ${date} unter docs/messlauf/` };
  }
  for (const f of files) {
    const text = readFileSync(join(dir, f), "utf8");
    const missing = want.filter((k) => !new RegExp(`\\b${k}\\b`).test(text));
    if (missing.length === 0) return { ok: true, file: `docs/messlauf/${f}`, detail: "OK" };
  }
  return {
    ok: false,
    detail: `Messlauf vom ${date} nennt nicht alle Keys (${want.join(", ")}); geprüft: ${files.join(", ")}`,
  };
}

function main(argv = process.argv.slice(2)) {
  const { keys, date, root } = parseArgs(argv);
  if (!keys) {
    console.error(`${NAME}: --keys K7,K8 fehlt`);
    return 2;
  }
  const result = findMesslaufForKeys(root, date, keys);
  if (result.ok) {
    console.log(`${NAME}: OK — ${result.file}`);
    return 0;
  }
  console.error(`${NAME}: ROT — ${result.detail}`);
  return 1;
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(main());
}
