/**
 * Moving in: copies the entries of the agents' old secrets file into the
 * broker's. Run as root by import.sh. Adds only names the broker does not have,
 * changes nothing in the old file and prints names, never values.
 *
 *   node import.ts --config /etc/ancientvoid-broker --from <file> --uid <owner>
 */
import { constants } from "node:fs";
import { appendFile, open, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { parseSecrets, secretsFile } from "./config.ts";

const MAX_BYTES = 256 * 1024;

export interface Imported {
  added: string[];
  /** Present with another value: the broker's stays. */
  differing: string[];
  same: string[];
}

export async function importSecrets(directory: string, from: string, owner: number, today = new Date()): Promise<Imported> {
  // Root reads here: only a plain file of the account itself, never through a link.
  const handle = await open(from, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  let text: string;
  try {
    const info = await handle.stat();
    if (!info.isFile() || info.uid !== owner || info.size > MAX_BYTES) throw new Error(`${from} ist keine eigene Datei des Kontos`);
    text = await handle.readFile("utf8");
  } finally {
    await handle.close();
  }
  const target = secretsFile(directory);
  const before = await readFile(target, "utf8");
  const have = parseSecrets(before).entries;
  const result: Imported = { added: [], differing: [], same: [] };
  const lines: string[] = [];
  for (const [name, value] of parseSecrets(text).entries) {
    if (!value) continue;
    const old = have.get(name);
    if (old) {
      result[old === value ? "same" : "differing"].push(name);
      continue;
    }
    result.added.push(name);
    // Quotes around the whole value are stripped on reading, whatever it contains.
    lines.push(`${name}="${value}"`);
  }
  if (lines.length) {
    const gap = before === "" || before.endsWith("\n") ? "" : "\n";
    await appendFile(target, `${gap}# Übernommen aus ${from} am ${today.toISOString().slice(0, 10)}\n${lines.join("\n")}\n`);
  }
  return result;
}

async function main(argv: string[]): Promise<number> {
  const option = (name: string) => argv[argv.indexOf(name) + 1]!;
  try {
    const result = await importSecrets(option("--config"), option("--from"), Number(option("--uid")));
    console.log(`Übernommen:        ${result.added.join(", ") || "nichts"}`);
    if (result.same.length) console.log(`Schon vorhanden:   ${result.same.join(", ")}`);
    if (result.differing.length) console.log(`Abweichend, bleibt: ${result.differing.join(", ")}  (von Hand prüfen)`);
    return 0;
  } catch (err) {
    console.error(`import: ${(err as NodeJS.ErrnoException).code ?? (err as Error).message}`);
    return 1;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exitCode = await main(process.argv.slice(2));
