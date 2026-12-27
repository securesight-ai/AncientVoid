import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { link, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DEVICE_RULE_PORTS, deviceRuleFile, firstFreeDevicePort, httpRule, isInvalid, isRuleName, postgresRule, readConfig, ruleSecrets, sshRule, sudoRule, type DeviceRuleKind, type HttpRule, type PostgresRule, type SshRule, type SudoRule } from "./config.ts";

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
    secret: access.secret, value: access.value,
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
  /** Name the value is stored under; required when the rule carries a secret. */
  secret?: string;
  /** The value itself: written, never returned. */
  value?: string;
}

export interface CreatedDeviceAccess {
  name: string;
  kind: DeviceRuleKind;
  rule: HttpRule | PostgresRule | SshRule | SudoRule;
}

/**
 * Admin tier (ADR-0170): a new device rule of any kind. Created once, like the value; an existing
 * name in the same kind or an existing value under the secret's name refuses before anything is written.
 */
export async function createDeviceAccess(dir: string, input: DeviceAccessInput): Promise<CreatedDeviceAccess> {
  if (!isRuleName(input.name)) throw new EntryError("Name nur aus a–z, 0–9 und -.");
  const config = await readConfig(dir);
  if (config.problems.length) throw new Error("Konfiguration prüfen");
  if (config.rules[input.kind].has(input.name)) throw new EntryError("Eine Regel mit diesem Namen gibt es schon.");
  const secret = input.secret ?? (typeof input.rule.secret === "string" ? input.rule.secret : undefined);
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
  const document = `${JSON.stringify({ kind: input.kind, reason: input.reason, origin: input.origin, createdAt: new Date().toISOString(), rule }, null, 2)}\n`;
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
  if (input.name !== name) throw new EntryError("Der Name einer Gerät-Regel lässt sich nicht ändern.");
  const existing = await readDeviceRuleFile(dir, name);
  if (existing === null) throw new EntryError("Keine Gerät-Regel mit diesem Namen.");
  if (existing.kind !== input.kind) throw new EntryError("Die Art einer Gerät-Regel lässt sich nicht ändern.");
  const config = await readConfig(dir);
  if (config.problems.length) throw new Error("Konfiguration prüfen");
  const secret = input.secret ?? (typeof input.rule.secret === "string" ? input.rule.secret : undefined);
  if (secret !== undefined && input.value !== undefined) checkValue(input.value);
  const rule = checkedRule(input, (existing.rule as { port?: number }).port ?? null, true);
  const file = deviceRuleFile(dir, name);
  const document = `${JSON.stringify({ kind: input.kind, reason: input.reason, origin: input.origin, createdAt: new Date().toISOString(), rule }, null, 2)}\n`;
  const temp = join(dir, "mobile", "." + randomUUID());
  await writeFile(temp, document, { flag: "wx", mode: 0o600 });
  try { await rename(temp, file); } finally { await unlink(temp).catch(() => undefined); }
  if (secret !== undefined && input.value !== undefined) await overwriteValue(dir, secret, input.value);
  return { name, kind: input.kind, rule };
}

/** Admin tier: remove a device rule and the value stored under its secret name. */
export async function deleteDeviceAccess(dir: string, name: string): Promise<{ name: string; kind: DeviceRuleKind }> {
  const existing = await readDeviceRuleFile(dir, name);
  if (existing === null) throw new EntryError("Keine Gerät-Regel mit diesem Namen.");
  await unlink(deviceRuleFile(dir, name));
  const secret = (existing.rule as { secret?: string }).secret;
  if (secret !== undefined) await unlink(join(dir, "mobile", secret)).catch(() => undefined);
  return { name, kind: existing.kind };
}

/** Admin tier: overwrite a value stored under `mobile/` — never a value from `secrets.env`. */
export async function overwriteValue(dir: string, name: string, value: string): Promise<void> {
  checkValue(value);
  const temp = join(dir, "mobile", "." + randomUUID());
  await writeFile(temp, value, { flag: "wx", mode: 0o600 });
  try { await rename(temp, join(dir, "mobile", name)); } finally { await unlink(temp).catch(() => undefined); }
}

export interface DeviceRuleSummary {
  name: string;
  kind: DeviceRuleKind;
  /** Where the rule points, without any value. */
  summary: string;
  reason: string;
}

/** Admin tier: the device rules in force, names and targets only — never values. */
export async function listDeviceRules(dir: string): Promise<DeviceRuleSummary[]> {
  const config = await readConfig(dir);
  const summaries: DeviceRuleSummary[] = [];
  for (const name of config.device) {
    const file = await readDeviceRuleFile(dir, name);
    if (file === null) continue;
    summaries.push({ name, kind: file.kind, summary: summarize(file.rule), reason: file.reason });
  }
  return summaries;
}

function summarize(rule: HttpRule | PostgresRule | SshRule | SudoRule): string {
  if ("upstream" in rule) return rule.upstream.href;
  if ("dbPort" in rule) return `${rule.host}:${rule.dbPort}/${rule.database}`;
  if ("command" in rule) return rule.command.join(" ");
  return `${rule.user}@${rule.host}`;
}

async function readDeviceRuleFile(dir: string, name: string): Promise<{ kind: DeviceRuleKind; rule: HttpRule | PostgresRule | SshRule | SudoRule; reason: string } | null> {
  let document: unknown;
  try {
    document = JSON.parse(await readFile(deviceRuleFile(dir, name), "utf8"));
  } catch {
    return null;
  }
  if (typeof document !== "object" || document === null || !("rule" in document)) return null;
  const kind = (document as { kind?: unknown }).kind ?? "http";
  if (kind !== "http" && kind !== "postgres" && kind !== "ssh" && kind !== "sudo") return null;
  const record = document as unknown as { rule: HttpRule | PostgresRule | SshRule | SudoRule; reason?: unknown };
  return { kind, rule: record.rule, reason: typeof record.reason === "string" ? record.reason : "" };
}

/** The rule as `rules.json` would check it; `port` is handed out for http/postgres, kept on update. */
function checkedRule(input: DeviceAccessInput, port: number | null, keepPort = false): HttpRule | PostgresRule | SshRule | SudoRule {
  try {
    if (input.kind === "http") {
      const rule = httpRule({ ...input.rule, port: keepPort ? port : port! });
      if (!keepPort) needDevicePort(rule.port);
      return rule;
    }
    if (input.kind === "postgres") {
      const rule = postgresRule({ ...input.rule, port: keepPort ? port : port! });
      if (!keepPort) needDevicePort(rule.port);
      return rule;
    }
    if (input.kind === "ssh") return sshRule(input.rule);
    return sudoRule(input.rule);
  } catch (err) {
    if (isInvalid(err)) throw new EntryError(err.message);
    throw err;
  }
}

function needDevicePort(port: number): void {
  if (port < DEVICE_RULE_PORTS.first || port > DEVICE_RULE_PORTS.last) throw new EntryError(`Port außerhalb ${DEVICE_RULE_PORTS.first} bis ${DEVICE_RULE_PORTS.last}`);
}

/** Checks the password against the hub account, the way `sudo` would — never stored, never logged. */
export type PasswordCheck = (user: string, password: string) => Promise<boolean>;

export async function verifyPassword(dir: string, password: string, check: PasswordCheck = sudoPasswordCheck): Promise<boolean> {
  if (!password) return false;
  const user = (await readFile(join(dir, "user"), "utf8").catch(() => "")).trim();
  if (!/^[a-z_][a-z0-9_-]*$/.test(user)) return false;
  return check(user, password);
}

function sudoPasswordCheck(user: string, password: string): Promise<boolean> {
  return new Promise((resolve) => {
    const child = spawn("sudo", ["-S", "-k", "-u", user, "true"], { stdio: ["pipe", "ignore", "ignore"] });
    const done = (ok: boolean) => { child.kill(); resolve(ok); };
    const timer = setTimeout(() => done(false), 5000);
    child.once("error", () => { clearTimeout(timer); done(false); });
    child.once("close", (code) => { clearTimeout(timer); done(code === 0); });
    child.stdin.end(password + "\n");
  });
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
