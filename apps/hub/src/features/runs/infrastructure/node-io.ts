/**
 * EPIC-P112 T112.35 — hier und nur hier spricht runs mit
 * node:child_process, node:fs, node:path und node:url.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { appendFile, mkdir, open, readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { RunsChild, RunsIo, RunsLogHandle, RunsSpawnNodeOpts } from "../application/ports.ts";

const runner = fileURLToPath(new URL("../../../../../../scripts/messlauf-eval.mjs", import.meta.url));

function wrapChild(child: ChildProcess): RunsChild {
  return {
    get connected() {
      return child.connected;
    },
    disconnect() {
      child.disconnect();
    },
    once(event, cb) {
      if (event === "error") child.once("error", cb);
      else child.once("close", cb);
    },
  };
}

export function createNodeRunsIo(): RunsIo {
  return {
    join: (...parts) => join(...parts),
    evaluationRunnerPath: () => runner,
    readFileUtf8: (path) => readFile(path, "utf8"),
    readdir: (path) => readdir(path),
    mkdir: async (path, opts) => {
      await mkdir(path, opts);
    },
    appendFile: async (path, data, opts) => {
      await appendFile(path, data, opts);
    },
    openExclusive: async (path, mode = 0o600): Promise<RunsLogHandle> => {
      const handle = await open(path, "wx", mode);
      return {
        get fd() {
          return handle.fd;
        },
        close: () => handle.close(),
      };
    },
    spawnNode(args, opts: RunsSpawnNodeOpts) {
      return wrapChild(
        spawn(process.execPath, [...args], {
          stdio: [...opts.stdio],
          env: opts.env,
        }),
      );
    },
  };
}
