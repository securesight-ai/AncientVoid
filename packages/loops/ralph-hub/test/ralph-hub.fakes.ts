import { readFileSync, writeFileSync } from "node:fs";
import { type RecordingContext } from "@ancientvoid/adapter-testkit";
import type { WorkerProcess } from "@ancientvoid/contracts";

/** Der Prompt nennt die State-Datei — die Attrappe schneidet sie heraus. */
export const statePathIn = (argv: string[]): string => {
  const joined = argv.join(" ");
  const hit = /State-Datei \(Wahrheit über Fortschritt\): (\S+)/.exec(joined);
  return hit?.[1] ?? "";
};

/** Ein Agenten-Durchlauf: erste offene Aufgabe → done; keine mehr → status wartend. */
export function advance(argv: string[]): string {
  const file = statePathIn(argv);
  const doc = JSON.parse(readFileSync(file, "utf8")) as { status: string; tasks_done: string[]; tasks_total: string[]; current_task: string | null };
  const next = (doc.tasks_total ?? []).find((t) => !(doc.tasks_done ?? []).includes(t));
  if (next) {
    doc.tasks_done = [...(doc.tasks_done ?? []), next];
    doc.current_task = (doc.tasks_total ?? []).find((t) => !doc.tasks_done.includes(t)) ?? null;
  } else if (doc.status === "running") {
    doc.status = "wartend";
  }
  writeFileSync(file, `${JSON.stringify(doc, null, 2)}\n`);
  return `Aufgabe erledigt (${doc.tasks_done.length}/${doc.tasks_total.length})`;
}

/** Ein Agent pro Aufruf: erste offene Aufgabe → done; Optionen steuern Sonderfälle. */
export function fakeAgent(opts: { failOnce?: boolean; never?: boolean } = {}): RecordingContext["spawnWorker"] {
  let calls = 0;
  return async (argv) => {
    calls += 1;
    if (opts.never) return fakeWorker(0, `nix getan ${calls}`);
    if (opts.failOnce && calls === 1) return fakeWorker(1, "erster Versuch schlägt fehl");
    return fakeWorker(0, advance(argv));
  };
}

export function fakeWorker(code: number, out: string): WorkerProcess {
  const listeners = { out: [] as Array<(c: string) => void>, err: [] as Array<(c: string) => void>, exit: [] as Array<(c: number | null) => void> };
  const proc: WorkerProcess = {
    pid: 42_000 + Math.floor(Math.random() * 999),
    onStdout: (cb) => {
      listeners.out.push(cb);
    },
    onStderr: (cb) => {
      listeners.err.push(cb);
    },
    onExit: (cb) => {
      listeners.exit.push(cb);
    },
    write: () => undefined,
    kill: async () => {
      for (const cb of listeners.exit) cb(null);
    },
    exited: () =>
      new Promise((resolve) => {
        setTimeout(() => {
          for (const cb of listeners.out) cb(out);
          resolve({ code });
        }, 5);
      }),
  };
  return proc;
}
