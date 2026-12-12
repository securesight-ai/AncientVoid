/** EPIC-P112 T112.18 — node:fs hinter dem SecureFiles-Port (MCP-Bridge-Configs). */
import { access, chmod, mkdir, writeFile } from "node:fs/promises";
import type { SecureFiles } from "../application/ports.ts";

export function nodeSecureFiles(): SecureFiles {
  return {
    exists: (path) =>
      access(path).then(
        () => true,
        () => false,
      ),
    mkdir: (path, mode) => mkdir(path, { recursive: true, mode }).then(() => undefined),
    writeFile: (path, content, mode) => writeFile(path, content, { mode }),
    chmod: (path, mode) => chmod(path, mode),
  };
}
