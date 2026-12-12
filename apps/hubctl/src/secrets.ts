/**
 * EPIC-P97 T97.5: use an entry of the secrets file without typing or seeing it.
 *
 *   hubctl secrets list
 *   hubctl secrets run NAME[,VAR=NAME] -- command …
 *
 * The named values go into the environment of that one command; what it prints
 * is passed on with every stored value replaced by its name.
 */
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { constants, homedir } from "node:os";
import type { Readable, Writable } from "node:stream";
import { formsOf, MIN_LENGTH, redactor, type Form } from "@ancientvoid/broker/redact";
import { parseSecrets } from "../../hub/src/features/access/domain/secrets-file.ts";
import { secretsFilePath } from "../../hub/src/features/access/application/secrets-path.ts";
import { t } from "./i18n/index.ts";

function pass(source: Readable, sink: Writable, forms: Form[]): void {
  const filter = redactor(forms);
  source.on("data", (chunk: Buffer) => sink.write(filter.push(chunk)));
  source.on("end", () => sink.write(filter.end()));
}

/** `NAME` or `VARIABLE=NAME`, comma separated. */
export function parseSelection(text: string): { variable: string; name: string }[] | null {
  const picks = text.split(",").map((part) => /^(?:([A-Za-z_][A-Za-z0-9_]*)=)?([A-Za-z_][A-Za-z0-9_]*)$/.exec(part.trim()));
  return picks.every(Boolean) ? picks.map((m) => ({ variable: m![1] ?? m![2]!, name: m![2]! })) : null;
}

export interface SecretsIo {
  out: Writable;
  err: Writable;
  env: NodeJS.ProcessEnv;
  /** Liest `secretsFile` aus der Hub-Config; die Composition (cli.ts) reicht es herein. */
  secretsFileOf?: (configFile: string) => Promise<string | undefined>;
}

/** Returns the exit code; the command's own code after a run. */
export async function secretsCommand(args: string[], io: SecretsIo = { out: process.stdout, err: process.stderr, env: process.env }): Promise<number> {
  const separator = args.indexOf("--");
  const own = separator >= 0 ? args.slice(0, separator) : args;
  const command = separator >= 0 ? args.slice(separator + 1) : [];
  let file: string | undefined;
  const words: string[] = [];
  for (let i = 0; i < own.length; i++) {
    if (own[i] === "--file") file = own[++i];
    else words.push(own[i]!);
  }
  const [sub, selection] = words;
  const fail = (message: string): number => {
    io.err.write(`${message}\n`);
    return 2;
  };
  if (sub !== "run" && sub !== "list" && sub !== "path") return fail(t("usage_secrets"));
  const configFile = io.env.ANCIENTVOID_CONFIG;
  const path = secretsFilePath(file ?? (configFile ? await io.secretsFileOf?.(configFile) : undefined), io.env, homedir());
  if (sub === "path") {
    io.out.write(`${path}\n`);
    return 0;
  }
  let text: string;
  try {
    text = await readFile(path, "utf8");
  } catch (err) {
    return fail(t("secrets_unreadable", { path, code: (err as NodeJS.ErrnoException).code ?? "?" }));
  }
  const { entries } = parseSecrets(text);
  const filled = [...entries].filter(([, value]) => value !== "");
  if (sub === "list") {
    for (const [name] of filled) io.out.write(`${name}\n`);
    return 0;
  }
  const picks = selection ? parseSelection(selection) : null;
  if (!picks || command.length === 0) return fail(t("usage_secrets"));
  const env: NodeJS.ProcessEnv = { ...io.env };
  for (const { variable, name } of picks) {
    const value = entries.get(name);
    if (!value) return fail(t("secrets_unknown", { name, path }));
    if (value.length < MIN_LENGTH) return fail(t("secrets_short", { name, path }));
    env[variable] = value;
  }
  const forms = formsOf(filled);
  const child = spawn(command[0]!, command.slice(1), { env, stdio: ["inherit", "pipe", "pipe"] });
  const forward = (signal: NodeJS.Signals) => child.kill(signal);
  const signals: NodeJS.Signals[] = ["SIGINT", "SIGTERM", "SIGHUP"];
  for (const signal of signals) process.on(signal, forward);
  pass(child.stdout!, io.out, forms);
  pass(child.stderr!, io.err, forms);
  try {
    return await new Promise<number>((resolve) => {
      child.on("error", (err) => resolve(fail(t("secrets_spawn", { command: command[0]!, code: (err as NodeJS.ErrnoException).code ?? "?" }))));
      child.on("close", (code, signal) => resolve(code ?? 128 + (signal ? constants.signals[signal] : 0)));
    });
  } finally {
    for (const signal of signals) process.removeListener(signal, forward);
  }
}
