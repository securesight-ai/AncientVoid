import { randomUUID } from "node:crypto";
import { link, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { deviceRuleFile, firstFreeDevicePort, httpRule, isInvalid, isRuleName, readConfig, ruleSecrets, type HttpRule } from "./config.ts";

/** A reason meant for the person at the entry form. It never holds a value. */
export class EntryError extends Error {}

export async function missing(dir: string): Promise<string[]> {
  const config = await readConfig(dir);
  if (config.problems.length) throw new Error("Konfiguration prüfen");
  return ruleSecrets(config.rules).filter(name => !config.secrets.has(name));
}

export async function enroll(dir: string, name: string, value: string): Promise<void> {
  if (!(await missing(dir)).includes(name)) throw new EntryError("Dieser Zugang ist nicht offen.");
  await storeValue(dir, name, value);
}

export interface NewAccess {
  name: string;
  /** Name the value is stored under. */
  secret: string;
  /** Scheme, host and port: the only place the value ever goes. */
  target: string;
  /** Allowed path prefixes. */
  paths: string[];
  header: string;
  /** Header value with `{secret}` where the value goes. */
  template: string;
  /** Path of the probe. */
  check: string;
  reason: string;
  origin: "hub" | "agent";
  /** The value itself: written, never returned. */
  value: string;
}

/**
 * EPIC-P124 (ADR-0166): a new API access. The rule passes the checks of `rules.json`, takes a port of the
 * device range and is created once, like the value. An existing name or an existing value under the
 * secret's name refuses the whole request before anything is written.
 */
export async function createAccess(dir: string, access: NewAccess): Promise<{ name: string; port: number }> {
  if (!isRuleName(access.name)) throw new EntryError("Name nur aus a–z, 0–9 und -.");
  checkValue(access.value);
  const config = await readConfig(dir);
  if (config.problems.length) throw new Error("Konfiguration prüfen");
  if (config.rules.http.has(access.name)) throw new EntryError("Eine Regel mit diesem Namen gibt es schon.");
  if (config.secrets.has(access.secret)) throw new EntryError("Unter diesem Namen gibt es schon einen Wert.");
  const port = firstFreeDevicePort([...config.rules.http.values(), ...config.rules.postgres.values(), ...config.rules.ssh.values()].map(rule => rule.port));
  if (port === null) throw new EntryError("Kein Port frei für Gerät-Regeln.");
  const rule = checkedRule(access, port);
  const file = deviceRuleFile(dir, access.name);
  const document = `${JSON.stringify({ reason: access.reason, origin: access.origin, createdAt: new Date().toISOString(), rule }, null, 2)}\n`;
  // Create only, like the value: a file of that name is never replaced.
  await writeFile(file, document, { flag: "wx", mode: 0o600 }).catch((err: NodeJS.ErrnoException) => {
    if (err.code === "EEXIST") throw new EntryError("Eine Datei mit diesem Namen gibt es schon.");
    throw err;
  });
  try {
    await storeValue(dir, access.secret, access.value);
  } catch (err) {
    // The rule without its value would wait forever; take it back.
    await unlink(file).catch(() => undefined);
    throw err;
  }
  return { name: access.name, port };
}

/** The proposal as a rule, through the checks of `rules.json`; what fails names the field, never a value. */
function checkedRule(access: NewAccess, port: number): HttpRule {
  try {
    return httpRule({ port, upstream: access.target, secret: access.secret, header: access.header, value: access.template, paths: access.paths, check: access.check });
  } catch (err) {
    if (isInvalid(err)) throw new EntryError(err.message);
    throw err;
  }
}

function checkValue(value: string): void {
  if (!value.trim() || value.length > 4096 || /[\r\n\0]/.test(value)) throw new EntryError("Der Schlüssel ist leer, zu lang oder enthält einen Zeilenumbruch.");
}

async function storeValue(dir: string, name: string, value: string): Promise<void> {
  checkValue(value);
  // Atomic create only. Readers never see a partially written credential.
  const temp = join(dir, "mobile", "." + randomUUID());
  await writeFile(temp, value, { flag: "wx", mode: 0o600 });
  try { await link(temp, join(dir, "mobile", name)); }
  finally { await unlink(temp); }
}
