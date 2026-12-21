/**
 * EPIC-P112 T112.21 — hier und nur hier sprechen Workspace-application mit
 * node:child_process, node:fs, node:crypto, node:net, node:util und fetch.
 * EPIC-P112 T112.133: Die Prozessumgebung kommt als Parameter; sie liest nur
 * composition/workspace.ts.
 */
import { execFile, spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { createServer } from "node:net";
import { copyFile, lstat, mkdir, open, readFile, realpath, stat } from "node:fs/promises";
import { promisify } from "node:util";
import type { WorkspaceFileHandle, WorkspaceIo } from "../application/ports.ts";

const run = promisify(execFile);

function wrapHandle(handle: Awaited<ReturnType<typeof open>>): WorkspaceFileHandle {
  return {
    get fd() {
      return handle.fd;
    },
    close: () => handle.close(),
    stat: async () => ({ size: (await handle.stat()).size }),
    read: (buffer, offset, length, position) => handle.read(buffer, offset, length, position),
  };
}

/** git spawn für Projekt-Anlegen — der Kindprozess erbt seine Umgebung, darum braucht es kein I/O mit `env`. */
export function spawnGit(args: readonly string[], cwd: string): Promise<{ code: number; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn("git", [...args], { cwd });
    let stderr = "";
    child.stderr.on("data", (d: Buffer) => {
      stderr += d.toString();
    });
    child.on("error", (err) => resolve({ code: -1, stderr: err.message }));
    child.on("close", (code) => resolve({ code: code ?? -1, stderr }));
  });
}

export function createNodeWorkspaceIo(env: NodeJS.ProcessEnv): WorkspaceIo {
  return {
    env,
    execFile: (file, args, opts) => run(file, [...args], opts ?? {}),
    spawnDetached: (file, args, opts) => {
      const child = spawn(file, [...args], {
        cwd: opts.cwd,
        env: opts.env,
        detached: true,
        stdio: ["ignore", opts.stdoutFd, opts.stderrFd],
        ...(opts.shell ? { shell: true } : {}),
      });
      return { pid: child.pid, unref: () => child.unref() };
    },
    spawnGit,
    realpath: (p) => realpath(p),
    lstat: async (p) => {
      const info = await lstat(p);
      return { size: info.size, isFile: () => info.isFile(), isSymbolicLink: () => info.isSymbolicLink() };
    },
    stat: async (p) => ({ size: (await stat(p)).size }),
    mkdir: (p, opts) => mkdir(p, opts).then(() => undefined),
    copyFile: (src, dest) => copyFile(src, dest),
    readFile: (p) => readFile(p),
    readFileUtf8: (p) => readFile(p, "utf8"),
    openAppend: async (p) => {
      try {
        return wrapHandle(await open(p, "a"));
      } catch {
        return null;
      }
    },
    openRead: async (p) => {
      try {
        return wrapHandle(await open(p, "r"));
      } catch {
        return null;
      }
    },
    sha256Hex: (content) => createHash("sha256").update(content, "utf8").digest("hex"),
    randomUUID: () => randomUUID(),
    allocateLoopbackPort: () =>
      new Promise((resolve) => {
        const server = createServer();
        server.once("error", () => resolve(null));
        server.listen(0, "127.0.0.1", () => {
          const address = server.address();
          const picked = typeof address === "object" && address !== null ? address.port : null;
          server.close(() => resolve(picked));
        });
      }),
    isLoopbackFree: (port) =>
      new Promise((resolve) => {
        const server = createServer();
        server.once("error", () => resolve(false));
        server.listen(port, "127.0.0.1", () => server.close(() => resolve(true)));
      }),
    httpGet: async (url, init) => {
      const response = await fetch(url, init);
      return { status: response.status };
    },
    processAlive: (pid) => {
      try {
        process.kill(pid, 0);
        return true;
      } catch {
        return false;
      }
    },
    signalProcess: (pid, signal) => {
      process.kill(pid, signal);
    },
  };
}
