import { execFile } from "node:child_process";
import { readFile, readdir, realpath, stat } from "node:fs/promises";
import { promisify } from "node:util";
import type { GraphIo } from "../application/ports.ts";

const run = promisify(execFile);

/**
 * EPIC-P106 T106.71-Nachzug: hier — und nur hier — sprechen Scan/Diagnose mit
 * `node:child_process` und `node:fs`. Die Anwendungsschicht kennt nur `GraphIo`.
 * P112 T112.20: auch `realpath` für Trust-Schlüssel in den Routen.
 */
export function createNodeGraphIo(): GraphIo {
  return {
    execFile: (file, args, opts) => run(file, [...args], opts),
    readFile: (absPath) => readFile(absPath, "utf8"),
    readdir: async (absPath) => {
      const entries = await readdir(absPath, { withFileTypes: true });
      return entries.map((e) => ({
        name: e.name,
        isDirectory: () => e.isDirectory(),
        isFile: () => e.isFile(),
      }));
    },
    statSize: async (absPath) => (await stat(absPath)).size,
    realpath: (absPath) => realpath(absPath),
  };
}
