#!/usr/bin/env node
// EPIC-P116 T116.5 — Release-Notes als Datei: First-Parent-Commits eines Tag-Bereichs, nach Absicht gruppiert, mit PR-Links.
//   node scripts/release/notes.mjs <vonTag> [bisRef=HEAD] [--repo owner/name]
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { parseSubject } from "./version.mjs";

const GROUPS = [["F", "Neu"], ["B", "Behoben"], ["r", "Umbau (Verhalten unverändert)"], ["d", "Doku und Entscheidungen"], ["t", "Tests"], ["e", "Tooling"], ["a", "Automatisch"], ["m", "Merges"]];

/** `commits`: [{ sha, subject }] — jeder Commit erscheint genau einmal (AC-P116-5); ohne Notation unter „Ohne Notation“. */
export function renderNotes(commits, { repo = "securesight-ai/AncientVoid", title = "Release-Notes" } = {}) {
  const buckets = new Map(GROUPS.map(([k]) => [k, []]));
  const rest = [];
  for (const c of commits) { const n = parseSubject(c.subject); (n ? buckets.get(n.intent) : rest).push({ c, n }); }
  const line = ({ c, n }) => `- ${n ? `${n.risk} ${n.area}: ${n.summary}` : c.subject}${n?.prNumber ? ` ([#${n.prNumber}](https://github.com/${repo}/pull/${n.prNumber}))` : ""} \`${c.sha.slice(0, 9)}\``;
  const out = [`# ${title}`, ""];
  for (const [k, name] of GROUPS) if (buckets.get(k).length) out.push(`## ${name}`, "", ...buckets.get(k).map(line), "");
  if (rest.length) out.push("## Ohne Notation", "", ...rest.map(line), "");
  return out.join("\n");
}

function main() {
  const args = process.argv.slice(2).filter((a, i, all) => a !== "--repo" && all[i - 1] !== "--repo");
  const [from, to = "HEAD"] = args;
  if (!from) { console.error("Aufruf: notes.mjs <vonTag> [bisRef] [--repo owner/name]"); process.exit(2); }
  const repo = process.argv.includes("--repo") ? process.argv[process.argv.indexOf("--repo") + 1] : undefined;
  const log = execFileSync("git", ["log", "--first-parent", "--format=%H%x1f%s", `${from}..${to}`], { encoding: "utf8" });
  const commits = log.split("\n").filter(Boolean).map((l) => { const [sha, subject] = l.split("\x1f"); return { sha, subject }; });
  console.log(renderNotes(commits, { ...(repo ? { repo } : {}), title: `Release-Notes ${from}..${to}` }));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
