#!/usr/bin/env node
// EPIC-P116 T116.10 — Verträglichkeit der drei Repos vor jedem Zeigerwechsel (beta, stable). Passt ein Paar nicht, wechselt
// kein Zeiger, auch wenn die Einzelbauten grün sind (AC-P116-6).
//   - VoidWarden baut gegen `@ancientvoid/contracts` aus dem Commit in seiner `.ancientvoid-pin`: der Pin muss ein Vorfahre
//     (oder gleich) des Kandidaten sein und darf seither keine Zeilen einer Wächter-Datei verloren haben (inkompatibel).
//   - Echoes bettet das Demo-Bündel eines AncientVoid-Commits ein: dessen `tourProtocol` muss dem des Kandidaten gleichen.
// Was nicht lesbar ist (Echoes ist privat), steht unter „nicht geprüft“ und braucht eine ausdrückliche Annahme.
//
//   node scripts/release/compat.mjs --manifest release-out/manifest.json [--remote] [--accept-unverified echoes] [--out compat.json]
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { guardChanges } from "./version.mjs";

/** Reine Prüfung. `vw`: { pin, protocolVersion, pinIsAncestor, guards } | null; `echoes`: { pinCommit, tourProtocol } | null. */
export function checkCompat({ candidate, vw, echoes, accept = [] }) {
  const problems = [];
  const unverified = [];
  if (vw) {
    if (!vw.pinIsAncestor) problems.push(`VoidWarden: Pin ${vw.pin.slice(0, 9)} ist kein Vorfahre des Kandidaten ${candidate.sha.slice(0, 9)}`);
    for (const g of vw.guards.filter((x) => x.deleted > 0)) problems.push(`VoidWarden: ${g.file} verliert seit dem Pin ${g.deleted} Zeile(n) — Vertrag inkompatibel, Pin erst anheben`);
  } else unverified.push("voidwarden");
  if (echoes) {
    if (echoes.tourProtocol !== candidate.tourProtocol) problems.push(`Echoes: Demo-Bündel spricht Tour-Protokoll ${echoes.tourProtocol}, Kandidat ${candidate.tourProtocol}`);
  } else unverified.push("echoes");
  const accepted = unverified.filter((u) => accept.includes(u));
  const open = unverified.filter((u) => !accept.includes(u));
  return { ok: problems.length === 0, problems, unverified: open, accepted };
}

export function buildCompat({ candidate, vw, echoes, result }) {
  return JSON.stringify({ schemaVersion: 1, ancientvoid: candidate, voidwarden: vw ? { pin: vw.pin, protocolVersion: vw.protocolVersion } : null, echoes: echoes ? { pinCommit: echoes.pinCommit, tourProtocol: echoes.tourProtocol } : null, result: { ok: result.ok, problems: result.problems, unverified: result.unverified, accepted: result.accepted } }, null, 2) + "\n";
}

const git = (...a) => execFileSync("git", a, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const fetchText = async (url, headers = {}) => { const r = await globalThis.fetch(url, { headers }); if (!r.ok) throw new Error(`${url}: ${r.status}`); return r.text(); };

async function readVoidWarden(candidateSha) {
  const raw = "https://raw.githubusercontent.com/securesight-ai/VoidWarden/main";
  const pin = (await fetchText(`${raw}/.ancientvoid-pin`)).trim();
  const protocolVersion = Number(/PROTOCOL_VERSION\s*=\s*(\d+)/.exec(await fetchText(`${raw}/protocol/src/index.ts`))?.[1]);
  let pinIsAncestor = false;
  try { git("merge-base", "--is-ancestor", pin, candidateSha); pinIsAncestor = true; } catch { /* kein Vorfahre oder unbekannt */ }
  return { pin, protocolVersion, pinIsAncestor, guards: pinIsAncestor ? guardChanges(pin, candidateSha) : [] };
}

/** Echoes ist privat: nur mit Zugang lesbar (gh/Token), sonst null → „nicht geprüft“. */
function readEchoes() {
  try {
    const text = execFileSync("gh", ["api", "repos/securesight-ai/echoes-of-the-void/contents/content/app-demos/ancientvoid.json", "-H", "Accept: application/vnd.github.raw+json"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    const pin = JSON.parse(text);
    return { pinCommit: pin.commit, tourProtocol: pin.tourProtocol };
  } catch { return null; }
}

async function main() {
  const args = process.argv.slice(2);
  const flag = (n) => (args.includes(n) ? args[args.indexOf(n) + 1] : undefined);
  const manifest = JSON.parse(readFileSync(flag("--manifest"), "utf8"));
  const candidate = { sha: manifest.sha, version: manifest.version, tourProtocol: manifest.contracts.tourProtocol, dbSchemaSha256: manifest.contracts.dbSchemaSha256, routeInventorySha256: manifest.contracts.routeInventorySha256 };
  const vw = args.includes("--remote") ? await readVoidWarden(candidate.sha).catch((e) => { console.error(`VoidWarden nicht lesbar: ${e.message}`); return null; }) : null;
  const echoes = args.includes("--remote") ? readEchoes() : null;
  const result = checkCompat({ candidate, vw, echoes, accept: (flag("--accept-unverified") ?? "").split(",").filter(Boolean) });
  const text = buildCompat({ candidate, vw, echoes, result });
  if (flag("--out")) writeFileSync(flag("--out"), text);
  console.log(text.trimEnd());
  process.exit(result.ok && !result.unverified.length ? 0 : 1);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch((e) => { console.error(`release:compat: ${e.message}`); process.exit(1); });
