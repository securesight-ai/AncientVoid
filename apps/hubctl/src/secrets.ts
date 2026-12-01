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
import { constants } from "node:os";
import type { Readable, Writable } from "node:stream";
import { loadConfig, parseSecrets, secretsFilePath } from "@ancientvoid/core";
import { t } from "./i18n/index.ts";

/** Redaction needs something to recognise: shorter values are refused. */
const MIN_LENGTH = 4;
const URL_PASSWORD = /^[a-z][a-z0-9+.-]*:\/\/[^/\s:@]*:([^/\s@]+)@/i;

interface Form {
  bytes: Buffer;
  mark: Buffer;
}

/** The ways a value usually shows up in output, longest first. */
export function formsOf(entries: Iterable<[string, string]>): Form[] {
  const forms = new Map<string, string>();
  for (const [name, value] of entries) {
    const url = URL_PASSWORD.exec(value)?.[1];
    for (const secret of [value, ...(url ? [url] : [])]) {
      if (secret.length < MIN_LENGTH) continue;
      const encoded = Buffer.from(secret).toString("base64").replace(/=+$/, "");
      for (const form of [secret, JSON.stringify(secret).slice(1, -1), encodeURIComponent(secret), ...(secret.length >= 8 ? [encoded] : [])]) forms.set(form, name);
    }
  }
  return [...forms].map(([form, name]) => ({ bytes: Buffer.from(form), mark: Buffer.from(`***${name}***`) })).sort((a, b) => b.bytes.length - a.bytes.length);
}

/**
 * Byte stream filter. Output flows at once; only an ending that could still turn
 * into a stored value waits for the next chunk.
 */
export function redactor(forms: Form[]): { push(chunk: Buffer): Buffer; end(): Buffer } {
  const first = new Uint8Array(256);
  for (const form of forms) first[form.bytes[0]!] = 1;
  let pending: Buffer = Buffer.alloc(0);
  const drain = (final: boolean): Buffer => {
    const out: Buffer[] = [];
    let done = 0;
    let index = 0;
    while (index < pending.length) {
      if (!first[pending[index]!]) {
        index++;
        continue;
      }
      const left = pending.length - index;
      if (!final && forms.some((form) => form.bytes.length > left && form.bytes.subarray(0, left).equals(pending.subarray(index)))) break;
      const hit = forms.find((form) => form.bytes.length <= left && pending.subarray(index, index + form.bytes.length).equals(form.bytes));
      if (!hit) {
        index++;
        continue;
      }
      out.push(pending.subarray(done, index), hit.mark);
      index += hit.bytes.length;
      done = index;
    }
    out.push(pending.subarray(done, index));
    pending = Buffer.from(pending.subarray(index));
    return Buffer.concat(out);
  };
  return {
    push(chunk) {
      pending = Buffer.concat([pending, chunk]);
      return drain(false);
    },
    end: () => drain(true),
  };
}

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
  const path = secretsFilePath(file ?? (configFile ? (await loadConfig(configFile)).config.secretsFile : undefined), io.env);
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
