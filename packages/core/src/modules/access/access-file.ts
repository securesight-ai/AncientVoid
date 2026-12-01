import { mkdirSync, readFileSync, statSync, writeFileSync, type Stats } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { secretGuard, type AccessProblem, type AccessState, type SecretGuard } from "@ancientvoid/contracts";

const MAX_BYTES = 256 * 1024;
const LINE = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$/;
/** The password inside `scheme://user:password@host`. */
const URL_PASSWORD = /^[a-z][a-z0-9+.-]*:\/\/[^/\s:@]*:([^/\s@]+)@/i;

const TEMPLATE = `# AncientVoid — Zugänge (EPIC-P97, ADR-0137)
#
# Hier trägst du Passwörter und Schlüssel von Hand ein, je Zeile NAME=wert.
# Der Hub schwärzt diese Werte in Verläufen und Logs. Im Chat genügt der Name.
# Nur Geheimnisse eintragen: jeder Wert wird überall unkenntlich gemacht.
# Grenze: Agenten laufen unter demselben Konto und können diese Datei lesen.
#
# Beispiel (Raute entfernen, Wert ersetzen):
# SERVER_SUDO_PASSWORD=
# DATABASE_URL=
`;

export function secretsFilePath(configured?: string, env: NodeJS.ProcessEnv = process.env, home = homedir()): string {
  if (configured) return resolve(configured.replace(/^~(?=[/\\]|$)/, home));
  return join(env.XDG_CONFIG_HOME || join(home, ".config"), "ancientvoid", "secrets.env");
}

/** `NAME=value` lines; quotes around the whole value are not part of it. */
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

export interface AccessFileOptions {
  path: string;
  guard?: SecretGuard;
  log?: (message: string) => void;
  pollMs?: number;
  platform?: NodeJS.Platform;
}

/**
 * The hub's view of the secrets file: reads it when it changes and hands every
 * value to the redaction. Values stay inside the guard; this object keeps names.
 */
export class AccessFile {
  private current: AccessState;
  private signature = "";
  private timer: ReturnType<typeof setInterval> | undefined;
  private readonly options: AccessFileOptions;

  constructor(options: AccessFileOptions) {
    this.options = options;
    this.current = { path: options.path, names: [], problems: [], readAt: null, agentsCanRead: true };
  }

  /** Creates the file if there is none, reads it, and keeps watching. */
  start(): void {
    this.create();
    this.refresh();
    this.timer = setInterval(() => this.refresh(), this.options.pollMs ?? 1_000);
    this.timer.unref?.();
  }

  stop(): void {
    clearInterval(this.timer);
  }

  state(): AccessState {
    this.refresh();
    return this.current;
  }

  private create(): void {
    try {
      mkdirSync(dirname(this.options.path), { recursive: true, mode: 0o700 });
      // "wx": an existing file is never touched.
      writeFileSync(this.options.path, TEMPLATE, { flag: "wx", mode: 0o600 });
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "EEXIST") this.options.log?.(`secrets file ${this.options.path} not created: ${String((err as NodeJS.ErrnoException).code)}`);
    }
  }

  /** Re-reads only after a change. A failed read keeps what was protected before. */
  refresh(): void {
    let stats: Stats;
    try {
      stats = statSync(this.options.path);
    } catch {
      this.fail({ code: "unreadable" });
      return;
    }
    const signature = `${stats.ino}:${stats.size}:${stats.mtimeMs}:${stats.ctimeMs}`;
    if (signature === this.signature) return;
    if (!stats.isFile()) return this.fail({ code: "not_a_file" });
    if (stats.size > MAX_BYTES) return this.fail({ code: "too_large" });
    let text: string;
    try {
      text = readFileSync(this.options.path, "utf8");
    } catch {
      return this.fail({ code: "unreadable" });
    }
    this.signature = signature;
    const { entries, badLines } = parseSecrets(text);
    const guard = this.options.guard ?? secretGuard;
    const problems: AccessProblem[] = [];
    if ((this.options.platform ?? process.platform) !== "win32" && (stats.mode & 0o077) !== 0) {
      problems.push({ code: "open_mode", mode: (stats.mode & 0o777).toString(8) });
    }
    problems.push(...badLines.map((line): AccessProblem => ({ code: "bad_line", line })));
    const names: string[] = [];
    for (const [name, value] of entries) {
      if (!value) continue;
      names.push(name);
      if (value.length < 4) problems.push({ code: "too_short", name });
      guard.protect(value, name);
      const password = URL_PASSWORD.exec(value)?.[1];
      if (password) guard.protect(password, name);
    }
    this.current = { ...this.current, names: names.sort(), problems, readAt: new Date().toISOString() };
  }

  private fail(problem: AccessProblem): void {
    const [previous] = this.current.problems;
    if (this.signature === "" && previous?.code === problem.code) return;
    this.signature = "";
    this.options.log?.(`secrets file ${this.options.path}: ${problem.code}`);
    this.current = { ...this.current, problems: [problem] };
  }
}
