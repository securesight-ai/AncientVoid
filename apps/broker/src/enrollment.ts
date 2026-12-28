import { randomUUID } from "node:crypto";
import { access as reachable, link, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { createConnection } from "node:net";
import { join } from "node:path";
import { deviceRuleFile, firstFreeDevicePort, httpRule, isInvalid, isRuleName, isSecretName, postgresRule, readConfig, ruleSecrets, sshRule, sudoRule, type DeviceRuleKind, type HttpRule, type PostgresRule, type SshRule, type SudoRule } from "./config.ts";

export type { DeviceRuleKind } from "./config.ts";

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
  const created = await createDeviceAccess(dir, {
    kind: "http", name: access.name, reason: access.reason, origin: access.origin,
    rule: { upstream: access.target, secret: access.secret, header: access.header, value: access.template, paths: access.paths, check: access.check },
    value: access.value,
  });
  return { name: created.name, port: (created.rule as HttpRule).port };
}

/** A device rule of any kind, as raw fields from the form; the kind's validator decides. */
export interface DeviceAccessInput {
  kind: DeviceRuleKind;
  name: string;
  reason: string;
  origin: "hub" | "agent";
  /** Raw rule fields, without `port` for http/postgres — the device range hands one out. */
  rule: Record<string, unknown>;
  /** The value itself: written, never returned. */
  value?: string;
}

export type CreatedDeviceAccess = Omit<DeviceRule, "reason">;

/**
 * Admin tier (ADR-0170): a new device rule of any kind. Created once, like the value; an existing
 * name in the same kind or an existing value under the secret's name refuses before anything is written.
 */
export async function createDeviceAccess(dir: string, input: DeviceAccessInput): Promise<CreatedDeviceAccess> {
  if (!isRuleName(input.name)) throw new EntryError("Name nur aus a–z, 0–9 und -.");
  const config = await readConfig(dir);
  if (config.problems.length) throw new Error("Konfiguration prüfen");
  if (config.rules[input.kind].has(input.name)) throw new EntryError("Eine Regel mit diesem Namen gibt es schon.");
  const secret = typeof input.rule.secret === "string" ? input.rule.secret : undefined;
  if (secret !== undefined) {
    if (input.value === undefined) throw new EntryError("Der Schlüssel fehlt.");
    checkValue(input.value);
    if (config.secrets.has(secret)) throw new EntryError("Unter diesem Namen gibt es schon einen Wert.");
  }
  const port = input.kind === "http" || input.kind === "postgres"
    ? firstFreeDevicePort([...config.rules.http.values(), ...config.rules.postgres.values(), ...config.rules.ssh.values()].map(rule => rule.port))
    : null;
  if ((input.kind === "http" || input.kind === "postgres") && port === null) throw new EntryError("Kein Port frei für Gerät-Regeln.");
  const rule = checkedRule(input, port);
  const file = deviceRuleFile(dir, input.name);
  const document = ruleDocument(input, rule);
  await writeFile(file, document, { flag: "wx", mode: 0o600 }).catch((err: NodeJS.ErrnoException) => {
    if (err.code === "EEXIST") throw new EntryError("Eine Datei mit diesem Namen gibt es schon.");
    throw err;
  });
  try {
    if (secret !== undefined) await storeValue(dir, secret, input.value!);
  } catch (err) {
    // The rule without its value would wait forever; take it back.
    await unlink(file).catch(() => undefined);
    throw err;
  }
  return { name: input.name, kind: input.kind, rule };
}

/**
 * Admin tier: replace a device rule of the same kind and, when a value is given, overwrite its
 * secret. Only files under `mobile/` are touched; `rules.json` and `secrets.env` stay closed.
 */
export async function updateDeviceAccess(dir: string, name: string, input: DeviceAccessInput): Promise<CreatedDeviceAccess> {
  const existing = await deviceRule(dir, name);
  if (existing.kind !== input.kind) throw new EntryError("Die Art einer Gerät-Regel lässt sich nicht ändern.");
  const before = secretOf(existing.rule);
  const rule = checkedRule(input, "port" in existing.rule ? existing.rule.port : null);
  const secret = secretOf(rule);
  if (before !== undefined && secret !== before) throw new EntryError("Der Name des Schlüssels lässt sich nicht ändern. Lege dafür eine neue Regel an.");
  if (secret !== undefined && before === undefined) {
    if (input.value === undefined) throw new EntryError("Der Schlüssel fehlt.");
    if ((await readConfig(dir)).secrets.has(secret)) throw new EntryError("Unter diesem Namen gibt es schon einen Wert.");
    await storeValue(dir, secret, input.value);
  } else if (secret !== undefined && input.value !== undefined) await overwriteValue(dir, secret, input.value);
  await replaceFile(dir, deviceRuleFile(dir, name), ruleDocument(input, rule));
  return { name, kind: input.kind, rule };
}

/** Admin tier: remove a device rule and its value, unless another rule still needs the value. */
export async function deleteDeviceAccess(dir: string, name: string): Promise<{ name: string; kind: DeviceRuleKind }> {
  const { kind, rule } = await deviceRule(dir, name);
  await unlink(deviceRuleFile(dir, name));
  const secret = secretOf(rule);
  if (secret !== undefined && !ruleSecrets((await readConfig(dir)).rules).includes(secret)) await unlink(join(dir, "mobile", secret)).catch(() => undefined);
  return { name, kind };
}

/** Admin tier: overwrite a value stored under `mobile/` — never a value from `secrets.env`, which would win anyway. */
export async function overwriteValue(dir: string, name: string, value: string): Promise<void> {
  checkValue(value);
  const file = join(dir, "mobile", name);
  if (!isSecretName(name) || !(await reachable(file).then(() => true, () => false))) throw new EntryError("Unter diesem Namen liegt kein Wert, den diese Seite ändern darf.");
  await replaceFile(dir, file, value);
}

export interface DeviceRule {
  name: string;
  kind: DeviceRuleKind;
  rule: HttpRule | PostgresRule | SshRule | SudoRule;
  reason: string;
}

/** Admin tier: the device rules in force — names and targets, never values. */
export async function listDeviceRules(dir: string): Promise<DeviceRule[]> {
  const { device, rules } = await readConfig(dir);
  return Promise.all(device.map(async (name) => {
    const document = JSON.parse(await readFile(deviceRuleFile(dir, name), "utf8")) as { kind?: DeviceRuleKind; reason?: string };
    const kind = document.kind ?? "http";
    return { name, kind, rule: rules[kind].get(name)!, reason: document.reason ?? "" };
  }));
}

/** Where the rule points, without any value. */
export function ruleTarget(rule: DeviceRule["rule"]): string {
  if ("upstream" in rule) return rule.upstream.origin;
  if ("dbPort" in rule) return `${rule.host}:${rule.dbPort}/${rule.database}`;
  if ("command" in rule) return rule.command.join(" ");
  return `${rule.user}@${rule.host}:${rule.port}`;
}

const secretOf = (rule: DeviceRule["rule"]): string | undefined => "secret" in rule ? rule.secret : undefined;

async function deviceRule(dir: string, name: string): Promise<DeviceRule> {
  const found = isRuleName(name) ? (await listDeviceRules(dir)).find((rule) => rule.name === name) : undefined;
  if (!found) throw new EntryError("Keine Gerät-Regel mit diesem Namen.");
  return found;
}

const ruleDocument = (input: DeviceAccessInput, rule: DeviceRule["rule"]): string =>
  `${JSON.stringify({ kind: input.kind, reason: input.reason, origin: input.origin, createdAt: new Date().toISOString(), rule }, null, 2)}\n`;

/** Atomic: readers see the old content or the new one. */
async function replaceFile(dir: string, file: string, content: string): Promise<void> {
  const temp = join(dir, "mobile", "." + randomUUID());
  await writeFile(temp, content, { flag: "wx", mode: 0o600 });
  await rename(temp, file).catch(async (err: unknown) => { await unlink(temp).catch(() => undefined); throw err; });
}

/** The rule as `rules.json` would check it; `port` is handed out for http and postgres. */
function checkedRule(input: DeviceAccessInput, port: number | null): DeviceRule["rule"] {
  try {
    if (input.reason.length > 200) throw new EntryError("Der Grund ist länger als 200 Zeichen.");
    if (input.kind === "http") return httpRule({ ...input.rule, port });
    if (input.kind === "postgres") return postgresRule({ ...input.rule, port });
    if (input.kind === "ssh") return sshRule(input.rule);
    return sudoRule(input.rule);
  } catch (err) {
    if (isInvalid(err)) throw new EntryError(err.message);
    throw err;
  }
}

/** Asks whether this is the password of the hub account. Throws when nobody can answer. */
export type PasswordCheck = (password: string) => Promise<boolean>;

/**
 * This service runs without any way to root and cannot check a password itself. A small root unit
 * behind a socket only this account may open does it (install/ancientvoid-unlock.socket, ADR-0170).
 */
export const askUnlockSocket = (path = "/run/ancientvoid-unlock.sock"): PasswordCheck => (password) => new Promise((resolve, reject) => {
  // A line break would end the question early; no account password holds one.
  if (!password || password.length > 512 || /[\r\n\0]/.test(password)) return resolve(false);
  const socket = createConnection(path);
  const fail = (why: string) => { socket.destroy(); reject(new Error(`Passwortprüfung antwortet nicht (${why})`)); };
  let answer = "";
  socket.setEncoding("utf8");
  socket.setTimeout(10_000, () => fail("Zeit abgelaufen"));
  socket.on("connect", () => socket.write(password + "\n"));
  socket.on("data", (part: string) => { answer += part; });
  socket.on("error", (err: NodeJS.ErrnoException) => fail(err.code ?? err.message));
  socket.on("end", () => {
    if (answer === "ja\n" || answer === "nein\n") { socket.destroy(); resolve(answer === "ja\n"); }
    else fail("keine Antwort");
  });
});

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
