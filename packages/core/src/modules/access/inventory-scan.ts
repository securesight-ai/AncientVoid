import { readdir, readFile, stat } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import type { Dirent, Stats } from "node:fs";
import type { AccessFindingKind, AccessWarning } from "@ancientvoid/contracts";

/**
 * EPIC-P97 T97.4: where accesses live on this machine. File contents are looked
 * at to learn names and whether a key has a passphrase; nothing else leaves
 * this module.
 */
export interface ScanItem {
  kind: AccessFindingKind;
  path: string;
  /** Variable name or host alias; "" for a key or tool file. */
  name: string;
  mode: string;
  warnings: AccessWarning[];
}

export interface ScanResult {
  items: ScanItem[];
  /** False: a limit or a stop ended the run early. */
  complete: boolean;
  unreadable: number;
}

export interface ScanOptions {
  /** Home directory: its top level, hidden directories, `.ssh` and `.config`. */
  home: string;
  /** Searched recursively, e.g. the project roots. */
  roots: string[];
  /** Absolute paths never reported, e.g. the hub's own secrets file. */
  ignore?: string[];
  maxDirs?: number;
  maxDepth?: number;
  signal?: AbortSignal;
  platform?: NodeJS.Platform;
}

const MAX_BYTES = 256 * 1024;
const SKIP_DIRS = new Set([
  ".git", "node_modules", "worktrees", ".worktrees", ".scratch", "data", "target", "dist", "build", "vendor", "__pycache__",
  ".venv", "venv", "site-packages", ".tox", ".gradle", ".cache", "cache", "Cache", ".npm", ".cargo", ".rustup", ".local", "Trash", "GoogleDrive",
  "chromium", "google-chrome", "BraveSoftware", "Code", "Cursor", "VSCodium", "discord",
]);
const TEMPLATE_NAME = /(?:example|sample|template|tmpl|\.dist$)/i;
/** Variable names that name a credential. */
const CREDENTIAL_NAME = /PASS(?:WORD|WD|PHRASE)?|PWD|SECRET|TOKEN|API_?KEY|ACCESS_?KEY|_KEY(?![a-z])|CREDENTIAL|AUTH(?!OR)|DATABASE_URL|(?:^|_)DSN(?:_|$)|PRIVATE/i;
const HARMLESS_NAME = /^(?:OLD)?PWD$|BYPASS|COMPASS|PUBLIC|_(?:FILE|PATH|DIR|ENABLED|TIMEOUT|TTL|NAME|HOST|PORT|MODE|TYPE|LENGTH|EXPIRY|EXPIRES|EXPIRES_IN|ENDPOINT|METHOD)$/i;
const ASSIGNMENT = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_.-]*)\s*=\s*(.*?)\s*$/;
const URL_WITH_PASSWORD = /^["']?[a-z][a-z0-9+.-]*:\/\/[^/\s:@]*:[^/\s@]+@/i;
/** Names that are always a credential store, wherever they lie. */
const STORE_NAMES = new Set([".netrc", ".pgpass", ".git-credentials"]);
/** Files that hold a login only if they say so. */
const STORE_IF: Record<string, RegExp> = { ".npmrc": /_(?:authToken|auth|password)\s*=/, ".pypirc": /^\s*password\s*=/m };
/** Login files of common tools, relative to the home directory. */
const TOOL_FILES = [
  ".aws/credentials", ".docker/config.json", ".kube/config", ".config/gh/hosts.yml", ".config/rclone/rclone.conf",
  ".codex/auth.json", ".claude/.credentials.json", ".local/share/opencode/auth.json", ".pi/agent/auth.json", ".hermes/auth.json",
];
const KEY_FILE_NAME = /^id_(?:rsa|dsa|ecdsa|ed25519)(?:_sk)?$|\.(?:pem|key)$/;
const KEY_HEADER = /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----/;

function isEnvFileName(name: string): boolean {
  if (TEMPLATE_NAME.test(name)) return false;
  return name === ".env" || name.startsWith(".env.") || name.endsWith(".env") || name === "credentials";
}

/** Names of assignments that carry a credential and have a value. */
export function credentialNames(text: string): string[] {
  const names = new Set<string>();
  for (const line of text.split(/\r?\n/)) {
    const match = ASSIGNMENT.exec(line);
    if (!match) continue;
    const [, name, value] = match as unknown as [string, string, string];
    if (value === "" || value === '""' || value === "''" || value.startsWith("$")) continue;
    if ((CREDENTIAL_NAME.test(name) && !HARMLESS_NAME.test(name)) || URL_WITH_PASSWORD.test(value)) names.add(name);
  }
  return [...names].sort();
}

/** null: not a private key; true: protected by a passphrase. */
export function keyHasPassphrase(text: string): boolean | null {
  if (!KEY_HEADER.test(text)) return null;
  if (text.includes("BEGIN ENCRYPTED PRIVATE KEY") || /^Proc-Type:\s*4,ENCRYPTED/m.test(text)) return true;
  const openssh = /-----BEGIN OPENSSH PRIVATE KEY-----([\s\S]*?)-----END/.exec(text);
  if (!openssh) return false;
  // "openssh-key-v1\0", then the cipher name as a length-prefixed string.
  const data = Buffer.from(openssh[1]!, "base64");
  if (data.length < 19) return false;
  const length = data.readUInt32BE(15);
  return data.subarray(19, 19 + Math.min(length, 64)).toString("latin1") !== "none";
}

/** Concrete aliases of `Host` lines, and the files an `Include` names. */
export function parseSshConfig(text: string): { hosts: string[]; includes: string[] } {
  const hosts: string[] = [];
  const includes: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const match = /^\s*(host|include)(?:\s*=\s*|\s+)(.+?)\s*$/i.exec(line);
    if (!match) continue;
    const words = match[2]!.split(/\s+/).map((word) => word.replace(/^"|"$/g, ""));
    if (match[1]!.toLowerCase() === "include") includes.push(...words);
    else hosts.push(...words.filter((word) => !/[*?!]/.test(word) && !word.startsWith("#")));
  }
  return { hosts, includes };
}

export async function scanAccess(options: ScanOptions): Promise<ScanResult> {
  const home = resolve(options.home);
  const windows = (options.platform ?? process.platform) === "win32";
  const maxDirs = options.maxDirs ?? 40_000;
  const maxDepth = options.maxDepth ?? 32;
  const ignore = new Set((options.ignore ?? []).map((path) => resolve(path)));
  const items = new Map<string, ScanItem>();
  const seen = new Set<string>();
  let complete = true;
  let unreadable = 0;
  let dirs = 0;

  const add = (kind: AccessFindingKind, path: string, name: string, info: Stats, warnings: AccessWarning[] = []) => {
    const open = !windows && kind !== "ssh_host" && (info.mode & 0o077) !== 0;
    items.set(`${kind}\0${path}\0${name}`, { kind, path, name, mode: (info.mode & 0o777).toString(8), warnings: [...(open ? ["open_mode" as const] : []), ...warnings] });
  };

  const read = async (path: string): Promise<{ text: string; info: Stats } | null> => {
    try {
      const info = await stat(path);
      // Only regular, small files: never a pipe, a device or a dump.
      if (!info.isFile() || info.size > MAX_BYTES) return null;
      return { text: await readFile(path, "utf8"), info };
    } catch {
      return null;
    }
  };

  const list = async (dir: string): Promise<Dirent[]> => {
    if (options.signal?.aborted || dirs >= maxDirs) {
      complete = false;
      return [];
    }
    dirs++;
    try {
      return await readdir(dir, { withFileTypes: true });
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code !== "ENOENT" && code !== "ENOTDIR") unreadable++;
      return [];
    }
  };

  const key = async (path: string): Promise<boolean> => {
    const file = await read(path);
    const protectedByPassphrase = file ? keyHasPassphrase(file.text) : null;
    if (!file || protectedByPassphrase === null) return false;
    add("ssh_key", path, "", file.info, protectedByPassphrase ? [] : ["no_passphrase"]);
    return true;
  };

  const file = async (path: string): Promise<void> => {
    if (seen.has(path) || ignore.has(path)) return;
    seen.add(path);
    const name = basename(path);
    if (STORE_NAMES.has(name) || STORE_IF[name]) {
      const found = await read(path);
      if (found && found.text.trim() && (STORE_IF[name]?.test(found.text) ?? true)) add("auth_file", path, "", found.info);
    } else if (isEnvFileName(name)) {
      const found = await read(path);
      if (found) for (const variable of credentialNames(found.text)) add("env_file", path, variable, found.info);
    } else if (KEY_FILE_NAME.test(name)) {
      await key(path);
    }
  };

  /** `levels` below `dir`; a project root cut short makes the run incomplete. */
  const walk = async (dir: string, levels: number, whole: boolean): Promise<void> => {
    for (const entry of await list(dir)) {
      const path = join(dir, entry.name);
      // Linked directories are not followed: no loops, no escape into mounts.
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue;
        if (levels > 0) await walk(path, levels - 1, whole);
        else if (whole) complete = false;
      } else if (entry.isFile() || entry.isSymbolicLink()) {
        await file(path);
      }
    }
  };

  const ssh = join(home, ".ssh");
  const configs = [join(ssh, "config")];
  for (let index = 0; index < configs.length && index < 20; index++) {
    const found = await read(configs[index]!);
    if (!found) continue;
    const { hosts, includes } = parseSshConfig(found.text);
    for (const host of hosts) add("ssh_host", configs[index]!, host, found.info);
    for (const include of includes) {
      const target = resolve(ssh, include.replace(/^~(?=\/|$)/, home));
      if (!basename(target).includes("*")) {
        if (!configs.includes(target)) configs.push(target);
        continue;
      }
      const pattern = new RegExp(`^${basename(target).replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*")}$`);
      for (const entry of await list(dirname(target))) {
        const path = join(dirname(target), entry.name);
        if (pattern.test(entry.name) && !configs.includes(path)) configs.push(path);
      }
    }
  }
  for (const entry of await list(ssh)) {
    if (!entry.isDirectory() && !entry.name.endsWith(".pub")) await key(join(ssh, entry.name));
  }

  for (const relative of TOOL_FILES) {
    const path = join(home, relative);
    const found = await read(path);
    if (!found || !found.text.trim()) continue;
    seen.add(path);
    add("auth_file", path, "", found.info);
  }

  // Home: its top level and the top level of its hidden directories.
  for (const entry of await list(home)) {
    const path = join(home, entry.name);
    if (!entry.isDirectory()) await file(path);
    else if (entry.name.startsWith(".") && entry.name !== ".ssh" && entry.name !== ".config" && !SKIP_DIRS.has(entry.name)) {
      for (const child of await list(path)) if (!child.isDirectory()) await file(join(path, child.name));
    }
  }
  // Tool settings lie near the top; deeper down are application caches.
  await walk(join(home, ".config"), 3, false);
  for (const root of options.roots) await walk(resolve(root), maxDepth, true);

  return { items: [...items.values()], complete, unreadable };
}
