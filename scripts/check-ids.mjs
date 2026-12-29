#!/usr/bin/env node
// EPIC-P94 T94.6: ID-Guard für bugs/ und epics/. Eindeutige Bug-/Epic-IDs,
// Frontmatter-id = Dateiname, eine Indexzeile je Bug, eine README-Zeile je Epic.
// Gescannt wird der Arbeitsbaum (im verify-Job: der Merge-Ref des PR), denn die
// Kollision mit main ist im Zweig selbst unsichtbar. Kein Git-Verlauf, keine Baseline.
// Aufruf: node scripts/check-ids.mjs
import { readdirSync, readFileSync, statSync } from "node:fs";
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const BUG_FILE = /^bug-(\d{4})-.+\.md$/;
const EPIC_FILE = /^EPIC-P(\d+(?:\.\d+)?)-.+\.md$/;
// Indexzeile: Tabellenzeile, die eine Bug-Datei verlinkt
const INDEX_ROW = /\]\((bug-\d{4}-.+?\.md)\)/g;

function mdFiles(dir) {
  return readdirSync(dir).filter((n) => n.endsWith(".md")).sort();
}

function frontmatterId(text) {
  if (!text.startsWith("---\n") && !text.startsWith("---\r\n")) return null;
  const lines = text.split(/\r?\n/);
  for (let i = 1; i < lines.length; i += 1) {
    if (lines[i] === "---") break;
    const m = lines[i].match(/^id:\s*(.+?)\s*$/);
    if (m) return m[1].replace(/^["']|["']$/g, "");
  }
  return null;
}

function checkBugs(root, findings) {
  const dir = join(root, "bugs");
  const files = mdFiles(dir).filter((n) => BUG_FILE.test(n));
  const byName = new Map(files.map((n) => [n, BUG_FILE.exec(n)[1]]));

  const byId = new Map();
  for (const name of files) {
    const num = byName.get(name);
    const path = `bugs/${name}`;
    const id = frontmatterId(readFileSync(join(dir, name), "utf8"));
    if (id !== `BUG-${num}`) {
      findings.push({ path, rule: "BUG_ID", detail: `Frontmatter-id ${id === null ? "fehlt" : `„${id}“`} statt BUG-${num}` });
    }
    if (!byId.has(num)) byId.set(num, []);
    byId.get(num).push(name);
  }
  for (const [num, names] of byId) {
    if (names.length < 2) continue;
    for (const name of names) {
      findings.push({ path: `bugs/${name}`, rule: "BUG_DUP", detail: `BUG-${num} mehrfach: ${names.join(", ")}` });
    }
  }

  // Indexzeilen je verlinkter Datei
  const rows = new Map();
  const readmePath = "bugs/README.md";
  const readme = readFileSync(join(dir, "README.md"), "utf8").split(/\r?\n/);
  readme.forEach((line, i) => {
    if (!/^\s*\|.*\|\s*$/.test(line)) return;
    for (const m of line.matchAll(INDEX_ROW)) {
      const target = m[1];
      if (!byName.has(target)) {
        findings.push({ path: readmePath, rule: "BUG_INDEX", detail: `Zeile ${i + 1} verlinkt die fehlende Datei ${target}` });
        continue;
      }
      const textId = line.match(/\[(BUG-(\d{4}))[^\]]*\]/);
      if (textId && textId[2] !== byName.get(target)) {
        findings.push({ path: readmePath, rule: "BUG_INDEX", detail: `Zeile ${i + 1}: Text ${textId[1]} verlinkt ${target}` });
      }
      if (!rows.has(target)) rows.set(target, []);
      rows.get(target).push(i + 1);
    }
  });
  for (const name of files) {
    const lines = rows.get(name) ?? [];
    if (lines.length === 1) continue;
    findings.push({
      path: `bugs/${name}`,
      rule: "BUG_INDEX",
      detail: lines.length === 0 ? "keine Indexzeile in bugs/README.md" : `${lines.length} Indexzeilen in bugs/README.md (Zeilen ${lines.join(", ")})`,
    });
  }
  return files.length;
}

function checkEpics(root, findings) {
  const dir = join(root, "epics");
  const walk = (d, prefix) => readdirSync(d).flatMap((n) => {
    const rel = prefix ? `${prefix}/${n}` : n;
    return statSync(join(d, n)).isDirectory() ? walk(join(d, n), rel) : n.endsWith(".md") ? [rel] : [];
  });
  const files = walk(dir, "").filter((n) => EPIC_FILE.test(n.split("/").pop()));
  const readme = readFileSync(join(dir, "README.md"), "utf8");
  const byId = new Map();
  for (const name of files) {
    const id = EPIC_FILE.exec(name.split("/").pop())[1];
    if (!byId.has(id)) byId.set(id, []);
    byId.get(id).push(name);
    if (!readme.includes(name)) {
      findings.push({ path: `epics/${name}`, rule: "EPIC_README", detail: `EPIC-P${id} fehlt in epics/README.md (relativer Pfad ${name})` });
    }
  }
  for (const [id, names] of byId) {
    if (names.length < 2) continue;
    for (const name of names) {
      findings.push({ path: `epics/${name}`, rule: "EPIC_DUP", detail: `EPIC-P${id} mehrfach: ${names.join(", ")}` });
    }
  }
  return files.length;
}

export function checkIds({ root }) {
  const findings = [];
  const bugs = checkBugs(root, findings);
  const epics = checkEpics(root, findings);
  findings.sort((a, b) => a.path.localeCompare(b.path) || a.rule.localeCompare(b.rule));
  return { findings, counts: { bugs, epics } };
}

function main() {
  const root = dirname(dirname(fileURLToPath(import.meta.url)));
  const { findings, counts } = checkIds({ root });
  if (findings.length > 0) {
    for (const f of findings) console.error(`${f.path}: ${f.rule} — ${f.detail}`);
    console.error(`check:ids: ${findings.length} Befund(e)`);
    process.exitCode = 1;
  } else {
    console.log(`check:ids: keine doppelten oder verwaisten IDs (${counts.bugs} Bugs, ${counts.epics} Epics)`);
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
