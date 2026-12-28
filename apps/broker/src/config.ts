/**
 * The broker's two files, both written by a person with root rights:
 * `secrets.env` (NAME=value) and `rules.json` (what each value may be used for).
 * A rule that does not hold up is left out and named; it never widens access.
 * EPIC-P124 (ADR-0166): the entry origin may add API rules of its own under `mobile/rule-<name>.json`.
 * They pass the same checks, are only ever added, and lose against `rules.json`.
 */
import { readdir, readFile } from "node:fs/promises";
import { isAbsolute, join, normalize } from "node:path";

export interface HttpRule {
  port: number;
  /** Origin only; the one place the value is ever sent. */
  upstream: URL;
  secret: string;
  header: string;
  /** Header value with `{secret}` where the value goes. */
  value: string;
  paths: string[];
  /** Path for `av-zugang check`. */
  check?: string;
}
export interface PostgresRule {
  port: number;
  host: string;
  dbPort: number;
  user: string;
  database: string;
  secret: string;
  /** verify: encrypted and checked; require: encrypted only; off: SCRAM only. */
  tls: "verify" | "require" | "off";
  /** PEM file inside the configuration directory. */
  ca?: string;
}
export interface SshRule {
  host: string;
  user: string;
  port: number;
  /** Private key file inside the configuration directory. */
  key?: string;
  /** Password, or the key's passphrase. */
  secret?: string;
}
export interface SudoRule {
  command: string[];
  /** Whether the command may start further programs. */
  allowExec: boolean;
}

export interface Rules {
  http: Map<string, HttpRule>;
  postgres: Map<string, PostgresRule>;
  ssh: Map<string, SshRule>;
  sudo: Map<string, SudoRule>;
}

export interface BrokerConfig {
  directory: string;
  secrets: Map<string, string>;
  rules: Rules;
  /** What was left out and why — never a value. */
  problems: string[];
  /** EPIC-P124: API rules in force that came from a device, by name. */
  device: string[];
  /** EPIC-P124: device rules left out or superseded, each with its reason. They do not block the entry form. */
  deviceNotes: string[];
}

const RULE_NAME = /^[a-z0-9][a-z0-9-]{0,40}$/;
export const isRuleName = (name: string): boolean => RULE_NAME.test(name);
const SECRET_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
export const isSecretName = (name: string): boolean => SECRET_NAME.test(name);
const HOST = /^[A-Za-z0-9[][A-Za-z0-9.:_\]-]{0,253}$/;
const USER = /^[A-Za-z_][A-Za-z0-9_.-]{0,62}$/;
const HEADER = /^[A-Za-z0-9-]{1,64}$/;
const FRAMING_HEADERS = new Set(["host", "connection", "content-length", "transfer-encoding", "upgrade", "te", "trailer", "expect"]);
const LINE = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$/;

export function isLoopback(host: string): boolean {
  return host === "localhost" || host === "::1" || host === "[::1]" || /^127\.\d+\.\d+\.\d+$/.test(host);
}

/** `NAME=value` lines; quotes around the whole value are not part of it. Same format as the hub's file. */
export function parseSecrets(text: string): { entries: Map<string, string>; badLines: number[] } {
  const entries = new Map<string, string>();
  const badLines: number[] = [];
  text.replace(/^\uFEFF/, "").split(/\r?\n/).forEach((line, index) => {
    if (!line.trim() || line.trimStart().startsWith("#")) return;
    const match = LINE.exec(line);
    if (!match) {
      badLines.push(index + 1);
      return;
    }
    const raw = match[2]!.trim();
    const quoted = raw.length >= 2 && (raw[0] === '"' || raw[0] === "'") && raw.endsWith(raw[0]);
    entries.set(match[1]!, quoted ? raw.slice(1, -1) : raw);
  });
  return { entries, badLines };
}

type Raw = Record<string, unknown>;
const isObject = (value: unknown): value is Raw => typeof value === "object" && value !== null && !Array.isArray(value);

class Invalid extends Error {}
function need(condition: unknown, reason: string): asserts condition {
  if (!condition) throw new Invalid(reason);
}
function text(raw: Raw, key: string, pattern: RegExp, fallback?: string): string {
  const value = raw[key] ?? fallback;
  need(typeof value === "string" && pattern.test(value), `"${key}" fehlt oder ist ungültig`);
  return value;
}
function port(raw: Raw, key: string, minimum: number, fallback?: number): number {
  const value = raw[key] ?? fallback;
  need(typeof value === "number" && Number.isInteger(value) && value >= minimum && value <= 65535, `"${key}" fehlt oder ist kein Port ab ${minimum}`);
  return value;
}
/** A file below the configuration directory; nothing outside it. */
function inside(raw: Raw, key: string): string | undefined {
  const value = raw[key];
  if (value === undefined) return undefined;
  need(typeof value === "string" && value !== "" && !isAbsolute(value) && !normalize(value).startsWith(".."), `"${key}" muss ein Pfad innerhalb des Konfigurationsordners sein`);
  return normalize(value);
}
function known(raw: Raw, keys: string[]): void {
  const extra = Object.keys(raw).filter((key) => !keys.includes(key));
  need(extra.length === 0, `unbekannte Felder: ${extra.join(", ")}`);
}

export function httpRule(raw: Raw): HttpRule {
  known(raw, ["port", "upstream", "secret", "header", "value", "paths", "check"]);
  const upstreamText = text(raw, "upstream", /^https?:\/\//);
  let upstream: URL;
  try {
    upstream = new URL(upstreamText);
  } catch {
    throw new Invalid('"upstream" ist keine Adresse');
  }
  need(!upstream.username && !upstream.password && upstream.pathname === "/" && !upstream.search && !upstream.hash, '"upstream" ist nur Schema, Host und Port');
  need(upstream.protocol === "https:" || isLoopback(upstream.hostname), '"upstream" ohne TLS ist nur auf diesem Rechner erlaubt');
  const value = text(raw, "value", /^[\x20-\x7e]*\{secret\}[\x20-\x7e]*$/, "Bearer {secret}");
  need(value.split("{secret}").length === 2, '"value" braucht {secret} genau einmal');
  const paths = raw.paths ?? ["/"];
  need(Array.isArray(paths) && paths.length > 0 && paths.every((p) => typeof p === "string" && p.startsWith("/")), '"paths" ist eine Liste von Pfadanfängen');
  const check = raw.check;
  // "//host" would name another target than the rule's.
  need(check === undefined || (typeof check === "string" && /^\/(?![/\\])/.test(check)), '"check" ist ein Pfad');
  const header = text(raw, "header", HEADER, "authorization").toLowerCase();
  need(!FRAMING_HEADERS.has(header), `"header": ${header} steuert die Verbindung und trägt keinen Zugang`);
  return {
    port: port(raw, "port", 1024),
    upstream,
    secret: text(raw, "secret", SECRET_NAME),
    header,
    value,
    paths: paths as string[],
    ...(check === undefined ? {} : { check: check as string }),
  };
}

export function postgresRule(raw: Raw): PostgresRule {
  known(raw, ["port", "host", "dbPort", "user", "database", "secret", "tls", "ca"]);
  const tls = raw.tls ?? "verify";
  need(tls === "verify" || tls === "require" || tls === "off", '"tls" ist verify, require oder off');
  const user = text(raw, "user", USER);
  const ca = inside(raw, "ca");
  return {
    port: port(raw, "port", 1024),
    host: text(raw, "host", HOST),
    dbPort: port(raw, "dbPort", 1, 5432),
    user,
    database: text(raw, "database", /^[^\0]{1,63}$/, user),
    secret: text(raw, "secret", SECRET_NAME),
    tls,
    ...(ca === undefined ? {} : { ca }),
  };
}

export function sshRule(raw: Raw): SshRule {
  known(raw, ["host", "user", "port", "key", "secret"]);
  const key = inside(raw, "key");
  const secret = raw.secret === undefined ? undefined : text(raw, "secret", SECRET_NAME);
  need(key !== undefined || secret !== undefined, '"key" oder "secret" fehlt');
  return {
    host: text(raw, "host", HOST),
    user: text(raw, "user", USER),
    port: port(raw, "port", 1, 22),
    ...(key === undefined ? {} : { key }),
    ...(secret === undefined ? {} : { secret }),
  };
}

/** Programs that hand a root shell to whoever may start them with chosen input. */
const NEVER_AS_ROOT = new Set([
  "sh", "bash", "zsh", "fish", "dash", "ash", "ksh", "env", "python", "python3", "perl", "ruby", "node", "lua", "awk", "gawk", "sed",
  "vi", "vim", "nvim", "nano", "emacs", "less", "more", "man", "find", "xargs", "tar", "zip", "cp", "mv", "dd", "tee", "ln", "rm", "install",
  "rsync", "scp", "ssh", "chmod", "chown", "docker", "podman", "nsenter", "chroot", "unshare", "su", "sudo", "visudo", "passwd", "useradd",
  "usermod", "systemd-run", "mount", "umount", "busybox", "git", "curl", "wget",
]);
export function forbiddenProgram(path: string): boolean {
  const base = path.slice(path.lastIndexOf("/") + 1);
  return NEVER_AS_ROOT.has(base) || NEVER_AS_ROOT.has(base.replace(/[\d.]+$/, ""));
}
/** What sudoers reads literally: no wildcard, no separator, no quoting. */
const SUDO_WORD = /^[A-Za-z0-9_@%+./=:-]+$/;
const SYSTEMCTL_VERBS = new Set(["start", "stop", "restart", "reload", "status", "is-active", "try-restart"]);

export function sudoRule(raw: unknown): SudoRule {
  const object = Array.isArray(raw) ? { command: raw } : raw;
  need(isObject(object), "ist keine Befehlsliste");
  known(object, ["command", "allowExec"]);
  const command = object.command;
  need(Array.isArray(command) && command.length > 0 && command.every((word) => typeof word === "string" && SUDO_WORD.test(word)), '"command" ist eine Liste fester Wörter ohne Platzhalter');
  const [program, ...args] = command as string[];
  need(isAbsolute(program!) && normalize(program!) === program, "das Programm braucht einen absoluten Pfad");
  const base = program!.slice(program!.lastIndexOf("/") + 1);
  need(!forbiddenProgram(program!), `${base} gäbe volle Root-Rechte`);
  if (base === "systemctl") {
    const verb = args.find((arg) => !arg.startsWith("-"));
    need(verb !== undefined && SYSTEMCTL_VERBS.has(verb), `systemctl nur mit ${[...SYSTEMCTL_VERBS].join(", ")}`);
    need(args.every((arg) => !arg.startsWith("-") || arg === "--no-pager"), "systemctl: als Option nur --no-pager");
    // Its pager would be a root shell.
    need(verb !== "status" || args.includes("--no-pager"), "systemctl status braucht --no-pager");
  }
  if (base === "journalctl") need(args.includes("--no-pager"), "journalctl braucht --no-pager");
  need(object.allowExec === undefined || typeof object.allowExec === "boolean", '"allowExec" ist true oder false');
  return { command: command as string[], allowExec: object.allowExec === true };
}

export function parseRules(source: string): { rules: Rules; problems: string[] } {
  const rules: Rules = { http: new Map(), postgres: new Map(), ssh: new Map(), sudo: new Map() };
  const problems: string[] = [];
  let document: unknown;
  try {
    document = JSON.parse(source);
  } catch (err) {
    return { rules, problems: [`rules.json ist kein JSON: ${(err as Error).message.replace(/".*"/s, "…")}`] };
  }
  if (!isObject(document)) return { rules, problems: ["rules.json braucht ein Objekt"] };
  const ports = new Set<number>();
  const section = <T>(key: keyof Rules, parse: (raw: Raw) => T, target: Map<string, T>) => {
    const entries = document[key];
    if (entries === undefined) return;
    if (!isObject(entries)) {
      problems.push(`${key}: braucht ein Objekt`);
      return;
    }
    for (const [name, raw] of Object.entries(entries)) {
      try {
        need(RULE_NAME.test(name), "Name nur aus a–z, 0–9 und -");
        need(key === "sudo" || isObject(raw), "ist kein Objekt");
        const rule = parse(raw as Raw);
        const listen = (rule as { port?: number }).port;
        if (key === "http" || key === "postgres") {
          need(!ports.has(listen!), `Port ${listen} ist doppelt`);
          ports.add(listen!);
        }
        target.set(name, rule);
      } catch (err) {
        if (!(err instanceof Invalid)) throw err;
        problems.push(`${key}.${name}: ${err.message}`);
      }
    }
  };
  section("http", httpRule, rules.http);
  section("postgres", postgresRule, rules.postgres);
  section("ssh", sshRule, rules.ssh);
  section("sudo", sudoRule, rules.sudo);
  const extra = Object.keys(document).filter((key) => !["http", "postgres", "ssh", "sudo", "$comment"].includes(key));
  if (extra.length) problems.push(`unbekannte Abschnitte: ${extra.join(", ")}`);
  return { rules, problems };
}

export const secretsFile = (directory: string): string => join(directory, "secrets.env");
export const rulesFile = (directory: string): string => join(directory, "rules.json");

/** EPIC-P124 (ADR-0166): where device rules live and which ports the entry origin may hand out. */
export const DEVICE_RULE_PORTS = { first: 18500, last: 18599 } as const;
const DEVICE_RULE_FILE = /^rule-([a-z0-9][a-z0-9-]{0,40})\.json$/;
export const deviceRuleFile = (directory: string, name: string): string => join(directory, "mobile", `rule-${name}.json`);

export type DeviceRuleKind = "http" | "postgres" | "ssh" | "sudo";

/** One device rule file: the rule itself, checked like a rule of `rules.json`, with the reason it was asked for. */
function parseDeviceRule(source: string): { kind: DeviceRuleKind; rule: HttpRule | PostgresRule | SshRule | SudoRule; reason: string } | { problem: string } {
  let document: unknown;
  try {
    document = JSON.parse(source);
  } catch {
    return { problem: "ist kein JSON" };
  }
  if (!isObject(document)) return { problem: "braucht ein Objekt" };
  const extra = Object.keys(document).filter((key) => !["kind", "rule", "reason", "origin", "createdAt"].includes(key));
  if (extra.length) return { problem: `unbekannte Felder: ${extra.join(", ")}` };
  try {
    need(isObject(document.rule), '"rule" fehlt');
    need(document.reason === undefined || (typeof document.reason === "string" && document.reason.length <= 200), '"reason" ist ein Text bis 200 Zeichen');
    const kind = document.kind ?? "http";
    need(kind === "http" || kind === "postgres" || kind === "ssh" || kind === "sudo", '"kind" ist http, postgres, ssh oder sudo');
    if (kind === "http") {
      const rule = httpRule(document.rule);
      need(rule.port >= DEVICE_RULE_PORTS.first && rule.port <= DEVICE_RULE_PORTS.last, `Port außerhalb ${DEVICE_RULE_PORTS.first} bis ${DEVICE_RULE_PORTS.last}`);
      return { kind, rule, reason: typeof document.reason === "string" ? document.reason : "" };
    }
    if (kind === "postgres") {
      const rule = postgresRule(document.rule);
      need(rule.port >= DEVICE_RULE_PORTS.first && rule.port <= DEVICE_RULE_PORTS.last, `Port außerhalb ${DEVICE_RULE_PORTS.first} bis ${DEVICE_RULE_PORTS.last}`);
      return { kind, rule, reason: typeof document.reason === "string" ? document.reason : "" };
    }
    if (kind === "ssh") return { kind, rule: sshRule(document.rule), reason: typeof document.reason === "string" ? document.reason : "" };
    return { kind: "sudo", rule: sudoRule(document.rule), reason: typeof document.reason === "string" ? document.reason : "" };
  } catch (err) {
    if (!(err instanceof Invalid)) throw err;
    return { problem: err.message };
  }
}

/** The port a new device rule takes: the first free one of its range. */
export function firstFreeDevicePort(used: Iterable<number>): number | null {
  const taken = new Set(used);
  for (let port = DEVICE_RULE_PORTS.first; port <= DEVICE_RULE_PORTS.last; port += 1) if (!taken.has(port)) return port;
  return null;
}

/** A rule that did not hold up; its message names the field, never a value. */
export const isInvalid = (err: unknown): err is Error => err instanceof Invalid;

export function ruleSecrets(rules: Rules): string[] {
  return [...new Set([...rules.http.values(), ...rules.postgres.values(), ...rules.ssh.values()]
    .flatMap(rule => rule.secret ? [rule.secret] : []))];
}

export async function readConfig(directory: string): Promise<BrokerConfig> {
  const problems: string[] = [];
  const read = async (path: string): Promise<string | null> => {
    try {
      return await readFile(path, "utf8");
    } catch (err) {
      problems.push(`${path} nicht lesbar (${(err as NodeJS.ErrnoException).code ?? "?"})`);
      return null;
    }
  };
  const [secretText, ruleText] = await Promise.all([read(secretsFile(directory)), read(rulesFile(directory))]);
  const { entries, badLines } = parseSecrets(secretText ?? "");
  for (const line of badLines) problems.push(`secrets.env Zeile ${line} ist kein NAME=wert`);
  const parsed = ruleText === null ? { rules: parseRules("{}").rules, problems: [] } : parseRules(ruleText);
  // EPIC-P124: device rules join the rules of `rules.json`; a name given there or a port already taken wins.
  const device: string[] = [];
  const deviceNotes: string[] = [];
  const used = new Set([...parsed.rules.http.values(), ...parsed.rules.postgres.values(), ...parsed.rules.ssh.values()].map((rule) => rule.port));
  const files = await readdir(join(directory, "mobile")).catch(() => [] as string[]);
  for (const file of files.filter((name) => DEVICE_RULE_FILE.test(name)).sort()) {
    const source = await readFile(join(directory, "mobile", file), "utf8").catch(() => null);
    const name = DEVICE_RULE_FILE.exec(file)![1]!;
    const deviceRule = source === null ? { problem: "nicht lesbar" } : parseDeviceRule(source);
    if ("problem" in deviceRule) deviceNotes.push(`mobile/${file}: ${deviceRule.problem}`);
    else if (parsed.rules[deviceRule.kind].has(name)) deviceNotes.push(`mobile/${file}: überholt, rules.json gewinnt`);
    else if ((deviceRule.kind === "http" || deviceRule.kind === "postgres") && used.has((deviceRule.rule as { port: number }).port)) deviceNotes.push(`mobile/${file}: Port ${(deviceRule.rule as { port: number }).port} ist schon vergeben`);
    else {
      if (deviceRule.kind === "http" || deviceRule.kind === "postgres") used.add((deviceRule.rule as { port: number }).port);
      (parsed.rules[deviceRule.kind] as Map<string, unknown>).set(name, deviceRule.rule);
      device.push(name);
    }
  }
  const secrets = new Map([...entries].filter(([, value]) => value !== ""));
  for (const name of ruleSecrets(parsed.rules)) {
    if (secrets.has(name)) continue;
    try {
      const value = await readFile(join(directory, "mobile", name), "utf8");
      if (value.trim() && value.length <= 4096 && !/[\r\n\0]/.test(value)) secrets.set(name, value);
      else problems.push("Ungültiger mobiler Wert für " + name);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") problems.push("Mobiler Wert nicht lesbar für " + name);
    }
  }
  return { directory, secrets, rules: parsed.rules, problems: [...problems, ...parsed.problems], device, deviceNotes };
}
