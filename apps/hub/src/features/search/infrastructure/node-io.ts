/**
 * EPIC-P112 T112.23 — hier und nur hier sprechen Search mit
 * node:fs, node:crypto und node:child_process.
 */
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { lstat, open, readdir, readFile, realpath, stat } from "node:fs/promises";
import { promisify } from "node:util";
import type { SearchIo } from "../application/ports.ts";

const execFileAsync = promisify(execFile);

export function createNodeSearchIo(): SearchIo {
  return {
    readdir: async (path) => {
      const entries = await readdir(path, { withFileTypes: true });
      return entries.map((e) => ({
        name: e.name,
        isDirectory: () => e.isDirectory(),
        isFile: () => e.isFile(),
      }));
    },
    readFileUtf8: (path) => readFile(path, "utf8"),
    stat: async (path) => {
      try {
        const info = await stat(path);
        return { isFile: () => info.isFile(), size: info.size, mtimeMs: info.mtimeMs };
      } catch {
        return null;
      }
    },
    probePath: async (path) => {
      try {
        await lstat(path);
        return "exists";
      } catch (err) {
        const code = (err as NodeJS.ErrnoException).code;
        if (code === "ENOENT" || code === "ENOTDIR" || code === "ENAMETOOLONG") return "missing";
        return "fatal";
      }
    },
    realpath: (path) => realpath(path),
    openRead: async (path) => {
      const handle = await open(path, "r");
      return {
        stat: async () => {
          const info = await handle.stat();
          return { isFile: () => info.isFile(), size: info.size, mtimeMs: info.mtimeMs };
        },
        read: async (buffer, offset, length, position) => {
          const { bytesRead } = await handle.read(buffer, offset, length, position);
          return { bytesRead };
        },
        close: () => handle.close(),
      };
    },
    byteLength: (text) => Buffer.byteLength(text),
    sha256Hex: (content) => createHash("sha256").update(content).digest("hex"),
    execFile: async (file, args, options) => {
      const { stdout, stderr } = await execFileAsync(file, [...args], {
        encoding: "utf8",
        ...options,
      });
      return { stdout: String(stdout), stderr: String(stderr) };
    },
  };
}
