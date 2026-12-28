/**
 * `sudo` needs no password for the broker's rules: each is one fixed command in
 * sudoers. Run as root by apply.sh; prints the file, problems go to stderr.
 *
 *   node sudoers.ts --config /etc/ancientvoid-broker --user <account>
 */
import { lstat, readFile, realpath } from "node:fs/promises";
import { dirname, isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chosen, type Service } from "./broker.ts";
import { forbiddenProgram, readConfig, type BrokerConfig, type SudoRule } from "./config.ts";

/** In sudoers these separate things; the rule means them literally. */
const escape = (word: string) => word.replace(/[=:,\\]/g, "\\$&");

export function sudoersLine(user: string, rule: SudoRule): string {
  const [program, ...args] = rule.command;
  const command = [escape(program!), ...(args.length ? args.map(escape) : ['""'])].join(" ");
  return `${user} ALL=(root) NOPASSWD:${rule.allowExec ? "EXEC" : "NOEXEC"}: ${command}`;
}

/** Why someone other than root could change what this path leads to; null if nobody can. */
async function changeable(path: string, owner = 0): Promise<string | null> {
  let at: string;
  try {
    at = await realpath(path);
  } catch {
    return `${path} gibt es nicht`;
  }
  for (;;) {
    const info = await lstat(at);
    const sticky = info.isDirectory() && (info.mode & 0o1000) !== 0;
    if (info.uid !== 0 && info.uid !== owner) return `${at} gehört nicht root`;
    // A device node's bits say who may read or write the device, not who may change what the command is:
    // a disk is `root:disk 0660` everywhere, and `smartctl -H -A /dev/nvme0n1` reads it (EPIC-P110 T110.21).
    const geraet = info.isBlockDevice() || info.isCharacterDevice();
    if ((info.mode & 0o022) !== 0 && !sticky && !geraet) return `${at} ist für andere als root änderbar`;
    if (at === dirname(at)) return null;
    at = dirname(at);
  }
}

export async function sudoersFor(user: string, rules: Map<string, SudoRule>, owner = 0): Promise<{ text: string; problems: string[] }> {
  const problems: string[] = [];
  const lines: string[] = [];
  if (!/^[a-z_][a-z0-9_-]*\$?$/i.test(user)) return { text: "", problems: [`Kontoname ${user} passt nicht in sudoers`] };
  for (const [name, rule] of rules) {
    const [program, ...args] = rule.command;
    const real = await realpath(program!).catch(() => program!);
    let reason = forbiddenProgram(real) ? `${program} führt auf ${real}, das volle Root-Rechte gäbe` : await changeable(program!, owner);
    // A file named in the command decides what happens just as much.
    for (const argument of args.map((word) => word.slice(word.indexOf("=") + 1)).filter(isAbsolute)) {
      reason ??= await changeable(argument, owner);
    }
    if (reason) problems.push(`sudo.${name}: ${reason}`);
    else lines.push(`# ${name}`, sudoersLine(user, rule));
  }
  const text = lines.length ? `# Written by apply.sh from rules.json (EPIC-P97). Changes here are overwritten.\n${lines.join("\n")}\n` : "";
  return { text, problems };
}

/** Which rules apply.sh has put into force: it leaves a copy of what it wrote. */
async function inForce(config: BrokerConfig): Promise<(rule: SudoRule) => boolean> {
  const read = (name: string) => readFile(join(config.directory, name), "utf8").catch(() => "");
  const [user, applied] = await Promise.all([read("user"), read("sudo-applied")]);
  const lines = new Set(applied.split("\n"));
  return (rule) => lines.has(sudoersLine(user.trim(), rule));
}

export function sudoService(): Service {
  return {
    describe: async (config) => {
      const ready = await inForce(config);
      return { sudo: [...config.rules.sudo].map(([name, rule]) => ({ name, command: rule.command.join(" "), ready: ready(rule) })) };
    },
    check: async (config, name) => {
      const ready = await inForce(config);
      return chosen(config.rules.sudo, name).map(([key, rule]) => ({
        kind: "sudo" as const,
        name: key,
        ok: ready(rule),
        detail: ready(rule) ? "in force" : "not in force: run apply.sh",
      }));
    },
  };
}

async function main(argv: string[]): Promise<void> {
  const option = (name: string) => argv[argv.indexOf(name) + 1];
  const config = await readConfig(option("--config")!);
  const { text, problems } = await sudoersFor(option("--user")!, config.rules.sudo);
  for (const problem of [...config.problems.filter((p) => /rules\.json|^sudo/.test(p)), ...problems]) console.error(problem);
  process.stdout.write(text);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));
