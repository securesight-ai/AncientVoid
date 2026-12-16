import { spawn } from "node:child_process";
import { StringDecoder } from "node:string_decoder";
import type { Readable } from "node:stream";
import { spawnArgv } from "@ancientvoid/contracts";
import { terminateProcesses } from "./orphans.ts";
import type { WorkerProcess, WorkerRunner, WorkerInfo, WorkerSpec } from "@ancientvoid/contracts";

/**
 * Plain child_process WorkerRunner — fallback for systems without tmux
 * (premortem P0-2: tmux stays behind an interface; e.g. constrained WSL or
 * container setups). Workers do not survive a hub restart in this runner.
 */
export class ProcessRunner implements WorkerRunner {
  readonly kind = "process";

  async isAvailable(): Promise<boolean> {
    return true;
  }

  async spawn(spec: WorkerSpec): Promise<WorkerProcess> {
    // BUG-0179: Endung-lose Node-Attrappen bekommen auf Windows das Node-Programm vorangestellt —
    // ohne Shell-Schicht, damit Pipes und Exit-Semantik heil bleiben (gemessen: .cmd + Shell
    // kostet 13 Timeouts a 15 s in codex/app-server.test.ts).
    const start = spawnArgv(spec.cmd[0]!, spec.cmd.slice(1));
    const proc = spawn(start.file, start.args, {
      cwd: spec.cwd,
      env: { ...process.env, ...spec.env },
      stdio: ["pipe", "pipe", "pipe"],
      ...(start.shell ? { shell: true } : {}),
    });
    const stdoutCbs = new Set<(chunk: string) => void>();
    const stderrCbs = new Set<(chunk: string) => void>();
    const exitCbs = new Set<(code: number | null) => void>();
    // BUG-0395: je Stream ein Decoder — ein angefangener Codepunkt an der Chunk-Grenze wird
    // zurückgehalten statt als � ersetzt (wie BUG-0331 im Terminal-Stream).
    const onOutput = (cbs: Set<(chunk: string) => void>, stream: Readable) => {
      const decoder = new StringDecoder("utf8");
      const emit = (text: string) => {
        if (text) for (const cb of cbs) cb(text);
      };
      stream.on("data", (d: Buffer) => emit(decoder.write(d)));
      stream.on("end", () => emit(decoder.end()));
    };
    onOutput(stdoutCbs, proc.stdout);
    onOutput(stderrCbs, proc.stderr);
    // BUG-0119: schließt das Kind seine Eingabe, kommt EPIPE asynchron als 'error' — ohne Handler beendet
    // das den ganzen Hub. Sichtbar machen statt abstürzen oder still verwerfen (fail loud).
    const stdinFailed = (reason: string) => {
      for (const cb of stderrCbs) cb(`stdin: ${reason}\n`);
    };
    proc.stdin.on("error", (err) => stdinFailed(err.message));
    const exited = new Promise<{ code: number | null }>((resolve) => {
      proc.on("exit", (code) => {
        resolve({ code });
        for (const cb of exitCbs) cb(code);
      });
    });
    // exitCode ist bei einem Abgang durch Signal null, signalCode gesetzt — beide heißen: weg.
    const running = () => proc.exitCode === null && proc.signalCode === null;
    return {
      ...(proc.pid !== undefined ? { pid: proc.pid } : {}),
      stdinMode: "pipe",
      onStdout: (cb) => stdoutCbs.add(cb),
      onStderr: (cb) => stderrCbs.add(cb),
      onExit: (cb) => exitCbs.add(cb),
      write: (data) => {
        if (proc.stdin.destroyed || !proc.stdin.writable) return stdinFailed("Prozess nimmt keine Eingabe mehr an");
        proc.stdin.write(data);
      },
      // BUG-0396: streng nach PID (kein -<pid>, keine Prozessgruppe), mit Eskalation, und erst nach dem
      // Exit erfüllt — terminateProcesses liefert SIGTERM → Frist → SIGKILL wie beim tmux-Weg.
      kill: async (signal) => {
        if (proc.pid === undefined || !running()) return;
        if (signal === "SIGKILL") proc.kill("SIGKILL");
        else await terminateProcesses([{ pid: proc.pid }], running);
        await exited;
      },
      exited: () => exited,
    };
  }

  async list(): Promise<WorkerInfo[]> {
    return [];
  }

  async killByName(): Promise<void> {
    // not tracked — process handles are managed via WorkerProcess.kill
  }

  async reapOrphans(): Promise<string[]> {
    return [];
  }
}
