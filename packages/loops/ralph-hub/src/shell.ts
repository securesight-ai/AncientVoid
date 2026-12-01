import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import type { AdapterContext, WorkerProcess } from "@ancientvoid/contracts";

/**
 * ADR-0129: Prozesse eines Dark-Laufs. Alles läuft über `ctx.spawnWorker`, aber
 * in eine Hülle verpackt, die selbst immer mit 0 endet und den echten Exit-Code
 * in eine Datei schreibt: Ein erwartetes „nein“ von git darf die Hub-Session
 * nicht als abgebrochenen Zug werten, und die Ausgabe kommt bei beiden Runnern
 * (tmux, Prozess) vollständig und ohne Terminal-Beiwerk aus Dateien.
 */
const CAPTURE = '"$@" >"$0.out" 2>"$0.err"; echo $? >"$0.code"';
const TURN = '"$@"; echo $? >"$0"';
/**
 * ADR-0141: derselbe Lauf in einem anderen Verzeichnis (der Worktree des Laufs). `$1` ist das
 * Verzeichnis; ein misslungenes `cd` hinterlässt keine Code-Datei — das bleibt laut.
 */
const CAPTURE_IN = 'cd "$1" && shift && { "$@" >"$0.out" 2>"$0.err"; echo $? >"$0.code"; }';
const TURN_IN = 'cd "$1" || exit 127; shift; "$@"; echo $? >"$0"';

/** Ruhige, nicht-interaktive Umgebung für die Befehle des Connectors. */
const QUIET_ENV = { GIT_TERMINAL_PROMPT: "0", GIT_PAGER: "cat", GH_PAGER: "cat", GH_PROMPT_DISABLED: "1", NO_COLOR: "1" };

export interface CommandResult {
  code: number;
  stdout: string;
  stderr: string;
}

export const readExitFile = (file: string): number | null => {
  try {
    const code = Number.parseInt(readFileSync(file, "utf8"), 10);
    return Number.isInteger(code) ? code : null;
  } catch {
    return null;
  }
};

export async function runCommand(ctx: AdapterContext, dir: string, argv: string[], timeoutMs: number, cwd?: string): Promise<CommandResult> {
  mkdirSync(dir, { recursive: true });
  const base = join(dir, "cmd");
  for (const ext of ["out", "err", "code"]) rmSync(`${base}.${ext}`, { force: true });
  const worker = await ctx.spawnWorker(cwd ? ["sh", "-c", CAPTURE_IN, base, cwd, ...argv] : ["sh", "-c", CAPTURE, base, ...argv], { env: QUIET_ENV, name: "ralph-dark-cmd" });
  if (!(await exitsWithin(worker, timeoutMs))) {
    await worker.kill("SIGKILL").catch(() => undefined);
    throw new Error(`${argv.slice(0, 3).join(" ")}: Zeitlimit (${Math.round(timeoutMs / 1000)} s)`);
  }
  const code = readExitFile(`${base}.code`);
  if (code === null) throw new Error(`${argv.slice(0, 3).join(" ")}: ohne Exit-Code beendet`);
  const read = (ext: string) => (existsSync(`${base}.${ext}`) ? readFileSync(`${base}.${ext}`, "utf8") : "");
  return { code, stdout: read("out"), stderr: read("err") };
}

async function exitsWithin(worker: WorkerProcess, timeoutMs: number): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      worker.exited().then(() => true),
      new Promise<boolean>((resolve) => {
        timer = setTimeout(() => resolve(false), timeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Das `gh` der Agenten-Züge: lehnt jeden Aufruf ab und vermerkt Merge-Versuche
 * (CLI und API). Kein Sandkasten — ein absoluter Pfad umgeht es (ADR-0129 §2).
 */
const GH_SHIM = (marker: string): string => `#!/bin/sh
case " $* " in
  *" pr merge "*|*" pr "*" merge "*|*/merge*|*mergePullRequest*|*enablePullRequestAutoMerge*|*mergeBranch*)
    printf '%s\\n' "gh $*" >> '${marker.replaceAll("'", `'\\''`)}' ;;
esac
echo "gh ist im Dark-Lauf gesperrt: Push, PR und Merge macht allein der Hub (ADR-0129)." >&2
exit 97
`;

export interface AgentGuard {
  env: Record<string, string>;
  /** Existiert, sobald ein Agent einen Merge versucht hat. */
  marker: string;
}

export function agentGuard(runDir: string): AgentGuard {
  const bin = join(runDir, "bin");
  const ghConfig = join(runDir, "gh-config");
  const marker = join(runDir, "merge-attempt");
  mkdirSync(bin, { recursive: true });
  mkdirSync(ghConfig, { recursive: true });
  // Vor jedem Zug neu: ein überschriebenes Hilfsprogramm hält nicht über den Zug hinaus.
  writeFileSync(join(bin, "gh"), GH_SHIM(marker));
  chmodSync(join(bin, "gh"), 0o755);
  return {
    marker,
    env: { PATH: `${bin}${delimiter}${process.env.PATH ?? ""}`, GH_CONFIG_DIR: ghConfig, GH_TOKEN: "", GITHUB_TOKEN: "", GH_ENTERPRISE_TOKEN: "" },
  };
}

/** Agenten-Zug in der Hülle: der echte Exit-Code steht danach in `exitFile`; mit `cwd` im Worktree des Laufs. */
export const wrapAgentTurn = (argv: string[], exitFile: string, cwd?: string): string[] => {
  rmSync(exitFile, { force: true });
  return cwd ? ["sh", "-c", TURN_IN, exitFile, cwd, ...argv] : ["sh", "-c", TURN, exitFile, ...argv];
};
