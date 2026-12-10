import { accessSync, closeSync, constants, fchmodSync, fstatSync, lstatSync, openSync, readSync, realpathSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { realpath } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { FILE_EDIT_MAX_BYTES, type FileTextUpdate, type WorkspaceIdentity } from "@ancientvoid/contracts";
import { fileMeta, revisionOf } from "./explorer.ts";

function includesPath(root: string, file: string): boolean {
  const rel = relative(root, file);
  return rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}

export async function saveWorkspaceText(
  root: string, path: string, identity: WorkspaceIdentity, update: FileTextUpdate, dataDir?: string,
): Promise<"saved" | "missing" | "stale" | "unsupported" | "too_large"> {
  if (isAbsolute(path) || path.includes("\0") || path.split(/[\\/]/).some((part) => part === ".." || part === ".git")) return "missing";
  const realRoot = realpathSync(root);
  if (realRoot.split(sep).includes(".git")) return "missing";
  const file = join(realRoot, path);
  const protectedRoot = dataDir ? await realpath(dataDir).catch(() => resolve(dataDir)) : null;
  if (protectedRoot && includesPath(protectedRoot, file) &&
      (identity.kind === "project" || includesPath(realRoot, protectedRoot))) return "missing";
  // Für Schreibzugriffe müssen auch die Elternordner echte Pfade sein.
  if (realpathSync(file, { encoding: "utf8" }) !== file) return "missing";
  const meta = await fileMeta(realRoot, path, identity);
  if (!meta) return "missing";
  if (meta.revision !== update.revision) return "stale";
  if (meta.family !== "text" || meta.encoding === "binary") return "unsupported";
  if (meta.bytes > FILE_EDIT_MAX_BYTES) return "too_large";

  if (realpathSync(file) !== file) return "missing";
  accessSync(file, constants.W_OK);
  const fd = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  let original: ReturnType<typeof fstatSync>;
  const bytes = Buffer.alloc(meta.bytes);
  try {
    original = fstatSync(fd);
    if (!original.isFile() || revisionOf(original) !== update.revision) return "stale";
    let offset = 0;
    while (offset < bytes.length) {
      const read = readSync(fd, bytes, offset, bytes.length - offset, offset);
      if (read === 0) return "stale";
      offset += read;
    }
  } finally {
    closeSync(fd);
  }
  let text: string;
  try {
    text = new TextDecoder(meta.encoding, { fatal: true, ignoreBOM: true }).decode(bytes.subarray(meta.bomBytes));
  } catch {
    return "unsupported";
  }
  if (text.includes("\0") || update.text.includes("\0") || /\r(?!\n)/.test(text)) return "unsupported";
  const crlf = text.includes("\r\n");
  if (crlf && text.replaceAll("\r\n", "").includes("\n")) return "unsupported";
  const normalized = update.text.replace(/\r\n?/g, "\n");
  const edited = crlf ? normalized.replaceAll("\n", "\r\n") : normalized;
  const payload = Buffer.from(edited, meta.encoding === "utf-8" ? "utf8" : "utf16le");
  if (meta.encoding === "utf-16be") payload.swap16();
  if (meta.bomBytes + payload.length > FILE_EDIT_MAX_BYTES) return "too_large";

  const temp = join(dirname(file), `.ancientvoid-edit-${randomUUID()}.tmp`);
  const tempFd = openSync(temp, "wx", 0o600);
  try {
    try {
      writeFileSync(tempFd, Buffer.concat([bytes.subarray(0, meta.bomBytes), payload]));
      fchmodSync(tempFd, original.mode & 0o777);
    } finally {
      closeSync(tempFd);
    }
    if (realpathSync(file) !== file || revisionOf(lstatSync(file)) !== update.revision) return "stale";
    renameSync(temp, file);
    return "saved";
  } finally {
    if (lstatSync(temp, { throwIfNoEntry: false })) unlinkSync(temp);
  }
}
