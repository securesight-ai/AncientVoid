/**
 * The checklist for moving in: which entries of an old file does the broker
 * hold, and has a rule using them been tried successfully? Reads the old files
 * with the caller's own rights and deletes nothing.
 */
import { readFile } from "node:fs/promises";
import { parseSecrets } from "./config.ts";
import type { BrokerList, CheckResult } from "./control-client.ts";

export type Moved = "proven" | "unproven" | "unused" | "missing";

export function movedState(name: string, list: BrokerList, results: CheckResult[]): Moved {
  if (!list.names.includes(name)) return "missing";
  const using = [...list.http, ...list.postgres, ...list.ssh].filter((rule) => rule.secret === name).map((rule) => rule.name);
  if (using.length === 0) return "unused";
  const tried = results.filter((result) => result.kind !== "sudo" && using.includes(result.name));
  return tried.length > 0 && tried.every((result) => result.ok === true) ? "proven" : "unproven";
}

const TEXT: Record<Moved, string> = {
  proven: "[x] belegt: eine Regel hat damit funktioniert. Die alte Zeile darf weg, wenn kein Programm sie mehr liest",
  unproven: "[ ] im Vermittler, Prüfung nicht bestanden oder nicht möglich",
  unused: "[ ] im Vermittler, aber keine Regel benutzt den Eintrag",
  missing: "[ ] noch nicht im Vermittler",
};

export async function checklist(files: string[], list: BrokerList, results: CheckResult[]): Promise<string[]> {
  const lines: string[] = [];
  for (const file of files) {
    lines.push(file);
    let text: string;
    try {
      text = await readFile(file, "utf8");
    } catch (err) {
      lines.push(`  nicht lesbar (${(err as NodeJS.ErrnoException).code ?? "?"})`);
      continue;
    }
    const names = [...parseSecrets(text).entries].filter(([, value]) => value !== "").map(([name]) => name);
    if (names.length === 0) lines.push("  keine Einträge");
    for (const name of names) lines.push(`  ${name}: ${TEXT[movedState(name, list, results)]}`);
  }
  return lines;
}
