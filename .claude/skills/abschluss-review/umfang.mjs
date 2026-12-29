#!/usr/bin/env node
/**
 * Umfang einer Änderung für den Skill abschluss-review: Dateien, Auffälligkeiten, Vorschlag für die Tiefe.
 *
 * Liest nur. Aufruf im Projektordner: `node umfang.mjs [--basis <stand>]`. Ohne `--basis`: alles seit dem Abzweig vom
 * Hauptstand samt Ungesichertem und neuen Dateien; gibt es das nicht, der letzte Stand. Bei möglichen Schlüsseln steht nur
 * die Stelle in der Ausgabe, nie der Wert. Exit 0 = Ausgabe, 2 = nicht feststellbar.
 *
 * Bewusst ohne Abhängigkeiten und neben der SKILL.md: Der Skill läuft in fremden Projekten.
 */
import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const LEER = "4b825dc642cb6eb9a060e54bf8d69288fbee4904"; // der leere Stand, den Git immer kennt
const STELLEN_JE_ART = 8;
const DATEIEN_IN_AUSGABE = 60;
const NEUE_DATEI_MAX = 400_000;
const GRUENDLICH_AB = 400;
const KURZ_BIS = 40;

const ERZEUGT = /(^|\/)(dist|build|node_modules|vendor|__pycache__)\/|\.(lock|min\.js|map|snap|svg)$|package-lock\.json$/;
const TEST = /(^|\/)(tests?|e2e|__tests__|specs?)\/|\.(test|spec)\.|(^|\/)test_|_test\./;
const DOKU = /\.(md|txt|rst|adoc)$/i;
const HEIKEL = /auth(?!or)|login|passw|token|secret|permission|policy|migrat|schema|payment|billing|crypt|\.sql$|deploy|\.github\//i;

/** `ernst`: hebt die vorgeschlagene Tiefe. Alles sind Hinweise zum Hinsehen, keine Funde. */
const HINWEISE = [
  { name: "möglicher Schlüssel im Klartext", muster: /(api[_-]?key|secret|passw(or)?d|token)[\w"' ]*[:=]\s*["'][^"'\s$<{*]{8,}["']/i, ernst: true },
  { name: "Löschen oder Überschreiben", muster: /\brm\s+-\w*[rf]|\brm(Sync)?\(|rmtree|unlink|DELETE\s+FROM|DROP\s+TABLE|TRUNCATE|method:\s*["']DELETE|--force\b|reset --hard/i, ernst: true },
  { name: "Befehl oder Code aus Text", muster: /\beval\(|new Function\(|shell\s*=\s*True|os\.system\(|(?<![.\w])exec(Sync)?\(|dangerouslySetInnerHTML|innerHTML\s*=/, ernst: true },
  { name: "Prüfung abgeschaltet", muster: /eslint-disable|@ts-ignore|@ts-nocheck|# type: ignore|# noqa|--no-verify/ },
  { name: "Fehler still verschluckt", muster: /catch\s*(\(\w*\))?\s*\{\s*\}|\.catch\(\(\)\s*=>\s*(undefined|null|\{\s*\})\)|except[^:]*:\s*pass\b/ },
  { name: "Test übersprungen oder allein laufend", muster: /\b(it|test|describe)\.(skip|only|todo)\b|\bxit\(|@pytest\.mark\.skip|@unittest\.skip/ },
  { name: "Rest vom Ausprobieren", muster: /\bconsole\.log\(|\bdebugger\b|breakpoint\(\)|\b(TODO|FIXME|XXX)\b/ },
];

/** Ausgabe von Git, `null` bei Fehler. */
function git(cwd, ...args) {
  try {
    return execFileSync("git", ["-c", "core.quotepath=off", ...args], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 256 * 1024 * 1024 });
  } catch {
    return null;
  }
}
const zeile = (cwd, ...args) => (git(cwd, ...args) ?? "").trim();
const gibtEs = (cwd, stand) => zeile(cwd, "rev-parse", "--verify", "--quiet", `${stand}^{commit}`) !== "";

/** Womit verglichen wird; `basis: null` = gegen nichts (alles ist neu). */
function vergleich(cwd, wunsch) {
  if (wunsch) {
    if (wunsch.startsWith("-") || !gibtEs(cwd, wunsch)) throw new Error(`Den Stand „${wunsch}“ gibt es hier nicht.`);
    return { basis: wunsch, wort: `alles seit ${wunsch}, samt Ungesichertem` };
  }
  if (!gibtEs(cwd, "HEAD")) return { basis: null, wort: "neues Projekt ohne gesicherten Stand" };
  const kopf = zeile(cwd, "rev-parse", "HEAD");
  const haupt = [zeile(cwd, "symbolic-ref", "--quiet", "--short", "refs/remotes/origin/HEAD"), "origin/main", "origin/master", "main", "master"].find((name) => name && gibtEs(cwd, name));
  const abzweig = haupt ? zeile(cwd, "merge-base", "HEAD", haupt) : "";
  if (abzweig && abzweig !== kopf) return { basis: abzweig, wort: `alles seit dem Abzweig von ${haupt}, samt Ungesichertem` };
  if (zeile(cwd, "status", "--porcelain")) return { basis: "HEAD", wort: "Ungesichertes" };
  if (gibtEs(cwd, "HEAD~1")) return { basis: "HEAD~1", wort: "der letzte gesicherte Stand (es liegt nichts Ungesichertes vor)" };
  return { basis: null, wort: "der einzige gesicherte Stand" };
}

/** Hinzugefügte Zeilen eines Diffs ohne Kontext. Zählt je Abschnitt mit, damit Inhalt nie als Kopfzeile gilt. */
function hinzugefuegt(diff) {
  const zeilen = [];
  let datei = null;
  let nr = 0;
  let weg = 0;
  let dazu = 0;
  for (const z of diff.split("\n")) {
    if (dazu > 0 && z.startsWith("+")) {
      if (datei) zeilen.push({ datei, nr, text: z.slice(1) });
      nr += 1;
      dazu -= 1;
    } else if (weg > 0 && z.startsWith("-")) weg -= 1;
    else if (z.startsWith("+++ ")) datei = z.startsWith("+++ b/") ? z.slice(6).replace(/\t$/, "") : null;
    else {
      const m = /^@@ -\d+(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(z);
      if (m) [weg, nr, dazu] = [Number(m[1] ?? 1), Number(m[2]), Number(m[3] ?? 1)];
    }
  }
  return zeilen;
}

/** Zeilen einer noch nicht erfassten Datei; leer bei Verweis, Ordner, Binärem oder Übergroßem. */
function neueDatei(pfad) {
  try {
    const st = lstatSync(pfad);
    if (!st.isFile()) return null;
    if (st.size > NEUE_DATEI_MAX) return [];
    const roh = readFileSync(pfad);
    if (roh.includes(0)) return [];
    const text = roh.toString("utf8");
    return text === "" ? [] : text.replace(/\n$/, "").split("\n");
  } catch {
    return null; // zwischen Auflisten und Lesen verschwunden oder nicht lesbar
  }
}

export function umfang(start, wunsch) {
  const cwd = zeile(start, "rev-parse", "--show-toplevel");
  if (!cwd) throw new Error("Kein Git-Projekt: Nimm die Dateien, die in dieser Aufgabe angefasst wurden.");
  const { basis, wort } = vergleich(cwd, wunsch);
  const gegen = basis ?? LEER;
  const dateien = [];
  for (const z of (git(cwd, "diff", "--numstat", "--no-renames", gegen, "--") ?? "").split("\n").filter(Boolean)) {
    const [plus, minus, ...pfad] = z.split("\t");
    const name = pfad.join("\t");
    dateien.push({ pfad: name, plus: Number(plus) || 0, minus: Number(minus) || 0, art: existsSync(join(cwd, name)) ? "" : "gelöscht" });
  }
  const zeilen = hinzugefuegt(git(cwd, "diff", "--no-color", "--no-ext-diff", "--no-textconv", "--no-renames", "--src-prefix=a/", "--dst-prefix=b/", "-U0", gegen, "--") ?? "");
  for (const pfad of (git(cwd, "ls-files", "--others", "--exclude-standard", "-z") ?? "").split("\0").filter(Boolean)) {
    const text = neueDatei(join(cwd, pfad));
    if (text === null) continue;
    dateien.push({ pfad, plus: text.length, minus: 0, art: "neu, noch nicht erfasst" });
    for (const [i, t] of text.entries()) zeilen.push({ datei: pfad, nr: i + 1, text: t });
  }
  dateien.sort((a, b) => (a.pfad < b.pfad ? -1 : 1));

  const code = dateien.filter((d) => !ERZEUGT.test(d.pfad) && !DOKU.test(d.pfad));
  const hinweise = [];
  const gruende = [];
  for (const { name, muster, ernst } of HINWEISE) {
    const stellen = zeilen.filter((z) => !ERZEUGT.test(z.datei) && !DOKU.test(z.datei) && z.text.length < 2000 && muster.test(z.text));
    if (stellen.length === 0) continue;
    hinweise.push({ name, stellen: stellen.map((s) => `${s.datei}:${s.nr}`) });
    if (ernst && stellen.some((s) => !TEST.test(s.datei))) gruende.push(name);
  }
  const heikel = code.filter((d) => HEIKEL.test(d.pfad) && !TEST.test(d.pfad)).map((d) => d.pfad);
  if (heikel.length > 0) gruende.push(`heikler Bereich (${heikel.slice(0, 3).join(", ")}${heikel.length > 3 ? " …" : ""})`);
  const testWeg = dateien.filter((d) => d.art === "gelöscht" && TEST.test(d.pfad)).map((d) => d.pfad);
  if (testWeg.length > 0) hinweise.push({ name: "Test entfernt", stellen: testWeg });
  if (code.some((d) => !TEST.test(d.pfad)) && !dateien.some((d) => TEST.test(d.pfad))) hinweise.push({ name: "Code geändert, aber kein Test dabei: Wodurch ist das Verhalten belegt?", stellen: [] });

  const menge = code.reduce((summe, d) => summe + d.plus + d.minus, 0);
  if (menge > GRUENDLICH_AB) gruende.push(`${menge} Zeilen`);
  let tiefe = "normal";
  if (code.length === 0) tiefe = "kurz";
  else if (gruende.length > 0) tiefe = "gründlich";
  else if (menge <= KURZ_BIS && code.length <= 2) tiefe = "kurz";
  const grund = code.length === 0 ? "nur Texte oder Erzeugtes" : gruende.length > 0 ? gruende.join("; ") : `${menge} Zeilen in ${code.length} ${code.length === 1 ? "Datei" : "Dateien"}`;
  return { wort, basis, gegen, dateien, hinweise, tiefe, grund };
}

function ausgabe(u) {
  if (u.dateien.length === 0) return "Keine Änderung gefunden. Mit --basis <stand> einen früheren Stand angeben.";
  const zeilen = [`Verglichen: ${u.wort}${u.basis ? ` [${u.basis.slice(0, 12)}]` : ""}`, "", `Dateien (${u.dateien.length}):`];
  for (const d of u.dateien.slice(0, DATEIEN_IN_AUSGABE)) {
    const marke = [d.art, TEST.test(d.pfad) ? "Test" : "", ERZEUGT.test(d.pfad) ? "erzeugt, nur überfliegen" : ""].filter(Boolean).join(", ");
    zeilen.push(`  +${String(d.plus).padEnd(5)} -${String(d.minus).padEnd(5)} ${d.pfad}${marke ? `  (${marke})` : ""}`);
  }
  if (u.dateien.length > DATEIEN_IN_AUSGABE) zeilen.push(`  … und ${u.dateien.length - DATEIEN_IN_AUSGABE} weitere`);
  if (u.hinweise.length > 0) zeilen.push("", "Ansehen (Hinweise, keine Funde):");
  for (const { name, stellen } of u.hinweise) {
    const mehr = stellen.length > STELLEN_JE_ART ? ` … und ${stellen.length - STELLEN_JE_ART} weitere` : "";
    zeilen.push(`  ${name}${stellen.length > 0 ? `: ${stellen.slice(0, STELLEN_JE_ART).join(", ")}${mehr}` : ""}`);
  }
  zeilen.push("", `Vorschlag Tiefe: ${u.tiefe} (${u.grund})`, `Änderung lesen: git diff ${u.gegen} -- <datei>   (neue Dateien direkt öffnen)`);
  return zeilen.join("\n");
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const i = args.indexOf("--basis");
  try {
    if (i >= 0 ? !args[i + 1] || args.length !== 2 : args.length > 0) throw new Error("Aufruf: node umfang.mjs [--basis <stand>]");
    process.stdout.write(`${ausgabe(umfang(process.cwd(), i >= 0 ? args[i + 1] : undefined))}\n`);
  } catch (err) {
    process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
    process.exitCode = 2;
  }
}
