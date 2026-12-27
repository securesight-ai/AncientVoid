import { spawnArgv } from "@ancientvoid/contracts";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { classify, GitLabApiError, type GlabRunner } from "../application/gitlab-client.ts";

const execFileAsync = promisify(execFile);
import { homedir } from "node:os";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * EPIC-P106 T106.49: hier — und nur hier — startet der glab-Prozess. Die Anwendungsschicht kennt
 * nur den Hafen `GlabRunner`; Config-Kommando, Host und Token-Datei (erste Zeile) sindAdapter.
 * Ein konfiguriertes, unlesbares Token failt laut beim Boot (ADR-0056 §6) — nie still.
 */
export function glabRunnerFromConfig(args: { command: string; host?: string | undefined; tokenFile?: string | undefined }): GlabRunner {
  let token: string | null = null;
  if (args.tokenFile) {
    const path = resolve(args.tokenFile.replace(/^~(?=\/)/, homedir()));
    try {
      token = readFileSync(path, "utf8").split("\n")[0]?.trim() || null;
    } catch (err) {
      throw new Error(`forge.gitlab.tokenFile nicht lesbar (${path}): ${err instanceof Error ? err.message : String(err)}`, { cause: err });
    }
  }
  return createGlabRunner(args.command, () => ({
    ...(args.host ? { GITLAB_HOST: args.host } : {}),
    ...(token ? { GITLAB_TOKEN: token } : {}),
  }));
}


/** Produktions-Runner: das konfigurierte glab-Binary (E2E: Stub-Pfad). */
export function createGlabRunner(command: string, env: () => Record<string, string> = () => ({})): GlabRunner {
  return async (argv, opts) => {
    try {
      const start = spawnArgv(command, ["api", ...argv]);
      const { stdout, stderr } = await execFileAsync(start.file, start.args, {
        timeout: opts?.timeoutMs ?? 15_000,
        maxBuffer: 4 * 1024 * 1024,
        env: { ...process.env, ...env() },
        ...(start.shell ? { shell: true } : {}),
      });
      return { stdout, stderr };
    } catch (err) {
      const e = err as { code?: string | number; stdout?: string; stderr?: string; killed?: boolean; message?: string };
      const stderr = e.stderr ?? e.message ?? "";
      const stdout = e.stdout ?? "";
      const e2 = classify(argv.join(" "), stderr, e.code, stdout);
      throw e.killed === true ? new GitLabApiError(e2.kind, e2.path, e2.message, e2.status, true) : e2;
    }
  };
}
