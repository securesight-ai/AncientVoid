import { randomUUID } from "node:crypto";
import { link, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { readConfig, ruleSecrets } from "./config.ts";

export async function missing(dir: string): Promise<string[]> {
  const config = await readConfig(dir);
  if (config.problems.length) throw new Error("Konfiguration prüfen");
  return ruleSecrets(config.rules).filter(name => !config.secrets.has(name));
}

export async function enroll(dir: string, name: string, value: string): Promise<void> {
  if (!value.trim() || value.length > 4096 || /[\r\n\0]/.test(value) || !(await missing(dir)).includes(name))
    throw new Error("Eingabe nicht zulässig");
  // Atomic create only. Readers never see a partially written credential.
  const temp = join(dir, "mobile", "." + randomUUID());
  await writeFile(temp, value, { flag: "wx", mode: 0o600 });
  try { await link(temp, join(dir, "mobile", name)); }
  finally { await unlink(temp); }
}
